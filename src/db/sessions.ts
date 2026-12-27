import { getExpoDb, runInTransaction } from './client';
import { recalculateExercisePRFlags } from '../domain/pr';
import {
  displayToKg,
  round2,
  Unit,
  SetType,
  RepsMode,
  EffortMode,
  SupersetType,
} from '../domain/sessionMath';

export interface CompletedSessionEditSet {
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
  minReps: number | null;
  maxReps: number | null;
  effortMode: EffortMode;
  effortValue: number | null;
  effortValueMax: number | null;
  effortRefExerciseId: string | null;
  restS: number | null;
  dropPercent: number | null;
  techniqueConfig: string | null;
  subReps: string | null;
}

export interface CompletedSessionEditExercise {
  id: string;
  exerciseId: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  position: number;
  targetSets: number;
  repMin: number;
  repMax: number;
  restS: number;
  note: string | null;
  supersetId: string | null;
  supersetType: SupersetType | null;
  sets: CompletedSessionEditSet[];
}

export interface CompletedSessionForEdit {
  id: string;
  name: string;
  startedAt: number;
  endedAt: number | null;
  durationMin: number;
  note: string | null;
  unit: Unit;
  exercises: CompletedSessionEditExercise[];
}

export interface UpdateCompletedSetInput {
  id: string;
  weight: number;
  /** Carga exata já em kg; quando informada, evita reconversão lb -> kg e deriva de arredondamento. */
  weightKg?: number;
  reps: number;
  rpe?: number | null;
  isWarmup?: boolean;
  isCompleted?: boolean;
  completedAt?: number | null;
  type?: SetType;
  repsMode?: RepsMode;
  minReps?: number | null;
  maxReps?: number | null;
  effortMode?: EffortMode;
  effortValue?: number | null;
  effortValueMax?: number | null;
  effortRefExerciseId?: string | null;
  restS?: number | null;
  dropPercent?: number | null;
  techniqueConfig?: string | null;
  subReps?: string | null;
}

export interface UpdateCompletedExerciseInput {
  id: string;
  exerciseId: string;
  targetSets: number;
  repMin: number;
  repMax: number;
  restS: number;
  note?: string | null;
  supersetId?: string | null;
  supersetType?: SupersetType | null;
  sets: UpdateCompletedSetInput[];
}

export interface UpdateCompletedSessionPayload {
  note?: string | null;
  durationMin?: number;
  unit?: Unit;
  exercises?: UpdateCompletedExerciseInput[];
  sets?: UpdateCompletedSetInput[];
  removedSetIds?: string[];
}

export interface DeleteCompletedSessionResult {
  deleted: boolean;
  affectedExerciseIds: string[];
}

export interface UpdateCompletedSessionResult {
  updated: boolean;
  affectedExerciseIds: string[];
}

type ExpoDbLike = ReturnType<typeof getExpoDb>;

/**
 * Recalcula em ordem cronológica os flags `is_pr_weight` e `is_pr_volume`
 * de todas as séries em sessões concluídas para os exercícios informados.
 */
export function recalculateExercisesPRsWithDb(
  rawDb: ExpoDbLike,
  exerciseIds: string[]
): void {
  const uniqueIds = Array.from(new Set(exerciseIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  for (const exerciseId of uniqueIds) {
    const exRows = rawDb.getAllSync<{ equipment: string | null }>(
      'SELECT equipment FROM exercises WHERE id = ? LIMIT 1',
      [exerciseId]
    );
    const equipment = exRows[0]?.equipment ?? null;

    const setRows = rawDb.getAllSync<{
      id: string;
      weight: number;
      reps: number;
      type: string | null;
      is_warmup: number;
      completed_at: number | null;
      is_pr_weight: number;
      is_pr_volume: number;
    }>(
      `SELECT
        st.id,
        st.weight,
        st.reps,
        st.type,
        st.is_warmup,
        st.completed_at,
        st.is_pr_weight,
        st.is_pr_volume
       FROM sets st
       JOIN session_exercises se ON se.id = st.session_exercise_id
       JOIN sessions s ON s.id = se.session_id
       WHERE se.exercise_id = ?
         AND s.status = 'completed'
       ORDER BY
         s.started_at ASC,
         COALESCE(st.completed_at, s.ended_at, s.started_at) ASC,
         se.position ASC,
         st."index" ASC,
         st.id ASC`,
      [exerciseId]
    );

    const recalculated = recalculateExercisePRFlags(
      setRows.map((r) => ({
        id: r.id,
        weight: r.weight,
        reps: r.reps,
        type: r.type,
        isWarmup: Boolean(r.is_warmup),
        completedAt: r.completed_at,
      })),
      equipment
    );

    const currentMap = new Map(
      setRows.map((r) => [
        r.id,
        {
          isPrWeight: Boolean(r.is_pr_weight),
          isPrVolume: Boolean(r.is_pr_volume),
        },
      ])
    );

    for (const item of recalculated) {
      const prev = currentMap.get(item.id);
      if (
        !prev ||
        prev.isPrWeight !== item.isPrWeight ||
        prev.isPrVolume !== item.isPrVolume
      ) {
        rawDb.runSync(
          'UPDATE sets SET is_pr_weight = ?, is_pr_volume = ? WHERE id = ?',
          [item.isPrWeight ? 1 : 0, item.isPrVolume ? 1 : 0, item.id]
        );
      }
    }
  }
}

/**
 * Exclui uma sessão concluída (e seus exercícios e séries) em transação única,
 * recalculando os flags de PR no histórico dos exercícios afetados.
 */
export function deleteCompletedSession(
  sessionId: string
): DeleteCompletedSessionResult {
  const rawDb = getExpoDb();

  return runInTransaction(rawDb, () => {
    const sessRows = rawDb.getAllSync<{ id: string; status: string }>(
      'SELECT id, status FROM sessions WHERE id = ? LIMIT 1',
      [sessionId]
    );

    if (sessRows.length === 0 || sessRows[0].status !== 'completed') {
      throw new Error('Sessão concluída não encontrada para exclusão.');
    }

    const exRows = rawDb.getAllSync<{ exercise_id: string }>(
      'SELECT DISTINCT exercise_id FROM session_exercises WHERE session_id = ?',
      [sessionId]
    );
    const affectedExerciseIds = exRows.map((r) => r.exercise_id);

    rawDb.runSync(
      `DELETE FROM sets
       WHERE session_exercise_id IN (
         SELECT id FROM session_exercises WHERE session_id = ?
       )`,
      [sessionId]
    );
    rawDb.runSync('DELETE FROM session_exercises WHERE session_id = ?', [sessionId]);
    rawDb.runSync(
      "DELETE FROM sessions WHERE id = ? AND status = 'completed'",
      [sessionId]
    );

    recalculateExercisesPRsWithDb(rawDb, affectedExerciseIds);

    return {
      deleted: true,
      affectedExerciseIds,
    };
  });
}

/**
 * Carrega uma sessão concluída com todos os exercícios e séries para edição em rascunho.
 */
export function getCompletedSessionForEdit(
  sessionId: string
): CompletedSessionForEdit | null {
  const rawDb = getExpoDb();

  const sRows = rawDb.getAllSync<{ unit: string }>(
    'SELECT unit FROM settings WHERE id = 1 LIMIT 1'
  );
  const unit: Unit = sRows[0]?.unit === 'lb' ? 'lb' : 'kg';

  const sessRows = rawDb.getAllSync<{
    id: string;
    name_snapshot: string;
    started_at: number;
    ended_at: number | null;
    total_paused_s: number;
    note: string | null;
    status: string;
  }>(
    `SELECT id, name_snapshot, started_at, ended_at, total_paused_s, note, status
     FROM sessions WHERE id = ? LIMIT 1`,
    [sessionId]
  );

  if (sessRows.length === 0 || sessRows[0].status !== 'completed') {
    return null;
  }

  const s = sessRows[0];
  const rawElapsedSec = s.ended_at
    ? Math.max(0, Math.floor((s.ended_at - s.started_at) / 1000) - (s.total_paused_s || 0))
    : 0;
  const durationMin = Math.max(1, Math.round(rawElapsedSec / 60));

  const exRows = rawDb.getAllSync<{
    id: string;
    exercise_id: string;
    name: string;
    muscle_group: string;
    equipment: string;
    position: number;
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
      se.position,
      se.target_sets,
      se.rep_min,
      se.rep_max,
      se.rest_s,
      se.note,
      se.superset_id,
      se.superset_type
     FROM session_exercises se
     JOIN exercises e ON e.id = se.exercise_id
     WHERE se.session_id = ?
     ORDER BY se.position ASC, se.id ASC`,
    [sessionId]
  );

  type EditSetRow = {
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
    type: string | null;
    reps_mode: string | null;
    min_reps: number | null;
    max_reps: number | null;
    effort_mode: string | null;
    effort_value: number | null;
    effort_value_max: number | null;
    effort_ref_exercise_id: string | null;
    rest_s: number | null;
    drop_percent: number | null;
    technique_config: string | null;
    sub_reps: string | null;
  };

  const setsBySeId = new Map<string, EditSetRow[]>();
  if (exRows.length > 0) {
    const seIds = exRows.map((ex) => ex.id);
    const placeholders = seIds.map(() => '?').join(', ');
    const allSetRows = rawDb.getAllSync<EditSetRow>(
      `SELECT
        id, session_exercise_id, "index", weight, reps, rpe, is_warmup,
        completed_at, is_pr_weight, is_pr_volume, type, reps_mode,
        min_reps, max_reps, effort_mode, effort_value, effort_value_max,
        effort_ref_exercise_id, rest_s, drop_percent, technique_config, sub_reps
       FROM sets
       WHERE session_exercise_id IN (${placeholders})
       ORDER BY "index" ASC, id ASC`,
      seIds
    );
    for (const st of allSetRows) {
      const list = setsBySeId.get(st.session_exercise_id);
      if (list) {
        list.push(st);
      } else {
        setsBySeId.set(st.session_exercise_id, [st]);
      }
    }
  }

  const exercises: CompletedSessionEditExercise[] = exRows.map((ex) => {
    const setRows = setsBySeId.get(ex.id) ?? [];

    return {
      id: ex.id,
      exerciseId: ex.exercise_id,
      name: ex.name,
      muscleGroup: ex.muscle_group,
      equipment: ex.equipment,
      position: ex.position,
      targetSets: ex.target_sets,
      repMin: ex.rep_min,
      repMax: ex.rep_max,
      restS: ex.rest_s,
      note: ex.note,
      supersetId: ex.superset_id,
      supersetType: (ex.superset_type as SupersetType | null) ?? null,
      sets: setRows.map((st) => ({
        id: st.id,
        sessionExerciseId: st.session_exercise_id,
        index: st.index,
        weight: st.weight,
        reps: st.reps,
        rpe: st.rpe,
        isWarmup: Boolean(st.is_warmup),
        completedAt: st.completed_at,
        isPrWeight: Boolean(st.is_pr_weight),
        isPrVolume: Boolean(st.is_pr_volume),
        type: (st.type || (st.is_warmup ? 'warmup' : 'normal')) as SetType,
        repsMode: (st.reps_mode || 'reps_range') as RepsMode,
        minReps: st.min_reps,
        maxReps: st.max_reps,
        effortMode: (st.effort_mode || 'none') as EffortMode,
        effortValue: st.effort_value,
        effortValueMax: st.effort_value_max,
        effortRefExerciseId: st.effort_ref_exercise_id,
        restS: st.rest_s,
        dropPercent: st.drop_percent,
        techniqueConfig: st.technique_config,
        subReps: st.sub_reps,
      })),
    };
  });

  return {
    id: s.id,
    name: s.name_snapshot,
    startedAt: s.started_at,
    endedAt: s.ended_at,
    durationMin,
    note: s.note,
    unit,
    exercises,
  };
}

function generateSessionExerciseId(idx: number): string {
  return `se_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`;
}

function generateSetId(idx: number): string {
  return `set_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`;
}

/**
 * Atualiza nota, duração, exercícios e séries de uma sessão concluída em transação única,
 * recalculando os flags de PR em ordem cronológica para todos os exercícios afetados.
 */
export function updateCompletedSession(
  sessionId: string,
  payload: UpdateCompletedSessionPayload
): UpdateCompletedSessionResult {
  const rawDb = getExpoDb();

  return runInTransaction(rawDb, () => {
    const sessRows = rawDb.getAllSync<{
      id: string;
      started_at: number;
      ended_at: number | null;
      status: string;
      total_paused_s: number;
      note: string | null;
    }>(
      'SELECT id, started_at, ended_at, status, total_paused_s, note FROM sessions WHERE id = ? LIMIT 1',
      [sessionId]
    );

    if (sessRows.length === 0 || sessRows[0].status !== 'completed') {
      throw new Error('Sessão concluída não encontrada para edição.');
    }

    const session = sessRows[0];
    const unit: Unit = payload.unit === 'lb' ? 'lb' : 'kg';
    let sessionEndedAt = session.ended_at ?? session.started_at;

    if (payload.durationMin !== undefined) {
      if (!Number.isFinite(payload.durationMin) || payload.durationMin < 1) {
        throw new Error('Duração inválida: informe pelo menos 1 minuto.');
      }
      const normalizedMin = Math.max(1, Math.round(payload.durationMin));
      const preservedPausedS = Math.max(0, session.total_paused_s || 0);
      sessionEndedAt = session.started_at + normalizedMin * 60 * 1000 + preservedPausedS * 1000;
      rawDb.runSync(
        'UPDATE sessions SET ended_at = ? WHERE id = ?',
        [sessionEndedAt, sessionId]
      );
    }

    if (payload.note !== undefined) {
      const normalizedNote = payload.note?.trim() ? payload.note.trim() : null;
      rawDb.runSync('UPDATE sessions SET note = ? WHERE id = ?', [
        normalizedNote,
        sessionId,
      ]);
    }

    const affectedExerciseIds = new Set<string>();

    // Coleta todos os exercise_ids originais antes das mutações
    const originalExRows = rawDb.getAllSync<{
      id: string;
      exercise_id: string;
    }>(
      'SELECT id, exercise_id FROM session_exercises WHERE session_id = ?',
      [sessionId]
    );
    const existingSeIds = new Set(originalExRows.map((r) => r.id));
    for (const r of originalExRows) {
      affectedExerciseIds.add(r.exercise_id);
    }

    if (payload.exercises !== undefined) {
      // Sincronização completa de exercícios e séries da sessão
      const keptSeIds = new Set<string>();

      // Mapear IDs finais de session_exercises (substituindo IDs temporários)
      const resolvedExercises = payload.exercises.map((ex, idx) => {
        affectedExerciseIds.add(ex.exerciseId);
        const isExisting = !ex.id.startsWith('tmp_') && existingSeIds.has(ex.id);
        const finalSeId = isExisting ? ex.id : generateSessionExerciseId(idx);
        if (isExisting) {
          keptSeIds.add(finalSeId);
        }
        return {
          ...ex,
          finalSeId,
          isExisting,
          position: idx,
        };
      });

      // 1. Remover session_exercises excluídos (e suas séries)
      for (const oldSeId of existingSeIds) {
        if (!keptSeIds.has(oldSeId)) {
          rawDb.runSync('DELETE FROM sets WHERE session_exercise_id = ?', [oldSeId]);
          rawDb.runSync('DELETE FROM session_exercises WHERE id = ?', [oldSeId]);
        }
      }

      // 2. Inserir / atualizar cada session_exercise e sincronizar suas séries
      for (const ex of resolvedExercises) {
        const normalizedExNote = ex.note?.trim() ? ex.note.trim() : null;
        const supersetId = ex.supersetId ?? null;
        const supersetType = supersetId ? (ex.supersetType ?? 'superset') : null;

        if (ex.isExisting) {
          rawDb.runSync(
            `UPDATE session_exercises
             SET exercise_id = ?, position = ?, target_sets = ?, rep_min = ?, rep_max = ?,
                 rest_s = ?, note = ?, superset_id = ?, superset_type = ?
             WHERE id = ? AND session_id = ?`,
            [
              ex.exerciseId,
              ex.position,
              ex.targetSets,
              ex.repMin,
              ex.repMax,
              ex.restS,
              normalizedExNote,
              supersetId,
              supersetType,
              ex.finalSeId,
              sessionId,
            ]
          );
        } else {
          rawDb.runSync(
            `INSERT INTO session_exercises (
              id, session_id, exercise_id, position, target_sets, rep_min, rep_max,
              rest_s, note, is_session_only, superset_id, superset_type
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
            [
              ex.finalSeId,
              sessionId,
              ex.exerciseId,
              ex.position,
              ex.targetSets,
              ex.repMin,
              ex.repMax,
              ex.restS,
              normalizedExNote,
              supersetId,
              supersetType,
            ]
          );
        }

        // Séries existentes deste session_exercise
        const existingSetRows = ex.isExisting
          ? rawDb.getAllSync<{ id: string; completed_at: number | null }>(
              'SELECT id, completed_at FROM sets WHERE session_exercise_id = ?',
              [ex.finalSeId]
            )
          : [];
        const existingSetMap = new Map(existingSetRows.map((s) => [s.id, s]));
        const keptSetIds = new Set<string>();

        const resolvedSets = ex.sets.map((st, sIdx) => {
          const isExistingSet = !st.id.startsWith('tmp_') && existingSetMap.has(st.id);
          const finalSetId = isExistingSet ? st.id : generateSetId(sIdx);
          if (isExistingSet) {
            keptSetIds.add(finalSetId);
          }
          return {
            ...st,
            finalSetId,
            isExistingSet,
            setIndex: sIdx + 1,
          };
        });

        // Remover séries deletadas no draft
        for (const oldSet of existingSetRows) {
          if (!keptSetIds.has(oldSet.id)) {
            rawDb.runSync('DELETE FROM sets WHERE id = ?', [oldSet.id]);
          }
        }

        // Inserir ou atualizar séries
        for (const st of resolvedSets) {
          if (st.weightKg !== undefined) {
            if (!Number.isFinite(st.weightKg) || st.weightKg < 0) {
              throw new Error('Carga inválida para a série.');
            }
          } else if (!Number.isFinite(st.weight) || st.weight < 0) {
            throw new Error('Carga inválida para a série.');
          }
          if (!Number.isFinite(st.reps) || st.reps < 0) {
            throw new Error('Repetições inválidas para a série.');
          }

          const weightKg =
            st.weightKg !== undefined ? round2(st.weightKg) : displayToKg(st.weight, unit);
          const repsInt = Math.round(st.reps);
          const normalizedRpe =
            st.rpe !== undefined && st.rpe !== null && Number.isFinite(st.rpe) && st.rpe > 0
              ? st.rpe
              : null;
          const setType: SetType = st.type ?? (st.isWarmup ? 'warmup' : 'normal');
          const isWarmupInt = st.isWarmup || setType === 'warmup' ? 1 : 0;

          // Regra cronológica: concluída usa completedAt existente ou ended_at da sessão (nunca Date.now())
          const isCompleted =
            st.isCompleted !== undefined ? st.isCompleted : st.completedAt !== null;
          const prevCompletedAt = existingSetMap.get(st.finalSetId)?.completed_at ?? null;
          const finalCompletedAt = isCompleted
            ? (st.completedAt ?? prevCompletedAt ?? sessionEndedAt)
            : null;

          if (st.isExistingSet) {
            rawDb.runSync(
              `UPDATE sets
               SET "index" = ?, weight = ?, reps = ?, rpe = ?, is_warmup = ?,
                   completed_at = ?, type = ?, reps_mode = ?, min_reps = ?, max_reps = ?,
                   effort_mode = ?, effort_value = ?, effort_value_max = ?,
                   effort_ref_exercise_id = ?, rest_s = ?, drop_percent = ?,
                   technique_config = ?, sub_reps = ?
               WHERE id = ? AND session_exercise_id = ?`,
              [
                st.setIndex,
                weightKg,
                repsInt,
                normalizedRpe,
                isWarmupInt,
                finalCompletedAt,
                setType,
                st.repsMode ?? 'reps_range',
                st.minReps ?? null,
                st.maxReps ?? null,
                st.effortMode ?? 'none',
                st.effortValue ?? null,
                st.effortValueMax ?? null,
                st.effortRefExerciseId ?? null,
                st.restS ?? null,
                st.dropPercent ?? null,
                st.techniqueConfig ?? null,
                st.subReps ?? null,
                st.finalSetId,
                ex.finalSeId,
              ]
            );
          } else {
            rawDb.runSync(
              `INSERT INTO sets (
                id, session_exercise_id, "index", weight, reps, rpe, is_warmup,
                completed_at, is_pr_weight, is_pr_volume, type, reps_mode,
                min_reps, max_reps, effort_mode, effort_value, effort_value_max,
                effort_ref_exercise_id, rest_s, is_session_only, drop_percent,
                technique_config, sub_reps
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
              [
                st.finalSetId,
                ex.finalSeId,
                st.setIndex,
                weightKg,
                repsInt,
                normalizedRpe,
                isWarmupInt,
                finalCompletedAt,
                setType,
                st.repsMode ?? 'reps_range',
                st.minReps ?? null,
                st.maxReps ?? null,
                st.effortMode ?? 'none',
                st.effortValue ?? null,
                st.effortValueMax ?? null,
                st.effortRefExerciseId ?? null,
                st.restS ?? null,
                st.dropPercent ?? null,
                st.techniqueConfig ?? null,
                st.subReps ?? null,
              ]
            );
          }
        }
      }

      // 3. Limpar supersets órfãos (se remoção deixou apenas 1 exercício com o mesmo superset_id)
      const supersetRows = rawDb.getAllSync<{ superset_id: string }>(
        'SELECT superset_id FROM session_exercises WHERE session_id = ? AND superset_id IS NOT NULL',
        [sessionId]
      );
      const supersetCounts = new Map<string, number>();
      for (const row of supersetRows) {
        supersetCounts.set(row.superset_id, (supersetCounts.get(row.superset_id) || 0) + 1);
      }
      for (const [ssId, count] of supersetCounts.entries()) {
        if (count <= 1) {
          rawDb.runSync(
            'UPDATE session_exercises SET superset_id = NULL, superset_type = NULL WHERE session_id = ? AND superset_id = ?',
            [sessionId, ssId]
          );
        }
      }
    } else {
      // Caminho legado (caso chamado apenas com sets/removedSetIds)
      const reindexSessionExerciseIds = new Set<string>();

      const removedIds = (payload.removedSetIds || []).filter(Boolean);
      if (removedIds.length > 0) {
        const placeholders = removedIds.map(() => '?').join(', ');
        const toRemoveRows = rawDb.getAllSync<{
          id: string;
          session_exercise_id: string;
          exercise_id: string;
        }>(
          `SELECT st.id, st.session_exercise_id, se.exercise_id
           FROM sets st
           JOIN session_exercises se ON se.id = st.session_exercise_id
           WHERE se.session_id = ? AND st.id IN (${placeholders})`,
          [sessionId, ...removedIds]
        );

        for (const row of toRemoveRows) {
          affectedExerciseIds.add(row.exercise_id);
          reindexSessionExerciseIds.add(row.session_exercise_id);
          rawDb.runSync('DELETE FROM sets WHERE id = ?', [row.id]);
        }

        for (const seId of reindexSessionExerciseIds) {
          const remaining = rawDb.getAllSync<{ id: string }>(
            'SELECT id FROM sets WHERE session_exercise_id = ? ORDER BY "index" ASC, id ASC',
            [seId]
          );
          remaining.forEach((r, idx) => {
            rawDb.runSync('UPDATE sets SET "index" = ? WHERE id = ?', [idx + 1, r.id]);
          });
        }
      }

      const setsToUpdate = payload.sets || [];
      if (setsToUpdate.length > 0) {
        const removedSet = new Set(removedIds);
        for (const setInput of setsToUpdate) {
          if (removedSet.has(setInput.id)) continue;

          if (setInput.weightKg !== undefined) {
            if (!Number.isFinite(setInput.weightKg) || setInput.weightKg < 0) {
              throw new Error('Carga inválida para a série.');
            }
          } else if (!Number.isFinite(setInput.weight) || setInput.weight < 0) {
            throw new Error('Carga inválida para a série.');
          }
          if (!Number.isFinite(setInput.reps) || setInput.reps < 0) {
            throw new Error('Repetições inválidas para a série.');
          }

          const ownerRows = rawDb.getAllSync<{
            id: string;
            exercise_id: string;
          }>(
            `SELECT st.id, se.exercise_id
             FROM sets st
             JOIN session_exercises se ON se.id = st.session_exercise_id
             WHERE st.id = ? AND se.session_id = ?
             LIMIT 1`,
            [setInput.id, sessionId]
          );

          if (ownerRows.length === 0) continue;

          affectedExerciseIds.add(ownerRows[0].exercise_id);
          const weightKg =
            setInput.weightKg !== undefined
              ? round2(setInput.weightKg)
              : displayToKg(setInput.weight, unit);
          const repsInt = Math.round(setInput.reps);

          if (setInput.rpe !== undefined) {
            const normalizedRpe =
              setInput.rpe !== null && Number.isFinite(setInput.rpe) && setInput.rpe > 0
                ? setInput.rpe
                : null;
            rawDb.runSync(
              'UPDATE sets SET weight = ?, reps = ?, rpe = ? WHERE id = ?',
              [weightKg, repsInt, normalizedRpe, setInput.id]
            );
          } else {
            rawDb.runSync('UPDATE sets SET weight = ?, reps = ? WHERE id = ?', [
              weightKg,
              repsInt,
              setInput.id,
            ]);
          }
        }
      }
    }

    const affectedList = Array.from(affectedExerciseIds);
    recalculateExercisesPRsWithDb(rawDb, affectedList);

    return {
      updated: true,
      affectedExerciseIds: affectedList,
    };
  });
}

export interface BootActiveSession {
  sessionId: string;
  workoutId?: string;
}

let recoveryColumnsEnsured = false;

/**
 * Garante que as colunas de recuperação da sessão existam na tabela `sessions`,
 * útil inclusive durante Fast Refresh quando `initializeDatabase` ainda não rodou.
 */
export function ensureSessionRecoveryColumns(
  rawDb: Pick<ExpoDbLike, 'getAllSync' | 'runSync'> & Partial<Pick<ExpoDbLike, 'execSync'>>
): void {
  if (recoveryColumnsEnsured) return;
  try {
    const cols = rawDb.getAllSync<{ name: string }>(`PRAGMA table_info(sessions)`);
    const existing = new Set(cols.map((c) => c.name));
    const statements: [string, string][] = [
      ['is_paused', `ALTER TABLE sessions ADD COLUMN is_paused INTEGER NOT NULL DEFAULT 0;`],
      ['paused_at', `ALTER TABLE sessions ADD COLUMN paused_at INTEGER;`],
      ['rest_end_at', `ALTER TABLE sessions ADD COLUMN rest_end_at INTEGER;`],
      ['rest_total_s', `ALTER TABLE sessions ADD COLUMN rest_total_s INTEGER;`],
      ['rest_label', `ALTER TABLE sessions ADD COLUMN rest_label TEXT;`],
      ['rest_triggered_set_id', `ALTER TABLE sessions ADD COLUMN rest_triggered_set_id TEXT;`],
      ['active_technique_set_id', `ALTER TABLE sessions ADD COLUMN active_technique_set_id TEXT;`],
      ['technique_dock_mode', `ALTER TABLE sessions ADD COLUMN technique_dock_mode TEXT;`],
      ['expanded_exercise_id', `ALTER TABLE sessions ADD COLUMN expanded_exercise_id TEXT;`],
    ];
    for (const [colName, sql] of statements) {
      if (!existing.has(colName)) {
        if (rawDb.execSync) {
          rawDb.execSync(sql);
        } else {
          rawDb.runSync(sql);
        }
      }
    }
    try {
      rawDb.runSync(
        `INSERT OR IGNORE INTO _migrations (version, name, applied_at) VALUES (?, ?, ?)`,
        [15, 'add_session_recovery_fields', Date.now()]
      );
    } catch {
      // ignora caso _migrations ainda não exista em testes isolados
    }
    recoveryColumnsEnsured = true;
  } catch {
    // não marca como ensured se falhou
  }
}

export interface FinishSessionTxOptions {
  now?: number;
  isPaused?: boolean;
  pausedAt?: number | null;
  totalPausedS?: number;
}

export interface FinishSessionTxResult {
  status: 'completed';
  endedAt: number;
  totalPausedS: number;
}

export interface DiscardSessionTxOptions {
  now?: number;
}

export interface DiscardSessionTxResult {
  status: 'discarded';
  endedAt: number;
}

/**
 * Conclui uma sessão `in_progress` em transação única, consolidando o tempo pausado
 * e limpando todos os campos temporários de recuperação.
 */
export function finishSessionTx(
  sessionId: string,
  options: FinishSessionTxOptions = {}
): FinishSessionTxResult {
  const rawDb = getExpoDb();
  ensureSessionRecoveryColumns(rawDb);

  return runInTransaction(rawDb, () => {
    const sessRows = rawDb.getAllSync<{
      id: string;
      status: string;
      total_paused_s: number;
      is_paused: number | null;
      paused_at: number | null;
    }>(
      `SELECT id, status, total_paused_s, is_paused, paused_at
       FROM sessions
       WHERE id = ?
       LIMIT 1`,
      [sessionId]
    );

    if (sessRows.length === 0) {
      throw new Error('Sessão não encontrada para conclusão.');
    }

    const row = sessRows[0];
    if (row.status !== 'in_progress') {
      throw new Error(`Sessão não está em andamento (status atual: ${row.status}).`);
    }

    const now = options.now ?? Date.now();
    const baseTotalPausedS = options.totalPausedS ?? row.total_paused_s ?? 0;
    const isPaused = options.isPaused ?? Boolean(row.is_paused);
    const pausedAt = options.pausedAt !== undefined ? options.pausedAt : row.paused_at;
    const extraPausedS =
      isPaused && pausedAt != null ? Math.max(0, Math.floor((now - pausedAt) / 1000)) : 0;
    const finalTotalPausedS = Math.max(0, baseTotalPausedS + extraPausedS);

    rawDb.runSync(
      `UPDATE sessions
       SET status = 'completed',
           ended_at = ?,
           total_paused_s = ?,
           is_paused = 0,
           paused_at = NULL,
           rest_end_at = NULL,
           rest_total_s = NULL,
           rest_label = NULL,
           rest_triggered_set_id = NULL,
           active_technique_set_id = NULL,
           technique_dock_mode = NULL,
           expanded_exercise_id = NULL
       WHERE id = ? AND status = 'in_progress'`,
      [now, finalTotalPausedS, sessionId]
    );

    return {
      status: 'completed',
      endedAt: now,
      totalPausedS: finalTotalPausedS,
    };
  });
}

/**
 * Descarta uma sessão `in_progress` em transação única, limpando todos os campos
 * temporários de recuperação.
 */
export function discardSessionTx(
  sessionId: string,
  options: DiscardSessionTxOptions = {}
): DiscardSessionTxResult {
  const rawDb = getExpoDb();
  ensureSessionRecoveryColumns(rawDb);

  return runInTransaction(rawDb, () => {
    const sessRows = rawDb.getAllSync<{ id: string; status: string }>(
      `SELECT id, status FROM sessions WHERE id = ? LIMIT 1`,
      [sessionId]
    );

    if (sessRows.length === 0) {
      throw new Error('Sessão não encontrada para descarte.');
    }

    const row = sessRows[0];
    if (row.status !== 'in_progress') {
      throw new Error(`Sessão não está em andamento (status atual: ${row.status}).`);
    }

    const now = options.now ?? Date.now();

    rawDb.runSync(
      `UPDATE sessions
       SET status = 'discarded',
           ended_at = ?,
           is_paused = 0,
           paused_at = NULL,
           rest_end_at = NULL,
           rest_total_s = NULL,
           rest_label = NULL,
           rest_triggered_set_id = NULL,
           active_technique_set_id = NULL,
           technique_dock_mode = NULL,
           expanded_exercise_id = NULL
       WHERE id = ? AND status = 'in_progress'`,
      [now, sessionId]
    );

    return {
      status: 'discarded',
      endedAt: now,
    };
  });
}

/**
 * Retorna a sessão `in_progress` mais recente para restauração automática no cold boot.
 */
export function getActiveInProgressSession(): BootActiveSession | null {
  try {
    const rawDb = getExpoDb();
    ensureSessionRecoveryColumns(rawDb);
    const rows = rawDb.getAllSync<{ id: string; workout_id: string | null }>(
      `SELECT id, workout_id
       FROM sessions
       WHERE status = 'in_progress'
       ORDER BY started_at DESC
       LIMIT 1`
    );
    if (rows.length === 0) return null;
    return {
      sessionId: rows[0].id,
      workoutId: rows[0].workout_id ?? undefined,
    };
  } catch {
    return null;
  }
}
