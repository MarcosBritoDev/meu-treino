import type {
  ActiveExerciseItem,
  ActiveSetItem,
  SetWeightUpdate,
} from '../domain/activeSessionMutations';
import type { ProgressionSet } from '../domain/doubleProgression';
import {
  EffortMode,
  RepsMode,
  SetType,
  SupersetType,
  Unit,
  formatWeight,
} from '../domain/sessionMath';
import { isMicroPauseTechnique, parseSubReps, sumSubReps } from '../domain/techniqueMath';
import type { SQLiteDatabase } from 'expo-sqlite';
import { runInTransaction } from './client';
import { ensureSessionRecoveryColumns } from './sessions';

export type ActiveSessionDbLike = Pick<SQLiteDatabase, 'execSync' | 'runSync' | 'getAllSync'>;

export interface SessionRuntimeFields {
  is_paused?: number;
  paused_at?: number | null;
  total_paused_s?: number;
  rest_end_at?: number | null;
  rest_total_s?: number | null;
  rest_label?: string | null;
  rest_triggered_set_id?: string | null;
  active_technique_set_id?: string | null;
  technique_dock_mode?: 'sheet' | 'mini' | null;
  expanded_exercise_id?: string | null;
}

export interface ActiveSessionRow {
  id: string;
  status: string;
  workout_id: string | null;
  name_snapshot: string;
  started_at: number;
  total_paused_s: number;
  is_paused: number | null;
  paused_at: number | null;
  rest_end_at: number | null;
  rest_total_s: number | null;
  rest_label: string | null;
  rest_triggered_set_id: string | null;
  active_technique_set_id: string | null;
  technique_dock_mode: string | null;
  expanded_exercise_id: string | null;
}

export interface LoadActiveSessionResult {
  session: ActiveSessionRow;
  groupName: string | null;
  exercises: ActiveExerciseItem[];
  refExerciseNamesMap: Record<string, string>;
}

export interface PrHistoryRow {
  weight: number;
  reps: number;
  is_warmup: number;
  type?: string;
}

interface DbSetRow {
  id: string;
  session_exercise_id: string;
  index: number;
  weight: number;
  reps: number;
  rpe: number | null;
  is_warmup: number;
  completed_at: number | null;
  is_pr_weight: number;
  is_pr_volume: number;
  type?: string;
  reps_mode?: string;
  min_reps?: number | null;
  max_reps?: number | null;
  effort_mode?: string;
  effort_value?: number | null;
  effort_value_max?: number | null;
  effort_ref_exercise_id?: string | null;
  rest_s?: number | null;
  is_session_only?: number;
  drop_percent?: number | null;
  technique_config?: string | null;
  sub_reps?: string | null;
}

function ensureSessionNoteColumn(rawDb: ActiveSessionDbLike): void {
  const columns = rawDb.getAllSync<{ name: string }>(`PRAGMA table_info(sessions)`);
  if (!columns.some((c) => c.name === 'note')) {
    rawDb.runSync(`ALTER TABLE sessions ADD COLUMN note TEXT;`);
  }
}

export function loadActiveSession(
  rawDb: ActiveSessionDbLike,
  sessionId: string,
  unit: Unit,
  defaultIncrement: number,
  prevManualBySetId: Map<string, boolean>
): LoadActiveSessionResult | null {
  ensureSessionRecoveryColumns(rawDb);
  ensureSessionNoteColumn(rawDb);

  const sessRows = rawDb.getAllSync<ActiveSessionRow>(
    `SELECT
      id,
      status,
      workout_id,
      name_snapshot,
      started_at,
      total_paused_s,
      is_paused,
      paused_at,
      rest_end_at,
      rest_total_s,
      rest_label,
      rest_triggered_set_id,
      active_technique_set_id,
      technique_dock_mode,
      expanded_exercise_id
     FROM sessions
     WHERE id = ?`,
    [sessionId]
  );

  if (sessRows.length === 0) return null;
  const session = sessRows[0];

  let groupName: string | null = null;
  if (session.workout_id) {
    const grpRows = rawDb.getAllSync<{ groupName: string }>(
      `SELECT g.name AS groupName
       FROM workouts w
       JOIN groups g ON w.group_id = g.id
       WHERE w.id = ?`,
      [session.workout_id]
    );
    if (grpRows.length > 0) {
      groupName = grpRows[0].groupName;
    }
  }

  const exRows = rawDb.getAllSync<{
    id: string;
    exercise_id: string;
    name: string;
    muscle_group: string;
    equipment: string;
    default_increment: number | null;
    target_sets: number;
    rep_min: number;
    rep_max: number;
    rest_s: number;
    note: string | null;
    superset_id: string | null;
    superset_type: string | null;
  }>(
    `SELECT 
      se.id,
      se.exercise_id,
      e.name,
      e.muscle_group,
      e.equipment,
      e.default_increment,
      se.target_sets,
      se.rep_min,
      se.rep_max,
      se.rest_s,
      se.note,
      se.superset_id,
      se.superset_type
     FROM session_exercises se
     JOIN exercises e ON se.exercise_id = e.id
     WHERE se.session_id = ?
     ORDER BY se.position ASC`,
    [sessionId]
  );

  const items: ActiveExerciseItem[] = [];

  if (exRows.length > 0) {
    const sessionExerciseIds = exRows.map((ex) => ex.id);
    const uniqueExerciseIds = Array.from(new Set(exRows.map((ex) => ex.exercise_id)));
    const exPlaceholders = uniqueExerciseIds.map(() => '?').join(',');
    const sePlaceholders = sessionExerciseIds.map(() => '?').join(',');

    const lastSessRows = rawDb.getAllSync<{
      exercise_id: string;
      session_id: string;
      ended_at: number;
    }>(
      `SELECT se.exercise_id, s.id AS session_id, s.ended_at
       FROM sessions s
       JOIN session_exercises se ON se.session_id = s.id
       WHERE se.exercise_id IN (${exPlaceholders})
         AND s.status = 'completed'
         AND EXISTS (
           SELECT 1 FROM sets st
           WHERE st.session_exercise_id = se.id AND st.completed_at IS NOT NULL
         )
       ORDER BY s.ended_at DESC`,
      uniqueExerciseIds
    );

    const lastSessionByExerciseId = new Map<string, string>();
    const lastSessionEndedAtByExerciseId = new Map<string, number>();
    for (const row of lastSessRows) {
      if (!lastSessionByExerciseId.has(row.exercise_id)) {
        lastSessionByExerciseId.set(row.exercise_id, row.session_id);
        lastSessionEndedAtByExerciseId.set(row.exercise_id, row.ended_at);
      }
    }

    const lastSessionIds = Array.from(new Set(lastSessionByExerciseId.values()));
    const previousSetsByExerciseId = new Map<string, { weight: number; reps: number }[]>();
    const previousWarmupSetsByExerciseId = new Map<string, { weight: number; reps: number }[]>();
    const lastSessionSetsByExerciseId = new Map<string, ProgressionSet[]>();

    if (lastSessionIds.length > 0) {
      const lastSessPlaceholders = lastSessionIds.map(() => '?').join(',');
      const prevRows = rawDb.getAllSync<{
        exercise_id: string;
        session_id: string;
        weight: number;
        reps: number;
        is_warmup: number;
        type?: string | null;
        completed_at?: number | null;
        reps_mode?: string | null;
        max_reps?: number | null;
      }>(
        `SELECT se.exercise_id, se.session_id, st.weight, st.reps, st.is_warmup, st.type, st.completed_at, st.reps_mode, st.max_reps
         FROM sets st
         JOIN session_exercises se ON st.session_exercise_id = se.id
         WHERE se.exercise_id IN (${exPlaceholders})
           AND se.session_id IN (${lastSessPlaceholders})
           AND st.completed_at IS NOT NULL
         ORDER BY st."index" ASC`,
        [...uniqueExerciseIds, ...lastSessionIds]
      );

      for (const row of prevRows) {
        if (lastSessionByExerciseId.get(row.exercise_id) !== row.session_id) continue;
        const progSet: ProgressionSet = {
          type: row.type ?? null,
          completedAt: row.completed_at ?? null,
          completed_at: row.completed_at ?? null,
          isWarmup: Boolean(row.is_warmup),
          is_warmup: row.is_warmup,
          weightKg: row.weight,
          reps: row.reps,
          repMode: row.reps_mode ?? null,
          repMax: row.max_reps ?? null,
        };
        const progressionList = lastSessionSetsByExerciseId.get(row.exercise_id);
        if (progressionList) {
          progressionList.push(progSet);
        } else {
          lastSessionSetsByExerciseId.set(row.exercise_id, [progSet]);
        }
        const isWarmupRow = Boolean(row.is_warmup || row.type === 'warmup');
        const targetMap = isWarmupRow ? previousWarmupSetsByExerciseId : previousSetsByExerciseId;
        const list = targetMap.get(row.exercise_id);
        if (list) {
          list.push({ weight: row.weight, reps: row.reps });
        } else {
          targetMap.set(row.exercise_id, [{ weight: row.weight, reps: row.reps }]);
        }
      }
    }

    const allSetRows = rawDb.getAllSync<DbSetRow>(
      `SELECT id, session_exercise_id, "index", weight, reps, rpe, is_warmup, completed_at, is_pr_weight, is_pr_volume,
              type, reps_mode, min_reps, max_reps, effort_mode, effort_value, effort_value_max, effort_ref_exercise_id, rest_s, is_session_only, drop_percent,
              technique_config, sub_reps
       FROM sets
       WHERE session_exercise_id IN (${sePlaceholders})
       ORDER BY "index" ASC`,
      sessionExerciseIds
    );

    const setsBySessionExerciseId = new Map<string, DbSetRow[]>();
    for (const row of allSetRows) {
      const list = setsBySessionExerciseId.get(row.session_exercise_id);
      if (list) {
        list.push(row);
      } else {
        setsBySessionExerciseId.set(row.session_exercise_id, [row]);
      }
    }

    for (const ex of exRows) {
      const previousSets = previousSetsByExerciseId.get(ex.exercise_id) ?? [];
      const previousWarmupSets = previousWarmupSetsByExerciseId.get(ex.exercise_id) ?? [];
      const previousLog =
        previousSets.length > 0
          ? `${formatWeight(previousSets[0].weight, unit)} ${unit} × ${previousSets[0].reps}`
          : '—';

      let setRows = setsBySessionExerciseId.get(ex.id) ?? [];

      if (setRows.length === 0) {
        const setsCount = ex.target_sets || 3;
        const initialWeight = previousSets.length > 0 ? previousSets[0].weight : 0;
        const initialReps = previousSets.length > 0 ? previousSets[0].reps : ex.rep_min || 10;

        runInTransaction(rawDb, () => {
          for (let idx = 1; idx <= setsCount; idx++) {
            const newSetId = `set_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`;
            rawDb.runSync(
              `INSERT INTO sets (id, session_exercise_id, "index", weight, reps, is_warmup, is_pr_weight, is_pr_volume, type, reps_mode, min_reps, max_reps, effort_mode, is_session_only, drop_percent)
               VALUES (?, ?, ?, ?, ?, 0, 0, 0, 'normal', 'reps_range', ?, ?, 'none', 0, NULL)`,
              [newSetId, ex.id, idx, initialWeight, initialReps, ex.rep_min || 8, ex.rep_max || 12]
            );
          }
        });

        setRows = rawDb.getAllSync<DbSetRow>(
          `SELECT id, session_exercise_id, "index", weight, reps, rpe, is_warmup, completed_at, is_pr_weight, is_pr_volume,
                  type, reps_mode, min_reps, max_reps, effort_mode, effort_value, effort_value_max, effort_ref_exercise_id, rest_s, is_session_only, drop_percent,
                  technique_config, sub_reps
           FROM sets
           WHERE session_exercise_id = ?
           ORDER BY "index" ASC`,
          [ex.id]
        );
      }

      const sets: ActiveSetItem[] = setRows.map((r) => {
        const prevManual = prevManualBySetId.get(r.id);
        const setType = (r.type as SetType) || (r.is_warmup ? 'warmup' : 'normal');
        const derivedReps = isMicroPauseTechnique(setType)
          ? sumSubReps(parseSubReps(r.sub_reps))
          : r.reps;
        return {
          id: r.id,
          sessionExerciseId: r.session_exercise_id,
          index: r.index,
          weight: r.weight,
          reps: derivedReps,
          rpe: r.rpe,
          isWarmup: Boolean(r.is_warmup || r.type === 'warmup'),
          completedAt: r.completed_at,
          isPrWeight: Boolean(r.is_pr_weight),
          isPrVolume: Boolean(r.is_pr_volume),
          type: setType,
          repsMode: (r.reps_mode as RepsMode) || 'reps_range',
          minReps: r.min_reps,
          maxReps: r.max_reps,
          effortMode: (r.effort_mode as EffortMode) || 'none',
          effortValue: r.effort_value,
          effortValueMax: r.effort_value_max,
          effortRefExerciseId: r.effort_ref_exercise_id,
          restS: r.rest_s,
          is_session_only: Boolean(r.is_session_only),
          drop_percent: r.drop_percent,
          manual_weight: prevManual ?? false,
          technique_config: r.technique_config,
          techniqueConfig: r.technique_config,
          sub_reps: r.sub_reps,
          subReps: r.sub_reps,
        };
      });

      items.push({
        id: ex.id,
        exerciseId: ex.exercise_id,
        name: ex.name,
        muscleGroup: ex.muscle_group,
        equipment: ex.equipment,
        defaultIncrement: ex.default_increment ?? defaultIncrement,
        targetSets: ex.target_sets,
        repMin: ex.rep_min,
        repMax: ex.rep_max,
        restS: ex.rest_s,
        note: ex.note,
        previousLog,
        previousSets,
        previousWarmupSets,
        lastSessionAt: lastSessionEndedAtByExerciseId.get(ex.exercise_id) ?? null,
        lastSessionSets: lastSessionSetsByExerciseId.get(ex.exercise_id) ?? [],
        sets,
        supersetId: ex.superset_id,
        supersetType: (ex.superset_type as SupersetType) || null,
      });
    }
  }

  const refExerciseNamesMap: Record<string, string> = {};
  items.forEach((ex) => {
    refExerciseNamesMap[ex.exerciseId] = ex.name;
  });
  const missingRefIds = Array.from(
    new Set(
      items
        .flatMap((ex) => ex.sets.map((st) => st.effortRefExerciseId))
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
        .filter((id) => !refExerciseNamesMap[id])
    )
  );
  if (missingRefIds.length > 0) {
    try {
      const placeholders = missingRefIds.map(() => '?').join(',');
      const refRows = rawDb.getAllSync<{ id: string; name: string }>(
        `SELECT id, name FROM exercises WHERE id IN (${placeholders})`,
        missingRefIds
      );
      refRows.forEach((row) => {
        refExerciseNamesMap[row.id] = row.name;
      });
    } catch (err) {
      console.warn('Erro ao carregar nomes de exercícios referenciados em % de 1RM:', err);
    }
  }

  return {
    session,
    groupName,
    exercises: items,
    refExerciseNamesMap,
  };
}

export function persistSessionRuntimeFields(
  rawDb: ActiveSessionDbLike,
  sessionId: string,
  fields: SessionRuntimeFields
): void {
  const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
  if (entries.length === 0) return;
  ensureSessionRecoveryColumns(rawDb);
  const setClause = entries.map(([col]) => `${col} = ?`).join(', ');
  const params = entries.map(([, val]) => val ?? null);
  params.push(sessionId);
  rawDb.runSync(`UPDATE sessions SET ${setClause} WHERE id = ?`, params);
}

export function getExercisePrHistory(
  rawDb: ActiveSessionDbLike,
  exerciseId: string,
  excludeSetId?: string
): PrHistoryRow[] {
  if (excludeSetId) {
    return rawDb.getAllSync<PrHistoryRow>(
      `SELECT st.weight, st.reps, st.is_warmup, st.type
       FROM sets st
       JOIN session_exercises se ON st.session_exercise_id = se.id
       WHERE se.exercise_id = ? AND st.completed_at IS NOT NULL AND st.id != ? AND st.is_warmup = 0`,
      [exerciseId, excludeSetId]
    );
  }
  return rawDb.getAllSync<PrHistoryRow>(
    `SELECT st.weight, st.reps, st.is_warmup, st.type
     FROM sets st
     JOIN session_exercises se ON st.session_exercise_id = se.id
     WHERE se.exercise_id = ? AND st.completed_at IS NOT NULL AND st.is_warmup = 0`,
    [exerciseId]
  );
}

export function getExercisePriorSessionPrHistory(
  rawDb: ActiveSessionDbLike,
  exerciseId: string,
  excludeSessionId: string
): PrHistoryRow[] {
  return rawDb.getAllSync<PrHistoryRow>(
    `SELECT st.weight, st.reps, st.is_warmup, st.type
     FROM sets st
     JOIN session_exercises se ON st.session_exercise_id = se.id
     WHERE se.exercise_id = ? AND se.session_id != ? AND st.completed_at IS NOT NULL AND st.is_warmup = 0`,
    [exerciseId, excludeSessionId]
  );
}

export function setSetCompletedAt(
  rawDb: ActiveSessionDbLike,
  setId: string,
  completedAt: number | null
): void {
  if (completedAt === null) {
    rawDb.runSync(
      `UPDATE sets SET completed_at = NULL, is_pr_weight = 0, is_pr_volume = 0 WHERE id = ?`,
      [setId]
    );
  } else {
    rawDb.runSync(`UPDATE sets SET completed_at = ? WHERE id = ?`, [completedAt, setId]);
  }
}

export function updateSetCompletedWithPr(
  rawDb: ActiveSessionDbLike,
  setId: string,
  completedAt: number,
  isPrWeight: boolean,
  isPrVolume: boolean
): void {
  rawDb.runSync(
    `UPDATE sets SET completed_at = ?, is_pr_weight = ?, is_pr_volume = ? WHERE id = ?`,
    [completedAt, isPrWeight ? 1 : 0, isPrVolume ? 1 : 0, setId]
  );
}

export function updateSetPrFlagsOnly(
  rawDb: ActiveSessionDbLike,
  setId: string,
  isPrWeight: boolean,
  isPrVolume: boolean
): void {
  rawDb.runSync(
    `UPDATE sets SET is_pr_weight = ?, is_pr_volume = ? WHERE id = ?`,
    [isPrWeight ? 1 : 0, isPrVolume ? 1 : 0, setId]
  );
}

export function updateSetWeights(
  rawDb: ActiveSessionDbLike,
  updates: SetWeightUpdate[]
): void {
  for (const item of updates) {
    rawDb.runSync(`UPDATE sets SET weight = ? WHERE id = ?`, [item.weight, item.id]);
  }
}

export function updateSetRepsDb(
  rawDb: ActiveSessionDbLike,
  setId: string,
  reps: number
): void {
  rawDb.runSync(`UPDATE sets SET reps = ? WHERE id = ?`, [reps, setId]);
}

export function updateSetRpeDb(
  rawDb: ActiveSessionDbLike,
  setId: string,
  rpe: number
): void {
  rawDb.runSync(`UPDATE sets SET rpe = ? WHERE id = ?`, [rpe, setId]);
}

export function updateSetWarmupDb(
  rawDb: ActiveSessionDbLike,
  setId: string,
  isWarmup: boolean
): void {
  rawDb.runSync(
    `UPDATE sets SET is_warmup = ?, is_pr_weight = 0, is_pr_volume = 0 WHERE id = ?`,
    [isWarmup ? 1 : 0, setId]
  );
}

export function bulkUncompleteSetsTx(
  rawDb: ActiveSessionDbLike,
  setIds: string[]
): void {
  runInTransaction(rawDb, () => {
    for (const id of setIds) {
      rawDb.runSync(
        `UPDATE sets SET completed_at = NULL, is_pr_weight = 0, is_pr_volume = 0 WHERE id = ?`,
        [id]
      );
    }
  });
}

export function bulkCompleteSetsTx(
  rawDb: ActiveSessionDbLike,
  updates: Array<{
    id: string;
    completedAt: number;
    isPrWeight: boolean;
    isPrVolume: boolean;
    reps: number;
    subReps: string | null;
  }>
): void {
  runInTransaction(rawDb, () => {
    for (const u of updates) {
      rawDb.runSync(
        `UPDATE sets
         SET completed_at = ?, is_pr_weight = ?, is_pr_volume = ?, reps = ?, sub_reps = ?
         WHERE id = ?`,
        [u.completedAt, u.isPrWeight ? 1 : 0, u.isPrVolume ? 1 : 0, u.reps, u.subReps, u.id]
      );
    }
  });
}

export function insertSessionSet(
  rawDb: ActiveSessionDbLike,
  input: {
    id: string;
    sessionExerciseId: string;
    index: number;
    weight: number;
    reps: number;
    isWarmup: boolean;
    type: SetType;
    repsMode: RepsMode;
    minReps: number | null;
    maxReps: number | null;
    effortMode: EffortMode;
    effortValue: number | null;
    effortValueMax?: number | null;
    effortRefExerciseId?: string | null;
    restS?: number | null;
    dropPercent: number | null;
    techniqueConfig: string | null;
  }
): void {
  rawDb.runSync(
    `INSERT INTO sets (
       id, session_exercise_id, "index", weight, reps, rpe, is_warmup,
       completed_at, is_pr_weight, is_pr_volume, type, reps_mode,
       min_reps, max_reps, effort_mode, effort_value, effort_value_max,
       effort_ref_exercise_id, rest_s, is_session_only, drop_percent,
       technique_config, sub_reps
     ) VALUES (?, ?, ?, ?, ?, NULL, ?, NULL, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL)`,
    [
      input.id,
      input.sessionExerciseId,
      input.index,
      input.weight,
      input.reps,
      input.isWarmup ? 1 : 0,
      input.type,
      input.repsMode,
      input.minReps,
      input.maxReps,
      input.effortMode,
      input.effortValue,
      input.effortValueMax ?? null,
      input.effortRefExerciseId ?? null,
      input.restS ?? null,
      input.dropPercent,
      input.techniqueConfig,
    ]
  );
}

export function insertQuickNormalSet(
  rawDb: ActiveSessionDbLike,
  input: {
    id: string;
    sessionExerciseId: string;
    index: number;
    weight: number;
    reps: number;
  }
): void {
  rawDb.runSync(
    `INSERT INTO sets (id, session_exercise_id, "index", weight, reps, is_warmup, is_pr_weight, is_pr_volume)
     VALUES (?, ?, ?, ?, ?, 0, 0, 0)`,
    [input.id, input.sessionExerciseId, input.index, input.weight, input.reps]
  );
}

export function deleteSetDb(rawDb: ActiveSessionDbLike, setId: string): void {
  rawDb.runSync(`DELETE FROM sets WHERE id = ?`, [setId]);
}

export function deleteSetAndReindexTx(
  rawDb: ActiveSessionDbLike,
  setId: string,
  remainingSetIds: string[]
): void {
  runInTransaction(rawDb, () => {
    rawDb.runSync(`DELETE FROM sets WHERE id = ?`, [setId]);
    remainingSetIds.forEach((id, i) => {
      rawDb.runSync(`UPDATE sets SET "index" = ? WHERE id = ?`, [i + 1, id]);
    });
  });
}

export function swapSetIndicesTx(
  rawDb: ActiveSessionDbLike,
  firstId: string,
  firstIndex: number,
  secondId: string,
  secondIndex: number
): void {
  runInTransaction(rawDb, () => {
    rawDb.runSync(`UPDATE sets SET "index" = ? WHERE id = ?`, [firstIndex, firstId]);
    rawDb.runSync(`UPDATE sets SET "index" = ? WHERE id = ?`, [secondIndex, secondId]);
  });
}

export function updateSetSubRepsDb(
  rawDb: ActiveSessionDbLike,
  setId: string,
  payload:
    | { mode: 'reset' }
    | { mode: 'complete'; subRepsJson: string; totalReps: number; completedAt: number }
    | { mode: 'uncomplete'; subRepsJson: string; totalReps: number }
    | { mode: 'progress'; subRepsJson: string; totalReps: number }
): void {
  if (payload.mode === 'reset') {
    rawDb.runSync(
      `UPDATE sets
       SET sub_reps = NULL, reps = 0, completed_at = NULL, is_pr_weight = 0, is_pr_volume = 0
       WHERE id = ?`,
      [setId]
    );
    return;
  }
  if (payload.mode === 'complete') {
    rawDb.runSync(
      `UPDATE sets
       SET sub_reps = ?, reps = ?, completed_at = ?, is_pr_weight = 0, is_pr_volume = 0
       WHERE id = ?`,
      [payload.subRepsJson, payload.totalReps, payload.completedAt, setId]
    );
    return;
  }
  if (payload.mode === 'uncomplete') {
    rawDb.runSync(
      `UPDATE sets
       SET sub_reps = ?, reps = ?, completed_at = NULL, is_pr_weight = 0, is_pr_volume = 0
       WHERE id = ?`,
      [payload.subRepsJson, payload.totalReps, setId]
    );
    return;
  }
  rawDb.runSync(`UPDATE sets SET sub_reps = ?, reps = ? WHERE id = ?`, [
    payload.subRepsJson,
    payload.totalReps,
    setId,
  ]);
}

export function resetTechniqueSetAndPrsTx(
  rawDb: ActiveSessionDbLike,
  targetSetId: string,
  prUpdates: Array<{ id: string; isPrWeight: boolean; isPrVolume: boolean }>
): void {
  runInTransaction(rawDb, () => {
    rawDb.runSync(
      `UPDATE sets
       SET sub_reps = NULL, reps = 0, completed_at = NULL, is_pr_weight = 0, is_pr_volume = 0
       WHERE id = ?`,
      [targetSetId]
    );
    for (const u of prUpdates) {
      rawDb.runSync(`UPDATE sets SET is_pr_weight = ?, is_pr_volume = ? WHERE id = ?`, [
        u.isPrWeight ? 1 : 0,
        u.isPrVolume ? 1 : 0,
        u.id,
      ]);
    }
  });
}

export function deleteSessionExerciseDb(
  rawDb: ActiveSessionDbLike,
  sessionExerciseId: string
): void {
  rawDb.runSync(`DELETE FROM session_exercises WHERE id = ?`, [sessionExerciseId]);
}

export function updateExerciseNoteDb(
  rawDb: ActiveSessionDbLike,
  sessionExerciseId: string,
  note: string | null,
  workoutId?: string | null,
  exerciseId?: string | null
): void {
  rawDb.runSync(`UPDATE session_exercises SET note = ? WHERE id = ?`, [note, sessionExerciseId]);
  if (workoutId && exerciseId) {
    rawDb.runSync(
      `UPDATE workout_exercises SET note = ? WHERE workout_id = ? AND exercise_id = ?`,
      [note, workoutId, exerciseId]
    );
  }
}

export function updateExerciseRestDb(
  rawDb: ActiveSessionDbLike,
  sessionExerciseId: string,
  restS: number
): void {
  rawDb.runSync(`UPDATE session_exercises SET rest_s = ? WHERE id = ?`, [
    restS,
    sessionExerciseId,
  ]);
}

export function swapExercisePositionsTx(
  rawDb: ActiveSessionDbLike,
  firstId: string,
  firstPosition: number,
  secondId: string,
  secondPosition: number
): void {
  runInTransaction(rawDb, () => {
    rawDb.runSync(`UPDATE session_exercises SET position = ? WHERE id = ?`, [
      firstPosition,
      firstId,
    ]);
    rawDb.runSync(`UPDATE session_exercises SET position = ? WHERE id = ?`, [
      secondPosition,
      secondId,
    ]);
  });
}

export function updateEditedSessionExerciseTx(
  rawDb: ActiveSessionDbLike,
  input: {
    sessionExerciseId: string;
    exerciseId: string;
    targetSets: number;
    repMin: number;
    repMax: number;
    restS: number;
    increment?: number;
    currentSets: ActiveSetItem[];
  }
): void {
  runInTransaction(rawDb, () => {
    rawDb.runSync(
      `UPDATE session_exercises 
       SET target_sets = ?, rep_min = ?, rep_max = ?, rest_s = ?
       WHERE id = ?`,
      [input.targetSets, input.repMin, input.repMax, input.restS, input.sessionExerciseId]
    );

    if (input.increment) {
      rawDb.runSync(`UPDATE exercises SET default_increment = ? WHERE id = ?`, [
        input.increment,
        input.exerciseId,
      ]);
    }

    const diff = input.targetSets - input.currentSets.length;
    if (diff > 0) {
      const lastSet = input.currentSets[input.currentSets.length - 1];
      const weight = lastSet ? lastSet.weight : 20.0;
      const reps = lastSet ? lastSet.reps : input.repMin;
      for (let i = 1; i <= diff; i++) {
        const nextIdx = input.currentSets.length + i;
        const newSetId = `set_${Date.now()}_${nextIdx}_${Math.random().toString(36).substring(2, 6)}`;
        insertQuickNormalSet(rawDb, {
          id: newSetId,
          sessionExerciseId: input.sessionExerciseId,
          index: nextIdx,
          weight,
          reps,
        });
      }
    } else if (diff < 0) {
      const completedCount = input.currentSets.filter((s) => s.completedAt !== null).length;
      const targetCount = Math.max(completedCount, input.targetSets);
      rawDb.runSync(
        `DELETE FROM sets 
         WHERE session_exercise_id = ? AND "index" > ? AND completed_at IS NULL`,
        [input.sessionExerciseId, targetCount]
      );
    }
  });
}
