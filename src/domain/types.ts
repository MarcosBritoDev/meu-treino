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

export interface WorkoutExerciseEstimate {
  targetSets: number;
  restS: number;
  supersetId?: string | null;
  superset_id?: string | null;
  supersetType?: SupersetType | string | null;
  superset_type?: SupersetType | string | null;
  sets?: Array<{
    type?: SetType | string;
    technique_config?: string | TechniqueConfig | null;
    techniqueConfig?: string | TechniqueConfig | null;
    restS?: number | null;
    rest_s?: number | null;
  }>;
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


