import * as Clipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { getExpoDb } from '../../db/client';
import { isMicroPauseTechnique, parseTechniqueConfig } from '../../domain/techniqueMath';
import type {
  EffortMode,
  ExerciseKind,
  RepsMode,
  SetType,
  SupersetType,
} from '../../domain/types';
import {
  WORKOUT_TRANSFER_APP_ID,
  WORKOUT_TRANSFER_SCHEMA_VERSION,
  type TransferExercise,
  type TransferSet,
  type TransferTargetReps,
  type TransferTechnique,
  type TransferWorkout,
  type WorkoutTransferPayload,
} from '../../domain/transfer/workoutTransferSchema';

interface WorkoutRow {
  id: string;
  name: string;
  group_id: string | null;
}

interface GroupRow {
  id: string;
  name: string;
}

interface WorkoutExerciseJoinedRow {
  id: string;
  exercise_id: string;
  position: number;
  target_sets: number;
  rep_min: number;
  rep_max: number;
  rest_s: number;
  note: string | null;
  superset_id: string | null;
  superset_type: string | null;
  exercise_name: string;
  muscle_group: string;
  equipment: string;
  kind: string;
}

interface PlannedSetRow {
  id: string;
  position: number;
  type: string;
  reps_mode: string;
  min_reps: number | null;
  max_reps: number | null;
  effort_mode: string;
  effort_value: number | null;
  effort_value_max: number | null;
  rest_s: number | null;
  drop_percent: number | null;
  technique_config: string | null;
}

function buildTargetRepsFromRow(row: PlannedSetRow): TransferTargetReps {
  const mode = (row.reps_mode || 'reps_range') as RepsMode;
  if (mode === 'amrap') {
    return { mode: 'amrap' };
  }
  if (mode === 'reps' || mode === 'reps_max' || mode === 'time') {
    const val = row.min_reps ?? row.max_reps ?? 10;
    return { mode, min: val, max: val };
  }
  const min = row.min_reps ?? 8;
  const max = row.max_reps ?? Math.max(min, 12);
  return { mode, min, max };
}

function buildTechniqueFromRow(row: PlannedSetRow): TransferTechnique | undefined {
  if (row.type === 'drop') {
    return { dropPercent: row.drop_percent ?? 20 };
  }
  if (isMicroPauseTechnique(row.type)) {
    const parsed = parseTechniqueConfig(row.type, row.technique_config);
    return parsed ?? undefined;
  }
  return undefined;
}

function buildTransferWorkout(workoutId: string, workoutName: string): TransferWorkout {
  const rawDb = getExpoDb();

  const weRows = rawDb.getAllSync<WorkoutExerciseJoinedRow>(
    `SELECT
       we.id,
       we.exercise_id,
       we.position,
       we.target_sets,
       we.rep_min,
       we.rep_max,
       we.rest_s,
       we.note,
       we.superset_id,
       we.superset_type,
       e.name AS exercise_name,
       e.muscle_group,
       e.equipment,
       e.kind
     FROM workout_exercises we
     JOIN exercises e ON e.id = we.exercise_id
     WHERE we.workout_id = ?
     ORDER BY we.position ASC`,
    [workoutId]
  );

  const exercises: TransferExercise[] = weRows.map((we) => {
    const setRows = rawDb.getAllSync<PlannedSetRow>(
      `SELECT
         id,
         position,
         type,
         reps_mode,
         min_reps,
         max_reps,
         effort_mode,
         effort_value,
         effort_value_max,
         rest_s,
         drop_percent,
         technique_config
       FROM workout_exercise_sets
       WHERE workout_exercise_id = ?
       ORDER BY position ASC`,
      [we.id]
    );

    let sets: TransferSet[];
    if (setRows.length > 0) {
      sets = setRows.map((row) => {
        const setObj: TransferSet = {
          type: (row.type || 'normal') as SetType,
          targetReps: buildTargetRepsFromRow(row),
        };

        if (row.effort_mode && row.effort_mode !== 'none') {
          setObj.effortMode = row.effort_mode as EffortMode;
          if (row.effort_value !== null && row.effort_value !== undefined) {
            setObj.effortValue = row.effort_value;
          }
          if (row.effort_value_max !== null && row.effort_value_max !== undefined) {
            setObj.effortValueMax = row.effort_value_max;
          }
        }

        if (row.rest_s !== null && row.rest_s !== undefined) {
          setObj.restS = row.rest_s;
        }

        const technique = buildTechniqueFromRow(row);
        if (technique) {
          setObj.technique = technique;
        }

        return setObj;
      });
    } else {
      const count = Math.max(1, we.target_sets || 1);
      sets = Array.from({ length: count }, () => ({
        type: 'normal' as SetType,
        targetReps: {
          mode: 'reps_range' as RepsMode,
          min: we.rep_min ?? 8,
          max: we.rep_max ?? 12,
        },
      }));
    }

    const exercise: TransferExercise = {
      name: we.exercise_name,
      sets,
    };

    if (we.muscle_group) exercise.muscleGroup = we.muscle_group;
    if (we.equipment) exercise.equipment = we.equipment;
    if (we.kind === 'composto' || we.kind === 'isolamento') {
      exercise.kind = we.kind as ExerciseKind;
    }
    if (typeof we.rest_s === 'number' && we.rest_s >= 0) {
      exercise.restS = we.rest_s;
    }
    if (we.note && we.note.trim()) {
      exercise.note = we.note.trim();
    }
    if (we.superset_id) {
      exercise.supersetId = we.superset_id;
    }
    if (we.superset_type === 'biset' || we.superset_type === 'superset') {
      exercise.supersetType = we.superset_type as SupersetType;
    }

    return exercise;
  });

  return {
    name: workoutName,
    exercises,
  };
}

/**
 * Lê um treino completo do SQLite (exercícios, séries, esforço e técnicas)
 * e monta o payload de transferência com `type: 'workout'`.
 */
export function buildWorkoutExportPayload(workoutId: string): WorkoutTransferPayload {
  const rawDb = getExpoDb();
  const rows = rawDb.getAllSync<WorkoutRow>(
    `SELECT id, name, group_id FROM workouts WHERE id = ? LIMIT 1`,
    [workoutId]
  );

  const workoutRow = rows[0];
  if (!workoutRow) {
    throw new Error('Treino não encontrado para exportação.');
  }

  return {
    schemaVersion: WORKOUT_TRANSFER_SCHEMA_VERSION,
    app: WORKOUT_TRANSFER_APP_ID,
    type: 'workout',
    workouts: [buildTransferWorkout(workoutRow.id, workoutRow.name)],
  };
}

/**
 * Lê todos os treinos de um programa/divisão (ou do grupo ativo atual)
 * e monta o payload de transferência com `type: 'program'`.
 */
export function buildProgramExportPayload(programId?: string): WorkoutTransferPayload {
  const rawDb = getExpoDb();

  let groupRow: GroupRow | undefined;
  if (programId) {
    groupRow = rawDb.getAllSync<GroupRow>(
      `SELECT id, name FROM groups WHERE id = ? LIMIT 1`,
      [programId]
    )[0];
  } else {
    groupRow =
      rawDb.getAllSync<GroupRow>(
        `SELECT id, name FROM groups WHERE is_active = 1 ORDER BY position ASC LIMIT 1`
      )[0] ??
      rawDb.getAllSync<GroupRow>(
        `SELECT id, name FROM groups ORDER BY position ASC LIMIT 1`
      )[0];
  }

  if (!groupRow) {
    throw new Error('Nenhum programa encontrado para exportação.');
  }

  const workoutRows = rawDb.getAllSync<WorkoutRow>(
    `SELECT id, name, group_id
     FROM workouts
     WHERE group_id = ? AND is_active = 1
     ORDER BY position ASC, name ASC`,
    [groupRow.id]
  );

  if (workoutRows.length === 0) {
    throw new Error(`O programa "${groupRow.name}" não possui treinos ativos.`);
  }

  return {
    schemaVersion: WORKOUT_TRANSFER_SCHEMA_VERSION,
    app: WORKOUT_TRANSFER_APP_ID,
    type: 'program',
    programName: groupRow.name,
    workouts: workoutRows.map((w) => buildTransferWorkout(w.id, w.name)),
  };
}

/**
 * Serializa o payload com indentação legível e copia para a área de transferência.
 */
export async function copyPayloadToClipboard(
  payload: WorkoutTransferPayload
): Promise<void> {
  const json = JSON.stringify(payload, null, 2);
  await Clipboard.setStringAsync(json);
}

function sanitizeFileBaseName(raw: string): string {
  const normalized = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || 'treino-volt';
}

/**
 * Grava um arquivo .json temporário em FileSystem.cacheDirectory e abre o share sheet nativo.
 */
export async function sharePayloadAsFile(
  payload: WorkoutTransferPayload,
  fileBaseName: string
): Promise<void> {
  if (!FileSystem.cacheDirectory) {
    throw new Error('Diretório temporário indisponível neste dispositivo.');
  }

  const safeName = sanitizeFileBaseName(fileBaseName);
  const fileUri = `${FileSystem.cacheDirectory}${safeName}.json`;
  const json = JSON.stringify(payload, null, 2);

  await FileSystem.writeAsStringAsync(fileUri, json, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Compartilhamento nativo não disponível neste dispositivo.');
  }

  await Sharing.shareAsync(fileUri, {
    mimeType: 'application/json',
    dialogTitle: `Exportar ${fileBaseName}`,
    UTI: 'public.json',
  });
}
