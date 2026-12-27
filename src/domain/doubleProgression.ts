import { isExcludedFrom1RM, isSetCompleted } from './progressMath';

export const MAX_DAYS_SINCE_LAST_SESSION = 30;
export const LOAD_EPSILON_KG = 0.01;

const MS_PER_DAY = 1000 * 60 * 60 * 24;

export interface ProgressionSet {
  type?: string | null;
  completedAt?: number | null | boolean;
  completed_at?: number | null;
  isWarmup?: boolean | null;
  is_warmup?: boolean | number | null;
  weightKg?: number | null;
  reps?: number | null;
  repMode?: string | null; // ex.: 'reps_range'
  repMax?: number | null; // teto da faixa planejada
}

export interface PlannedProgressionSet {
  repMode?: string | null;
  repMax?: number | null;
}

export interface DoubleProgressionSuggestion {
  currentLoadKg: number;
  suggestedLoadKg: number;
  incrementKg: number;
}

export function isLoadAtLeast(weightKg: number, targetKg: number): boolean {
  return weightKg >= targetKg - (LOAD_EPSILON_KG + 1e-9);
}

export function isBodyweightEquipment(equipment?: string | null): boolean {
  return (equipment ?? '').trim().toLowerCase() === 'peso corporal';
}

export function canCompleteSetWithWeight(
  weightKg: number | null | undefined,
  equipment?: string | null
): boolean {
  if (isBodyweightEquipment(equipment)) return true;
  const w = Number(weightKg);
  return Number.isFinite(w) && w > 0;
}

function isWorkingSet(set: ProgressionSet): boolean {
  if (set.isWarmup || set.is_warmup === 1 || set.is_warmup === true) {
    return false;
  }
  if (isExcludedFrom1RM(set.type)) {
    return false;
  }
  const normalizedType = set.type ? set.type.trim().toLowerCase() : 'normal';
  return normalizedType === 'normal' || normalizedType === 'failure';
}

function round2(value: number): number {
  return Number(value.toFixed(2));
}

/**
 * Calcula sugestão de aumento de carga por dupla progressão com base na última
 * sessão concluída do exercício e na faixa planejada da ficha atual.
 */
export function calcDoubleProgressionSuggestion(input: {
  lastSessionSets: ProgressionSet[];
  plannedRangeSetCount?: number; // fallback quando plannedSets não é fornecido
  plannedSets?: PlannedProgressionSet[]; // séries de trabalho planejadas na ficha atual (por posição)
  incrementKg: number;
  lastSessionAt: number | null;
  now?: number;
  currentSessionSets?: ProgressionSet[]; // séries de trabalho da sessão atual, para esconder se já progrediu
}): DoubleProgressionSuggestion | null {
  const {
    lastSessionSets,
    plannedRangeSetCount,
    plannedSets,
    incrementKg,
    lastSessionAt,
    now = Date.now(),
    currentSessionSets,
  } = input;

  if (!Number.isFinite(incrementKg) || incrementKg <= 0) {
    return null;
  }

  if (lastSessionAt == null || !Number.isFinite(lastSessionAt) || !Number.isFinite(now)) {
    return null;
  }

  const daysSinceLastSession = (now - lastSessionAt) / MS_PER_DAY;
  if (daysSinceLastSession < 0 || daysSinceLastSession > MAX_DAYS_SINCE_LAST_SESSION) {
    return null;
  }

  const lastWorkingSets = lastSessionSets.filter((set) => {
    if (!set || !isSetCompleted(set) || !isWorkingSet(set)) {
      return false;
    }
    const weightKg = Number(set.weightKg);
    const reps = Number(set.reps);
    return Number.isFinite(weightKg) && weightKg > 0 && Number.isFinite(reps) && reps >= 1;
  });

  if (lastWorkingSets.length === 0) {
    return null;
  }

  const matchedLastSets: ProgressionSet[] = [];

  if (plannedSets !== undefined) {
    if (plannedSets.length === 0) {
      return null;
    }
    for (let i = 0; i < plannedSets.length; i++) {
      const planSet = plannedSets[i];
      if (!planSet || planSet.repMode !== 'reps_range') {
        return null;
      }
      const planRepMax = Number(planSet.repMax);
      if (!Number.isFinite(planRepMax) || planRepMax <= 0) {
        return null;
      }
      const lastSet = lastWorkingSets[i];
      if (!lastSet) {
        return null;
      }
      if (Number(lastSet.reps) < planRepMax) {
        return null;
      }
      matchedLastSets.push(lastSet);
    }
  } else {
    const expectedCount = Number(plannedRangeSetCount);
    if (!Number.isFinite(expectedCount) || expectedCount <= 0) {
      return null;
    }
    const validSets = lastWorkingSets.filter((set) => {
      if (set.repMode !== 'reps_range') {
        return false;
      }
      const repMax = Number(set.repMax);
      return Number.isFinite(repMax) && repMax > 0;
    });

    if (validSets.length === 0 || validSets.length < expectedCount) {
      return null;
    }

    const setsToCheck = validSets.slice(0, expectedCount);
    for (const set of setsToCheck) {
      if (Number(set.reps) < Number(set.repMax)) {
        return null;
      }
    }
    matchedLastSets.push(...setsToCheck);
  }

  const maxWeightKg = Math.max(...matchedLastSets.map((set) => Number(set.weightKg)));
  const currentLoadKg = round2(maxWeightKg);
  const cleanIncrementKg = round2(incrementKg);
  const suggestedLoadKg = round2(currentLoadKg + cleanIncrementKg);

  if (currentSessionSets && currentSessionSets.length > 0) {
    const alreadyProgressed = currentSessionSets.some((set) => {
      if (!set || !isWorkingSet(set)) {
        return false;
      }
      const weightKg = Number(set.weightKg);
      if (!Number.isFinite(weightKg) || weightKg <= 0) {
        return false;
      }
      return isLoadAtLeast(weightKg, suggestedLoadKg);
    });
    if (alreadyProgressed) {
      return null;
    }
  }

  return {
    currentLoadKg,
    suggestedLoadKg,
    incrementKg: cleanIncrementKg,
  };
}
