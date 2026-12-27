import type { NormalizedPlannedSet, PlannedSet, SetType } from '../types';
import {
  DEFAULT_CLUSTER_CONFIG,
  DEFAULT_MUSCLE_ROUND_CONFIG,
  DEFAULT_MYO_REPS_CONFIG,
  DEFAULT_REST_PAUSE_CONFIG,
  isMicroPauseTechnique,
} from '../techniqueMath';
import {
  writeDropPercent,
  writeDualKey,
} from './setNormalization';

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
  const set: PlannedSet = {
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
 * - Se warmup: permite apenas effortMode = 'percent_1rm' (10–100, fallback 50), senão força 'none'.
 * - Se failure, drop ou micro-pausa: força effortMode = 'none' e limpa valores de esforço.
 * - Se failure ou drop: limpa minReps e maxReps.
 * - Se drop: limita drop_percent/dropPercent entre 1 e 90.
 * - Se normal: limpa valores incompatíveis com o modo selecionado.
 */
export function sanitizePlannedSet<T extends object>(
  set: T
): T & Partial<NormalizedPlannedSet> {
  const draft: Record<string, unknown> = { ...(set as Record<string, unknown>) };
  const rawType = typeof draft.type === 'string' ? draft.type : '';
  const type = (rawType || 'normal') as SetType;

  if (type === 'warmup') {
    const effortMode = draft.effortMode ?? draft.effort_mode ?? 'none';
    if (effortMode === 'percent_1rm') {
      const rawVal = Number(draft.effortValue ?? draft.effort_value);
      const clampedVal = Number.isFinite(rawVal) && rawVal > 0 ? Math.min(100, Math.max(10, rawVal)) : 50;
      writeDualKey(draft, 'effortMode', 'effort_mode', 'percent_1rm');
      writeDualKey(draft, 'effortValue', 'effort_value', clampedVal);
    } else {
      writeDualKey(draft, 'effortMode', 'effort_mode', 'none');
      writeDualKey(draft, 'effortValue', 'effort_value', null);
    }
    writeDualKey(draft, 'effortValueMax', 'effort_value_max', null);
    writeDualKey(draft, 'effortRefExerciseId', 'effort_ref_exercise_id', null);
  }

  if (type === 'failure' || type === 'drop' || isMicroPauseTechnique(type)) {
    writeDualKey(draft, 'effortMode', 'effort_mode', 'none');
    writeDualKey(draft, 'effortValue', 'effort_value', null);
    writeDualKey(draft, 'effortValueMax', 'effort_value_max', null);
    writeDualKey(draft, 'effortRefExerciseId', 'effort_ref_exercise_id', null);
  }

  if (type === 'failure' || type === 'drop') {
    writeDualKey(draft, 'minReps', 'min_reps', null);
    writeDualKey(draft, 'maxReps', 'max_reps', null);
  }

  if (type === 'drop') {
    const rawDrop = draft.drop_percent ?? draft.dropPercent;
    if (rawDrop !== null && rawDrop !== undefined && !Number.isNaN(Number(rawDrop))) {
      const numDrop = Number(rawDrop);
      const clampedDrop = Number.isFinite(numDrop) ? Math.min(90, Math.max(1, numDrop)) : 20;
      writeDropPercent(draft, clampedDrop, true);
    }
  } else {
    writeDropPercent(draft, null);
  }

  if (type === 'normal') {
    const effortMode = draft.effortMode ?? draft.effort_mode ?? 'none';
    if (effortMode === 'none') {
      writeDualKey(draft, 'effortValue', 'effort_value', null);
      writeDualKey(draft, 'effortValueMax', 'effort_value_max', null);
      writeDualKey(draft, 'effortRefExerciseId', 'effort_ref_exercise_id', null);
    } else if (effortMode !== 'rpe_range') {
      writeDualKey(draft, 'effortValueMax', 'effort_value_max', null);
    }
    if (effortMode !== 'percent_1rm_exercise') {
      writeDualKey(draft, 'effortRefExerciseId', 'effort_ref_exercise_id', null);
    }

    const repsMode = draft.repsMode ?? draft.reps_mode ?? 'reps_range';
    if (repsMode === 'amrap') {
      writeDualKey(draft, 'minReps', 'min_reps', null);
      writeDualKey(draft, 'maxReps', 'max_reps', null);
    } else if (repsMode === 'reps_max') {
      writeDualKey(draft, 'minReps', 'min_reps', null);
      // Preserva maxReps / max_reps para indicar o teto de repetições
    } else if (repsMode === 'reps' || repsMode === 'time') {
      writeDualKey(draft, 'maxReps', 'max_reps', null);
    }
  }

  return draft as T & Partial<NormalizedPlannedSet>;
}
