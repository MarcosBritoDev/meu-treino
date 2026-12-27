export interface AccelerometerSample {
  x: number;
  y: number;
  z: number;
}

export interface PedalDetectorState {
  baseline: number;
  filtered: number;
  isArmed: boolean;
  lastPeakAtMs: number;
}

// Parâmetros do filtro passa-baixa + detecção de picos para bicicleta ergométrica:
// - BASELINE_ALPHA: estima lentamente a gravidade (~1g) independente da orientação do celular.
// - LOW_PASS_ALPHA: suaviza ruído de alta frequência preservando a cadência da pedalada.
// - PEAK_HIGH / PEAK_LOW: histerese para exigir queda do sinal antes de rearmar o detector.
// - MIN_PEDAL_INTERVAL_MS: cooldown mínimo entre picos (350ms ≈ 171 RPM máx).
export const BASELINE_ALPHA = 0.04;
export const LOW_PASS_ALPHA = 0.28;
export const PEAK_HIGH_THRESHOLD = 0.14;
export const PEAK_LOW_THRESHOLD = 0.05;
export const MIN_PEDAL_INTERVAL_MS = 350;

export function createInitialDetectorState(): PedalDetectorState {
  return {
    baseline: 1,
    filtered: 0,
    isArmed: true,
    lastPeakAtMs: 0,
  };
}

/**
 * Reseta o estado do filtro (baseline/filtered) e rearma o detector
 * ao retornar do background, evitando picos falsos por transiente de retomada.
 */
export function resetDetectorFilter(state: PedalDetectorState): void {
  state.baseline = 1;
  state.filtered = 0;
  state.isArmed = true;
}

/**
 * Processa uma amostra 3D do acelerômetro com filtro passa-baixa exponencial,
 * histerese e cooldown mínimo. Retorna true quando um ciclo de pedalada é detectado.
 */
export function processPedalSample(
  sample: AccelerometerSample,
  state: PedalDetectorState,
  nowMs: number
): boolean {
  const magnitude = Math.sqrt(
    sample.x * sample.x + sample.y * sample.y + sample.z * sample.z
  );

  // Atualiza a baseline de gravidade e extrai o componente dinâmico da aceleração
  state.baseline += BASELINE_ALPHA * (magnitude - state.baseline);
  const dynamicAccel = magnitude - state.baseline;

  // Filtro passa-baixa exponencial (EMA) para eliminar vibrações rápidas da máquina
  state.filtered += LOW_PASS_ALPHA * (dynamicAccel - state.filtered);

  if (!state.isArmed) {
    if (state.filtered <= PEAK_LOW_THRESHOLD) {
      state.isArmed = true;
    }
    return false;
  }

  // Protege contra salto negativo de relógio (NTP / ajuste manual) para não travar a detecção
  if (nowMs < state.lastPeakAtMs) {
    state.lastPeakAtMs = 0;
  }

  const elapsedSinceLastPeak = nowMs - state.lastPeakAtMs;
  if (
    state.filtered >= PEAK_HIGH_THRESHOLD &&
    elapsedSinceLastPeak >= MIN_PEDAL_INTERVAL_MS
  ) {
    state.isArmed = false;
    state.lastPeakAtMs = nowMs;
    return true;
  }

  return false;
}

/**
 * Converte texto decimal opcional (aceitando ponto ou vírgula como separador único).
 * Rejeita múltiplos separadores (ex.: "8.5.2") em vez de truncar silenciosamente.
 */
export function parseOptionalDecimal(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  const normalized = trimmed.replace(/,/g, '.');
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

export interface RunIdGuard {
  next: () => number;
  cancel: () => void;
  isCurrent: (runId: number) => boolean;
}

/**
 * Controla tokens de geração para descartar attachments assíncronos obsoletos
 * quando o usuário pausa, finaliza ou reseta durante um diálogo de permissão.
 */
export function createRunIdGuard(): RunIdGuard {
  let currentId = 0;
  return {
    next: () => {
      currentId += 1;
      return currentId;
    },
    cancel: () => {
      currentId += 1;
    },
    isCurrent: (runId: number) => runId === currentId,
  };
}
