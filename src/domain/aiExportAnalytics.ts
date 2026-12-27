import { isDumbbellEquipment } from './exerciseCatalog';
import {
  calcEstimated1RM,
  DEFAULT_MAX_1RM_REPS,
  isExcludedFrom1RM,
  type OneRMFormula,
} from './progressMath';

const MS_DAY = 24 * 60 * 60 * 1000;

export interface AnalyticsSetInput {
  weightKg: number;
  reps: number;
  isWarmup: boolean;
  type: string;
}

export interface AnalyticsExerciseInput {
  exerciseId: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  sets: AnalyticsSetInput[];
}

export interface AnalyticsSessionInput {
  id: string;
  timestamp: number;
  exercises: AnalyticsExerciseInput[];
}

export type E1rmTrendDirection = 'up' | 'down' | 'flat' | 'single';

export interface E1rmTrend30dItem {
  exerciseId: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  sessionCount: number;
  startE1rmKg: number;
  endE1rmKg: number;
  peakE1rmKg: number;
  deltaKg: number | null;
  deltaPercent: number | null;
  direction: E1rmTrendDirection;
}

export interface WeeklyMuscleSetsItem {
  muscleGroup: string;
  validSets: number;
  sessionCount: number;
  volumeKg: number;
}

export interface StagnantExerciseItem {
  exerciseId: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  consecutiveSessions: number;
  lastBestSet: {
    weightKg: number;
    reps: number;
    e1rmKg: number;
  };
  lastSessionDate: number;
}

export interface ComputeAiAnalyticsOptions {
  referenceTs: number;
  oneRmFormula?: OneRMFormula;
  maxReps?: number;
  maxTrendExercises?: number;
  minStagnantSessions?: number;
}

function getWorkingSetScore(
  weightKg: number,
  reps: number,
  type: string,
  formula: OneRMFormula,
  maxReps: number
): number {
  if (weightKg > 0 && reps > 0 && reps <= maxReps && !isExcludedFrom1RM(type)) {
    const e1rm = calcEstimated1RM(weightKg, reps, formula, type, maxReps);
    if (e1rm > 0) return e1rm;
  }
  if (weightKg > 0) {
    return weightKg * reps;
  }
  return reps;
}

/**
 * Calcula a tendência de e1RM dos últimos 30 dias para os exercícios principais.
 */
export function computeE1rmTrends30d(
  sessions: AnalyticsSessionInput[],
  options: ComputeAiAnalyticsOptions
): E1rmTrend30dItem[] {
  const {
    referenceTs,
    oneRmFormula = 'epley',
    maxReps = DEFAULT_MAX_1RM_REPS,
    maxTrendExercises = 10,
  } = options;

  const windowStartTs = referenceTs - 30 * MS_DAY;
  const recentSessions = sessions
    .filter((s) => s.timestamp >= windowStartTs && s.timestamp <= referenceTs)
    .sort((a, b) => a.timestamp - b.timestamp);

  const acc = new Map<
    string,
    {
      exerciseId: string;
      name: string;
      muscleGroup: string;
      equipment: string;
      validSetsCount: number;
      totalVolumeKg: number;
      sessionPeaks: Map<string, { timestamp: number; e1rmKg: number }>;
    }
  >();

  for (const sess of recentSessions) {
    for (const ex of sess.exercises) {
      const multiplier = isDumbbellEquipment(ex.equipment) ? 2 : 1;
      let bestE1rmInSession = 0;
      let validSetsInEx = 0;
      let volInEx = 0;

      for (const st of ex.sets) {
        if (st.isWarmup || st.type === 'warmup') continue;
        validSetsInEx += 1;
        if (st.weightKg > 0 && st.reps > 0) {
          volInEx += st.weightKg * multiplier * st.reps;
        }
        if (
          !isExcludedFrom1RM(st.type) &&
          st.weightKg > 0 &&
          st.reps >= 1 &&
          st.reps <= maxReps
        ) {
          const e1rm = calcEstimated1RM(st.weightKg, st.reps, oneRmFormula, st.type, maxReps);
          if (e1rm > bestE1rmInSession) {
            bestE1rmInSession = e1rm;
          }
        }
      }

      if (bestE1rmInSession <= 0) continue;

      let entry = acc.get(ex.exerciseId);
      if (!entry) {
        entry = {
          exerciseId: ex.exerciseId,
          name: ex.name,
          muscleGroup: ex.muscleGroup,
          equipment: ex.equipment,
          validSetsCount: 0,
          totalVolumeKg: 0,
          sessionPeaks: new Map(),
        };
        acc.set(ex.exerciseId, entry);
      }

      entry.validSetsCount += validSetsInEx;
      entry.totalVolumeKg += volInEx;

      const existing = entry.sessionPeaks.get(sess.id);
      if (!existing || bestE1rmInSession > existing.e1rmKg) {
        entry.sessionPeaks.set(sess.id, {
          timestamp: sess.timestamp,
          e1rmKg: bestE1rmInSession,
        });
      }
    }
  }

  const items: Array<
    E1rmTrend30dItem & { validSetsCount: number; totalVolumeKg: number }
  > = [];

  for (const entry of acc.values()) {
    const ordered = Array.from(entry.sessionPeaks.values()).sort(
      (a, b) => a.timestamp - b.timestamp
    );
    if (ordered.length === 0) continue;

    const sessionCount = ordered.length;
    const startE1rmKg = ordered[0].e1rmKg;
    const endE1rmKg = ordered[ordered.length - 1].e1rmKg;
    const peakE1rmKg = ordered.reduce((max, item) => Math.max(max, item.e1rmKg), 0);

    let deltaKg: number | null = null;
    let deltaPercent: number | null = null;
    let direction: E1rmTrendDirection = 'single';

    if (sessionCount >= 2) {
      deltaKg = Math.round((endE1rmKg - startE1rmKg) * 10) / 10;
      deltaPercent =
        startE1rmKg > 0
          ? Math.round(((endE1rmKg - startE1rmKg) / startE1rmKg) * 1000) / 10
          : null;
      if (deltaKg >= 0.5) {
        direction = 'up';
      } else if (deltaKg <= -0.5) {
        direction = 'down';
      } else {
        direction = 'flat';
      }
    }

    items.push({
      exerciseId: entry.exerciseId,
      name: entry.name,
      muscleGroup: entry.muscleGroup,
      equipment: entry.equipment,
      sessionCount,
      startE1rmKg,
      endE1rmKg,
      peakE1rmKg,
      deltaKg,
      deltaPercent,
      direction,
      validSetsCount: entry.validSetsCount,
      totalVolumeKg: entry.totalVolumeKg,
    });
  }

  // Prioriza exercícios principais (múltiplas sessões > maior frequência > maior volume)
  items.sort((a, b) => {
    const aMulti = a.sessionCount >= 2 ? 1 : 0;
    const bMulti = b.sessionCount >= 2 ? 1 : 0;
    if (bMulti !== aMulti) return bMulti - aMulti;
    if (b.sessionCount !== a.sessionCount) return b.sessionCount - a.sessionCount;
    if (b.validSetsCount !== a.validSetsCount) return b.validSetsCount - a.validSetsCount;
    if (b.totalVolumeKg !== a.totalVolumeKg) return b.totalVolumeKg - a.totalVolumeKg;
    return a.name.localeCompare(b.name, 'pt-BR');
  });

  return items
    .slice(0, maxTrendExercises)
    .map(({ validSetsCount: _v, totalVolumeKg: _t, ...rest }) => rest);
}

/**
 * Conta séries válidas por grupo muscular na semana (últimos 7 dias).
 */
export function computeWeeklyMuscleSets(
  sessions: AnalyticsSessionInput[],
  referenceTs: number
): WeeklyMuscleSetsItem[] {
  const windowStartTs = referenceTs - 7 * MS_DAY;
  const acc = new Map<
    string,
    { validSets: number; sessionIds: Set<string>; volumeKg: number }
  >();

  for (const sess of sessions) {
    if (sess.timestamp < windowStartTs || sess.timestamp > referenceTs) continue;
    for (const ex of sess.exercises) {
      const multiplier = isDumbbellEquipment(ex.equipment) ? 2 : 1;
      for (const st of ex.sets) {
        if (st.isWarmup || st.type === 'warmup') continue;

        let entry = acc.get(ex.muscleGroup);
        if (!entry) {
          entry = { validSets: 0, sessionIds: new Set(), volumeKg: 0 };
          acc.set(ex.muscleGroup, entry);
        }

        entry.validSets += 1;
        entry.sessionIds.add(sess.id);
        if (st.weightKg > 0 && st.reps > 0) {
          entry.volumeKg += st.weightKg * multiplier * st.reps;
        }
      }
    }
  }

  return Array.from(acc.entries())
    .map(([muscleGroup, info]) => ({
      muscleGroup,
      validSets: info.validSets,
      sessionCount: info.sessionIds.size,
      volumeKg: Math.round(info.volumeKg * 100) / 100,
    }))
    .sort(
      (a, b) =>
        b.validSets - a.validSets ||
        b.volumeKg - a.volumeKg ||
        a.muscleGroup.localeCompare(b.muscleGroup, 'pt-BR')
    );
}

/**
 * Detecta exercícios estagnados (N+ sessões seguidas sem progressão de carga ou repetições).
 */
export function computeStagnantExercises(
  sessions: AnalyticsSessionInput[],
  options: Pick<
    ComputeAiAnalyticsOptions,
    'oneRmFormula' | 'maxReps' | 'minStagnantSessions'
  > = {}
): StagnantExerciseItem[] {
  const {
    oneRmFormula = 'epley',
    maxReps = DEFAULT_MAX_1RM_REPS,
    minStagnantSessions = 3,
  } = options;

  const acc = new Map<
    string,
    {
      exerciseId: string;
      name: string;
      muscleGroup: string;
      equipment: string;
      sessionBests: Map<
        string,
        {
          sessionTime: number;
          weightKg: number;
          reps: number;
          e1rmKg: number;
          score: number;
        }
      >;
    }
  >();

  for (const sess of sessions) {
    for (const ex of sess.exercises) {
      for (const st of ex.sets) {
        if (st.isWarmup || isExcludedFrom1RM(st.type) || st.reps < 1) {
          continue;
        }

        let entry = acc.get(ex.exerciseId);
        if (!entry) {
          entry = {
            exerciseId: ex.exerciseId,
            name: ex.name,
            muscleGroup: ex.muscleGroup,
            equipment: ex.equipment,
            sessionBests: new Map(),
          };
          acc.set(ex.exerciseId, entry);
        }

        const score = getWorkingSetScore(
          st.weightKg,
          st.reps,
          st.type,
          oneRmFormula,
          maxReps
        );
        const existing = entry.sessionBests.get(sess.id);
        if (!existing || score > existing.score) {
          const e1rmKg =
            !isExcludedFrom1RM(st.type) && st.weightKg > 0 && st.reps <= maxReps
              ? calcEstimated1RM(st.weightKg, st.reps, oneRmFormula, st.type, maxReps)
              : 0;
          entry.sessionBests.set(sess.id, {
            sessionTime: sess.timestamp,
            weightKg: st.weightKg,
            reps: st.reps,
            e1rmKg,
            score,
          });
        }
      }
    }
  }

  const stagnant: StagnantExerciseItem[] = [];

  for (const entry of acc.values()) {
    const ordered = Array.from(entry.sessionBests.values()).sort(
      (a, b) => a.sessionTime - b.sessionTime
    );
    if (ordered.length < minStagnantSessions) continue;

    let consecutiveSessions = 1;
    for (let i = ordered.length - 1; i >= 1; i--) {
      const curr = ordered[i];
      const prev = ordered[i - 1];
      const progressed =
        curr.weightKg > prev.weightKg ||
        (curr.weightKg >= prev.weightKg && curr.reps > prev.reps) ||
        (curr.e1rmKg > 0 && prev.e1rmKg > 0 && curr.e1rmKg > prev.e1rmKg);
      if (progressed) {
        break;
      }
      consecutiveSessions += 1;
    }

    if (consecutiveSessions >= minStagnantSessions) {
      const last = ordered[ordered.length - 1];
      stagnant.push({
        exerciseId: entry.exerciseId,
        name: entry.name,
        muscleGroup: entry.muscleGroup,
        equipment: entry.equipment,
        consecutiveSessions,
        lastBestSet: {
          weightKg: last.weightKg,
          reps: last.reps,
          e1rmKg: last.e1rmKg,
        },
        lastSessionDate: last.sessionTime,
      });
    }
  }

  return stagnant.sort(
    (a, b) =>
      b.consecutiveSessions - a.consecutiveSessions ||
      b.lastSessionDate - a.lastSessionDate ||
      a.name.localeCompare(b.name, 'pt-BR')
  );
}
