import { getExpoDb } from './client';
import {
  isDumbbellEquipment,
  normalizeEquipmentName,
  normalizeMuscleName,
} from '../domain/exerciseCatalog';
import { getCurrentWeekDays } from '../domain/home';

function sanitizeLabel(value: string | null | undefined, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/\s+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizeOptionalEquipment(value: string | null | undefined): string {
  if (typeof value !== 'string') return '';
  const cleaned = value.replace(/\s+/g, ' ').trim();
  return cleaned.length > 0 ? normalizeEquipmentName(cleaned) : '';
}

function resolveValidTimestamp(...candidates: (number | null | undefined)[]): number {
  for (const ts of candidates) {
    if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
      return ts;
    }
  }
  return 0;
}
import {
  calcEpley1RM,
  calcBrzycki1RM,
  calcEstimated1RM,
  isExcludedFrom1RM,
  clampMaxReps,
  DEFAULT_MAX_1RM_REPS,
  calcVolumeDeltaPercent,
  calcMuscleSetsDistribution,
  calcWeeklyStreak,
  MuscleDistributionItem,
  type OneRMFormula,
} from '../domain/progressMath';
import {
  computeE1rmTrends30d,
  computeStagnantExercises,
  computeWeeklyMuscleSets,
  type AnalyticsSessionInput,
  type E1rmTrend30dItem,
  type StagnantExerciseItem,
  type WeeklyMuscleSetsItem,
} from '../domain/aiExportAnalytics';

export type WeightUnit = 'kg' | 'lb';
export type QuickPeriod = '7d' | '30d' | '90d' | 'tudo';

export interface CustomDateRange {
  startTs: number;
  endTs: number;
  label: string;
}

export type PeriodFilter = QuickPeriod | CustomDateRange;

export function isCustomDateRange(filter: PeriodFilter): filter is CustomDateRange {
  return typeof filter === 'object' && filter !== null && 'startTs' in filter && 'endTs' in filter;
}

export interface SessionHistoryItem {
  id: string;
  name: string;
  workoutId?: string | null;
  groupId?: string | null;
  startedAt: number;
  endedAt: number;
  durationMin: number;
  volumeKg: number;
  hasPr: boolean;
}

export interface ProgressGroupFilterOption {
  id: string;
  name: string;
  isActive: boolean;
}

export interface ProgressWorkoutFilterOption {
  id: string;
  groupId: string;
  name: string;
}

export interface ProgressExerciseFilterOption {
  id: string;
  name: string;
  muscleGroup: string;
  workoutIds: string[];
  groupIds: string[];
}

export interface ProgressEvolutionPoint {
  sessionId: string;
  workoutId: string | null;
  workoutName: string;
  date: number;
  durationMin: number;
  volumeKg: number;
  validSetsCount: number;
  epley1rmKg?: number;
  brzycki1rmKg?: number;
  bestWeightKg?: number;
  bestReps?: number;
}

export interface PRItem {
  exerciseId: string;
  exerciseName: string;
  muscleGroup: string;
  equipment: string;
  weight: number;
  reps: number;
  date: number;
  e1rmKg: number;
}

export interface DayBarItem {
  index: number;
  label: string;
  dayOfMonth: number;
  volumeKg: number;
  isToday: boolean;
  hasWorkout: boolean;
  workoutName: string;
  durationMin: number;
}

export interface Exercise1RMPoint {
  sessionId: string;
  date: number;
  epley1rmKg: number;
  brzycki1rmKg: number;
  bestWeightKg: number;
  bestReps: number;
}

export interface StrengthProgressionItem {
  exerciseId: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  currentE1rmKg: number;
  deltaKg: number;
  currentBrzycki1rmKg?: number;
  brzyckiDeltaKg?: number;
  bestWeightKg: number;
  bestReps: number;
  sessionCount: number;
  history?: Exercise1RMPoint[];
}

export interface ProgressScreenData {
  unit: WeightUnit;
  sessions: SessionHistoryItem[];
  prs: PRItem[];
  weeklyBars: DayBarItem[];
  frequencyGoal: number;
  weeklyStreak: number;
  // Métricas do período selecionado
  periodVolumeKg: number;
  previousPeriodVolumeKg: number | null;
  previousPeriodWorkoutCount: number;
  volumeDeltaPercent: number | null;
  periodComparisonLabel: string | null;
  periodValidSetsCount: number;
  periodDurationMin: number;
  periodWorkoutCount: number;
  // Séries por músculo
  muscleDistribution: MuscleDistributionItem[];
  // Evolução de força (1RM estimado)
  strengthProgression: StrengthProgressionItem[];
  // Filtro e gráfico de evolução por Grupo / Treino / Exercício
  groupFilterOptions?: ProgressGroupFilterOption[];
  workoutFilterOptions?: ProgressWorkoutFilterOption[];
  exerciseFilterOptions?: ProgressExerciseFilterOption[];
  evolutionPoints?: ProgressEvolutionPoint[];
}

export interface ProgressFilterParams {
  groupId?: string | null;
  workoutId?: string | null;
  exerciseId?: string | null;
  maxReps?: number;
}

/**
 * Atualiza a meta semanal de treinos nas configurações (1 a 7 dias).
 */
export function updateWeeklyGoal(goal: number): number {
  const clamped = Math.min(7, Math.max(1, Math.round(goal)));
  const rawDb = getExpoDb();
  rawDb.runSync('UPDATE settings SET weekly_goal = ? WHERE id = 1', [clamped]);
  return clamped;
}

/**
 * Carrega todos os dados necessários para a tela de Progresso com base no período selecionado.
 */
export function getProgressScreenData(
  period: PeriodFilter = '7d',
  referenceDate: Date = new Date(),
  filters?: ProgressFilterParams
): ProgressScreenData {
  const rawDb = getExpoDb();
  const now = referenceDate.getTime();

  // 1. Unidade configurada, meta semanal explícita e teto de reps para 1RM
  let unit: WeightUnit = 'kg';
  let customWeeklyGoal: number | null = null;
  let maxReps = filters?.maxReps !== undefined ? clampMaxReps(filters.maxReps) : DEFAULT_MAX_1RM_REPS;
  try {
    const sRows = rawDb.getAllSync<{
      unit?: string;
      weekly_goal?: number | null;
      one_rm_max_reps?: number | null;
    }>('SELECT unit, weekly_goal, one_rm_max_reps FROM settings WHERE id = 1 LIMIT 1');
    if (sRows.length > 0) {
      if (sRows[0].unit === 'lb') {
        unit = 'lb';
      }
      if (
        typeof sRows[0].weekly_goal === 'number' &&
        Number.isFinite(sRows[0].weekly_goal) &&
        sRows[0].weekly_goal >= 1
      ) {
        customWeeklyGoal = Math.min(7, Math.max(1, Math.floor(sRows[0].weekly_goal)));
      }
      if (filters?.maxReps === undefined && sRows[0].one_rm_max_reps != null) {
        maxReps = clampMaxReps(sRows[0].one_rm_max_reps);
      }
    }
  } catch {
    // fallback kg / 12 reps
  }

  // 2. Meta de frequência semanal (settings.weekly_goal -> grupo ativo -> padrão 3)
  let frequencyGoal = customWeeklyGoal ?? 3;
  if (customWeeklyGoal === null) {
    try {
      const gRows = rawDb.getAllSync<{ frequency_days?: number | null }>(
        'SELECT frequency_days FROM groups WHERE is_active = 1 LIMIT 1'
      );
      if (gRows.length > 0 && gRows[0].frequency_days && gRows[0].frequency_days > 0) {
        frequencyGoal = Math.min(7, Math.max(1, Math.floor(gRows[0].frequency_days)));
      }
    } catch {
      // fallback 3
    }
  }

  // 2.1 Opções de filtro por Grupo e Treino
  let groupFilterOptions: ProgressGroupFilterOption[] = [];
  let workoutFilterOptions: ProgressWorkoutFilterOption[] = [];
  try {
    const grpRows = rawDb.getAllSync<{
      id: string;
      name: string;
      is_active: number | null;
    }>(
      `SELECT id, name, is_active
       FROM groups
       ORDER BY is_active DESC, position ASC, name ASC`
    );
    groupFilterOptions = grpRows.map((g) => ({
      id: g.id,
      name: sanitizeLabel(g.name, 'Grupo sem nome'),
      isActive: Boolean(g.is_active),
    }));

    const wrkRows = rawDb.getAllSync<{
      id: string;
      group_id: string | null;
      name: string;
    }>(
      `SELECT id, group_id, name
       FROM workouts
       WHERE group_id IS NOT NULL AND is_active = 1
       ORDER BY position ASC, name ASC`
    );
    workoutFilterOptions = wrkRows
      .filter((w): w is { id: string; group_id: string; name: string } => Boolean(w.group_id))
      .map((w) => ({
        id: w.id,
        groupId: w.group_id,
        name: sanitizeLabel(w.name, 'Treino sem nome'),
      }));
  } catch {
    groupFilterOptions = [];
    workoutFilterOptions = [];
  }

  // 3. Buscar todas as sessões concluídas
  const sessionRows = rawDb.getAllSync<{
    id: string;
    workout_id: string | null;
    group_id: string | null;
    name_snapshot: string;
    started_at: number;
    ended_at: number | null;
    has_pr: number;
  }>(
    `SELECT 
      s.id,
      s.workout_id,
      w.group_id,
      s.name_snapshot,
      s.started_at,
      s.ended_at,
      EXISTS (
        SELECT 1 
        FROM session_exercises se 
        JOIN sets st ON st.session_exercise_id = se.id
        WHERE se.session_id = s.id 
          AND (st.is_pr_weight = 1 OR st.is_pr_volume = 1)
          AND (st.type IS NULL OR (st.type != 'warmup' AND st.type != 'drop'))
          AND (st.is_warmup = 0 OR st.is_warmup IS NULL)
          AND st.completed_at IS NOT NULL
      ) AS has_pr
     FROM sessions s
     LEFT JOIN workouts w ON s.workout_id = w.id
     WHERE s.status = 'completed'
     ORDER BY COALESCE(s.ended_at, s.started_at) DESC`
  );

  // 4. Buscar todas as séries concluídas válidas para volume (Halteres = 2×)
  const setRows = rawDb.getAllSync<{
    session_id: string;
    workout_id: string | null;
    group_id: string | null;
    exercise_id: string;
    exercise_name: string;
    muscle_group: string;
    equipment: string;
    weight: number;
    reps: number;
    type: string | null;
    is_warmup: number | null;
  }>(
    `SELECT 
      se.session_id,
      s.workout_id,
      w.group_id,
      se.exercise_id,
      e.name AS exercise_name,
      e.muscle_group,
      e.equipment,
      st.weight,
      st.reps,
      st.type,
      st.is_warmup
     FROM session_exercises se
     JOIN exercises e ON se.exercise_id = e.id
     JOIN sets st ON st.session_exercise_id = se.id
     JOIN sessions s ON se.session_id = s.id
     LEFT JOIN workouts w ON s.workout_id = w.id
     WHERE s.status = 'completed'
       AND st.completed_at IS NOT NULL
       AND (st.is_warmup = 0 OR st.is_warmup IS NULL)
       AND (st.type IS NULL OR st.type != 'warmup')`
  );

  // Mapa de volume total por sessão (Halteres multiplicam por 2)
  // E contagem de séries válidas por sessão + por (sessão, exercício)
  const sessionVolumeMap = new Map<string, number>();
  const sessionValidSetsMap = new Map<string, number>();
  const sessionExerciseVolumeMap = new Map<string, number>();
  const sessionExerciseSetsMap = new Map<string, number>();
  const exerciseFilterBuilder = new Map<
    string,
    { name: string; muscleGroup: string; workoutIds: Set<string>; groupIds: Set<string> }
  >();

  for (const r of setRows) {
    const isDumbbell = isDumbbellEquipment(r.equipment);
    const multiplier = isDumbbell ? 2 : 1;
    const w = Number(r.weight) || 0;
    const reps = Number(r.reps) || 0;
    const setVol = w > 0 && reps > 0 ? w * multiplier * reps : 0;

    if (setVol > 0) {
      sessionVolumeMap.set(r.session_id, (sessionVolumeMap.get(r.session_id) || 0) + setVol);
    }
    sessionValidSetsMap.set(r.session_id, (sessionValidSetsMap.get(r.session_id) || 0) + 1);

    const exKey = `${r.session_id}::${r.exercise_id}`;
    if (setVol > 0) {
      sessionExerciseVolumeMap.set(exKey, (sessionExerciseVolumeMap.get(exKey) || 0) + setVol);
    }
    sessionExerciseSetsMap.set(exKey, (sessionExerciseSetsMap.get(exKey) || 0) + 1);

    let exEntry = exerciseFilterBuilder.get(r.exercise_id);
    if (!exEntry) {
      exEntry = {
        name: sanitizeLabel(r.exercise_name, 'Exercício sem nome'),
        muscleGroup: normalizeMuscleName(r.muscle_group),
        workoutIds: new Set<string>(),
        groupIds: new Set<string>(),
      };
      exerciseFilterBuilder.set(r.exercise_id, exEntry);
    }
    if (r.workout_id) exEntry.workoutIds.add(r.workout_id);
    if (r.group_id) exEntry.groupIds.add(r.group_id);
  }

  // Também inclui exercícios planejados nos treinos ativos (mesmo sem sessões concluídas ainda)
  try {
    const plannedExRows = rawDb.getAllSync<{
      exercise_id: string;
      exercise_name: string;
      muscle_group: string;
      workout_id: string;
      group_id: string | null;
    }>(
      `SELECT 
        we.exercise_id,
        e.name AS exercise_name,
        e.muscle_group,
        we.workout_id,
        w.group_id
       FROM workout_exercises we
       JOIN exercises e ON we.exercise_id = e.id
       JOIN workouts w ON we.workout_id = w.id
       WHERE w.is_active = 1`
    );
    for (const r of plannedExRows) {
      let exEntry = exerciseFilterBuilder.get(r.exercise_id);
      if (!exEntry) {
        exEntry = {
          name: sanitizeLabel(r.exercise_name, 'Exercício sem nome'),
          muscleGroup: normalizeMuscleName(r.muscle_group),
          workoutIds: new Set<string>(),
          groupIds: new Set<string>(),
        };
        exerciseFilterBuilder.set(r.exercise_id, exEntry);
      }
      if (r.workout_id) exEntry.workoutIds.add(r.workout_id);
      if (r.group_id) exEntry.groupIds.add(r.group_id);
    }
  } catch {
    // ignora falha opcional
  }

  const exerciseFilterOptions: ProgressExerciseFilterOption[] = Array.from(
    exerciseFilterBuilder.entries()
  )
    .map(([id, info]) => ({
      id,
      name: info.name,
      muscleGroup: info.muscleGroup,
      workoutIds: Array.from(info.workoutIds),
      groupIds: Array.from(info.groupIds),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  const sessionList: SessionHistoryItem[] = sessionRows.map((s) => {
    const started = resolveValidTimestamp(s.started_at);
    const rawEnded = resolveValidTimestamp(s.ended_at, started);
    const ended = started > 0 && rawEnded < started ? started : rawEnded;
    const durMin =
      started > 0 && ended >= started
        ? Math.max(1, Math.round(Math.max(60000, ended - started) / 60000))
        : 1;
    const vol = sessionVolumeMap.get(s.id) || 0;
    return {
      id: s.id,
      name: sanitizeLabel(s.name_snapshot, 'Treino sem nome'),
      workoutId: s.workout_id ?? null,
      groupId: s.group_id ?? null,
      startedAt: started,
      endedAt: ended,
      durationMin: durMin,
      volumeKg: Math.round(vol * 100) / 100,
      hasPr: Boolean(s.has_pr),
    };
  });

  // 5. Filtros de período (7d | 30d | 90d | tudo | intervalo personalizado)
  const MS_DAY = 24 * 60 * 60 * 1000;
  let startTs: number | null = null;
  let endTs: number | null = null;
  let prevStartTs: number | null = null;
  let prevEndTs: number | null = null;
  let periodComparisonLabel: string | null = null;

  if (isCustomDateRange(period)) {
    startTs = period.startTs;
    endTs = period.endTs;
    const diffDays = Math.max(1, Math.round((endTs - startTs) / MS_DAY));
    prevStartTs = startTs - diffDays * MS_DAY;
    prevEndTs = startTs;
    periodComparisonLabel = `${diffDays}d ant.`;
  } else if (period === '7d') {
    startTs = now - 7 * MS_DAY;
    endTs = now;
    prevStartTs = now - 14 * MS_DAY;
    prevEndTs = now - 7 * MS_DAY;
    periodComparisonLabel = '7d ant.';
  } else if (period === '30d') {
    startTs = now - 30 * MS_DAY;
    endTs = now;
    prevStartTs = now - 60 * MS_DAY;
    prevEndTs = now - 30 * MS_DAY;
    periodComparisonLabel = '30d ant.';
  } else if (period === '90d') {
    startTs = now - 90 * MS_DAY;
    endTs = now;
    prevStartTs = now - 180 * MS_DAY;
    prevEndTs = now - 90 * MS_DAY;
    periodComparisonLabel = '90d ant.';
  } else {
    // 'tudo'
    startTs = null;
    endTs = null;
    prevStartTs = null;
    prevEndTs = null;
    periodComparisonLabel = null;
  }

  const periodSessions = sessionList.filter((s) => {
    if (startTs !== null && s.endedAt < startTs) return false;
    if (endTs !== null && s.endedAt > endTs) return false;
    return true;
  });

  // 5.1 Pontos de evolução filtrados por Grupo, Treino e Exercício (ordem cronológica crescente)
  const activeGroupId = filters?.groupId ?? null;
  const activeWorkoutId = filters?.workoutId ?? null;
  const activeExerciseId = filters?.exerciseId ?? null;
  const evolutionPoints: ProgressEvolutionPoint[] = periodSessions
    .filter((s) => {
      if (activeGroupId && s.groupId !== activeGroupId) return false;
      if (activeWorkoutId && s.workoutId !== activeWorkoutId) return false;
      if (activeExerciseId && !sessionExerciseSetsMap.has(`${s.id}::${activeExerciseId}`)) {
        return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => (a.endedAt || a.startedAt) - (b.endedAt || b.startedAt))
    .map((s) => {
      const exKey = activeExerciseId ? `${s.id}::${activeExerciseId}` : null;
      const vol = exKey ? sessionExerciseVolumeMap.get(exKey) || 0 : s.volumeKg;
      const setsCount = exKey
        ? sessionExerciseSetsMap.get(exKey) || 0
        : sessionValidSetsMap.get(s.id) || 0;
      return {
        sessionId: s.id,
        workoutId: s.workoutId ?? null,
        workoutName: s.name,
        date: s.endedAt || s.startedAt,
        durationMin: s.durationMin,
        volumeKg: Math.round(vol * 100) / 100,
        validSetsCount: setsCount,
      };
    });

  const periodVolumeKg = periodSessions.reduce((acc, curr) => acc + curr.volumeKg, 0);
  const periodDurationMin = periodSessions.reduce((acc, curr) => acc + curr.durationMin, 0);
  const periodWorkoutCount = periodSessions.length;

  let periodValidSetsCount = 0;
  for (const s of periodSessions) {
    periodValidSetsCount += sessionValidSetsMap.get(s.id) || 0;
  }

  let previousPeriodVolumeKg: number | null = null;
  let previousPeriodWorkoutCount = 0;
  let volumeDeltaPercent: number | null = null;

  if (prevStartTs !== null && prevEndTs !== null) {
    const prevSessions = sessionList.filter(
      (s) => s.endedAt >= prevStartTs! && s.endedAt < prevEndTs!
    );
    previousPeriodWorkoutCount = prevSessions.length;
    previousPeriodVolumeKg = prevSessions.reduce((acc, curr) => acc + curr.volumeKg, 0);
    volumeDeltaPercent = calcVolumeDeltaPercent(periodVolumeKg, previousPeriodVolumeKg);
  }

  // 6. Atividade na semana (Seg a Dom) + Sequência semanal (Streak)
  const weekDays = getCurrentWeekDays(referenceDate);
  const dayBars: DayBarItem[] = weekDays.map((wd) => {
    const daysSessions = sessionList.filter((sess) => {
      const time = sess.endedAt || sess.startedAt;
      return time >= wd.startOfDay && time <= wd.endOfDay;
    });
    const dayVol = daysSessions.reduce((acc, curr) => acc + curr.volumeKg, 0);
    const dayDur = daysSessions.reduce((acc, curr) => acc + curr.durationMin, 0);
    const dayName =
      daysSessions.length > 0
        ? daysSessions.map((s) => s.name).join(', ')
        : 'Descanso';

    return {
      index: wd.index,
      label: wd.label,
      dayOfMonth: wd.dayOfMonth,
      volumeKg: dayVol,
      isToday: wd.isToday,
      hasWorkout: daysSessions.length > 0,
      workoutName: dayName,
      durationMin: dayDur,
    };
  });

  // Sequência semanal (Streak)
  const allSessionDates = sessionList.map((s) => s.endedAt || s.startedAt);
  const weeklyStreak = calcWeeklyStreak(allSessionDates, frequencyGoal, referenceDate);

  // 7. Séries por músculo (distribuição com Principal 1× e Secundário 0,5×)
  const muscleSetRows = rawDb.getAllSync<{
    completed_at: number | null;
    type: string | null;
    is_warmup: number | null;
    muscle_group: string;
    secondary_muscles: string;
    session_time: number;
  }>(
    `SELECT 
      st.completed_at,
      st.type,
      st.is_warmup,
      e.muscle_group,
      e.secondary_muscles,
      COALESCE(s.ended_at, s.started_at) AS session_time
     FROM sets st
     JOIN session_exercises se ON st.session_exercise_id = se.id
     JOIN exercises e ON se.exercise_id = e.id
     JOIN sessions s ON se.session_id = s.id
     WHERE s.status = 'completed'
       AND st.completed_at IS NOT NULL
       AND (st.is_warmup = 0 OR st.is_warmup IS NULL)
       AND (st.type IS NULL OR st.type != 'warmup')`
  );

  const filteredMuscleSets = muscleSetRows.filter((r) => {
    if (startTs !== null && r.session_time < startTs) return false;
    if (endTs !== null && r.session_time > endTs) return false;
    return true;
  });
  const muscleDistribution = calcMuscleSetsDistribution(filteredMuscleSets);

  // 8. Evolução de força (1RM estimado nos exercícios com >= 2 sessões)
  const e1rmSetRows = rawDb.getAllSync<{
    exercise_id: string;
    exercise_name: string;
    muscle_group: string;
    equipment: string;
    session_id: string;
    session_time: number;
    weight: number;
    reps: number;
    completed_at: number;
  }>(
    `SELECT 
      e.id AS exercise_id,
      e.name AS exercise_name,
      e.muscle_group,
      e.equipment,
      s.id AS session_id,
      COALESCE(s.ended_at, s.started_at) AS session_time,
      st.weight,
      st.reps,
      st.completed_at
     FROM sets st
     JOIN session_exercises se ON st.session_exercise_id = se.id
     JOIN exercises e ON se.exercise_id = e.id
     JOIN sessions s ON se.session_id = s.id
     WHERE s.status = 'completed'
       AND st.completed_at IS NOT NULL
       AND st.weight > 0
       AND st.reps >= 1
       AND (st.is_warmup = 0 OR st.is_warmup IS NULL)
       AND (st.type IS NULL OR (st.type != 'warmup' AND st.type != 'drop'))
     ORDER BY session_time ASC, st.completed_at ASC`
  );

  // Agrupar por exercício
  interface ExerciseSessionBest {
    sessionId: string;
    sessionTime: number;
    maxE1rmKg: number;
    maxBrzycki1rmKg: number;
    bestWeightKg: number;
    bestReps: number;
  }

  const exerciseMap = new Map<
    string,
    {
      name: string;
      muscleGroup: string;
      equipment: string;
      sessions: Map<string, ExerciseSessionBest>;
    }
  >();

  for (const r of e1rmSetRows) {
    let entry = exerciseMap.get(r.exercise_id);
    if (!entry) {
      entry = {
        name: sanitizeLabel(r.exercise_name, 'Exercício sem nome'),
        muscleGroup: normalizeMuscleName(r.muscle_group),
        equipment: sanitizeOptionalEquipment(r.equipment),
        sessions: new Map(),
      };
      exerciseMap.set(r.exercise_id, entry);
    }

    const setE1rm = calcEpley1RM(r.weight, r.reps, null, maxReps);
    const setBrzycki = calcBrzycki1RM(r.weight, r.reps, null, maxReps);
    if (setE1rm <= 0 || setBrzycki <= 0) continue;

    const existing = entry.sessions.get(r.session_id);
    if (!existing) {
      entry.sessions.set(r.session_id, {
        sessionId: r.session_id,
        sessionTime: r.session_time,
        maxE1rmKg: setE1rm,
        maxBrzycki1rmKg: setBrzycki,
        bestWeightKg: r.weight,
        bestReps: r.reps,
      });
    } else {
      if (setE1rm > existing.maxE1rmKg) {
        existing.maxE1rmKg = setE1rm;
        existing.bestWeightKg = r.weight;
        existing.bestReps = r.reps;
      }
      if (setBrzycki > existing.maxBrzycki1rmKg) {
        existing.maxBrzycki1rmKg = setBrzycki;
      }
    }
  }

  // Enriquecer evolutionPoints com 1RM estimado quando houver filtro de exercício
  if (activeExerciseId) {
    const activeExSessions = exerciseMap.get(activeExerciseId)?.sessions;
    if (activeExSessions) {
      for (const pt of evolutionPoints) {
        const sessBest = activeExSessions.get(pt.sessionId);
        if (sessBest) {
          pt.epley1rmKg = sessBest.maxE1rmKg;
          pt.brzycki1rmKg = sessBest.maxBrzycki1rmKg;
          pt.bestWeightKg = sessBest.bestWeightKg;
          pt.bestReps = sessBest.bestReps;
        }
      }
    }
  }

  // Filtrar exercícios com pelo menos 2 sessões distintas
  const eligibleProgression: StrengthProgressionItem[] = [];

  for (const [exerciseId, data] of exerciseMap.entries()) {
    if (data.sessions.size < 2) continue;

    // Ordena as sessões cronologicamente
    const chronoSessions = Array.from(data.sessions.values()).sort(
      (a, b) => a.sessionTime - b.sessionTime
    );

    // Se o filtro de período estiver ativo, tenta usar sessões do período ou compara com a primeira
    const periodSessionsForEx = chronoSessions.filter((s) => {
      if (startTs !== null && s.sessionTime < startTs) return false;
      if (endTs !== null && s.sessionTime > endTs) return false;
      return true;
    });

    let firstSession: ExerciseSessionBest;
    let recentSession: ExerciseSessionBest;
    let curveSessions: ExerciseSessionBest[];

    if (periodSessionsForEx.length >= 2) {
      firstSession = periodSessionsForEx[0];
      recentSession = periodSessionsForEx[periodSessionsForEx.length - 1];
      curveSessions = periodSessionsForEx;
    } else if (periodSessionsForEx.length === 1) {
      firstSession = chronoSessions[0];
      recentSession = periodSessionsForEx[0];
      curveSessions = chronoSessions;
    } else {
      firstSession = chronoSessions[0];
      recentSession = chronoSessions[chronoSessions.length - 1];
      curveSessions = chronoSessions;
    }

    const currentE1rmKg = recentSession.maxE1rmKg;
    const deltaKg = Math.round((currentE1rmKg - firstSession.maxE1rmKg) * 10) / 10;
    const currentBrzycki1rmKg = recentSession.maxBrzycki1rmKg;
    const brzyckiDeltaKg = Math.round((currentBrzycki1rmKg - firstSession.maxBrzycki1rmKg) * 10) / 10;

    const history: Exercise1RMPoint[] = curveSessions.map((s) => ({
      sessionId: s.sessionId,
      date: s.sessionTime,
      epley1rmKg: s.maxE1rmKg,
      brzycki1rmKg: s.maxBrzycki1rmKg,
      bestWeightKg: s.bestWeightKg,
      bestReps: s.bestReps,
    }));

    eligibleProgression.push({
      exerciseId,
      name: data.name,
      muscleGroup: data.muscleGroup,
      equipment: data.equipment,
      currentE1rmKg,
      deltaKg,
      currentBrzycki1rmKg,
      brzyckiDeltaKg,
      bestWeightKg: recentSession.bestWeightKg,
      bestReps: recentSession.bestReps,
      sessionCount: data.sessions.size,
      history,
    });
  }

  // Ordenar pelos exercícios mais frequentes (maior número de sessões com o exercício)
  eligibleProgression.sort((a, b) => b.sessionCount - a.sessionCount);
  const strengthProgression = eligibleProgression;

  // 9. Recordes pessoais (PRs) com e1rmKg
  const prRows = rawDb.getAllSync<{
    exercise_id: string;
    exercise_name: string;
    muscle_group: string;
    equipment: string;
    weight: number;
    reps: number;
    completed_at: number | null;
    ended_at: number | null;
    started_at: number;
  }>(
    `SELECT 
      e.id AS exercise_id,
      e.name AS exercise_name,
      e.muscle_group,
      e.equipment,
      st.weight,
      st.reps,
      st.completed_at,
      s.ended_at,
      s.started_at
     FROM sets st
     JOIN session_exercises se ON st.session_exercise_id = se.id
     JOIN exercises e ON se.exercise_id = e.id
     JOIN sessions s ON se.session_id = s.id
     WHERE s.status = 'completed'
       AND st.completed_at IS NOT NULL
       AND st.reps >= 1
       AND st.weight > 0
       AND (st.is_warmup = 0 OR st.is_warmup IS NULL)
       AND (st.type IS NULL OR (st.type != 'warmup' AND st.type != 'drop'))
     ORDER BY e.name ASC, st.weight DESC, st.reps DESC, st.completed_at ASC`
  );

  const prMap = new Map<string, PRItem>();
  for (const r of prRows) {
    if (!prMap.has(r.exercise_id)) {
      const weight = Number.isFinite(r.weight) && r.weight > 0 ? r.weight : 0;
      const reps = Number.isFinite(r.reps) && r.reps >= 1 ? Math.round(r.reps) : 0;
      if (weight <= 0 || reps <= 0) continue;
      const e1rm = calcEpley1RM(weight, reps, null, maxReps);
      prMap.set(r.exercise_id, {
        exerciseId: r.exercise_id,
        exerciseName: sanitizeLabel(r.exercise_name, 'Exercício sem nome'),
        muscleGroup: normalizeMuscleName(r.muscle_group),
        equipment: sanitizeOptionalEquipment(r.equipment),
        weight,
        reps,
        date: resolveValidTimestamp(r.completed_at, r.ended_at, r.started_at),
        e1rmKg: e1rm,
      });
    }
  }
  const prList = Array.from(prMap.values()).sort((a, b) => b.date - a.date);

  return {
    unit,
    sessions: sessionList,
    prs: prList,
    weeklyBars: dayBars,
    frequencyGoal,
    weeklyStreak,
    periodVolumeKg: Math.round(periodVolumeKg * 100) / 100,
    previousPeriodVolumeKg:
      previousPeriodVolumeKg !== null
        ? Math.round(previousPeriodVolumeKg * 100) / 100
        : null,
    previousPeriodWorkoutCount,
    volumeDeltaPercent,
    periodComparisonLabel,
    periodValidSetsCount,
    periodDurationMin,
    periodWorkoutCount,
    muscleDistribution,
    strengthProgression,
    groupFilterOptions,
    workoutFilterOptions,
    exerciseFilterOptions,
    evolutionPoints,
  };
}

export interface AiExportSetItem {
  index: number;
  weightKg: number;
  reps: number;
  rpe: number | null;
  isWarmup: boolean;
  type: string;
  dropPercent: number | null;
  techniqueConfig: string | null;
  subReps: string | null;
  isPrWeight: boolean;
  isPrVolume: boolean;
}

export interface AiExportExerciseItem {
  exerciseId: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  restS: number;
  note: string | null;
  supersetId: string | null;
  supersetType: string | null;
  sets: AiExportSetItem[];
}

export interface AiExportSessionItem {
  id: string;
  name: string;
  startedAt: number;
  endedAt: number;
  durationMin: number;
  note?: string | null;
  totalVolumeKg: number;
  validSetsCount: number;
  exercises: AiExportExerciseItem[];
}

export interface AiExportMuscleVolumeRow {
  muscleGroup: string;
  validSets: number;
  avgSetsPerWeek: number;
  volumeKg: number;
  percentOfTotal: number;
}

export interface AiExportBestSet {
  weightKg: number;
  reps: number;
  e1rmKg: number;
}

export type AiProgressionStatus = 'Evoluindo' | 'Estagnado' | 'Queda' | '1 sessão';

export interface AiExportExerciseProgressionRow {
  exerciseId: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  sessionCount: number;
  firstBestSet: AiExportBestSet;
  lastBestSet: AiExportBestSet;
  e1rmKg: number | null;
  status: AiProgressionStatus;
}

export interface AiExportPrItem {
  exerciseName: string;
  muscleGroup: string;
  equipment: string;
  weightKg: number;
  reps: number;
  date: number;
  e1rmKg: number | null;
  isPrWeight: boolean;
  isPrVolume: boolean;
}

export interface AiExportCardioItem {
  id: string;
  workoutSessionId: string | null;
  type: 'treadmill' | 'stairs' | 'bike';
  durationSeconds: number;
  stepsOrReps: number;
  source: 'pedometer' | 'accelerometer' | 'manual';
  speedKmh?: number | null;
  inclinePercent?: number | null;
  resistanceLevel?: number | null;
  notes?: string | null;
  createdAt: number;
}

export interface AiWorkoutExportData {
  unit: WeightUnit;
  oneRmFormula?: OneRMFormula;
  periodLabel: string;
  comparisonLabel: string | null;
  startDateTs: number;
  endDateTs: number;
  durationDays: number;
  activeFilterLabel: string;
  sessionCount: number;
  avgFrequencyPerWeek: number;
  avgDurationMin: number;
  totalVolumeKg: number;
  totalValidSets: number;
  previousPeriodVolumeKg: number | null;
  previousPeriodValidSets: number | null;
  volumeDeltaPercent: number | null;
  setsDeltaPercent: number | null;
  prs: AiExportPrItem[];
  muscleVolume: AiExportMuscleVolumeRow[];
  exerciseProgression: AiExportExerciseProgressionRow[];
  e1rmTrends30d?: E1rmTrend30dItem[];
  weeklyMuscleSets?: WeeklyMuscleSetsItem[];
  stagnantExercises?: StagnantExerciseItem[];
  sessions: AiExportSessionItem[];
  cardioLogs?: AiExportCardioItem[];
}

function getPeriodLabel(period: PeriodFilter): string {
  if (isCustomDateRange(period)) return period.label;
  if (period === '7d') return 'Últimos 7 dias';
  if (period === '30d') return 'Últimos 30 dias';
  if (period === '90d') return 'Últimos 90 dias';
  return 'Todo o histórico';
}

function getBestSetScore(
  set: { weightKg: number; reps: number; type?: string | null },
  formula: OneRMFormula = 'epley',
  maxReps: number = DEFAULT_MAX_1RM_REPS
): number {
  if (set.weightKg > 0 && set.reps > 0 && set.reps <= maxReps && !isExcludedFrom1RM(set.type)) {
    const e1rm = calcEstimated1RM(set.weightKg, set.reps, formula, set.type, maxReps);
    if (e1rm > 0) return e1rm;
  }
  if (set.weightKg > 0) {
    return set.weightKg * set.reps;
  }
  return set.reps;
}

function computeProgressionStatus(
  sessionCount: number,
  first: AiExportBestSet,
  last: AiExportBestSet,
  formula: OneRMFormula = 'epley',
  maxReps: number = DEFAULT_MAX_1RM_REPS
): AiProgressionStatus {
  if (sessionCount <= 1) return '1 sessão';

  if (
    first.weightKg > 0 &&
    last.weightKg > 0 &&
    first.reps <= maxReps &&
    last.reps <= maxReps &&
    first.e1rmKg > 0 &&
    last.e1rmKg > 0
  ) {
    const diff = last.e1rmKg - first.e1rmKg;
    if (diff >= 0.5) return 'Evoluindo';
    if (diff <= -0.5) return 'Queda';
    return 'Estagnado';
  }

  const firstScore = getBestSetScore(first, formula, maxReps);
  const lastScore = getBestSetScore(last, formula, maxReps);
  if (lastScore > firstScore) return 'Evoluindo';
  if (lastScore < firstScore) return 'Queda';
  return 'Estagnado';
}

/**
 * Carrega opções de Grupo e Treino para o filtro de escopo da exportação IA.
 */
export function getExportScopeOptions(): {
  groups: ProgressGroupFilterOption[];
  workouts: ProgressWorkoutFilterOption[];
} {
  const rawDb = getExpoDb();
  let groups: ProgressGroupFilterOption[] = [];
  let workouts: ProgressWorkoutFilterOption[] = [];

  try {
    const grpRows = rawDb.getAllSync<{
      id: string;
      name: string;
      is_active: number | null;
    }>(
      `SELECT id, name, is_active
       FROM groups
       ORDER BY is_active DESC, position ASC, name ASC`
    );
    groups = grpRows.map((g) => ({
      id: g.id,
      name: sanitizeLabel(g.name, 'Grupo sem nome'),
      isActive: Boolean(g.is_active),
    }));

    const wrkRows = rawDb.getAllSync<{
      id: string;
      group_id: string | null;
      name: string;
    }>(
      `SELECT id, group_id, name
       FROM workouts
       WHERE group_id IS NOT NULL AND is_active = 1
       ORDER BY position ASC, name ASC`
    );
    workouts = wrkRows
      .filter((w): w is { id: string; group_id: string; name: string } => Boolean(w.group_id))
      .map((w) => ({
        id: w.id,
        groupId: w.group_id,
        name: sanitizeLabel(w.name, 'Treino sem nome'),
      }));
  } catch {
    groups = [];
    workouts = [];
  }

  return { groups, workouts };
}

/**
 * Carrega todos os dados necessários para gerar a exportação completa em Markdown para IA.
 */
export function getAiWorkoutExportData(
  period: PeriodFilter = '30d',
  filters?: { groupId?: string | null; workoutId?: string | null },
  referenceDate: Date = new Date()
): AiWorkoutExportData {
  const rawDb = getExpoDb();
  const now = referenceDate.getTime();
  const MS_DAY = 24 * 60 * 60 * 1000;

  let unit: WeightUnit = 'kg';
  let maxReps = DEFAULT_MAX_1RM_REPS;
  let oneRmFormula: OneRMFormula = 'epley';
  try {
    const sRows = rawDb.getAllSync<{
      unit?: string;
      one_rm_max_reps?: number | null;
      one_rm_formula?: string | null;
    }>('SELECT unit, one_rm_max_reps, one_rm_formula FROM settings WHERE id = 1 LIMIT 1');
    if (sRows.length > 0) {
      if (sRows[0].unit === 'lb') {
        unit = 'lb';
      }
      if (sRows[0].one_rm_max_reps != null) {
        maxReps = clampMaxReps(sRows[0].one_rm_max_reps);
      }
      if (sRows[0].one_rm_formula === 'brzycki') {
        oneRmFormula = 'brzycki';
      }
    }
  } catch {
    // fallback kg / defaults
  }

  const activeGroupId = filters?.groupId ?? null;
  const activeWorkoutId = filters?.workoutId ?? null;

  let groupName: string | null = null;
  let workoutName: string | null = null;
  try {
    if (activeGroupId) {
      const gRows = rawDb.getAllSync<{ name: string }>(
        'SELECT name FROM groups WHERE id = ? LIMIT 1',
        [activeGroupId]
      );
      if (gRows.length > 0) {
        groupName = sanitizeLabel(gRows[0].name, 'Grupo');
      }
    }
    if (activeWorkoutId) {
      const wRows = rawDb.getAllSync<{ name: string }>(
        'SELECT name FROM workouts WHERE id = ? LIMIT 1',
        [activeWorkoutId]
      );
      if (wRows.length > 0) {
        workoutName = sanitizeLabel(wRows[0].name, 'Treino');
      }
    }
  } catch {
    // ignora falha opcional
  }

  const activeFilterLabel =
    groupName && workoutName
      ? `${groupName} · ${workoutName}`
      : workoutName || groupName || 'Todos os treinos';

  let startTs: number | null = null;
  let endTs: number | null = null;
  let prevStartTs: number | null = null;
  let prevEndTs: number | null = null;
  let comparisonLabel: string | null = null;
  let durationDays = 1;

  if (isCustomDateRange(period)) {
    startTs = period.startTs;
    endTs = period.endTs;
    durationDays = Math.max(1, Math.round((endTs - startTs) / MS_DAY));
    prevStartTs = startTs - durationDays * MS_DAY;
    prevEndTs = startTs;
    comparisonLabel = `${durationDays}d ant.`;
  } else if (period === '7d') {
    startTs = now - 7 * MS_DAY;
    endTs = now;
    durationDays = 7;
    prevStartTs = now - 14 * MS_DAY;
    prevEndTs = startTs;
    comparisonLabel = '7d ant.';
  } else if (period === '30d') {
    startTs = now - 30 * MS_DAY;
    endTs = now;
    durationDays = 30;
    prevStartTs = now - 60 * MS_DAY;
    prevEndTs = startTs;
    comparisonLabel = '30d ant.';
  } else if (period === '90d') {
    startTs = now - 90 * MS_DAY;
    endTs = now;
    durationDays = 90;
    prevStartTs = now - 180 * MS_DAY;
    prevEndTs = startTs;
    comparisonLabel = '90d ant.';
  }

  try {
    rawDb.runSync(`ALTER TABLE sessions ADD COLUMN note TEXT;`);
  } catch {}

  const allSessionRows = rawDb.getAllSync<{
    id: string;
    workout_id: string | null;
    group_id: string | null;
    name_snapshot: string;
    started_at: number;
    ended_at: number | null;
    note: string | null;
  }>(
    `SELECT
      s.id,
      s.workout_id,
      w.group_id,
      s.name_snapshot,
      s.started_at,
      s.ended_at,
      s.note
     FROM sessions s
     LEFT JOIN workouts w ON s.workout_id = w.id
     WHERE s.status = 'completed'
     ORDER BY COALESCE(s.ended_at, s.started_at) ASC`
  );

  const filteredBySplit = allSessionRows
    .filter((s) => {
      if (activeGroupId && s.group_id !== activeGroupId) return false;
      if (activeWorkoutId && s.workout_id !== activeWorkoutId) return false;
      return true;
    })
    .map((s) => {
      const started = resolveValidTimestamp(s.started_at);
      const rawEnded = resolveValidTimestamp(s.ended_at, started);
      const ended = started > 0 && rawEnded < started ? started : rawEnded;
      const durMin =
        started > 0 && ended >= started
          ? Math.max(1, Math.round(Math.max(60000, ended - started) / 60000))
          : 1;
      return {
        id: s.id,
        name: sanitizeLabel(s.name_snapshot, 'Treino sem nome'),
        startedAt: started,
        endedAt: ended,
        durationMin: durMin,
        note: typeof s.note === 'string' && s.note.trim() ? s.note.trim() : null,
      };
    });

  const currentRawSessions = filteredBySplit.filter((s) => {
    const time = s.endedAt || s.startedAt;
    if (startTs !== null && time < startTs) return false;
    if (endTs !== null && time > endTs) return false;
    return true;
  });

  const previousRawSessions =
    prevStartTs !== null && prevEndTs !== null
      ? filteredBySplit.filter((s) => {
          const time = s.endedAt || s.startedAt;
          return time >= prevStartTs! && time < prevEndTs!;
        })
      : [];

  let actualStartTs = startTs ?? now;
  let actualEndTs = endTs ?? now;
  if (startTs === null) {
    if (currentRawSessions.length > 0) {
      actualStartTs = currentRawSessions[0].startedAt || currentRawSessions[0].endedAt;
      actualEndTs =
        currentRawSessions[currentRawSessions.length - 1].endedAt ||
        currentRawSessions[currentRawSessions.length - 1].startedAt;
      durationDays = Math.max(1, Math.round((actualEndTs - actualStartTs) / MS_DAY) + 1);
    } else {
      durationDays = 1;
    }
  }

  const contextRawSessions = filteredBySplit.filter((s) => {
    const time = s.endedAt || s.startedAt;
    return time > 0 && time <= now;
  });

  const relevantIds = new Set<string>([
    ...currentRawSessions.map((s) => s.id),
    ...previousRawSessions.map((s) => s.id),
    ...contextRawSessions.map((s) => s.id),
  ]);

  const detailRows =
    relevantIds.size > 0
      ? rawDb.getAllSync<{
          session_id: string;
          session_exercise_id: string;
          exercise_id: string;
          exercise_position: number;
          rest_s: number | null;
          note: string | null;
          superset_id: string | null;
          superset_type: string | null;
          exercise_name: string;
          muscle_group: string;
          equipment: string;
          set_index: number;
          weight: number;
          reps: number;
          rpe: number | null;
          is_warmup: number | null;
          type: string | null;
          drop_percent: number | null;
          technique_config: string | null;
          sub_reps: string | null;
          is_pr_weight: number | null;
          is_pr_volume: number | null;
        }>(
          `SELECT
            se.session_id,
            se.id AS session_exercise_id,
            se.exercise_id,
            se.position AS exercise_position,
            se.rest_s,
            se.note,
            se.superset_id,
            se.superset_type,
            e.name AS exercise_name,
            e.muscle_group,
            e.equipment,
            st."index" AS set_index,
            st.weight,
            st.reps,
            st.rpe,
            st.is_warmup,
            st.type,
            st.drop_percent,
            st.technique_config,
            st.sub_reps,
            st.is_pr_weight,
            st.is_pr_volume
           FROM session_exercises se
           JOIN exercises e ON se.exercise_id = e.id
           JOIN sets st ON st.session_exercise_id = se.id
           WHERE st.completed_at IS NOT NULL
           ORDER BY se.position ASC, st."index" ASC`
        )
      : [];

  const sessionExerciseMap = new Map<string, Map<string, AiExportExerciseItem>>();
  const sessionVolumeMap = new Map<string, number>();
  const sessionValidSetsMap = new Map<string, number>();

  for (const row of detailRows) {
    if (!relevantIds.has(row.session_id)) continue;

    const isWarmup = Boolean(row.is_warmup) || row.type === 'warmup';
    const equipment = sanitizeOptionalEquipment(row.equipment);
    const weightKg = Number(row.weight) || 0;
    const reps = Number(row.reps) || 0;
    const multiplier = isDumbbellEquipment(equipment) ? 2 : 1;
    const setVol = !isWarmup && weightKg > 0 && reps > 0 ? weightKg * multiplier * reps : 0;

    if (!isWarmup) {
      sessionValidSetsMap.set(row.session_id, (sessionValidSetsMap.get(row.session_id) || 0) + 1);
      if (setVol > 0) {
        sessionVolumeMap.set(row.session_id, (sessionVolumeMap.get(row.session_id) || 0) + setVol);
      }
    }

    let exMap = sessionExerciseMap.get(row.session_id);
    if (!exMap) {
      exMap = new Map();
      sessionExerciseMap.set(row.session_id, exMap);
    }

    let exItem = exMap.get(row.session_exercise_id);
    if (!exItem) {
      exItem = {
        exerciseId: row.exercise_id,
        name: sanitizeLabel(row.exercise_name, 'Exercício sem nome'),
        muscleGroup: normalizeMuscleName(row.muscle_group),
        equipment,
        restS: row.rest_s ?? 90,
        note: row.note && row.note.trim().length > 0 ? row.note.trim() : null,
        supersetId: row.superset_id ?? null,
        supersetType: row.superset_type ?? null,
        sets: [],
      };
      exMap.set(row.session_exercise_id, exItem);
    }

    exItem.sets.push({
      index: row.set_index,
      weightKg,
      reps,
      rpe: row.rpe ?? null,
      isWarmup,
      type: row.type || 'normal',
      dropPercent: row.drop_percent ?? null,
      techniqueConfig: row.technique_config ?? null,
      subReps: row.sub_reps ?? null,
      isPrWeight: Boolean(row.is_pr_weight),
      isPrVolume: Boolean(row.is_pr_volume),
    });
  }

  const sessions: AiExportSessionItem[] = currentRawSessions.map((s) => {
    const exMap = sessionExerciseMap.get(s.id);
    return {
      id: s.id,
      name: s.name,
      startedAt: s.startedAt,
      endedAt: s.endedAt,
      durationMin: s.durationMin,
      note: s.note,
      totalVolumeKg: Math.round((sessionVolumeMap.get(s.id) || 0) * 100) / 100,
      validSetsCount: sessionValidSetsMap.get(s.id) || 0,
      exercises: exMap ? Array.from(exMap.values()) : [],
    };
  });

  const sessionCount = sessions.length;
  const totalVolumeKg = Math.round(
    sessions.reduce((acc, s) => acc + s.totalVolumeKg, 0) * 100
  ) / 100;
  const totalValidSets = sessions.reduce((acc, s) => acc + s.validSetsCount, 0);
  const totalDurationMin = sessions.reduce((acc, s) => acc + s.durationMin, 0);
  const avgDurationMin = sessionCount > 0 ? Math.round(totalDurationMin / sessionCount) : 0;
  const weeks = Math.max(1 / 7, durationDays / 7);
  const avgFrequencyPerWeek = Math.round((sessionCount / weeks) * 10) / 10;

  let previousPeriodVolumeKg: number | null = null;
  let previousPeriodValidSets: number | null = null;
  let volumeDeltaPercent: number | null = null;
  let setsDeltaPercent: number | null = null;

  if (prevStartTs !== null && prevEndTs !== null) {
    previousPeriodVolumeKg =
      Math.round(
        previousRawSessions.reduce((acc, s) => acc + (sessionVolumeMap.get(s.id) || 0), 0) * 100
      ) / 100;
    previousPeriodValidSets = previousRawSessions.reduce(
      (acc, s) => acc + (sessionValidSetsMap.get(s.id) || 0),
      0
    );
    volumeDeltaPercent = calcVolumeDeltaPercent(totalVolumeKg, previousPeriodVolumeKg);
    setsDeltaPercent = calcVolumeDeltaPercent(totalValidSets, previousPeriodValidSets);
  }

  // Volume e séries por grupo muscular
  const muscleAcc = new Map<string, { validSets: number; volumeKg: number }>();
  const prs: AiExportPrItem[] = [];
  const progressionAcc = new Map<
    string,
    {
      exerciseId: string;
      name: string;
      muscleGroup: string;
      equipment: string;
      sessionBests: Map<string, { sessionTime: number; best: AiExportBestSet; score: number }>;
    }
  >();

  for (const sess of sessions) {
    const sessTime = sess.endedAt || sess.startedAt;
    for (const ex of sess.exercises) {
      const multiplier = isDumbbellEquipment(ex.equipment) ? 2 : 1;

      for (const st of ex.sets) {
        if (st.isWarmup) continue;

        const mEntry = muscleAcc.get(ex.muscleGroup) ?? { validSets: 0, volumeKg: 0 };
        mEntry.validSets += 1;
        if (st.weightKg > 0 && st.reps > 0) {
          mEntry.volumeKg += st.weightKg * multiplier * st.reps;
        }
        muscleAcc.set(ex.muscleGroup, mEntry);

        if ((st.isPrWeight || st.isPrVolume) && !isExcludedFrom1RM(st.type) && st.reps >= 1) {
          const e1rm =
            st.weightKg > 0 && st.reps <= maxReps
              ? calcEstimated1RM(st.weightKg, st.reps, oneRmFormula, st.type, maxReps)
              : null;
          prs.push({
            exerciseName: ex.name,
            muscleGroup: ex.muscleGroup,
            equipment: ex.equipment,
            weightKg: st.weightKg,
            reps: st.reps,
            date: sessTime,
            e1rmKg: e1rm && e1rm > 0 ? e1rm : null,
            isPrWeight: st.isPrWeight,
            isPrVolume: st.isPrVolume,
          });
        }

        if (st.type === 'drop' || st.reps < 1) continue;

        let progEntry = progressionAcc.get(ex.exerciseId);
        if (!progEntry) {
          progEntry = {
            exerciseId: ex.exerciseId,
            name: ex.name,
            muscleGroup: ex.muscleGroup,
            equipment: ex.equipment,
            sessionBests: new Map(),
          };
          progressionAcc.set(ex.exerciseId, progEntry);
        }

        const score = getBestSetScore(
          { weightKg: st.weightKg, reps: st.reps, type: st.type },
          oneRmFormula,
          maxReps
        );
        const existingBest = progEntry.sessionBests.get(sess.id);
        if (!existingBest || score > existingBest.score) {
          const e1rm =
            !isExcludedFrom1RM(st.type) && st.weightKg > 0 && st.reps <= maxReps
              ? calcEstimated1RM(st.weightKg, st.reps, oneRmFormula, st.type, maxReps)
              : 0;
          progEntry.sessionBests.set(sess.id, {
            sessionTime: sessTime,
            best: {
              weightKg: st.weightKg,
              reps: st.reps,
              e1rmKg: e1rm,
            },
            score,
          });
        }
      }
    }
  }

  const muscleVolume: AiExportMuscleVolumeRow[] = Array.from(muscleAcc.entries())
    .map(([muscleGroup, info]) => {
      const vol = Math.round(info.volumeKg * 100) / 100;
      const pct =
        totalVolumeKg > 0
          ? Math.round((vol / totalVolumeKg) * 1000) / 10
          : totalValidSets > 0
          ? Math.round((info.validSets / totalValidSets) * 1000) / 10
          : 0;
      return {
        muscleGroup,
        validSets: info.validSets,
        avgSetsPerWeek: Math.round((info.validSets / weeks) * 10) / 10,
        volumeKg: vol,
        percentOfTotal: pct,
      };
    })
    .sort((a, b) => b.validSets - a.validSets || b.volumeKg - a.volumeKg);

  const exerciseProgression: AiExportExerciseProgressionRow[] = Array.from(
    progressionAcc.values()
  )
    .map((entry) => {
      const ordered = Array.from(entry.sessionBests.values()).sort(
        (a, b) => a.sessionTime - b.sessionTime
      );
      const firstBestSet = ordered[0].best;
      const lastBestSet = ordered[ordered.length - 1].best;
      const sessionCountForEx = ordered.length;
      const e1rmKg =
        lastBestSet.weightKg > 0 && lastBestSet.reps <= maxReps && lastBestSet.e1rmKg > 0
          ? lastBestSet.e1rmKg
          : null;
      const status = computeProgressionStatus(
        sessionCountForEx,
        firstBestSet,
        lastBestSet,
        oneRmFormula,
        maxReps
      );

      return {
        exerciseId: entry.exerciseId,
        name: entry.name,
        muscleGroup: entry.muscleGroup,
        equipment: entry.equipment,
        sessionCount: sessionCountForEx,
        firstBestSet,
        lastBestSet,
        e1rmKg,
        status,
      };
    })
    .sort((a, b) => b.sessionCount - a.sessionCount || a.name.localeCompare(b.name, 'pt-BR'));

  const analyticsSessions: AnalyticsSessionInput[] = contextRawSessions.map((s) => {
    const exMap = sessionExerciseMap.get(s.id);
    return {
      id: s.id,
      timestamp: s.endedAt || s.startedAt,
      exercises: exMap ? Array.from(exMap.values()) : [],
    };
  });

  const e1rmTrends30d = computeE1rmTrends30d(analyticsSessions, {
    referenceTs: now,
    oneRmFormula,
    maxReps,
  });
  const weeklyMuscleSets = computeWeeklyMuscleSets(analyticsSessions, now);
  const stagnantExercises = computeStagnantExercises(analyticsSessions, {
    oneRmFormula,
    maxReps,
    minStagnantSessions: 3,
  });

  let cardioLogs: AiExportCardioItem[] = [];
  try {
    const cardioRows = rawDb.getAllSync<{
      id: string;
      workout_session_id: string | null;
      type: string;
      duration_seconds: number;
      steps_or_reps: number;
      source: string;
      speed_kmh: number | null;
      incline_percent: number | null;
      resistance_level: number | null;
      notes: string | null;
      created_at: number;
    }>(
      `SELECT id, workout_session_id, type, duration_seconds, steps_or_reps, source,
              speed_kmh, incline_percent, resistance_level, notes, created_at
       FROM cardio_logs
       WHERE created_at >= ? AND created_at <= ?
       ORDER BY created_at DESC`,
      [actualStartTs, actualEndTs]
    );
    cardioLogs = cardioRows.map((row) => ({
      id: row.id,
      workoutSessionId: row.workout_session_id ?? null,
      type:
        row.type === 'stairs' || row.type === 'bike' ? row.type : 'treadmill',
      durationSeconds: Math.max(0, Number(row.duration_seconds) || 0),
      stepsOrReps: Math.max(0, Number(row.steps_or_reps) || 0),
      source:
        row.source === 'accelerometer' || row.source === 'manual'
          ? row.source
          : 'pedometer',
      speedKmh: row.speed_kmh ?? null,
      inclinePercent: row.incline_percent ?? null,
      resistanceLevel: row.resistance_level ?? null,
      notes: row.notes ?? null,
      createdAt: Number(row.created_at) || 0,
    }));
  } catch {
    cardioLogs = [];
  }

  return {
    unit,
    oneRmFormula,
    periodLabel: getPeriodLabel(period),
    comparisonLabel,
    startDateTs: actualStartTs,
    endDateTs: actualEndTs,
    durationDays,
    activeFilterLabel,
    sessionCount,
    avgFrequencyPerWeek,
    avgDurationMin,
    totalVolumeKg,
    totalValidSets,
    previousPeriodVolumeKg,
    previousPeriodValidSets,
    volumeDeltaPercent,
    setsDeltaPercent,
    prs: prs.sort((a, b) => b.date - a.date),
    muscleVolume,
    exerciseProgression,
    e1rmTrends30d,
    weeklyMuscleSets,
    stagnantExercises,
    sessions,
    cardioLogs,
  };
}
