import { describe, expect, it, vi } from 'vitest';
import {
  createActionLock,
  isSessionOpenableStatus,
  resolveRemovedExerciseCleanup,
} from '../useSessionLifecycle';

describe('Slice 2 — Guarda de reentrância (createActionLock)', () => {
  it('permite apenas a primeira execução em duplo disparo síncrono de finalizar/descartar', () => {
    const lock = createActionLock();
    const updateSession = vi.fn();
    const autoBackup = vi.fn();
    const navigate = vi.fn();

    const handleConfirmFinish = () => {
      if (!lock.tryAcquire()) return;
      updateSession();
      autoBackup();
      navigate('WorkoutSummary');
    };

    const handleConfirmDiscard = () => {
      if (!lock.tryAcquire()) return;
      updateSession();
      navigate('MainTabs');
    };

    // Duplo clique + tentativa concorrente de descarte
    handleConfirmFinish();
    handleConfirmFinish();
    handleConfirmDiscard();

    expect(updateSession).toHaveBeenCalledTimes(1);
    expect(autoBackup).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('WorkoutSummary');
    expect(lock.isLocked()).toBe(true);
  });

  it('permite nova tentativa apenas após release() (ex.: erro no SQLite)', () => {
    const lock = createActionLock();
    expect(lock.tryAcquire()).toBe(true);
    expect(lock.tryAcquire()).toBe(false);

    lock.release();
    expect(lock.isLocked()).toBe(false);
    expect(lock.tryAcquire()).toBe(true);
  });
});

describe('Slice 2 — Validação de status ao abrir sessão (isSessionOpenableStatus)', () => {
  it('aceita apenas status in_progress', () => {
    expect(isSessionOpenableStatus('in_progress')).toBe(true);
  });

  it('rejeita sessões completed, discarded ou valores inválidos', () => {
    expect(isSessionOpenableStatus('completed')).toBe(false);
    expect(isSessionOpenableStatus('discarded')).toBe(false);
    expect(isSessionOpenableStatus('')).toBe(false);
    expect(isSessionOpenableStatus(null)).toBe(false);
    expect(isSessionOpenableStatus(undefined)).toBe(false);
  });
});

describe('Slice 2 — Limpeza ao remover exercício (resolveRemovedExerciseCleanup)', () => {
  it('limpa descanso e técnica ativa quando ambos pertencem às séries removidas', () => {
    const result = resolveRemovedExerciseCleanup(
      ['set_1', 'set_2', 'set_3'],
      'set_2',
      'set_3'
    );

    expect(result).toEqual({
      shouldClearTechnique: true,
      shouldClearRest: true,
    });
  });

  it('limpa apenas o descanso quando a técnica ativa pertence a outro exercício', () => {
    const result = resolveRemovedExerciseCleanup(
      ['set_1', 'set_2'],
      'set_99',
      'set_1'
    );

    expect(result).toEqual({
      shouldClearTechnique: false,
      shouldClearRest: true,
    });
  });

  it('limpa apenas a técnica ativa quando o descanso pertence a outro exercício', () => {
    const result = resolveRemovedExerciseCleanup(
      ['set_1', 'set_2'],
      'set_2',
      'set_88'
    );

    expect(result).toEqual({
      shouldClearTechnique: true,
      shouldClearRest: false,
    });
  });

  it('não limpa nada quando nenhum estado ativo pertence às séries removidas', () => {
    const result = resolveRemovedExerciseCleanup(
      ['set_1', 'set_2'],
      'set_99',
      'set_88'
    );

    expect(result).toEqual({
      shouldClearTechnique: false,
      shouldClearRest: false,
    });
  });
});
