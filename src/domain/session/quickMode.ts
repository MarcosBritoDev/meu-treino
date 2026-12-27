import type { SetType } from '../types';
import type { Unit } from './constants';
import { formatWeight } from './setFormatting';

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
