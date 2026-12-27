import { describe, expect, it } from 'vitest';
import {
  createInitialDetectorState,
  createRunIdGuard,
  parseOptionalDecimal,
  processPedalSample,
  resetDetectorFilter,
} from '../cardioDetector';

describe('processPedalSample', () => {
  it('ignora ruído sub-limiar (< 0.14)', () => {
    const state = createInitialDetectorState();
    let detected = 0;

    // Oscilações pequenas em torno de 1g não devem ultrapassar PEAK_HIGH_THRESHOLD (0.14)
    for (let i = 0; i < 40; i++) {
      const x = i % 2 === 0 ? 1.1 : 0.9;
      if (processPedalSample({ x, y: 0, z: 0 }, state, 1000 + i * 50)) {
        detected += 1;
      }
    }

    expect(detected).toBe(0);
    expect(state.isArmed).toBe(true);
  });

  it('detecta pico acima de 0.14 e exige histerese (<= 0.05) antes de rearmar', () => {
    const state = createInitialDetectorState();

    // Pulso forte para cruzar 0.14 e disparar a primeira pedalada
    let firstPeakAt = -1;
    for (let i = 0; i < 10; i++) {
      const now = 1000 + i * 50;
      if (processPedalSample({ x: 2.0, y: 0, z: 0 }, state, now)) {
        firstPeakAt = now;
        break;
      }
    }
    expect(firstPeakAt).toBeGreaterThan(0);
    expect(state.isArmed).toBe(false);

    // Mesmo após passar o cooldown (>= 350ms), enquanto o sinal filtrado permanecer > 0.05,
    // o detector não deve rearmar nem disparar novo pico.
    state.filtered = 0.08;
    const firedWhileAboveHysteresis = processPedalSample(
      { x: 1.12, y: 0, z: 0 },
      state,
      firstPeakAt + 1000
    );
    expect(firedWhileAboveHysteresis).toBe(false);
    expect(state.isArmed).toBe(false);

    // Quando o sinal cai para <= 0.05, o detector rearma
    state.filtered = 0.04;
    const rearmedOnly = processPedalSample(
      { x: 1.0, y: 0, z: 0 },
      state,
      firstPeakAt + 1050
    );
    expect(rearmedOnly).toBe(false);
    expect(state.isArmed).toBe(true);

    // Novo pico forte após rearmar e após cooldown deve disparar
    let secondPeak = false;
    for (let i = 0; i < 10; i++) {
      if (
        processPedalSample(
          { x: 2.0, y: 0, z: 0 },
          state,
          firstPeakAt + 1100 + i * 50
        )
      ) {
        secondPeak = true;
        break;
      }
    }
    expect(secondPeak).toBe(true);
  });

  it('respeita cooldown mínimo de 350ms entre picos', () => {
    const state = createInitialDetectorState();
    state.isArmed = true;
    state.lastPeakAtMs = 1000;
    state.filtered = 0.25;

    // 200ms após o último pico: deve ignorar mesmo com sinal alto
    expect(processPedalSample({ x: 2.0, y: 0, z: 0 }, state, 1200)).toBe(false);
    expect(state.lastPeakAtMs).toBe(1000);

    // 349ms após o último pico: ainda dentro do cooldown
    state.filtered = 0.25;
    expect(processPedalSample({ x: 2.0, y: 0, z: 0 }, state, 1349)).toBe(false);

    // 350ms após o último pico: deve disparar
    state.filtered = 0.25;
    expect(processPedalSample({ x: 2.0, y: 0, z: 0 }, state, 1350)).toBe(true);
    expect(state.lastPeakAtMs).toBe(1350);
  });

  it('recupera de salto negativo de relógio (nowMs < lastPeakAtMs) sem travar a detecção', () => {
    const state = createInitialDetectorState();
    state.lastPeakAtMs = 5000;
    state.isArmed = true;
    state.filtered = 0.3;

    // Relógio recua para 1000ms (< 5000ms): deve resetar lastPeakAtMs e não travar
    const firedOnBackwardJump = processPedalSample(
      { x: 2.0, y: 0, z: 0 },
      state,
      1000
    );
    expect(state.lastPeakAtMs).toBeLessThanOrEqual(1000);

    // Em seguida, após o cooldown normal a partir de 1000ms, deve voltar a detectar normalmente
    if (!firedOnBackwardJump) {
      state.isArmed = true;
      state.filtered = 0.3;
      expect(processPedalSample({ x: 2.0, y: 0, z: 0 }, state, 1400)).toBe(true);
      expect(state.lastPeakAtMs).toBe(1400);
    }
  });

  it('resetDetectorFilter reseta baseline e filtered sem perder lastPeakAtMs', () => {
    const state = createInitialDetectorState();
    state.baseline = 1.85;
    state.filtered = 0.42;
    state.isArmed = false;
    state.lastPeakAtMs = 4200;

    resetDetectorFilter(state);

    expect(state.baseline).toBe(1);
    expect(state.filtered).toBe(0);
    expect(state.isArmed).toBe(true);
    expect(state.lastPeakAtMs).toBe(4200);
  });
});

describe('parseOptionalDecimal', () => {
  it('converte números decimais válidos com ponto ou vírgula', () => {
    expect(parseOptionalDecimal('8.5')).toBe(8.5);
    expect(parseOptionalDecimal('8,5')).toBe(8.5);
    expect(parseOptionalDecimal(' 12,25 ')).toBe(12.25);
    expect(parseOptionalDecimal('0')).toBe(0);
    expect(parseOptionalDecimal('')).toBeNull();
    expect(parseOptionalDecimal('   ')).toBeNull();
  });

  it('rejeita strings com múltiplos separadores decimais em vez de truncar', () => {
    expect(parseOptionalDecimal('8.5.2')).toBeNull();
    expect(parseOptionalDecimal('8,5,2')).toBeNull();
    expect(parseOptionalDecimal('8.5,2')).toBeNull();
    expect(parseOptionalDecimal('1..2')).toBeNull();
    expect(parseOptionalDecimal('..')).toBeNull();
    expect(parseOptionalDecimal('.')).toBeNull();
    expect(parseOptionalDecimal(',')).toBeNull();
  });

  it('rejeita valores inválidos ou negativos', () => {
    expect(parseOptionalDecimal('-3.5')).toBeNull();
    expect(parseOptionalDecimal('abc')).toBeNull();
    expect(parseOptionalDecimal('8.5abc')).toBeNull();
  });
});

describe('createRunIdGuard', () => {
  it('invalida tokens anteriores quando cancel() ou next() é chamado', () => {
    const guard = createRunIdGuard();
    const run1 = guard.next();

    expect(guard.isCurrent(run1)).toBe(true);

    // Simula reset()/finish() durante operação assíncrona pendente
    guard.cancel();
    expect(guard.isCurrent(run1)).toBe(false);

    // Novo start()/resume() gera novo token
    const run2 = guard.next();
    expect(run2).not.toBe(run1);
    expect(guard.isCurrent(run1)).toBe(false);
    expect(guard.isCurrent(run2)).toBe(true);
  });
});
