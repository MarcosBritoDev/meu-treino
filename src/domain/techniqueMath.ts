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

/**
 * Parse seguro da configuração da técnica com fallback padrão.
 * Nunca quebra com JSON inválido ou vazio.
 */
export function parseTechniqueConfig<T extends TechniqueConfig = TechniqueConfig>(
  type: string | null | undefined,
  rawJson: string | object | null | undefined
): T | null {
  if (!isMicroPauseTechnique(type)) return null;

  const preset = TECHNIQUE_PRESETS[type as keyof typeof TECHNIQUE_PRESETS];
  if (!preset) return null;

  if (!rawJson) return { ...preset } as unknown as T;

  if (typeof rawJson === 'object' && rawJson !== null) {
    return { ...preset, ...rawJson } as unknown as T;
  }

  if (typeof rawJson !== 'string' || !rawJson.trim()) {
    return { ...preset } as unknown as T;
  }

  try {
    const parsed = JSON.parse(rawJson);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { ...preset, ...parsed } as unknown as T;
    }
    return { ...preset } as unknown as T;
  } catch {
    return { ...preset } as unknown as T;
  }
}

/**
 * Parse seguro do array de sub_reps (reps de cada micro-bloco).
 * Nunca quebra com JSON inválido. Retorna array de inteiros >= 0.
 */
export function parseSubReps(
  rawJson: string | number[] | null | undefined
): number[] {
  if (!rawJson) return [];
  if (Array.isArray(rawJson)) {
    return rawJson
      .map((n) => Math.max(0, Math.floor(Number(n) || 0)))
      .filter((n) => !Number.isNaN(n));
  }
  if (typeof rawJson !== 'string' || !rawJson.trim()) return [];
  try {
    const parsed = JSON.parse(rawJson);
    if (Array.isArray(parsed)) {
      return parsed
        .map((n) => Math.max(0, Math.floor(Number(n) || 0)))
        .filter((n) => !Number.isNaN(n));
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

  const cfg = parseTechniqueConfig<any>(type, rawConfig);
  if (!cfg) return 0;

  if (type === 'cluster' || type === 'muscle_round') {
    const blocks = Number(cfg.blocks) || (type === 'muscle_round' ? 6 : 4);
    const intraRestS =
      Number(cfg.intra_rest_s) || (type === 'muscle_round' ? 10 : 15);
    return Math.max(0, (blocks - 1) * intraRestS);
  }

  if (type === 'rest_pause') {
    const pauses = Number(cfg.pauses) || 2;
    const intraRestS = Number(cfg.intra_rest_s) || 15;
    return Math.max(0, pauses * intraRestS);
  }

  if (type === 'myo_reps') {
    const maxMini = Number(cfg.max_mini_sets) || 5;
    const intraRestS = Number(cfg.intra_rest_s) || 15;
    return Math.max(0, maxMini * intraRestS);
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
    const cfg = parseTechniqueConfig<ClusterConfig>('cluster', rawConfig) || DEFAULT_CLUSTER_CONFIG;
    const blocks = cfg.blocks || 4;
    const blockReps = cfg.block_reps || 2;
    return Array(blocks).fill(blockReps);
  }

  if (type === 'muscle_round') {
    const cfg = parseTechniqueConfig<MuscleRoundConfig>('muscle_round', rawConfig) || DEFAULT_MUSCLE_ROUND_CONFIG;
    const blocks = cfg.blocks || 6;
    const blockReps = cfg.block_reps || 4;
    return Array(blocks).fill(blockReps);
  }

  if (type === 'myo_reps') {
    const cfg = parseTechniqueConfig<MyoRepsConfig>('myo_reps', rawConfig) || DEFAULT_MYO_REPS_CONFIG;
    const activation =
      baseReps && baseReps > 0
        ? baseReps
        : (cfg.activation_min === DEFAULT_MYO_REPS_CONFIG.activation_min &&
           cfg.activation_max === DEFAULT_MYO_REPS_CONFIG.activation_max)
        ? 15
        : Math.round((cfg.activation_min + cfg.activation_max) / 2) || 15;
    const miniReps = cfg.mini_target_reps || 4;
    const miniSets = cfg.max_mini_sets || 5;
    return [activation, ...Array(miniSets).fill(miniReps)];
  }

  if (type === 'rest_pause') {
    const cfg = parseTechniqueConfig<RestPauseConfig>('rest_pause', rawConfig) || DEFAULT_REST_PAUSE_CONFIG;
    const base = baseReps && baseReps > 0 ? baseReps : 8;
    const pauses = cfg.pauses || 2;
    return [base, ...Array(pauses).fill(3)];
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
