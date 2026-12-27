import { getExpoDb } from '../../db/client';
import {
  normalizeEquipmentName,
  normalizeMuscleName,
} from '../../domain/exerciseCatalog';
import { isMicroPauseTechnique } from '../../domain/techniqueMath';
import type { ExerciseKind } from '../../domain/types';
import {
  normalizeExerciseName,
  type LibraryExerciseCandidate,
} from '../../domain/transfer/exerciseMatcher';
import type {
  TransferDropTechnique,
  TransferExercise,
  WorkoutTransferPayload,
} from '../../domain/transfer/workoutTransferSchema';

export type ExerciseResolution =
  | {
      action: 'link';
      matchedExerciseId: string;
    }
  | {
      action: 'create';
      name?: string;
      muscleGroup?: string;
      equipment?: string;
      kind?: ExerciseKind;
      defaultRestS?: number;
    };

export type WorkoutConflictStrategy = 'copy' | 'replace';

export interface CommitImportResult {
  importedCount: number;
  createdExerciseIds: string[];
  workoutIds: string[];
  groupId: string;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
}

function buildNormalizedExercisePayload(ex: TransferExercise) {
  const name = ex.name?.trim();
  if (!name) {
    throw new Error('Nome do exercício inválido ou vazio.');
  }
  const muscleGroup = normalizeMuscleName(ex.muscleGroup);
  const equipment = normalizeEquipmentName(ex.equipment);
  const kind: ExerciseKind =
    ex.kind === 'isolamento' ? 'isolamento' : 'composto';
  const defaultRestS =
    typeof ex.restS === 'number' && Number.isFinite(ex.restS) && ex.restS >= 0
      ? Math.round(ex.restS)
      : 90;

  return { name, muscleGroup, equipment, kind, defaultRestS };
}

function findExistingExerciseByNormalizedName(
  normName: string
): LibraryExerciseCandidate | null {
  const rawDb = getExpoDb();
  const rows = rawDb.getAllSync<{
    id: string;
    name: string;
    muscle_group: string;
    equipment: string;
  }>(
    `SELECT id, name, muscle_group, equipment FROM exercises WHERE archived = 0`
  );

  for (const row of rows) {
    if (normalizeExerciseName(row.name) === normName) {
      return {
        id: row.id,
        name: row.name,
        muscleGroup: row.muscle_group,
        equipment: row.equipment,
      };
    }
  }
  return null;
}

/**
 * Cria imediatamente um exercício customizado no SQLite a partir dos metadados do JSON,
 * aplicando fallbacks seguros e evitando duplicatas pelo nome normalizado.
 */
export function createExerciseFromImport(
  ex: TransferExercise
): LibraryExerciseCandidate {
  const rawDb = getExpoDb();
  const { name, muscleGroup, equipment, kind, defaultRestS } =
    buildNormalizedExercisePayload(ex);
  const normName = normalizeExerciseName(name);

  const existing = findExistingExerciseByNormalizedName(normName);
  if (existing) {
    return existing;
  }

  const newId = makeId('ex_custom');
  rawDb.runSync(
    `INSERT INTO exercises (
      id, name, muscle_group, equipment, kind, default_increment, default_rest_s,
      notes, is_custom, archived, secondary_muscles, default_target_type
    ) VALUES (?, ?, ?, ?, ?, 2.5, ?, NULL, 1, 0, '[]', 'reps')`,
    [newId, name, muscleGroup, equipment, kind, defaultRestS]
  );

  return {
    id: newId,
    name,
    muscleGroup,
    equipment,
  };
}

/**
 * Cria em lote (transação única) todos os exercícios pendentes,
 * deduplicando pelo nome normalizado e retornando um mapa normalizedName -> exercício.
 */
export async function createExercisesBatchFromImport(
  exercises: readonly TransferExercise[]
): Promise<Record<string, LibraryExerciseCandidate>> {
  const rawDb = getExpoDb();
  const resultMap: Record<string, LibraryExerciseCandidate> = {};

  // Carrega biblioteca ativa uma única vez para deduplicação
  const existingRows = rawDb.getAllSync<{
    id: string;
    name: string;
    muscle_group: string;
    equipment: string;
  }>(
    `SELECT id, name, muscle_group, equipment FROM exercises WHERE archived = 0`
  );

  const existingByNorm = new Map<string, LibraryExerciseCandidate>();
  for (const row of existingRows) {
    const norm = normalizeExerciseName(row.name);
    if (norm && !existingByNorm.has(norm)) {
      existingByNorm.set(norm, {
        id: row.id,
        name: row.name,
        muscleGroup: row.muscle_group,
        equipment: row.equipment,
      });
    }
  }

  await rawDb.withTransactionAsync(async () => {
    for (const ex of exercises) {
      const { name, muscleGroup, equipment, kind, defaultRestS } =
        buildNormalizedExercisePayload(ex);
      const normName = normalizeExerciseName(name);

      if (resultMap[normName]) {
        continue;
      }

      const existing = existingByNorm.get(normName);
      if (existing) {
        resultMap[normName] = existing;
        continue;
      }

      const newId = makeId('ex_custom');
      rawDb.runSync(
        `INSERT INTO exercises (
          id, name, muscle_group, equipment, kind, default_increment, default_rest_s,
          notes, is_custom, archived, secondary_muscles, default_target_type
        ) VALUES (?, ?, ?, ?, ?, 2.5, ?, NULL, 1, 0, '[]', 'reps')`,
        [newId, name, muscleGroup, equipment, kind, defaultRestS]
      );

      const created: LibraryExerciseCandidate = {
        id: newId,
        name,
        muscleGroup,
        equipment,
      };
      existingByNorm.set(normName, created);
      resultMap[normName] = created;
    }
  });

  return resultMap;
}

/**
 * Verifica quais nomes de treino do payload já existem como treinos ativos no banco.
 */
export function findExistingWorkoutConflicts(
  payload: WorkoutTransferPayload
): string[] {
  const rawDb = getExpoDb();
  const existingRows = rawDb.getAllSync<{ name: string }>(
    `SELECT name FROM workouts WHERE is_active = 1`
  );
  const existingNormalized = new Set(
    existingRows.map((r) => r.name.trim().toLowerCase())
  );

  const conflicts: string[] = [];
  for (const w of payload.workouts) {
    const norm = w.name.trim().toLowerCase();
    if (existingNormalized.has(norm)) {
      conflicts.push(w.name.trim());
    }
  }
  return conflicts;
}

/**
 * Grava treinos, exercícios customizados (quando necessário) e séries planejadas
 * dentro de uma única transação SQLite.
 */
export async function commitImportedWorkouts(
  payload: WorkoutTransferPayload,
  resolutions: Record<string, ExerciseResolution>,
  conflictStrategy: WorkoutConflictStrategy = 'copy'
): Promise<CommitImportResult> {
  const rawDb = getExpoDb();

  const createdExerciseIds: string[] = [];
  const workoutIds: string[] = [];
  let targetGroupId = '';

  await rawDb.withTransactionAsync(async () => {
    // 1. Determina ou cria o grupo/programa de destino
    if (payload.type === 'program') {
      const groupName = payload.programName?.trim() || 'Programa Importado';
      const posRow = rawDb.getAllSync<{ maxPos: number | null }>(
        `SELECT MAX(position) AS maxPos FROM groups`
      )[0];
      const nextPos = (posRow?.maxPos ?? -1) + 1;
      const activeCountRow = rawDb.getAllSync<{ count: number }>(
        `SELECT COUNT(*) AS count FROM groups WHERE is_active = 1`
      )[0];
      const shouldActivate = (activeCountRow?.count ?? 0) === 0 ? 1 : 0;

      targetGroupId = makeId('grp');
      rawDb.runSync(
        `INSERT INTO groups (id, name, description, frequency_days, position, is_active, badge)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          targetGroupId,
          groupName,
          `Programa importado (${payload.workouts.length} treinos)`,
          Math.min(7, Math.max(1, payload.workouts.length)),
          nextPos,
          shouldActivate,
          'IMPORTADO',
        ]
      );
    } else {
      const activeGroup =
        rawDb.getAllSync<{ id: string }>(
          `SELECT id FROM groups WHERE is_active = 1 ORDER BY position ASC LIMIT 1`
        )[0] ??
        rawDb.getAllSync<{ id: string }>(
          `SELECT id FROM groups ORDER BY position ASC LIMIT 1`
        )[0];

      if (activeGroup) {
        targetGroupId = activeGroup.id;
      } else {
        targetGroupId = makeId('grp');
        rawDb.runSync(
          `INSERT INTO groups (id, name, description, frequency_days, position, is_active, badge)
           VALUES (?, ?, ?, ?, 0, 1, ?)`,
          [targetGroupId, 'Meus Treinos', 'Treinos importados', 3, 'IMPORTADO']
        );
      }
    }

    // 2. Cache local para exercícios criados nesta transação (evita duplicatas no mesmo programa)
    const createdByNorm = new Map<string, string>();

    const resolveExerciseId = (ex: TransferExercise): string => {
      const normKey = normalizeExerciseName(ex.name);
      const resolution = resolutions[normKey] ?? resolutions[ex.name];

      if (resolution?.action === 'link') {
        return resolution.matchedExerciseId;
      }

      const cachedId = createdByNorm.get(normKey);
      if (cachedId) {
        return cachedId;
      }

      const newId = makeId('ex_custom');
      const createCfg = resolution?.action === 'create' ? resolution : undefined;
      const exName = (createCfg?.name ?? ex.name).trim();
      const muscleGroup = normalizeMuscleName(
        createCfg?.muscleGroup ?? ex.muscleGroup
      );
      const equipment = normalizeEquipmentName(
        createCfg?.equipment ?? ex.equipment
      );
      const kind: ExerciseKind =
        createCfg?.kind ?? (ex.kind === 'isolamento' ? 'isolamento' : 'composto');
      const defaultRestS =
        createCfg?.defaultRestS ??
        (typeof ex.restS === 'number' && Number.isFinite(ex.restS) && ex.restS >= 0
          ? Math.round(ex.restS)
          : 90);

      rawDb.runSync(
        `INSERT INTO exercises (
          id, name, muscle_group, equipment, kind, default_increment, default_rest_s,
          notes, is_custom, archived, secondary_muscles, default_target_type
        ) VALUES (?, ?, ?, ?, ?, 2.5, ?, NULL, 1, 0, '[]', 'reps')`,
        [newId, exName, muscleGroup, equipment, kind, defaultRestS]
      );

      createdByNorm.set(normKey, newId);
      createdExerciseIds.push(newId);
      return newId;
    };

    // 3. Insere ou substitui cada treino do payload
    for (let wIdx = 0; wIdx < payload.workouts.length; wIdx++) {
      const workout = payload.workouts[wIdx];
      const baseName = workout.name.trim();

      const existingWorkout = rawDb.getAllSync<{ id: string; name: string }>(
        `SELECT id, name FROM workouts WHERE is_active = 1 AND LOWER(TRIM(name)) = LOWER(?) LIMIT 1`,
        [baseName]
      )[0];

      let workoutId: string;

      if (existingWorkout && conflictStrategy === 'replace') {
        workoutId = existingWorkout.id;
        // Garante que o treino substituído pertença ao grupo de destino (ex.: novo programa importado)
        rawDb.runSync(`UPDATE workouts SET group_id = ? WHERE id = ?`, [
          targetGroupId,
          workoutId,
        ]);
        // Remove exercícios antigos (ON DELETE CASCADE limpa workout_exercise_sets)
        rawDb.runSync(`DELETE FROM workout_exercises WHERE workout_id = ?`, [
          workoutId,
        ]);
      } else {
        workoutId = makeId('wk');
        const finalName = existingWorkout
          ? `${baseName} (Importado)`
          : baseName;

        const maxPosRow = rawDb.getAllSync<{ maxPos: number | null }>(
          `SELECT MAX(position) AS maxPos FROM workouts WHERE group_id = ?`,
          [targetGroupId]
        )[0];
        const nextPos = (maxPosRow?.maxPos ?? -1) + 1;

        rawDb.runSync(
          `INSERT INTO workouts (id, group_id, name, position, is_active)
           VALUES (?, ?, ?, ?, 1)`,
          [workoutId, targetGroupId, finalName, nextPos]
        );
      }

      workoutIds.push(workoutId);

      // 4. Exercícios e séries do treino
      for (let exIdx = 0; exIdx < workout.exercises.length; exIdx++) {
        const ex = workout.exercises[exIdx];
        const exerciseId = resolveExerciseId(ex);
        const weId = makeId('we');

        const mainSet =
          ex.sets.find((s) => s.type !== 'warmup') ?? ex.sets[0];
        const repMin = mainSet?.targetReps.min ?? 8;
        const repMax = mainSet?.targetReps.max ?? Math.max(repMin, 12);
        const restS =
          typeof ex.restS === 'number' && ex.restS >= 0 ? ex.restS : 90;

        rawDb.runSync(
          `INSERT INTO workout_exercises (
            id, workout_id, exercise_id, position, target_sets, rep_min, rep_max,
            rest_s, note, superset_id, superset_type
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            weId,
            workoutId,
            exerciseId,
            exIdx,
            ex.sets.length,
            repMin,
            repMax,
            restS,
            ex.note ?? null,
            ex.supersetId ?? null,
            ex.supersetType ?? null,
          ]
        );

        for (let sIdx = 0; sIdx < ex.sets.length; sIdx++) {
          const s = ex.sets[sIdx];
          const setId = makeId('wes');
          const effortMode = s.effortMode ?? 'none';
          const effortValue =
            effortMode !== 'none' ? (s.effortValue ?? null) : null;
          const effortValueMax =
            effortMode === 'rpe_range' ? (s.effortValueMax ?? null) : null;

          const dropPercent =
            s.type === 'drop'
              ? ((s.technique as TransferDropTechnique | undefined)?.dropPercent ?? 20)
              : null;

          const techniqueConfig =
            isMicroPauseTechnique(s.type) && s.technique
              ? JSON.stringify(s.technique)
              : null;

          rawDb.runSync(
            `INSERT INTO workout_exercise_sets (
              id, workout_exercise_id, position, type, reps_mode, min_reps, max_reps,
              effort_mode, effort_value, effort_value_max, effort_ref_exercise_id,
              rest_s, drop_percent, technique_config
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
            [
              setId,
              weId,
              sIdx,
              s.type,
              s.targetReps.mode,
              s.targetReps.min ?? null,
              s.targetReps.max ?? null,
              effortMode,
              effortValue,
              effortValueMax,
              s.restS ?? null,
              dropPercent,
              techniqueConfig,
            ]
          );
        }
      }
    }
  });

  return {
    importedCount: workoutIds.length,
    createdExerciseIds,
    workoutIds,
    groupId: targetGroupId,
  };
}
