import type { ProgressionSet } from './doubleProgression';
import {
  EffortMode,
  RepsMode,
  SetType,
  SupersetType,
  recalculateDropCascade,
  recalculateWarmupLoads,
} from './sessionMath';
import { isMicroPauseTechnique } from './techniqueMath';

export interface ActiveSetItem {
  id: string;
  sessionExerciseId: string;
  index: number;
  weight: number;
  reps: number;
  rpe: number | null;
  isWarmup: boolean;
  completedAt: number | null;
  isPrWeight: boolean;
  isPrVolume: boolean;
  type: SetType;
  repsMode: RepsMode;
  minReps?: number | null;
  maxReps?: number | null;
  effortMode: EffortMode;
  effortValue?: number | null;
  effortValueMax?: number | null;
  effortRefExerciseId?: string | null;
  restS?: number | null;
  is_session_only: boolean;
  drop_percent?: number | null;
  manual_weight?: boolean;
  technique_config?: string | null;
  techniqueConfig?: string | null;
  sub_reps?: string | null;
  subReps?: string | null;
}

export interface ActiveExerciseItem {
  id: string; // session_exercises.id
  exerciseId: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  defaultIncrement?: number;
  targetSets: number;
  repMin: number;
  repMax: number;
  restS: number;
  note: string | null;
  previousLog: string;
  previousSets: { weight: number; reps: number }[];
  previousWarmupSets?: { weight: number; reps: number }[];
  lastSessionAt?: number | null;
  lastSessionSets?: ProgressionSet[];
  sets: ActiveSetItem[];
  supersetId?: string | null;
  supersetType?: SupersetType | null;
}

export interface SetWeightUpdate {
  id: string;
  weight: number;
}

export interface ToggleAllCompleteEntry {
  completedAt: number;
  isPrWeight: boolean;
  isPrVolume: boolean;
  reps: number;
  sub_reps: string | null;
}

export type ToggleAllCompleteOptions =
  | { mode: 'uncomplete' }
  | { mode: 'complete'; updatesBySetId: Map<string, ToggleAllCompleteEntry> };

export function toggleSetCompletion(
  exercises: ActiveExerciseItem[],
  exerciseId: string,
  setId: string,
  completedAt: number | null
): ActiveExerciseItem[] {
  return exercises.map((ex) =>
    ex.id === exerciseId
      ? {
          ...ex,
          sets: ex.sets.map((s) =>
            s.id === setId
              ? {
                  ...s,
                  completedAt,
                  isPrWeight: false,
                  isPrVolume: false,
                }
              : s
          ),
        }
      : ex
  );
}

export function restoreSetSnapshot(
  exercises: ActiveExerciseItem[],
  exerciseId: string,
  snapshot: ActiveSetItem
): ActiveExerciseItem[] {
  return exercises.map((ex) =>
    ex.id === exerciseId
      ? {
          ...ex,
          sets: ex.sets.map((s) => (s.id === snapshot.id ? snapshot : s)),
        }
      : ex
  );
}

export function applySetPrFlags(
  exercises: ActiveExerciseItem[],
  exerciseId: string,
  setId: string,
  expectedCompletedAt: number | null,
  pr: { isPrWeight: boolean; isPrVolume: boolean }
): ActiveExerciseItem[] {
  return exercises.map((ex) =>
    ex.id === exerciseId
      ? {
          ...ex,
          sets: ex.sets.map((s) =>
            s.id === setId && s.completedAt === expectedCompletedAt
              ? {
                  ...s,
                  isPrWeight: pr.isPrWeight,
                  isPrVolume: pr.isPrVolume,
                }
              : s
          ),
        }
      : ex
  );
}

export function updateSetWeightWithCascade(
  exercises: ActiveExerciseItem[],
  exerciseId: string,
  setId: string,
  weightKg: number | null,
  isClear = false,
  fallbackIncrement = 2.5
): { exercises: ActiveExerciseItem[]; weightUpdates: SetWeightUpdate[] } {
  const exIdx = exercises.findIndex((e) => e.id === exerciseId);
  if (exIdx === -1) return { exercises, weightUpdates: [] };

  const ex = exercises[exIdx];
  const setIdx = ex.sets.findIndex((s) => s.id === setId);
  if (setIdx === -1) return { exercises, weightUpdates: [] };

  const targetSet = ex.sets[setIdx];
  const updatedSets = ex.sets.map((s) => ({ ...s }));
  const inc = ex.defaultIncrement ?? fallbackIncrement ?? 2.5;
  const weightUpdates: SetWeightUpdate[] = [];

  if (isClear) {
    const isWarmupTarget = Boolean(targetSet.isWarmup || targetSet.type === 'warmup');
    if (targetSet.type === 'drop') {
      updatedSets[setIdx].manual_weight = false;
      const cascaded = recalculateDropCascade(updatedSets, setIdx - 1, inc);
      for (let i = setIdx; i < cascaded.length; i++) {
        weightUpdates.push({ id: cascaded[i].id, weight: cascaded[i].weight });
      }
      return {
        exercises: exercises.map((e, idx) => (idx === exIdx ? { ...e, sets: cascaded } : e)),
        weightUpdates,
      };
    }

    if (isWarmupTarget) {
      updatedSets[setIdx].manual_weight = false;
      const recalculated = recalculateWarmupLoads(updatedSets, inc);
      for (const s of recalculated) {
        if (s.isWarmup || s.type === 'warmup') {
          weightUpdates.push({ id: s.id, weight: s.weight });
        }
      }
      return {
        exercises: exercises.map((e, idx) => (idx === exIdx ? { ...e, sets: recalculated } : e)),
        weightUpdates,
      };
    }

    updatedSets[setIdx].weight = 0;
    weightUpdates.push({ id: updatedSets[setIdx].id, weight: 0 });
    return {
      exercises: exercises.map((e, idx) => (idx === exIdx ? { ...e, sets: updatedSets } : e)),
      weightUpdates,
    };
  }

  if (weightKg !== null) {
    const finalKg = Math.max(0, Number(weightKg.toFixed(2)));
    const isWarmupTarget = Boolean(targetSet.isWarmup || targetSet.type === 'warmup');
    updatedSets[setIdx].weight = finalKg;
    if (targetSet.type === 'drop' || isWarmupTarget) {
      updatedSets[setIdx].manual_weight = true;
    }

    let nextSets = recalculateDropCascade(updatedSets, setIdx, inc);
    if (!isWarmupTarget && targetSet.type !== 'drop' && !isMicroPauseTechnique(targetSet.type)) {
      nextSets = recalculateWarmupLoads(nextSets, inc);
    }

    for (let i = 0; i < nextSets.length; i++) {
      if (nextSets[i].weight !== ex.sets[i]?.weight || i === setIdx) {
        weightUpdates.push({ id: nextSets[i].id, weight: nextSets[i].weight });
      }
    }

    return {
      exercises: exercises.map((e, idx) => (idx === exIdx ? { ...e, sets: nextSets } : e)),
      weightUpdates,
    };
  }

  return { exercises, weightUpdates: [] };
}

export function computeQuickWeightCascade(
  exercise: ActiveExerciseItem,
  setId: string,
  finalWeightKg: number,
  fallbackIncrement = 2.5
): SetWeightUpdate[] {
  const setIdx = exercise.sets.findIndex((s) => s.id === setId);
  if (setIdx === -1) return [];

  const setItem = exercise.sets[setIdx];
  const inc = exercise.defaultIncrement ?? fallbackIncrement ?? 2.5;
  const isWarmupTarget = Boolean(setItem.isWarmup || setItem.type === 'warmup');
  const updatedSets = exercise.sets.map((s) => ({ ...s }));
  updatedSets[setIdx].weight = finalWeightKg;
  if (updatedSets[setIdx].type === 'drop' || isWarmupTarget) {
    updatedSets[setIdx].manual_weight = true;
  }

  let cascaded = recalculateDropCascade(updatedSets, setIdx, inc);
  if (!isWarmupTarget && setItem.type !== 'drop' && !isMicroPauseTechnique(setItem.type)) {
    cascaded = recalculateWarmupLoads(cascaded, inc);
  }

  return cascaded
    .filter((s, i) => i === setIdx || s.weight !== exercise.sets[i]?.weight)
    .map((s) => ({ id: s.id, weight: s.weight }));
}

export function applyQuickConfirmSet(
  exercises: ActiveExerciseItem[],
  exerciseId: string,
  setId: string,
  options: {
    shouldUpdateWeight: boolean;
    weightKg: number;
    reps: number;
    fallbackIncrement?: number;
    extraFields?: Partial<ActiveSetItem>;
  }
): ActiveExerciseItem[] {
  const { shouldUpdateWeight, weightKg, reps, fallbackIncrement = 2.5, extraFields } = options;

  return exercises.map((ex) => {
    if (ex.id !== exerciseId) return ex;
    const setIdx = ex.sets.findIndex((s) => s.id === setId);
    if (setIdx === -1) return ex;

    let nextSets = ex.sets.map((s) => ({ ...s }));
    if (shouldUpdateWeight) {
      const inc = ex.defaultIncrement ?? fallbackIncrement ?? 2.5;
      const isWarmupTarget = Boolean(nextSets[setIdx].isWarmup || nextSets[setIdx].type === 'warmup');
      nextSets[setIdx].weight = weightKg;
      if (nextSets[setIdx].type === 'drop' || isWarmupTarget) {
        nextSets[setIdx].manual_weight = true;
      }
      nextSets = recalculateDropCascade(nextSets, setIdx, inc);
      if (
        !isWarmupTarget &&
        nextSets[setIdx].type !== 'drop' &&
        !isMicroPauseTechnique(nextSets[setIdx].type)
      ) {
        nextSets = recalculateWarmupLoads(nextSets, inc);
      }
    }

    nextSets[setIdx] = {
      ...nextSets[setIdx],
      reps,
      ...(extraFields ?? {}),
    };

    return {
      ...ex,
      sets: nextSets,
    };
  });
}

export function toggleAllComplete(
  exercises: ActiveExerciseItem[],
  exerciseId: string,
  options: ToggleAllCompleteOptions
): ActiveExerciseItem[] {
  if (options.mode === 'uncomplete') {
    return exercises.map((ex) =>
      ex.id === exerciseId
        ? {
            ...ex,
            sets: ex.sets.map((s) => ({
              ...s,
              completedAt: null,
              isPrWeight: false,
              isPrVolume: false,
            })),
          }
        : ex
    );
  }

  return exercises.map((ex) =>
    ex.id === exerciseId
      ? {
          ...ex,
          sets: ex.sets.map((s) => {
            const updated = options.updatesBySetId.get(s.id);
            if (!updated) return s;
            return {
              ...s,
              completedAt: updated.completedAt,
              isPrWeight: updated.isPrWeight,
              isPrVolume: updated.isPrVolume,
              reps: updated.reps,
              sub_reps: updated.sub_reps,
              subReps: updated.sub_reps,
            };
          }),
        }
      : ex
  );
}

export function updateSetRepsState(
  exercises: ActiveExerciseItem[],
  exerciseId: string,
  setId: string,
  reps: number
): ActiveExerciseItem[] {
  return exercises.map((ex) =>
    ex.id === exerciseId
      ? {
          ...ex,
          sets: ex.sets.map((s) => (s.id === setId ? { ...s, reps } : s)),
        }
      : ex
  );
}

export function updateSetRpeState(
  exercises: ActiveExerciseItem[],
  exerciseId: string,
  setId: string,
  rpe: number
): ActiveExerciseItem[] {
  return exercises.map((ex) =>
    ex.id === exerciseId
      ? {
          ...ex,
          sets: ex.sets.map((s) => (s.id === setId ? { ...s, rpe } : s)),
        }
      : ex
  );
}

export function updateSetSubRepsState(
  exercises: ActiveExerciseItem[],
  exerciseId: string,
  setId: string,
  patch: {
    sub_reps: string | null;
    reps: number;
    completedAt?: number | null;
  }
): ActiveExerciseItem[] {
  return exercises.map((ex) =>
    ex.id === exerciseId
      ? {
          ...ex,
          sets: ex.sets.map((s) =>
            s.id === setId
              ? {
                  ...s,
                  sub_reps: patch.sub_reps,
                  subReps: patch.sub_reps,
                  reps: patch.reps,
                  completedAt:
                    patch.completedAt !== undefined ? patch.completedAt : s.completedAt,
                  isPrWeight: false,
                  isPrVolume: false,
                }
              : s
          ),
        }
      : ex
  );
}

export function resetTechniqueSetState(
  exercises: ActiveExerciseItem[],
  exerciseId: string,
  targetSetId: string,
  prUpdates: Map<string, { isPrWeight: boolean; isPrVolume: boolean }>
): ActiveExerciseItem[] {
  return exercises.map((ex) =>
    ex.id === exerciseId
      ? {
          ...ex,
          sets: ex.sets.map((s) =>
            s.id === targetSetId
              ? {
                  ...s,
                  sub_reps: null,
                  subReps: null,
                  reps: 0,
                  completedAt: null,
                  isPrWeight: false,
                  isPrVolume: false,
                }
              : {
                  ...s,
                  ...(prUpdates.get(s.id) ?? {}),
                }
          ),
        }
      : ex
  );
}

export function appendSetToExercise(
  exercises: ActiveExerciseItem[],
  exerciseId: string,
  newSet: ActiveSetItem
): ActiveExerciseItem[] {
  return exercises.map((ex) =>
    ex.id === exerciseId ? { ...ex, sets: [...ex.sets, newSet] } : ex
  );
}

export function removeSetFromExercise(
  exercises: ActiveExerciseItem[],
  exerciseId: string,
  setId: string
): ActiveExerciseItem[] {
  return exercises.map((ex) =>
    ex.id === exerciseId
      ? { ...ex, sets: ex.sets.filter((s) => s.id !== setId) }
      : ex
  );
}

export function toggleSetWarmupState(
  exercises: ActiveExerciseItem[],
  exerciseId: string,
  setId: string,
  isWarmup: boolean
): ActiveExerciseItem[] {
  return exercises.map((ex) =>
    ex.id === exerciseId
      ? {
          ...ex,
          sets: ex.sets.map((s) =>
            s.id === setId
              ? { ...s, isWarmup, isPrWeight: false, isPrVolume: false }
              : s
          ),
        }
      : ex
  );
}

export function updateExerciseNoteState(
  exercises: ActiveExerciseItem[],
  exerciseId: string,
  note: string | null
): ActiveExerciseItem[] {
  return exercises.map((ex) => (ex.id === exerciseId ? { ...ex, note } : ex));
}

export function updateExerciseRestState(
  exercises: ActiveExerciseItem[],
  exerciseId: string,
  restS: number
): ActiveExerciseItem[] {
  return exercises.map((ex) => (ex.id === exerciseId ? { ...ex, restS } : ex));
}

export function removeExerciseState(
  exercises: ActiveExerciseItem[],
  exerciseId: string
): ActiveExerciseItem[] {
  return exercises.filter((ex) => ex.id !== exerciseId);
}
