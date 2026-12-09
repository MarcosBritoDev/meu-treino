import { PlannedSet, SetType, RepsMode, EffortMode, SupersetType, SkipRestResult } from './types';
export type { PlannedSet, SetType, RepsMode, EffortMode, SupersetType, SkipRestResult } from './types';
import {
  isMicroPauseTechnique,
  parseTechniqueConfig,
  parseSubReps,
  sumSubReps,
  shouldStopMyoReps,
  calcMicroPauseIntraRest,
  DEFAULT_CLUSTER_CONFIG,
  DEFAULT_MUSCLE_ROUND_CONFIG,
  DEFAULT_MYO_REPS_CONFIG,
  DEFAULT_REST_PAUSE_CONFIG,
  TECHNIQUE_PRESETS,
  MicroPauseSetType,
  ClusterConfig,
  MuscleRoundConfig,
  MyoRepsConfig,
  RestPauseConfig,
  TechniqueConfig,
  TechniqueConfigMap,
} from './techniqueMath';
export * from './techniqueMath';

export type Unit = 'kg' | 'lb';

export const KG_TO_LB = 2.20462262185;
export const round2 = (n: number) => Math.round(n * 100) / 100;
export const round1 = (n: number) => Math.round(n * 10) / 10;

// ============================================================================
// 1. CONSTANTES E OPÇÕES
// ============================================================================

export const RPE_OPTIONS = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10] as const;

export const RIR_OPTIONS = [0, 1, 2, 3, 4, 5] as const;

export const DROP_PERCENT_PRESETS = [10, 15, 20, 25, 30, 40] as const;

export const REPS_MODE_OPTIONS = [
  'reps',
  'reps_range',
  'reps_max',
  'amrap',
  'time',
  'time_range',
] as const;

export const EFFORT_MODE_OPTIONS = [
  'none',
  'rpe',
  'rpe_range',
  'rir',
  'percent_1rm',
  'percent_1rm_exercise',
  'last_week_plus',
  'last_session_plus',
] as const;

// ============================================================================
// 2. CONVERSÃO E FORMATAÇÃO DE PESOS
// ============================================================================

/** O banco guarda SEMPRE kg. Converta só na exibição e na digitação. */
export const kgToDisplay = (kg: number, unit: Unit): number =>
  unit === 'kg' ? kg : kg * KG_TO_LB;

export const displayToKg = (value: number, unit: Unit): number =>
  round2(unit === 'kg' ? value : value / KG_TO_LB);

/** "62,5" (pt-BR) para inputs editáveis. kg com até 2 casas; lb com até 1. */
export function formatWeight(kg: number | null | undefined, unit: Unit): string {
  if (kg === null || kg === undefined || !Number.isFinite(kg)) return '—';
  const v = unit === 'kg' ? round2(kg) : round1(kgToDisplay(kg, unit));
  return String(v).replace('.', ',');
}

/** Formata números somente leitura com separador de milhar pt-BR (ex: 1.284 ou 1.003,1). */
export function formatNumberBR(
  val: number | null | undefined,
  maxDecimals = 2
): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return new Intl.NumberFormat('pt-BR', {
    maximumFractionDigits: maxDecimals,
  }).format(val);
}

/** Formata peso somente leitura com separador de milhar pt-BR. */
export function formatWeightDisplay(kg: number | null | undefined, unit: Unit): string {
  if (kg === null || kg === undefined || !Number.isFinite(kg)) return '—';
  const v = unit === 'kg' ? round2(kg) : round1(kgToDisplay(kg, unit));
  return formatNumberBR(v, unit === 'kg' ? 2 : 1);
}

/** Formata número com vírgula decimal pt-BR (ex: 7,5 ou 8). */
export function formatDecimalBR(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const rounded = Math.round(val * 10) / 10;
  return String(rounded).replace('.', ',');
}

/** Aceita "62,5" ou "62.5". Retorna null se inválido ou negativo. */
export function parseNumber(text: string): number | null {
  const n = Number(text.trim().replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

// ============================================================================
// 3. FORMATAÇÃO DE SÉRIES PLANEJADAS
// ============================================================================

interface SetTargetLike {
  type?: SetType | string;
  repsMode?: RepsMode | string;
  reps_mode?: RepsMode | string;
  minReps?: number | null;
  min_reps?: number | null;
  maxReps?: number | null;
  max_reps?: number | null;
  technique_config?: string | TechniqueConfig | null;
  techniqueConfig?: string | TechniqueConfig | null;
}

/**
 * Formata a meta de repetições/tempo de forma descritiva.
 * Ex: "até a falha", "10 reps", "8–10 reps", "Reps Max", "AMRAP", "45s", "30–45s".
 */
export function formatRepsTarget(set: SetTargetLike): string {
  const type = set.type || 'normal';
  if (type === 'failure' || type === 'drop') {
    return 'até a falha';
  }

  if (isMicroPauseTechnique(type)) {
    const rawCfg = (set as any).technique_config ?? (set as any).techniqueConfig;
    if (type === 'cluster') {
      const cfg = parseTechniqueConfig<ClusterConfig>('cluster', rawCfg);
      return `${cfg?.blocks ?? 4} × ${cfg?.block_reps ?? 2} reps`;
    }
    if (type === 'muscle_round') {
      const cfg = parseTechniqueConfig<MuscleRoundConfig>('muscle_round', rawCfg);
      return `${cfg?.blocks ?? 6} × ${cfg?.block_reps ?? 4} reps`;
    }
    if (type === 'myo_reps') {
      const cfg = parseTechniqueConfig<MyoRepsConfig>('myo_reps', rawCfg);
      return `${cfg?.activation_min ?? 12}–${cfg?.activation_max ?? 20} + mín. ${cfg?.mini_target_reps ?? 4}`;
    }
    if (type === 'rest_pause') {
      const cfg = parseTechniqueConfig<RestPauseConfig>('rest_pause', rawCfg);
      return `Falha + ${cfg?.pauses ?? 2}× RP`;
    }
  }

  const mode = (set.repsMode || set.reps_mode || 'reps_range') as RepsMode;
  const min = set.minReps ?? set.min_reps ?? null;
  const max = set.maxReps ?? set.max_reps ?? null;

  const repWord = (n: number) => (n === 1 ? 'rep' : 'reps');

  if (mode === 'reps') {
    return min !== null ? `${min} ${repWord(min)}` : '—';
  }
  if (mode === 'reps_range') {
    if (min !== null && max !== null) {
      return min === max ? `${min} ${repWord(min)}` : `${min}–${max} reps`;
    }
    return min !== null ? `${min} ${repWord(min)}` : '—';
  }
  if (mode === 'reps_max') {
    const val = max ?? min;
    return val !== null ? `Até ${val} ${repWord(val)}` : 'Reps Max';
  }
  if (mode === 'amrap') {
    return 'AMRAP';
  }
  if (mode === 'time') {
    return min !== null ? `${min}s` : '—';
  }
  if (mode === 'time_range') {
    if (min !== null && max !== null) {
      return min === max ? `${min}s` : `${min}–${max}s`;
    }
    return min !== null ? `${min}s` : '—';
  }

  return '—';
}

/**
 * Formatação curta para a coluna Reps na Prévia.
 * Ex: "Falha", "8–10", "10", "Max", "AMRAP", "45s", "30–45s" ou "—".
 */
export function formatRepsShort(set: SetTargetLike): string {
  const type = set.type || 'normal';
  if (type === 'failure' || type === 'drop') {
    return 'Falha';
  }

  if (isMicroPauseTechnique(type)) {
    const rawCfg = (set as any).technique_config ?? (set as any).techniqueConfig;
    if (type === 'cluster') {
      const cfg = parseTechniqueConfig<ClusterConfig>('cluster', rawCfg);
      return `${cfg?.blocks ?? 4}×${cfg?.block_reps ?? 2}`;
    }
    if (type === 'muscle_round') {
      const cfg = parseTechniqueConfig<MuscleRoundConfig>('muscle_round', rawCfg);
      return `${cfg?.blocks ?? 6}×${cfg?.block_reps ?? 4}`;
    }
    if (type === 'myo_reps') {
      const cfg = parseTechniqueConfig<MyoRepsConfig>('myo_reps', rawCfg);
      return `${cfg?.activation_min ?? 12}–${cfg?.activation_max ?? 20}+${cfg?.mini_target_reps ?? 4}`;
    }
    if (type === 'rest_pause') {
      const cfg = parseTechniqueConfig<RestPauseConfig>('rest_pause', rawCfg);
      return `RP (${cfg?.pauses ?? 2}×)`;
    }
  }

  const mode = (set.repsMode || set.reps_mode || 'reps_range') as RepsMode;
  const min = set.minReps ?? set.min_reps ?? null;
  const max = set.maxReps ?? set.max_reps ?? null;

  if (mode === 'reps') {
    return min !== null ? String(min) : '—';
  }
  if (mode === 'reps_range') {
    if (min !== null && max !== null) {
      return min === max ? String(min) : `${min}–${max}`;
    }
    return min !== null ? String(min) : '—';
  }
  if (mode === 'reps_max') {
    const val = max ?? min;
    return val !== null ? `Máx ${val}` : 'Max';
  }
  if (mode === 'amrap') {
    return 'AMRAP';
  }
  if (mode === 'time') {
    return min !== null ? `${min}s` : '—';
  }
  if (mode === 'time_range') {
    if (min !== null && max !== null) {
      return min === max ? `${min}s` : `${min}–${max}s`;
    }
    return min !== null ? `${min}s` : '—';
  }

  return '—';
}

interface SetEffortLike {
  type?: SetType | string;
  effortMode?: EffortMode | string;
  effort_mode?: EffortMode | string;
  effortValue?: number | null;
  effort_value?: number | null;
  effortValueMax?: number | null;
  effort_value_max?: number | null;
  effortRefExerciseId?: string | null;
  effort_ref_exercise_id?: string | null;
  drop_percent?: number | null;
  dropPercent?: number | null;
  technique_config?: string | TechniqueConfig | null;
  techniqueConfig?: string | TechniqueConfig | null;
}

/**
 * Formata a meta de esforço ou referência pré-definida.
 * Para séries drop com drop_percent configurado, exibe a redução (-{drop_percent}% da anterior).
 * Retorna string vazia para tipos que não são "normal" ou quando esforço for "none".
 */
export function formatEffort(
  set: SetEffortLike,
  unit: Unit = 'kg',
  refExerciseName?: string
): string {
  const type = set.type || 'normal';

  if (type === 'drop') {
    const rawDrop = set.drop_percent ?? set.dropPercent;
    if (rawDrop !== null && rawDrop !== undefined && Number.isFinite(Number(rawDrop))) {
      const dropPercent = Math.min(90, Math.max(1, Number(rawDrop)));
      const formattedPercent = Number.isInteger(dropPercent)
        ? String(dropPercent)
        : String(round2(dropPercent)).replace('.', ',');
      return `-${formattedPercent}% da anterior`;
    }
    return '';
  }

  if (isMicroPauseTechnique(type)) {
    const rawCfg = (set as any).technique_config ?? (set as any).techniqueConfig;
    if (type === 'cluster') {
      const cfg = parseTechniqueConfig<ClusterConfig>('cluster', rawCfg);
      return `Cluster · ${cfg?.intra_rest_s ?? 15}s`;
    }
    if (type === 'muscle_round') {
      const cfg = parseTechniqueConfig<MuscleRoundConfig>('muscle_round', rawCfg);
      return `Muscle-Round · ${cfg?.intra_rest_s ?? 10}s`;
    }
    if (type === 'myo_reps') {
      const cfg = parseTechniqueConfig<MyoRepsConfig>('myo_reps', rawCfg);
      return `Myo-Reps · ${cfg?.intra_rest_s ?? 15}s`;
    }
    if (type === 'rest_pause') {
      const cfg = parseTechniqueConfig<RestPauseConfig>('rest_pause', rawCfg);
      return `Rest-Pause · ${cfg?.intra_rest_s ?? 15}s`;
    }
  }

  if (type !== 'normal' && type !== 'warmup') return '';

  const mode = (set.effortMode || set.effort_mode || 'none') as EffortMode;
  if (type === 'warmup' && mode !== 'percent_1rm') return '';
  const val = set.effortValue ?? set.effort_value ?? null;
  const valMax = set.effortValueMax ?? set.effort_value_max ?? null;

  if (mode === 'none' || val === null || val === undefined) {
    return '';
  }

  if (mode === 'rpe') {
    return `RPE ${formatDecimalBR(val)}`;
  }
  if (mode === 'rpe_range') {
    if (valMax !== null && valMax !== undefined) {
      return `${formatDecimalBR(val)}–${formatDecimalBR(valMax)} RPE`;
    }
    return `RPE ${formatDecimalBR(val)}`;
  }
  if (mode === 'rir') {
    return `${formatDecimalBR(val)} RIR`;
  }
  if (mode === 'percent_1rm') {
    return type === 'warmup'
      ? `${formatDecimalBR(val)}%`
      : `${formatDecimalBR(val)}% de 1RM`;
  }
  if (mode === 'percent_1rm_exercise') {
    return refExerciseName
      ? `${formatDecimalBR(val)}% 1RM ${refExerciseName}`
      : `${formatDecimalBR(val)}% de 1RM`;
  }
  if (mode === 'last_week_plus') {
    return `Sem. pass. +${formatWeight(val, unit)} ${unit}`;
  }
  if (mode === 'last_session_plus') {
    return `Sessão +${formatWeight(val, unit)} ${unit}`;
  }

  return '';
}

/**
 * Formata o alvo/esforço da série. Para drop sets, exibe -{drop_percent}% da anterior
 * (padrão 20% caso drop_percent não seja especificado).
 */
export function formatTarget(
  set: SetEffortLike,
  unit: Unit = 'kg',
  refExerciseName?: string
): string {
  const type = set.type || 'normal';
  if (type === 'drop') {
    const rawDrop = set.drop_percent ?? set.dropPercent ?? 20;
    const numDrop = Number(rawDrop);
    const dropPercent = Number.isFinite(numDrop) ? Math.min(90, Math.max(1, numDrop)) : 20;
    const formattedPercent = Number.isInteger(dropPercent)
      ? String(dropPercent)
      : String(round2(dropPercent)).replace('.', ',');
    return `-${formattedPercent}% da anterior`;
  }
  return formatEffort(set, unit, refExerciseName);
}

// ============================================================================
// 4. CÁLCULOS E REGRAS DE DOMÍNIO
// ============================================================================

/**
 * Sugere carga para Drop (-20% da última série não-aquecimento com peso definido).
 * Arredonda para o incremento configurado (ex: 2.5 kg).
 */
export function suggestDropWeightKg(
  sessionSets: Array<{
    type?: SetType | string;
    isWarmup?: boolean;
    weight?: number | null;
    actual_weight_kg?: number | null;
  }>,
  incrementKg = 2.5
): number | null {
  for (let i = sessionSets.length - 1; i >= 0; i--) {
    const s = sessionSets[i];
    const isWarmup = s.type === 'warmup' || s.isWarmup === true;
    const w = s.weight ?? s.actual_weight_kg;
    if (!isWarmup && w !== null && w !== undefined && w > 0) {
      const reduced = w * 0.8;
      const rounded = Math.max(incrementKg, Math.round(reduced / incrementKg) * incrementKg);
      return Math.round(rounded * 100) / 100;
    }
  }
  return null;
}

/**
 * Calcula a carga sugerida com base na % de 1RM estimada do exercício.
 * Arredonda para o incremento configurado (ex: 2.5 kg).
 */
export function suggest1RmWeightKg(
  oneRmKg: number | null | undefined,
  percent: number | null | undefined,
  incrementKg = 2.5
): number | null {
  if (oneRmKg === null || oneRmKg === undefined || percent === null || percent === undefined) {
    return null;
  }
  if (oneRmKg <= 0 || percent <= 0) {
    return null;
  }
  const raw = (oneRmKg * percent) / 100;
  const rounded = Math.max(incrementKg, Math.round(raw / incrementKg) * incrementKg);
  return Math.round(rounded * 100) / 100;
}

/**
 * Calcula a carga sugerida para uma série Drop a partir de um peso base.
 * - Se baseKg == null ou baseKg <= 0, retorna null.
 * - Limita dropPercent entre 1 e 90 (padrão 20%).
 * - Calcula baseKg * (1 - dropPercent / 100) e arredonda para o múltiplo mais próximo de incrementKg (mínimo incrementKg).
 */
export function calcDropFromWeightKg(
  baseKg: number | null | undefined,
  dropPercent = 20,
  incrementKg = 2.5
): number | null {
  if (baseKg === null || baseKg === undefined || Number.isNaN(baseKg) || baseKg <= 0) {
    return null;
  }
  const inc = Number.isFinite(incrementKg) && incrementKg > 0 ? incrementKg : 2.5;
  const rawPercent = Number.isFinite(dropPercent) ? dropPercent : 20;
  const clampedPercent = Math.min(90, Math.max(1, rawPercent));

  const reduced = baseKg * (1 - clampedPercent / 100);
  const rounded = Math.max(inc, Math.round(reduced / inc) * inc);
  return round2(rounded);
}

/**
 * Recalcula em cascata o peso das séries drop consecutivas após changedIndex.
 * - Percorre os itens consecutivos após changedIndex enquanto sets[i].type === 'drop'.
 * - Se o item tiver manual_weight === true (ou manualWeight === true), para a cascata.
 * - Caso contrário, recalcula o peso desse drop a partir do peso da série imediatamente acima usando calcDropFromWeightKg.
 */
export function recalculateDropCascade<T extends Record<string, any>>(
  sets: T[],
  changedIndex: number,
  incrementKg = 2.5
): T[] {
  if (!sets || changedIndex < 0 || changedIndex >= sets.length) {
    return sets ? sets.map((s) => ({ ...s })) : [];
  }

  const result = sets.map((s) => ({ ...s }));

  for (let i = changedIndex + 1; i < result.length; i++) {
    const current = result[i];
    const currentType = current.type || (current.isWarmup ? 'warmup' : 'normal');
    if (currentType !== 'drop') {
      break;
    }

    const isManual = current.manual_weight === true || current.manualWeight === true;
    if (isManual) {
      break;
    }

    const prev = result[i - 1];
    const prevWeight = prev.weight ?? prev.actual_weight_kg ?? prev.weightKg ?? null;
    const dropPercent = current.drop_percent ?? current.dropPercent ?? 20;

    const newWeight = calcDropFromWeightKg(prevWeight, dropPercent, incrementKg);

    (current as any).weight = newWeight;
    if ('actual_weight_kg' in current) {
      (current as any).actual_weight_kg = newWeight;
    }
    if ('weightKg' in current) {
      (current as any).weightKg = newWeight;
    }
  }

  return result;
}

/**
 * Calcula a carga de aquecimento com base na primeira série de trabalho e no percentual.
 */
export function calcWarmupLoad(
  workWeightKg: number | null | undefined,
  warmupPercent: number | null | undefined,
  incrementKg = 2.5
): number | null {
  if (
    workWeightKg === null ||
    workWeightKg === undefined ||
    !Number.isFinite(workWeightKg) ||
    workWeightKg <= 0
  ) {
    return null;
  }
  if (
    warmupPercent === null ||
    warmupPercent === undefined ||
    !Number.isFinite(warmupPercent) ||
    warmupPercent <= 0
  ) {
    return null;
  }
  const inc = Number.isFinite(incrementKg) && incrementKg > 0 ? incrementKg : 2.5;
  const raw = (workWeightKg * warmupPercent) / 100;
  const rounded = Math.max(inc, Math.round(raw / inc) * inc);
  return round2(rounded);
}

/**
 * Recalcula séries de aquecimento com percentual que ainda não foram concluídas
 * nem editadas manualmente, com base na primeira série de trabalho.
 */
export function recalculateWarmupLoads<T extends Record<string, any>>(
  sets: T[],
  incrementKg = 2.5
): T[] {
  if (!sets || sets.length === 0) return [];

  const firstWorkSet = sets.find((s) => {
    const t = s.type || (s.isWarmup ? 'warmup' : 'normal');
    return t !== 'warmup' && t !== 'drop' && !isMicroPauseTechnique(t);
  });
  const firstWorkWeight =
    firstWorkSet?.weight ?? firstWorkSet?.actual_weight_kg ?? firstWorkSet?.weightKg ?? null;

  if (firstWorkWeight === null || !Number.isFinite(firstWorkWeight) || firstWorkWeight <= 0) {
    return sets.map((s) => ({ ...s }));
  }

  return sets.map((s) => {
    const current = { ...s };
    const t = current.type || (current.isWarmup ? 'warmup' : 'normal');
    if (t !== 'warmup') {
      return current;
    }

    const isCompleted =
      (current.completedAt !== null &&
        current.completedAt !== undefined &&
        current.completedAt !== false) ||
      (current.completed_at !== null && current.completed_at !== undefined) ||
      current.completed === true;
    if (isCompleted) {
      return current;
    }

    const isManual = current.manual_weight === true || current.manualWeight === true;
    if (isManual) {
      return current;
    }

    const effortMode = current.effortMode ?? current.effort_mode;
    const rawPercent =
      current.warmup_percent ??
      current.warmupPercent ??
      (effortMode === 'percent_1rm' ? (current.effortValue ?? current.effort_value) : null);

    const newWeight = calcWarmupLoad(firstWorkWeight, rawPercent, incrementKg);
    if (newWeight === null) {
      return current;
    }

    (current as any).weight = newWeight;
    if ('actual_weight_kg' in current) {
      (current as any).actual_weight_kg = newWeight;
    }
    if ('weightKg' in current) {
      (current as any).weightKg = newWeight;
    }
    return current;
  });
}

/**
 * Retorna true apenas se existir pelo menos uma série com type !== 'warmup' na lista.
 */
export function canAddDropAtEnd(
  sets: Array<{ type?: SetType | string; isWarmup?: boolean }>
): boolean {
  if (!sets || sets.length === 0) return false;
  return sets.some((s) => {
    const type = s.type || (s.isWarmup ? 'warmup' : 'normal');
    return type !== 'warmup';
  });
}

/**
 * Retorna true apenas se index > 0 e existir pelo menos uma série com type !== 'warmup' antes de index.
 */
export function canSetBeDrop(
  sets: Array<{ type?: SetType | string; isWarmup?: boolean }>,
  index: number
): boolean {
  if (!sets || index <= 0 || index >= sets.length) return false;
  for (let i = 0; i < index; i++) {
    const s = sets[i];
    const type = s.type || (s.isWarmup ? 'warmup' : 'normal');
    if (type !== 'warmup') {
      return true;
    }
  }
  return false;
}

/**
 * Retorna o rótulo de exibição da série:
 * 'A' (warmup), 'F' (failure), 'D' (drop) ou contagem sequencial ('1', '2', ...)
 * ignorando tanto warmup quanto drop (nunca pula número por causa de um D).
 */
export function getSetDisplayLabel(
  sets: Array<{ type?: SetType | string; isWarmup?: boolean }>,
  index: number
): string {
  if (!sets || index < 0 || index >= sets.length) return '';
  const set = sets[index];
  const type = (set.type || (set.isWarmup ? 'warmup' : 'normal')) as SetType;

  if (type === 'warmup') return 'A';
  if (type === 'failure') return 'F';
  if (type === 'drop') return 'D';
  if (type === 'cluster') return 'CL';
  if (type === 'muscle_round') return 'MR';
  if (type === 'myo_reps') return 'MYO';
  if (type === 'rest_pause') return 'RP';

  let normalCount = 0;
  for (let i = 0; i <= index; i++) {
    const t = (sets[i].type || (sets[i].isWarmup ? 'warmup' : 'normal')) as SetType;
    if (t !== 'warmup' && t !== 'drop' && !isMicroPauseTechnique(t)) {
      normalCount++;
    }
  }
  return String(normalCount);
}

/**
 * Pré-computa todos os rótulos de exibição em O(N) (evita loop O(N²) no render de listas grandes).
 */
export function computeSetDisplayLabels(
  sets: Array<{ type?: SetType | string; isWarmup?: boolean }>
): string[] {
  if (!sets || sets.length === 0) return [];
  let normalCount = 0;
  return sets.map((set) => {
    const type = (set.type || (set.isWarmup ? 'warmup' : 'normal')) as SetType;
    if (type === 'warmup') return 'A';
    if (type === 'failure') {
      normalCount++;
      return 'F';
    }
    if (type === 'drop') return 'D';
    if (type === 'cluster') return 'CL';
    if (type === 'muscle_round') return 'MR';
    if (type === 'myo_reps') return 'MYO';
    if (type === 'rest_pause') return 'RP';

    normalCount++;
    return String(normalCount);
  });
}

/**
 * Mantém compatibilidade com a função legada setLabels.
 */
export function setLabels(sets: Array<{ isWarmup?: boolean; type?: SetType | string }>): string[] {
  return computeSetDisplayLabels(sets);
}

/**
 * Verifica se uma lista de séries é válida com relação às regras de Drop:
 * Nenhum drop pode violar canSetBeDrop(sets, index).
 */
export function areSetsDropValid(
  sets: Array<{ type?: SetType | string; isWarmup?: boolean }>
): boolean {
  if (!sets || sets.length === 0) return true;
  for (let i = 0; i < sets.length; i++) {
    const s = sets[i];
    const type = s.type || (s.isWarmup ? 'warmup' : 'normal');
    if (type === 'drop') {
      if (!canSetBeDrop(sets, i)) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Verifica se uma ação de reordenação ('up', 'down') ou remoção ('remove') é permitida
 * sem violar as regras de Drop sets subsequentes.
 */
export function canPerformSetAction(
  sets: Array<{ type?: SetType | string; isWarmup?: boolean }>,
  action: 'up' | 'down' | 'remove' | 'duplicate',
  index: number
): boolean {
  if (!sets || index < 0 || index >= sets.length) return false;

  if (action === 'duplicate') {
    const candidate = [...sets];
    candidate.splice(index + 1, 0, { ...sets[index] });
    return areSetsDropValid(candidate);
  }

  if (action === 'up') {
    if (index <= 0) return false;
    const candidate = [...sets];
    const temp = candidate[index];
    candidate[index] = candidate[index - 1];
    candidate[index - 1] = temp;
    return areSetsDropValid(candidate);
  }

  if (action === 'down') {
    if (index >= sets.length - 1) return false;
    const candidate = [...sets];
    const temp = candidate[index];
    candidate[index] = candidate[index + 1];
    candidate[index + 1] = temp;
    return areSetsDropValid(candidate);
  }

  if (action === 'remove') {
    const candidate = sets.filter((_, i) => i !== index);
    return areSetsDropValid(candidate);
  }

  return true;
}

/**
 * Cria uma série planejada padronizada a partir de uma opção do SetTypeSheet.
 */
export function createPlannedSetFromOption(
  optionKey:
    | 'warmup'
    | 'normal'
    | 'rpe'
    | 'rir'
    | 'failure'
    | 'drop'
    | 'cluster'
    | 'muscle_round'
    | 'myo_reps'
    | 'rest_pause',
  defaults: { repMin?: number; repMax?: number } = {},
  baseSet?: Partial<PlannedSet>
): PlannedSet {
  const repMin = defaults.repMin ?? 8;
  const repMax = defaults.repMax ?? 10;
  let set: PlannedSet = {
    id: baseSet?.id || `wes_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    workoutExerciseId: baseSet?.workoutExerciseId || '',
    position: baseSet?.position ?? 0,
    type: 'normal',
    repsMode: 'reps_range',
    minReps: repMin,
    maxReps: repMax,
    effortMode: 'none',
    effortValue: null,
    effortValueMax: null,
    effortRefExerciseId: null,
    restS: null,
    drop_percent: null,
    ...baseSet,
  };

  if (optionKey === 'warmup') {
    set.type = 'warmup';
    set.minReps = 8;
    set.maxReps = 12;
    set.effortMode = 'none';
    set.effortValue = null;
    set.drop_percent = null;
  } else if (optionKey === 'rpe') {
    set.type = 'normal';
    set.effortMode = 'rpe';
    set.effortValue = 8;
    set.drop_percent = null;
  } else if (optionKey === 'rir') {
    set.type = 'normal';
    set.effortMode = 'rir';
    set.effortValue = 2;
    set.drop_percent = null;
  } else if (optionKey === 'failure') {
    set.type = 'failure';
    set.repsMode = 'reps_max';
    set.minReps = null;
    set.maxReps = null;
    set.effortMode = 'none';
    set.effortValue = null;
    set.drop_percent = null;
  } else if (optionKey === 'drop') {
    set.type = 'drop';
    set.repsMode = 'reps_max';
    set.minReps = null;
    set.maxReps = null;
    set.effortMode = 'none';
    set.effortValue = null;
    set.drop_percent = 20;
    set.dropPercent = 20;
  } else if (optionKey === 'cluster') {
    set.type = 'cluster';
    set.repsMode = 'reps';
    set.minReps = DEFAULT_CLUSTER_CONFIG.block_reps;
    set.maxReps = DEFAULT_CLUSTER_CONFIG.block_reps;
    set.effortMode = 'none';
    set.effortValue = null;
    set.drop_percent = null;
    set.technique_config = JSON.stringify(DEFAULT_CLUSTER_CONFIG);
    set.techniqueConfig = JSON.stringify(DEFAULT_CLUSTER_CONFIG);
  } else if (optionKey === 'muscle_round') {
    set.type = 'muscle_round';
    set.repsMode = 'reps';
    set.minReps = DEFAULT_MUSCLE_ROUND_CONFIG.block_reps;
    set.maxReps = DEFAULT_MUSCLE_ROUND_CONFIG.block_reps;
    set.effortMode = 'none';
    set.effortValue = null;
    set.drop_percent = null;
    set.technique_config = JSON.stringify(DEFAULT_MUSCLE_ROUND_CONFIG);
    set.techniqueConfig = JSON.stringify(DEFAULT_MUSCLE_ROUND_CONFIG);
  } else if (optionKey === 'myo_reps') {
    set.type = 'myo_reps';
    set.repsMode = 'reps_range';
    set.minReps = DEFAULT_MYO_REPS_CONFIG.activation_min;
    set.maxReps = DEFAULT_MYO_REPS_CONFIG.activation_max;
    set.effortMode = 'none';
    set.effortValue = null;
    set.drop_percent = null;
    set.technique_config = JSON.stringify(DEFAULT_MYO_REPS_CONFIG);
    set.techniqueConfig = JSON.stringify(DEFAULT_MYO_REPS_CONFIG);
  } else if (optionKey === 'rest_pause') {
    set.type = 'rest_pause';
    set.repsMode = 'reps_max';
    set.minReps = null;
    set.maxReps = null;
    set.effortMode = 'none';
    set.effortValue = null;
    set.drop_percent = null;
    set.technique_config = JSON.stringify(DEFAULT_REST_PAUSE_CONFIG);
    set.techniqueConfig = JSON.stringify(DEFAULT_REST_PAUSE_CONFIG);
  }

  return sanitizePlannedSet(set);
}

/**
 * Garante invariantes de uma série planejada:
 * - Se warmup, failure ou drop: força effort_mode = 'none' e limpa valores de esforço.
 * - Se failure ou drop: limpa min_reps e max_reps.
 * - Se normal: limpa valores incompatíveis com o modo selecionado.
 */
export function sanitizePlannedSet<T extends Record<string, any>>(set: T): T {
  const s: any = { ...set };
  const type = (s.type || 'normal') as SetType;

  if (type === 'warmup') {
    const effortMode = s.effortMode ?? (s as any).effort_mode ?? 'none';
    if (effortMode === 'percent_1rm') {
      const rawVal = Number(s.effortValue ?? (s as any).effort_value);
      const clampedVal = Number.isFinite(rawVal) && rawVal > 0 ? Math.min(100, Math.max(10, rawVal)) : 50;
      s.effortMode = 'percent_1rm';
      if ('effort_mode' in s) (s as any).effort_mode = 'percent_1rm';
      s.effortValue = clampedVal;
      if ('effort_value' in s) (s as any).effort_value = clampedVal;
    } else {
      s.effortMode = 'none';
      if ('effort_mode' in s) (s as any).effort_mode = 'none';
      s.effortValue = null;
      if ('effort_value' in s) (s as any).effort_value = null;
    }
    s.effortValueMax = null;
    if ('effort_value_max' in s) (s as any).effort_value_max = null;
    s.effortRefExerciseId = null;
    if ('effort_ref_exercise_id' in s) (s as any).effort_ref_exercise_id = null;
  }

  if (type === 'failure' || type === 'drop' || isMicroPauseTechnique(type)) {
    s.effortMode = 'none';
    if ('effort_mode' in s) (s as any).effort_mode = 'none';
    s.effortValue = null;
    if ('effort_value' in s) (s as any).effort_value = null;
    s.effortValueMax = null;
    if ('effort_value_max' in s) (s as any).effort_value_max = null;
    s.effortRefExerciseId = null;
    if ('effort_ref_exercise_id' in s) (s as any).effort_ref_exercise_id = null;
  }

  if (type === 'failure' || type === 'drop') {
    s.minReps = null;
    if ('min_reps' in s) (s as any).min_reps = null;
    s.maxReps = null;
    if ('max_reps' in s) (s as any).max_reps = null;
  }

  if (type === 'drop') {
    const rawDrop = s.drop_percent ?? s.dropPercent;
    if (rawDrop !== null && rawDrop !== undefined && !Number.isNaN(Number(rawDrop))) {
      const numDrop = Number(rawDrop);
      const clampedDrop = Number.isFinite(numDrop) ? Math.min(90, Math.max(1, numDrop)) : 20;
      s.drop_percent = clampedDrop;
      if ('dropPercent' in s) s.dropPercent = clampedDrop;
    }
  } else {
    if ('drop_percent' in s) s.drop_percent = null;
    if ('dropPercent' in s) s.dropPercent = null;
  }

  if (type === 'normal') {
    const effortMode = s.effortMode ?? (s as any).effort_mode ?? 'none';
    if (effortMode === 'none') {
      s.effortValue = null;
      if ('effort_value' in s) (s as any).effort_value = null;
      s.effortValueMax = null;
      if ('effort_value_max' in s) (s as any).effort_value_max = null;
      s.effortRefExerciseId = null;
      if ('effort_ref_exercise_id' in s) (s as any).effort_ref_exercise_id = null;
    } else if (effortMode !== 'rpe_range') {
      s.effortValueMax = null;
      if ('effort_value_max' in s) (s as any).effort_value_max = null;
    }
    if (effortMode !== 'percent_1rm_exercise') {
      s.effortRefExerciseId = null;
      if ('effort_ref_exercise_id' in s) (s as any).effort_ref_exercise_id = null;
    }

    const repsMode = s.repsMode ?? (s as any).reps_mode ?? 'reps_range';
    if (repsMode === 'amrap') {
      s.minReps = null;
      if ('min_reps' in s) (s as any).min_reps = null;
      s.maxReps = null;
      if ('max_reps' in s) (s as any).max_reps = null;
    } else if (repsMode === 'reps_max') {
      s.minReps = null;
      if ('min_reps' in s) (s as any).min_reps = null;
      // Preserva maxReps / max_reps para indicar o teto de repetições
    } else if (repsMode === 'reps' || repsMode === 'time') {
      s.maxReps = null;
      if ('max_reps' in s) (s as any).max_reps = null;
    }
  }

  return s;
}

// ============================================================================
// 5. REGRAS DE VOLUME E PR
// ============================================================================

/**
 * Verifica se a série conta para o volume de treino:
 * - warmup: NÃO conta
 * - drop, failure, normal: CONTAM
 */
export function isSetInVolume(set: { type?: SetType | string; isWarmup?: boolean }): boolean {
  if (set.type) {
    return set.type !== 'warmup';
  }
  return !set.isWarmup;
}

/**
 * Verifica se a série é elegível a gerar Recorde Pessoal (PR):
 * - warmup: NUNCA gera PR
 * - drop: NUNCA gera PR
 * - normal e failure: PODEM gerar PR
 */
export function canGeneratePR(set: { type?: SetType | string; isWarmup?: boolean }): boolean {
  if (set.type) {
    return set.type === 'normal' || set.type === 'failure';
  }
  return !set.isWarmup;
}

export interface SetLike {
  weight: number; // kg
  reps: number;
  isWarmup?: boolean;
  type?: SetType | string;
  completedAt?: number | null | boolean; // epoch ms
}

/**
 * Carga total: carga × reps das séries concluídas, sem aquecimento.
 * Halteres contam o par. Drop e falha entram normalmente no volume.
 */
export function calcularVolume(sets: SetLike[], equipment?: string): number {
  const factor = equipment?.trim().toLowerCase() === 'halteres' ? 2 : 1;
  return round2(
    sets
      .filter((s) => s.completedAt !== null && s.completedAt !== false && isSetInVolume(s))
      .reduce((sum, s) => {
        const rawSub = (s as any).sub_reps ?? (s as any).subReps;
        const reps = Number(s.reps) || (rawSub ? sumSubReps(rawSub) : 0);
        return sum + (Number(s.weight) || 0) * reps * factor;
      }, 0),
  );
}

export interface PRResult {
  isPrWeight: boolean;
  isPrVolume: boolean;
}

/**
 * PR de carga: maior carga já feita (empate de carga vence quem tem mais reps).
 * PR de volume: maior carga × reps de uma série.
 * - Aquecimento e Drop NUNCA geram PR.
 * - Falha e Normal contam no PR.
 * - Sem histórico válido não há PR.
 */
export function detectarPR(
  history: Array<{ weight: number; reps: number; type?: SetType | string; isWarmup?: boolean }>,
  set: { weight: number; reps: number; type?: SetType | string; isWarmup?: boolean },
): PRResult {
  // Aquecimento e drop nunca geram PR
  if (!canGeneratePR(set)) {
    return { isPrWeight: false, isPrVolume: false };
  }

  const weight = Number(set.weight) || 0;
  const reps = Number(set.reps) || 0;

  if (weight <= 0 || reps <= 0) {
    return { isPrWeight: false, isPrVolume: false };
  }

  const validHistory = (history || []).filter(
    (h) => Number(h.weight) > 0 && Number(h.reps) > 0 && canGeneratePR(h)
  );

  if (validHistory.length === 0) {
    return { isPrWeight: false, isPrVolume: false };
  }

  const maxW = Math.max(...validHistory.map((h) => h.weight));
  const maxRepsAtMaxW = Math.max(
    ...validHistory.filter((h) => h.weight === maxW).map((h) => h.reps),
  );
  const maxVol = Math.max(...validHistory.map((h) => h.weight * h.reps));

  return {
    isPrWeight: weight > maxW || (Math.abs(weight - maxW) < 0.001 && reps > maxRepsAtMaxW),
    isPrVolume: weight * reps > maxVol,
  };
}

// ============================================================================
// 6. DEMAIS FUNÇÕES DE SESSÃO E TIMER
// ============================================================================

export type RowState = 'done' | 'current' | 'pending';

/** "current" é a primeira série ainda não concluída. */
export function rowStates(sets: Pick<SetLike, 'completedAt'>[]): RowState[] {
  const firstOpen = sets.findIndex(
    (s) => s.completedAt === null || s.completedAt === false
  );
  return sets.map((s, i) =>
    s.completedAt !== null && s.completedAt !== false
      ? 'done'
      : i === firstOpen
      ? 'current'
      : 'pending'
  );
}

/** "Anterior" por série: a série de mesmo índice da sessão anterior. */
export function previousForSet<T>(prevSets: T[], index: number): T | null {
  return prevSets[index] ?? null;
}

export const REST_PRESETS = [60, 90, 120, 180] as const;

/** Próximo preset; se o valor atual não for um preset, o primeiro maior que ele. */
export function cycleRest(current: number): number {
  const i = REST_PRESETS.indexOf(current as (typeof REST_PRESETS)[number]);
  if (i >= 0) return REST_PRESETS[(i + 1) % REST_PRESETS.length];
  return REST_PRESETS.find((p) => p > current) ?? REST_PRESETS[0];
}

export const adjustRest = (remainingS: number, deltaS: number): number =>
  Math.max(0, remainingS + deltaS);

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const pad = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

export const formatRpe = (v: number): string => String(v).replace('.', ',');

export const SET_REST_OPTIONS: readonly (number | null)[] = [
  null,
  0,
  30,
  60,
  90,
  120,
  180,
];

export function getTypeLabel(type?: string): string {
  switch (type) {
    case 'warmup':
      return 'Aquecimento';
    case 'normal':
      return 'Normal';
    case 'failure':
      return 'Falha';
    case 'drop':
      return 'Drop';
    default:
      return 'Normal';
  }
}

export function formatRestShort(seconds?: number | null): string {
  if (seconds === null || seconds === undefined) return 'Herdar';
  if (seconds === 0) return '0s';
  if (seconds >= 60 && seconds % 60 === 0) return `${seconds / 60} min`;
  return `${seconds}s`;
}

/**
 * Retorna o descanso padrão conforme o tipo da série:
 * warmup: 60s, failure: 120s, drop: 30s, normal: 90s.
 */
export function defaultRestFor(type?: string): number {
  switch (type) {
    case 'warmup':
      return 60;
    case 'failure':
      return 120;
    case 'drop':
      return 30;
    case 'normal':
    default:
      return 90;
  }
}

export const getEffortModeOptions = (
  unit: Unit
): Array<{ value: string; label: string }> => [
  { value: 'none', label: 'Nenhum' },
  { value: 'rpe', label: 'RPE' },
  { value: 'rpe_range', label: 'Faixa de RPE (RPE Range)' },
  { value: 'rir', label: 'RIR' },
  { value: 'percent_1rm', label: '% de 1RM' },
  { value: 'percent_1rm_exercise', label: '% de 1RM de X Exercício' },
  { value: 'last_week_plus', label: `Semana passada + X ${unit}` },
  { value: 'last_session_plus', label: `Sessão passada + X ${unit}` },
];

/**
 * Serializa a lista de exercícios e séries para verificação de alterações (dirty check)
 * na tela de edição/prévia de treino.
 */
export function serializeExercisesForDirtyCheck(
  exercises: Array<{
    exerciseId?: string;
    name?: string;
    restS?: number | null;
    note?: string | null;
    sets?: Array<any>;
    supersetId?: string | null;
    superset_id?: string | null;
    supersetType?: string | null;
    superset_type?: string | null;
  }>
): string {
  return JSON.stringify(
    exercises.map((e) => ({
      id: e.exerciseId,
      name: e.name,
      restS: e.restS,
      note: e.note || '',
      supersetId: e.supersetId ?? (e as any).superset_id ?? null,
      supersetType: e.supersetType ?? (e as any).superset_type ?? null,
      sets: (e.sets || []).map((s) => ({
        type: s.type || 'normal',
        repsMode: s.repsMode || s.reps_mode || 'reps_range',
        minReps: s.minReps ?? s.min_reps ?? null,
        maxReps: s.maxReps ?? s.max_reps ?? null,
        effortMode: s.effortMode || s.effort_mode || 'none',
        effortValue: s.effortValue ?? s.effort_value ?? null,
        effortValueMax: s.effortValueMax ?? s.effort_value_max ?? null,
        effortRefExerciseId: s.effortRefExerciseId ?? s.effort_ref_exercise_id ?? null,
        restS: s.restS ?? s.rest_s ?? null,
      })),
    }))
  );
}

/**
 * Sugere o tipo de agrupamento de dois exercícios.
 * Retorna 'biset' se o músculo principal for igual, ou 'superset' se diferente.
 * Serve apenas como sugestão padrão; o usuário pode escolher/trocar livremente entre os dois tipos.
 */
export function suggestPairType(muscleGroupA: string, muscleGroupB: string): SupersetType {
  const a = (muscleGroupA || '').trim().toLowerCase();
  const b = (muscleGroupB || '').trim().toLowerCase();
  return a && a === b ? 'biset' : 'superset';
}

export interface ExercisePairItemLike {
  id?: string;
  name: string;
  supersetId?: string | null;
  superset_id?: string | null;
  supersetType?: SupersetType | string | null;
  superset_type?: SupersetType | string | null;
  targetSets?: number | null;
  target_sets?: number | null;
  sets?: Array<{ completedAt?: number | boolean | null }> | any[];
}

/**
 * Determina se o descanso deve ser pulado para um exercício que faz par Bi-set ou SuperSet.
 *
 * - Se o exercício atual for o Exercício A (1º do par) e o Exercício B (2º do par, mesmo superset_id)
 *   ainda tiver uma série correspondente pendente no índice currentSetIndex,
 *   retorna { skip: true, nextExerciseName: exerciseB.name }.
 * - Se for o Exercício B (2º do par), ou se o A tiver mais séries que o B e já passou da última série do B,
 *   retorna { skip: false }.
 */
export function shouldSkipRestForPair(
  exercises: ExercisePairItemLike[],
  currentExerciseIndex: number,
  currentSetIndex: number
): SkipRestResult {
  if (!exercises || currentExerciseIndex < 0 || currentExerciseIndex >= exercises.length) {
    return { skip: false };
  }

  const currentEx = exercises[currentExerciseIndex];
  const supersetId = currentEx.supersetId || currentEx.superset_id;
  if (!supersetId) {
    return { skip: false };
  }

  // Encontra os índices de todos os exercícios que compartilham este supersetId
  const pairIndices: number[] = [];
  for (let i = 0; i < exercises.length; i++) {
    const sId = exercises[i].supersetId || exercises[i].superset_id;
    if (sId === supersetId) {
      pairIndices.push(i);
    }
  }

  // Se não houver ao menos 2 exercícios no par, não forma agrupamento válido
  if (pairIndices.length < 2) {
    return { skip: false };
  }

  const isExerciseA = pairIndices[0] === currentExerciseIndex;
  const isExerciseB = pairIndices[1] === currentExerciseIndex;

  // Se for o Exercício B (2º do par), o descanso ocorre normalmente após a execução dele
  if (isExerciseB) {
    return { skip: false };
  }

  // Se não for o 1º do par, não pula descanso
  if (!isExerciseA) {
    return { skip: false };
  }

  const exerciseB = exercises[pairIndices[1]];

  // Determina o total de séries do Exercício B
  const bSets = Array.isArray(exerciseB.sets) ? exerciseB.sets : null;
  const bTotalSets = bSets ? bSets.length : (exerciseB.targetSets ?? exerciseB.target_sets ?? 0);

  // Se o Exercício A tem mais séries que o B e já passou da última série do B
  if (currentSetIndex >= bTotalSets) {
    return { skip: false };
  }

  // Se o Exercício B tem série correspondente e ela já foi concluída
  if (bSets) {
    const setB = bSets[currentSetIndex];
    if (setB && setB.completedAt) {
      return { skip: false };
    }
  }

  return {
    skip: true,
    nextExerciseName: exerciseB.name,
  };
}

// ============================================================================
// 8. MODO RÁPIDO — HELPERS DE SELEÇÃO E PRÉ-PREENCHIMENTO
// ============================================================================

export interface QuickSetLike {
  id: string;
  weightKg?: number | null;
  weight?: number | null;
  reps?: number | null;
  type?: SetType | string;
  isWarmup?: boolean;
  isFailure?: boolean;
  completed?: boolean;
  completedAt?: number | null;
  previous?: { weightKg?: number | null; weight?: number | null; reps?: number | null } | null;
}

export function isSetCompletedLike(set: Pick<QuickSetLike, 'completed' | 'completedAt'>): boolean {
  return Boolean(set.completed || (set.completedAt !== null && set.completedAt !== undefined));
}

export function resolveQuickActiveSetIndex(
  sets: QuickSetLike[],
  selectedSetId: string | null
): number {
  if (selectedSetId !== null) {
    const selectedIdx = sets.findIndex((s) => s.id === selectedSetId);
    if (selectedIdx >= 0) return selectedIdx;
  }
  return sets.findIndex((s) => !isSetCompletedLike(s));
}

export function resolveQuickBarInitialValues(
  sets: QuickSetLike[],
  activeIndex: number,
  previousList: Array<{ weightKg?: number | null; weight?: number | null; reps?: number | null } | null | undefined>,
  unit: Unit
): { weightText: string; repsText: string } {
  if (activeIndex < 0 || activeIndex >= sets.length) {
    return { weightText: '', repsText: '' };
  }

  const activeSet = sets[activeIndex];
  const isDone = isSetCompletedLike(activeSet);
  const prevInExercise = activeIndex > 0 ? sets[activeIndex - 1] : null;
  const prevRecord = previousList[activeIndex] ?? activeSet.previous ?? null;

  const ownWeight = activeSet.weightKg ?? activeSet.weight;
  const prevExWeight = prevInExercise ? (prevInExercise.weightKg ?? prevInExercise.weight) : null;
  const prevRecWeight = prevRecord ? (prevRecord.weightKg ?? prevRecord.weight) : null;

  let weightText = '';
  if (ownWeight !== null && ownWeight !== undefined && Number.isFinite(Number(ownWeight)) && (Number(ownWeight) > 0 || isDone)) {
    weightText = formatWeight(Math.max(0, Number(ownWeight)), unit);
  } else if (prevExWeight !== null && prevExWeight !== undefined && Number.isFinite(Number(prevExWeight)) && Number(prevExWeight) > 0) {
    weightText = formatWeight(Number(prevExWeight), unit);
  } else if (prevRecWeight !== null && prevRecWeight !== undefined && Number.isFinite(Number(prevRecWeight)) && Number(prevRecWeight) > 0) {
    weightText = formatWeight(Number(prevRecWeight), unit);
  }

  const ownReps = activeSet.reps;
  const prevExReps = prevInExercise?.reps;
  const prevRecReps = prevRecord?.reps;

  let repsText = '';
  if (ownReps !== null && ownReps !== undefined && Number.isFinite(Number(ownReps)) && (Number(ownReps) > 0 || isDone)) {
    repsText = String(Math.max(0, Math.round(Number(ownReps))));
  } else if (prevExReps !== null && prevExReps !== undefined && Number.isFinite(Number(prevExReps)) && Number(prevExReps) > 0) {
    repsText = String(Math.max(0, Math.round(Number(prevExReps))));
  } else if (prevRecReps !== null && prevRecReps !== undefined && Number.isFinite(Number(prevRecReps)) && Number(prevRecReps) > 0) {
    repsText = String(Math.max(0, Math.round(Number(prevRecReps))));
  }

  return { weightText, repsText };
}

export function formatQuickBarIndicator(
  index: number,
  badgeLabel: string,
  setType: string
): string {
  const num = index + 1;
  switch (setType) {
    case 'myo_reps':
      return `Série ${num} · Myo-Reps`;
    case 'cluster':
      return `Série ${num} · Cluster`;
    case 'muscle_round':
      return `Série ${num} · Muscle-Round`;
    case 'rest_pause':
      return `Série ${num} · Rest-Pause`;
    case 'warmup':
      return `Série ${num} · Aquecimento`;
    case 'failure':
      return `Série ${num} · Falha`;
    case 'drop':
      return `Série ${num} · Drop`;
    default:
      return `Série ${badgeLabel || num}`;
  }
}


