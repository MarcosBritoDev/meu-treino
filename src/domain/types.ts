export * from './exerciseCatalog';
export * from './techniqueMath';

import type { Muscle } from './exerciseCatalog';
import type { MicroPauseSetType, TechniqueConfig } from './techniqueMath';

export type MuscleGroup =
  | Muscle
  | 'Peito'
  | 'Costas'
  | 'Pernas'
  | 'Ombros'
  | 'Braços'
  | 'Abdômen';

export type ExerciseKind = 'composto' | 'isolamento';

export type WeightUnit = 'kg' | 'lb';
export type Unit = 'kg' | 'lb';

export interface SetData {
  weight: number;
  reps: number;
  isWarmup?: boolean;
  completedAt?: number | null | boolean;
  type?: SetType;
  drop_percent?: number | null;
  dropPercent?: number | null;
  technique_config?: string | null;
  techniqueConfig?: string | null;
  sub_reps?: string | null;
  subReps?: string | null;
}

export interface PRResult {
  isPrWeight: boolean;
  isPrVolume: boolean;
}

export type SupersetType = 'biset' | 'superset';

export interface SkipRestResult {
  skip: boolean;
  nextExerciseName?: string;
}

export interface WorkoutExerciseEstimateSet {
  type?: SetType | string;
  technique_config?: string | TechniqueConfig | null;
  techniqueConfig?: string | TechniqueConfig | null;
  restS?: number | null;
  rest_s?: number | null;
}

export interface WorkoutExerciseEstimate {
  targetSets: number;
  restS: number;
  type?: SetType | string | null;
  technique_config?: string | TechniqueConfig | null;
  techniqueConfig?: string | TechniqueConfig | null;
  supersetId?: string | null;
  superset_id?: string | null;
  supersetType?: SupersetType | string | null;
  superset_type?: SupersetType | string | null;
  sets?: WorkoutExerciseEstimateSet[];
  plannedSets?: WorkoutExerciseEstimateSet[];
}

export interface WorkoutEstimateInput {
  exercises: WorkoutExerciseEstimate[];
}

export type SetType =
  | 'warmup'
  | 'normal'
  | 'failure'
  | 'drop'
  | MicroPauseSetType;

export type RepsMode =
  | 'reps'
  | 'reps_range'
  | 'reps_max'
  | 'amrap'
  | 'time'
  | 'time_range';

export type EffortMode =
  | 'none'
  | 'rpe'
  | 'rpe_range'
  | 'rir'
  | 'percent_1rm'
  | 'percent_1rm_exercise'
  | 'last_week_plus'
  | 'last_session_plus';

export interface PlannedSet {
  id: string;
  workoutExerciseId?: string;
  position: number;
  type: SetType;
  repsMode: RepsMode;
  minReps?: number | null;
  maxReps?: number | null;
  effortMode: EffortMode;
  effortValue?: number | null;
  effortValueMax?: number | null;
  effortRefExerciseId?: string | null;
  restS?: number | null;
  drop_percent?: number | null;
  dropPercent?: number | null;
  technique_config?: string | null;
  techniqueConfig?: string | null;
}

/**
 * Forma normalizada de uma série planejada no domínio (sempre camelCase).
 * Usada no seam SQLite ↔ domínio para impedir estados inconsistentes.
 */
export interface NormalizedPlannedSet {
  type: SetType;
  repsMode: RepsMode;
  minReps: number | null;
  maxReps: number | null;
  effortMode: EffortMode;
  effortValue: number | null;
  effortValueMax: number | null;
  effortRefExerciseId: string | null;
  restS: number | null;
  dropPercent: number | null;
  techniqueConfig: string | TechniqueConfig | null;
}

/**
 * Payload de entrada aceito pelo seam SQLite ↔ domínio (camelCase e/ou snake_case).
 */
export interface PlannedSetInput {
  type?: SetType | string | null;
  repsMode?: RepsMode | string | null;
  reps_mode?: RepsMode | string | null;
  minReps?: number | null;
  min_reps?: number | null;
  maxReps?: number | null;
  max_reps?: number | null;
  effortMode?: EffortMode | string | null;
  effort_mode?: EffortMode | string | null;
  effortValue?: number | null;
  effort_value?: number | null;
  effortValueMax?: number | null;
  effort_value_max?: number | null;
  effortRefExerciseId?: string | null;
  effort_ref_exercise_id?: string | null;
  restS?: number | null;
  rest_s?: number | null;
  dropPercent?: number | null;
  drop_percent?: number | null;
  techniqueConfig?: string | TechniqueConfig | null;
  technique_config?: string | TechniqueConfig | null;
  [key: string]: unknown;
}

export interface SessionSet {
  id: string;
  sessionExerciseId?: string;
  index: number;
  weight: number;
  reps: number;
  rpe?: number | null;
  isWarmup?: boolean;
  completedAt?: number | null | boolean;
  isPrWeight?: boolean;
  isPrVolume?: boolean;
  type?: SetType;
  repsMode?: RepsMode;
  minReps?: number | null;
  maxReps?: number | null;
  effortMode?: EffortMode;
  effortValue?: number | null;
  effortValueMax?: number | null;
  effortRefExerciseId?: string | null;
  restS?: number | null;
  isSessionOnly?: boolean;
  drop_percent?: number | null;
  dropPercent?: number | null;
  technique_config?: string | null;
  techniqueConfig?: string | null;
  sub_reps?: string | null;
  subReps?: string | null;
}


