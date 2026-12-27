export type MicroPauseSetType = 'cluster' | 'muscle_round' | 'myo_reps' | 'rest_pause';

export interface ClusterConfig {
  blocks: number;
  block_reps: number;
  intra_rest_s: number;
}

export interface MuscleRoundConfig {
  blocks: number;
  block_reps: number;
  intra_rest_s: number;
}

export interface MyoRepsConfig {
  activation_min: number;
  activation_max: number;
  mini_target_reps: number;
  max_mini_sets: number;
  intra_rest_s: number;
}

export interface RestPauseConfig {
  pauses: number;
  intra_rest_s: number;
}

export type TechniqueConfig =
  | ClusterConfig
  | MuscleRoundConfig
  | MyoRepsConfig
  | RestPauseConfig;

export type TechniqueConfigMap = {
  cluster: ClusterConfig;
  muscle_round: MuscleRoundConfig;
  myo_reps: MyoRepsConfig;
  rest_pause: RestPauseConfig;
};

export const DEFAULT_CLUSTER_CONFIG: ClusterConfig = {
  blocks: 4,
  block_reps: 2,
  intra_rest_s: 15,
};

export const DEFAULT_MUSCLE_ROUND_CONFIG: MuscleRoundConfig = {
  blocks: 6,
  block_reps: 4,
  intra_rest_s: 10,
};

export const DEFAULT_MYO_REPS_CONFIG: MyoRepsConfig = {
  activation_min: 12,
  activation_max: 20,
  mini_target_reps: 4,
  max_mini_sets: 5,
  intra_rest_s: 15,
};

export const DEFAULT_REST_PAUSE_CONFIG: RestPauseConfig = {
  pauses: 2,
  intra_rest_s: 15,
};

export const TECHNIQUE_PRESETS = {
  cluster: DEFAULT_CLUSTER_CONFIG,
  muscle_round: DEFAULT_MUSCLE_ROUND_CONFIG,
  myo_reps: DEFAULT_MYO_REPS_CONFIG,
  rest_pause: DEFAULT_REST_PAUSE_CONFIG,
} as const;

/**
 * Retorna true para as 4 técnicas intra-série com micro-pausas.
 */
export function isMicroPauseTechnique(
  type: string | null | undefined
): type is MicroPauseSetType {
  return (
    type === 'cluster' ||
    type === 'muscle_round' ||
    type === 'myo_reps' ||
    type === 'rest_pause'
  );
}

function toFiniteNonNegative(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function toPositiveInt(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : fallback;
}

function sanitizeParsedConfig(
  type: MicroPauseSetType,
  raw: Record<string, unknown>
): TechniqueConfig {
  if (type === 'cluster') {
    const d = DEFAULT_CLUSTER_CONFIG;
    return {
      blocks: toPositiveInt(raw.blocks, d.blocks),
      block_reps: toPositiveInt(raw.block_reps, d.block_reps),
      intra_rest_s: toFiniteNonNegative(raw.intra_rest_s, d.intra_rest_s),
    };
  }
  if (type === 'muscle_round') {
    const d = DEFAULT_MUSCLE_ROUND_CONFIG;
    return {
      blocks: toPositiveInt(raw.blocks, d.blocks),
      block_reps: toPositiveInt(raw.block_reps, d.block_reps),
      intra_rest_s: toFiniteNonNegative(raw.intra_rest_s, d.intra_rest_s),
    };
  }
  if (type === 'myo_reps') {
    const d = DEFAULT_MYO_REPS_CONFIG;
    return {
      activation_min: toPositiveInt(raw.activation_min, d.activation_min),
      activation_max: toPositiveInt(raw.activation_max, d.activation_max),
      mini_target_reps: toPositiveInt(raw.mini_target_reps, d.mini_target_reps),
      max_mini_sets: toFiniteNonNegative(raw.max_mini_sets, d.max_mini_sets),
      intra_rest_s: toFiniteNonNegative(raw.intra_rest_s, d.intra_rest_s),
    };
  }
  const d = DEFAULT_REST_PAUSE_CONFIG;
  return {
    pauses: toFiniteNonNegative(raw.pauses, d.pauses),
    intra_rest_s: toFiniteNonNegative(raw.intra_rest_s, d.intra_rest_s),
  };
}

/**
 * Parse seguro da configuração da técnica com fallback padrão e validação numérica.
 * Nunca quebra com JSON inválido ou vazio.
 */
export function parseTechniqueConfig<T extends TechniqueConfig = TechniqueConfig>(
  type: string | null | undefined,
  rawJson: string | object | null | undefined
): T | null {
  if (!isMicroPauseTechnique(type)) return null;

  const preset = TECHNIQUE_PRESETS[type];

  if (!rawJson) return { ...preset } as T;

  if (typeof rawJson === 'object' && rawJson !== null && !Array.isArray(rawJson)) {
    return sanitizeParsedConfig(type, rawJson as Record<string, unknown>) as T;
  }

  if (typeof rawJson !== 'string' || !rawJson.trim()) {
    return { ...preset } as T;
  }

  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return sanitizeParsedConfig(type, parsed as Record<string, unknown>) as T;
    }
    return { ...preset } as T;
  } catch {
    return { ...preset } as T;
  }
}

function normalizeSubRepsArray(values: unknown[]): number[] {
  const result: number[] = [];
  for (const item of values) {
    if (item === null || item === undefined || typeof item === 'boolean') continue;
    const n = Number(item);
    if (Number.isFinite(n) && n >= 0) {
      result.push(Math.floor(n));
    }
  }
  return result;
}

/**
 * Parse seguro do array de sub_reps (reps de cada micro-bloco).
 * Nunca quebra com JSON inválido. Descarta entradas não numéricas e retorna inteiros >= 0.
 */
export function parseSubReps(
  rawJson: string | number[] | null | undefined
): number[] {
  if (!rawJson) return [];
  if (Array.isArray(rawJson)) {
    return normalizeSubRepsArray(rawJson);
  }
  if (typeof rawJson !== 'string' || !rawJson.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (Array.isArray(parsed)) {
      return normalizeSubRepsArray(parsed);
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Retorna a soma inteira segura (>= 0) de subReps.
 */
export function sumSubReps(
  subReps: number[] | string | null | undefined
): number {
  const reps = Array.isArray(subReps) ? subReps : parseSubReps(subReps);
  const sum = reps.reduce((acc, curr) => acc + (Number(curr) || 0), 0);
  return Math.max(0, Math.round(sum));
}

/**
 * Verifica condição de parada do Myo-Reps:
 * Retorna true quando houver pelo menos 1 mini-série após a ativação (subReps.length >= 2)
 * e a última mini-série for menor que config.mini_target_reps (ou atingir max_mini_sets).
 */
export function shouldStopMyoReps(
  config: MyoRepsConfig | null | undefined,
  subReps: number[] | string | null | undefined
): boolean {
  const cfg = config ?? DEFAULT_MYO_REPS_CONFIG;
  const reps = Array.isArray(subReps) ? subReps : parseSubReps(subReps);

  if (reps.length < 2) {
    return false;
  }

  const miniSetsCount = reps.length - 1;
  if (miniSetsCount >= cfg.max_mini_sets) {
    return true;
  }

  const lastMiniReps = reps[reps.length - 1];
  if (lastMiniReps < cfg.mini_target_reps) {
    return true;
  }

  return false;
}

/**
 * Calcula o tempo total de micro-pausas intra-série em segundos:
 * - cluster/muscle_round: (blocks - 1) * intra_rest_s
 * - rest_pause: pauses * intra_rest_s
 * - myo_reps: max_mini_sets * intra_rest_s
 */
export function calcMicroPauseIntraRest(
  type: string | null | undefined,
  rawConfig: string | object | null | undefined
): number {
  if (!isMicroPauseTechnique(type)) return 0;

  if (type === 'cluster' || type === 'muscle_round') {
    const cfg = parseTechniqueConfig<ClusterConfig | MuscleRoundConfig>(type, rawConfig);
    if (!cfg) return 0;
    return Math.max(0, (cfg.blocks - 1) * cfg.intra_rest_s);
  }

  if (type === 'rest_pause') {
    const cfg = parseTechniqueConfig<RestPauseConfig>(type, rawConfig);
    if (!cfg) return 0;
    return Math.max(0, cfg.pauses * cfg.intra_rest_s);
  }

  if (type === 'myo_reps') {
    const cfg = parseTechniqueConfig<MyoRepsConfig>(type, rawConfig);
    if (!cfg) return 0;
    return Math.max(0, cfg.max_mini_sets * cfg.intra_rest_s);
  }

  return 0;
}

/**
 * Retorna as repetições-alvo padrão da técnica para preenchimento de micro-blocos (ex.: CheckCheck).
 */
export function getDefaultSubReps(
  type: string | null | undefined,
  rawConfig?: string | object | null | undefined,
  baseReps?: number | null
): number[] {
  if (!isMicroPauseTechnique(type)) return [];

  if (type === 'cluster') {
    const cfg = parseTechniqueConfig<ClusterConfig>('cluster', rawConfig) ?? DEFAULT_CLUSTER_CONFIG;
    return Array(cfg.blocks).fill(cfg.block_reps);
  }

  if (type === 'muscle_round') {
    const cfg =
      parseTechniqueConfig<MuscleRoundConfig>('muscle_round', rawConfig) ??
      DEFAULT_MUSCLE_ROUND_CONFIG;
    return Array(cfg.blocks).fill(cfg.block_reps);
  }

  if (type === 'myo_reps') {
    const cfg = parseTechniqueConfig<MyoRepsConfig>('myo_reps', rawConfig) ?? DEFAULT_MYO_REPS_CONFIG;
    const activation =
      baseReps && baseReps > 0
        ? baseReps
        : cfg.activation_min === DEFAULT_MYO_REPS_CONFIG.activation_min &&
            cfg.activation_max === DEFAULT_MYO_REPS_CONFIG.activation_max
          ? 15
          : Math.round((cfg.activation_min + cfg.activation_max) / 2) || 15;
    return [activation, ...Array(cfg.max_mini_sets).fill(cfg.mini_target_reps)];
  }

  if (type === 'rest_pause') {
    const cfg =
      parseTechniqueConfig<RestPauseConfig>('rest_pause', rawConfig) ??
      DEFAULT_REST_PAUSE_CONFIG;
    const base = baseReps && baseReps > 0 ? baseReps : 8;
    return [base, ...Array(cfg.pauses).fill(3)];
  }

  return [];
}

/**
 * Formata resumo curto de subReps para a linha compacta da tabela:
 * - Todos iguais (2+ blocos): `${qtd}×${reps}` (ex.: [4,4,4,4,4,4] -> "6×4")
 * - Sequência curta (<= 18 chars e <= 5 blocos): `15+4+4+4`
 * - Sequência longa: `${qtd} blocos · ${primeiro} → ${último}` (ex.: "10 blocos · 8 → 3")
 */
export function formatSubRepsCompact(subReps: number[]): string {
  if (!Array.isArray(subReps) || subReps.length === 0) return '';
  if (subReps.length >= 2 && subReps.every((r) => r === subReps[0])) {
    return `${subReps.length}×${subReps[0]}`;
  }
  const full = subReps.join('+');
  if (full.length <= 18 && subReps.length <= 5) {
    return full;
  }
  return `${subReps.length} blocos · ${subReps[0]} → ${subReps[subReps.length - 1]}`;
}
