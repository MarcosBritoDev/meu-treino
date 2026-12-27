import type {
  EffortMode,
  NormalizedPlannedSet,
  PlannedSetInput,
  RepsMode,
  SetType,
  TechniqueConfig,
} from '../types';

export interface SetWithWeightFields {
  type?: SetType | string | null;
  isWarmup?: boolean;
  weight?: number | null;
  actual_weight_kg?: number | null;
  weightKg?: number | null;
  drop_percent?: number | null;
  dropPercent?: number | null;
  manual_weight?: boolean;
  manualWeight?: boolean;
  warmup_percent?: number | null;
  warmupPercent?: number | null;
  effortMode?: EffortMode | string | null;
  effort_mode?: EffortMode | string | null;
  effortValue?: number | null;
  effort_value?: number | null;
  completedAt?: number | null | boolean;
  completed_at?: number | null;
  completed?: boolean;
}

export interface TechniqueConfigReadable {
  technique_config?: string | TechniqueConfig | null;
  techniqueConfig?: string | TechniqueConfig | null;
}

/**
 * Lê `technique_config` (snake_case) ou `techniqueConfig` (camelCase) sem casts inseguros.
 */
export function readTechniqueConfig(
  set: TechniqueConfigReadable
): string | TechniqueConfig | null | undefined {
  return set.technique_config ?? set.techniqueConfig;
}

/**
 * Lê o peso efetivo de uma série independente da convenção (weight / actual_weight_kg / weightKg).
 */
export function readSetWeight(set: SetWithWeightFields | undefined | null): number | null {
  if (!set) return null;
  return set.weight ?? set.actual_weight_kg ?? set.weightKg ?? null;
}

/**
 * Atualiza o peso de uma cópia mutável de série preservando apenas as chaves presentes.
 */
export function writeSetWeight(target: Record<string, unknown>, newWeight: number | null): void {
  target.weight = newWeight;
  if ('actual_weight_kg' in target) {
    target.actual_weight_kg = newWeight;
  }
  if ('weightKg' in target) {
    target.weightKg = newWeight;
  }
}

/**
 * Atualiza um par camelCase/snake_case em uma cópia mutável de série.
 * Sempre escreve a chave camelCase; só escreve snake_case se ela já existir no objeto.
 */
export function writeDualKey(
  target: Record<string, unknown>,
  camelKey: string,
  snakeKey: string,
  value: unknown
): void {
  target[camelKey] = value;
  if (snakeKey in target) {
    target[snakeKey] = value;
  }
}

/**
 * Atualiza `drop_percent` (sempre se presente) e `dropPercent` (se presente).
 */
export function writeDropPercent(
  target: Record<string, unknown>,
  value: number | null,
  forceSnakeKey = false
): void {
  if (forceSnakeKey || 'drop_percent' in target) {
    target.drop_percent = value;
  }
  if ('dropPercent' in target) {
    target.dropPercent = value;
  }
}

/**
 * Normaliza um `PlannedSetInput` (snake_case e/ou camelCase) para `NormalizedPlannedSet` (camelCase).
 */
export function normalizePlannedSet(input: PlannedSetInput): NormalizedPlannedSet {
  const type = (input.type || 'normal') as SetType;
  const repsMode = (input.repsMode ?? input.reps_mode ?? 'reps_range') as RepsMode;
  const effortMode = (input.effortMode ?? input.effort_mode ?? 'none') as EffortMode;

  return {
    type,
    repsMode,
    minReps: input.minReps ?? input.min_reps ?? null,
    maxReps: input.maxReps ?? input.max_reps ?? null,
    effortMode,
    effortValue: input.effortValue ?? input.effort_value ?? null,
    effortValueMax: input.effortValueMax ?? input.effort_value_max ?? null,
    effortRefExerciseId: input.effortRefExerciseId ?? input.effort_ref_exercise_id ?? null,
    restS: input.restS ?? input.rest_s ?? null,
    dropPercent: input.dropPercent ?? input.drop_percent ?? null,
    techniqueConfig: input.techniqueConfig ?? input.technique_config ?? null,
  };
}
