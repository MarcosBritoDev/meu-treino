import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { getExpoDb, runInTransaction } from './client';
import { useSettingsStore } from '../store/useSettingsStore';

export const BACKUP_APP_ID = 'volt-precision' as const;
export const BACKUP_FORMAT_VERSION = 1 as const;
export const BACKUP_REMINDER_DAYS = 15;
export const BACKUP_REMINDER_MIN_SESSIONS = 3;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const BACKUP_TABLES = [
  'settings',
  'exercises',
  'groups',
  'workouts',
  'workout_exercises',
  'workout_exercise_sets',
  'sessions',
  'session_exercises',
  'sets',
  'cardio_logs',
] as const;

export type BackupTableName = (typeof BACKUP_TABLES)[number];
export type BackupRow = Record<string, unknown>;

export type VoltBackupData = Record<BackupTableName, BackupRow[]>;

export interface VoltBackupPayload {
  app: typeof BACKUP_APP_ID;
  formatVersion: number;
  exportedAt: number;
  data: VoltBackupData;
}

export interface BackupSummary {
  sessionsCount: number;
  workoutsCount: number;
  exercisesCount: number;
  cardioLogsCount?: number;
}

export type BackupValidationResult =
  | { ok: true; payload: VoltBackupPayload; summary: BackupSummary }
  | { ok: false; error: string };

export interface ExportBackupResult {
  fileUri: string;
  fileName: string;
  exportedAt: number;
  payload: VoltBackupPayload;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function asStringOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function asNumberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function asBoolInt(value: unknown, fallback: 0 | 1): 0 | 1 {
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return value !== 0 ? 1 : 0;
  return fallback;
}

function isNonNegativeFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/**
 * Retorna true apenas se o usuário já concluiu >= 3 treinos e nunca fez backup
 * ou o último backup ocorreu há 15 dias ou mais.
 */
export function shouldRemindBackup(
  lastBackupAt: number | null,
  completedSessionsCount: number,
  nowMs: number = Date.now()
): boolean {
  if (completedSessionsCount < BACKUP_REMINDER_MIN_SESSIONS) {
    return false;
  }
  if (lastBackupAt === null || !Number.isFinite(lastBackupAt)) {
    return true;
  }
  return nowMs - lastBackupAt >= BACKUP_REMINDER_DAYS * MS_PER_DAY;
}

/**
 * Gera o nome do arquivo de backup usando a data local (YYYY-MM-DD).
 */
export function formatBackupFileName(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `volt-precision-backup-${year}-${month}-${day}.json`;
}

/**
 * Formata o status do último backup para exibição na UI.
 */
export function formatLastBackupStatus(
  lastBackupAt: number | null,
  nowMs: number = Date.now()
): { label: string; isOverdue: boolean } {
  if (lastBackupAt === null || !Number.isFinite(lastBackupAt)) {
    return {
      label: 'Nenhum backup realizado ainda',
      isOverdue: false,
    };
  }

  const d = new Date(lastBackupAt);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');

  const diffDays = Math.max(0, Math.floor((nowMs - lastBackupAt) / MS_PER_DAY));
  let relative = 'hoje';
  if (diffDays === 1) {
    relative = 'ontem';
  } else if (diffDays > 1) {
    relative = `há ${diffDays} dias`;
  }

  return {
    label: `${day}/${month}/${year} às ${hours}:${mins} (${relative})`,
    isOverdue: diffDays >= BACKUP_REMINDER_DAYS,
  };
}

/**
 * Coleta todas as tabelas do SQLite e monta o payload versionado de backup.
 */
export function buildBackupPayload(nowMs: number = Date.now()): VoltBackupPayload {
  const rawDb = getExpoDb();

  const data: VoltBackupData = runInTransaction(rawDb, () => {
    let cardioRows: BackupRow[] = [];
    try {
      cardioRows = rawDb.getAllSync<BackupRow>('SELECT * FROM cardio_logs');
    } catch {
      cardioRows = [];
    }

    return {
      settings: rawDb.getAllSync<BackupRow>('SELECT * FROM settings'),
      exercises: rawDb.getAllSync<BackupRow>('SELECT * FROM exercises'),
      groups: rawDb.getAllSync<BackupRow>('SELECT * FROM groups'),
      workouts: rawDb.getAllSync<BackupRow>('SELECT * FROM workouts'),
      workout_exercises: rawDb.getAllSync<BackupRow>('SELECT * FROM workout_exercises'),
      workout_exercise_sets: rawDb.getAllSync<BackupRow>('SELECT * FROM workout_exercise_sets'),
      sessions: rawDb.getAllSync<BackupRow>('SELECT * FROM sessions'),
      session_exercises: rawDb.getAllSync<BackupRow>('SELECT * FROM session_exercises'),
      sets: rawDb.getAllSync<BackupRow>('SELECT * FROM sets'),
      cardio_logs: cardioRows,
    };
  });

  return {
    app: BACKUP_APP_ID,
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt: nowMs,
    data,
  };
}

/**
 * Registra o timestamp do último backup no SQLite e na store.
 */
export async function recordLastBackupAt(exportedAt: number): Promise<void> {
  const rawDb = getExpoDb();
  rawDb.runSync('UPDATE settings SET last_backup_at = ? WHERE id = 1', [exportedAt]);
  await useSettingsStore.getState().setLastBackupAt(exportedAt);
}

/**
 * Gera o arquivo JSON em cache, abre o compartilhamento nativo e registra last_backup_at.
 */
export async function exportBackupFile(): Promise<ExportBackupResult> {
  const exportedAt = Date.now();
  const payload = buildBackupPayload(exportedAt);
  const fileName = formatBackupFileName(new Date(exportedAt));

  if (!FileSystem.cacheDirectory) {
    throw new Error('Diretório temporário indisponível neste dispositivo.');
  }

  const fileUri = `${FileSystem.cacheDirectory}${fileName}`;
  const json = JSON.stringify(payload, null, 2);

  await FileSystem.writeAsStringAsync(fileUri, json, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('O compartilhamento de arquivos não está disponível neste dispositivo.');
  }

  await Sharing.shareAsync(fileUri, {
    mimeType: 'application/json',
    dialogTitle: 'Exportar backup do Volt Precision',
    UTI: 'public.json',
  });

  await recordLastBackupAt(exportedAt);

  return {
    fileUri,
    fileName,
    exportedAt,
    payload,
  };
}

function validateTableRows(table: BackupTableName, rows: unknown[]): string | null {
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!isPlainObject(row)) {
      return `Registro inválido na tabela "${table}" (item ${i + 1}).`;
    }

    if (table === 'settings') continue;

    if (!asNonEmptyString(row.id)) {
      return `Registro sem identificador válido na tabela "${table}" (item ${i + 1}).`;
    }

    if (
      (table === 'exercises' || table === 'groups' || table === 'workouts') &&
      typeof row.name !== 'string'
    ) {
      return `Registro sem nome válido na tabela "${table}" (item ${i + 1}).`;
    }

    if (table === 'workout_exercises') {
      if (!asNonEmptyString(row.workout_id) || !asNonEmptyString(row.exercise_id)) {
        return `Exercício de treino inválido na posição ${i + 1}.`;
      }
    }

    if (table === 'workout_exercise_sets' && !asNonEmptyString(row.workout_exercise_id)) {
      return `Série planejada inválida na posição ${i + 1}.`;
    }

    if (table === 'sessions' && !isNonNegativeFiniteNumber(row.started_at)) {
      return `Sessão inválida na posição ${i + 1} (data de início inválida).`;
    }

    if (table === 'session_exercises') {
      if (!asNonEmptyString(row.session_id) || !asNonEmptyString(row.exercise_id)) {
        return `Exercício de sessão inválido na posição ${i + 1}.`;
      }
    }

    if (table === 'sets') {
      if (!asNonEmptyString(row.session_exercise_id)) {
        return `Série registrada inválida na posição ${i + 1}.`;
      }
      if (!isNonNegativeFiniteNumber(row.weight)) {
        return `Série registrada inválida na posição ${i + 1} (carga inválida).`;
      }
      if (!isNonNegativeFiniteNumber(row.reps)) {
        return `Série registrada inválida na posição ${i + 1} (repetições inválidas).`;
      }
    }

    if (table === 'cardio_logs') {
      const validTypes = new Set(['treadmill', 'stairs', 'bike']);
      const validSources = new Set(['pedometer', 'accelerometer', 'manual']);
      if (typeof row.type !== 'string' || !validTypes.has(row.type)) {
        return `Registro de cardio inválido na posição ${i + 1} (modalidade inválida).`;
      }
      if (typeof row.source !== 'string' || !validSources.has(row.source)) {
        return `Registro de cardio inválido na posição ${i + 1} (origem inválida).`;
      }
      if (!isNonNegativeFiniteNumber(row.duration_seconds)) {
        return `Registro de cardio inválido na posição ${i + 1} (duração inválida).`;
      }
      if (!isNonNegativeFiniteNumber(row.steps_or_reps)) {
        return `Registro de cardio inválido na posição ${i + 1} (passos/repetições inválidos).`;
      }
      if (!isNonNegativeFiniteNumber(row.created_at)) {
        return `Registro de cardio inválido na posição ${i + 1} (data inválida).`;
      }
    }
  }
  return null;
}

function validateReferentialIntegrity(data: VoltBackupData): string | null {
  const groupIds = new Set(data.groups.map((r) => String(r.id)));
  const exerciseIds = new Set(data.exercises.map((r) => String(r.id)));
  const workoutIds = new Set(data.workouts.map((r) => String(r.id)));
  const workoutExerciseIds = new Set(data.workout_exercises.map((r) => String(r.id)));
  const sessionIds = new Set(data.sessions.map((r) => String(r.id)));
  const sessionExerciseIds = new Set(data.session_exercises.map((r) => String(r.id)));

  for (let i = 0; i < data.workouts.length; i++) {
    const groupId = data.workouts[i].group_id;
    if (groupId !== null && groupId !== undefined && !groupIds.has(String(groupId))) {
      return `Referência inválida na tabela "workouts" (item ${i + 1}): grupo "${String(groupId)}" não encontrado.`;
    }
  }

  for (let i = 0; i < data.workout_exercises.length; i++) {
    const row = data.workout_exercises[i];
    const workoutId = String(row.workout_id);
    if (!workoutIds.has(workoutId)) {
      return `Referência inválida na tabela "workout_exercises" (item ${i + 1}): treino "${workoutId}" não encontrado.`;
    }
    const exerciseId = String(row.exercise_id);
    if (!exerciseIds.has(exerciseId)) {
      return `Referência inválida na tabela "workout_exercises" (item ${i + 1}): exercício "${exerciseId}" não encontrado.`;
    }
  }

  for (let i = 0; i < data.workout_exercise_sets.length; i++) {
    const weId = String(data.workout_exercise_sets[i].workout_exercise_id);
    if (!workoutExerciseIds.has(weId)) {
      return `Referência inválida na tabela "workout_exercise_sets" (item ${i + 1}): exercício de treino "${weId}" não encontrado.`;
    }
  }

  for (let i = 0; i < data.sessions.length; i++) {
    const workoutId = data.sessions[i].workout_id;
    if (workoutId !== null && workoutId !== undefined && !workoutIds.has(String(workoutId))) {
      return `Referência inválida na tabela "sessions" (item ${i + 1}): treino "${String(workoutId)}" não encontrado.`;
    }
  }

  for (let i = 0; i < data.session_exercises.length; i++) {
    const row = data.session_exercises[i];
    const sessionId = String(row.session_id);
    if (!sessionIds.has(sessionId)) {
      return `Referência inválida na tabela "session_exercises" (item ${i + 1}): sessão "${sessionId}" não encontrada.`;
    }
    const exerciseId = String(row.exercise_id);
    if (!exerciseIds.has(exerciseId)) {
      return `Referência inválida na tabela "session_exercises" (item ${i + 1}): exercício "${exerciseId}" não encontrado.`;
    }
  }

  for (let i = 0; i < data.sets.length; i++) {
    const seId = String(data.sets[i].session_exercise_id);
    if (!sessionExerciseIds.has(seId)) {
      return `Referência inválida na tabela "sets" (item ${i + 1}): exercício de sessão "${seId}" não encontrado.`;
    }
  }

  for (let i = 0; i < data.cardio_logs.length; i++) {
    const sessionId = data.cardio_logs[i].workout_session_id;
    if (sessionId !== null && sessionId !== undefined && !sessionIds.has(String(sessionId))) {
      return `Referência inválida na tabela "cardio_logs" (item ${i + 1}): sessão "${String(sessionId)}" não encontrada.`;
    }
  }

  return null;
}

/**
 * Valida o JSON bruto de um arquivo de backup e retorna o payload tipado + resumo.
 */
export function parseAndValidateBackup(rawJson: string): BackupValidationResult {
  if (typeof rawJson !== 'string' || rawJson.trim().length === 0) {
    return { ok: false, error: 'O arquivo selecionado está vazio.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      error: 'O arquivo não contém um JSON válido.',
    };
  }

  if (!isPlainObject(parsed)) {
    return {
      ok: false,
      error: 'Estrutura de backup inválida.',
    };
  }

  if (parsed.app !== BACKUP_APP_ID) {
    return {
      ok: false,
      error: 'Este arquivo não é um backup válido do Volt Precision.',
    };
  }

  if (typeof parsed.formatVersion !== 'number' || !Number.isInteger(parsed.formatVersion)) {
    return {
      ok: false,
      error: 'Versão do formato de backup inválida.',
    };
  }

  if (parsed.formatVersion > BACKUP_FORMAT_VERSION) {
    return {
      ok: false,
      error:
        'Este backup foi criado em uma versão mais nova do Volt Precision. Atualize o aplicativo para restaurá-lo.',
    };
  }

  if (parsed.formatVersion < 1) {
    return {
      ok: false,
      error: 'Versão do formato de backup não suportada.',
    };
  }

  if (!isPlainObject(parsed.data)) {
    return {
      ok: false,
      error: 'O arquivo de backup não possui o bloco de dados esperado.',
    };
  }

  for (const table of BACKUP_TABLES) {
    const rawTableData = parsed.data[table];
    // Compatibilidade com backups antigos que ainda não incluíam cardio_logs
    if (table === 'cardio_logs' && rawTableData === undefined) {
      continue;
    }
    if (!Array.isArray(rawTableData)) {
      return {
        ok: false,
        error: `Backup incompleto: a tabela "${table}" está ausente.`,
      };
    }

    const rowError = validateTableRows(table, rawTableData);
    if (rowError) {
      return { ok: false, error: rowError };
    }
  }

  const rawData = parsed.data as Partial<VoltBackupData>;
  const data: VoltBackupData = {
    settings: rawData.settings ?? [],
    exercises: rawData.exercises ?? [],
    groups: rawData.groups ?? [],
    workouts: rawData.workouts ?? [],
    workout_exercises: rawData.workout_exercises ?? [],
    workout_exercise_sets: rawData.workout_exercise_sets ?? [],
    sessions: rawData.sessions ?? [],
    session_exercises: rawData.session_exercises ?? [],
    sets: rawData.sets ?? [],
    cardio_logs: rawData.cardio_logs ?? [],
  };

  const refError = validateReferentialIntegrity(data);
  if (refError) {
    return { ok: false, error: refError };
  }

  const exportedAt =
    typeof parsed.exportedAt === 'number' && Number.isFinite(parsed.exportedAt)
      ? parsed.exportedAt
      : Date.now();

  const completedSessionsCount = data.sessions.filter(
    (s) => s.status === 'completed'
  ).length;

  return {
    ok: true,
    payload: {
      app: BACKUP_APP_ID,
      formatVersion: parsed.formatVersion,
      exportedAt,
      data,
    },
    summary: {
      sessionsCount: completedSessionsCount,
      workoutsCount: data.workouts.length,
      exercisesCount: data.exercises.length,
      cardioLogsCount: data.cardio_logs.length,
    },
  };
}

/**
 * Restaura um backup validado em transação única atômica.
 * Bloqueia caso exista uma sessão com status 'in_progress'.
 */
export async function restoreBackupPayload(payload: VoltBackupPayload): Promise<void> {
  const rawDb = getExpoDb();
  const { data } = payload;

  runInTransaction(rawDb, () => {
    const activeRows = rawDb.getAllSync<{ id: string }>(
      "SELECT id FROM sessions WHERE status = 'in_progress' LIMIT 1"
    );
    if (activeRows.length > 0) {
      throw new Error(
        'Existe um treino em andamento. Finalize ou descarte o treino ativo antes de restaurar um backup.'
      );
    }

    // 1. Limpeza na ordem inversa das foreign keys
    rawDb.execSync(`
      DELETE FROM sets;
      DELETE FROM session_exercises;
      DELETE FROM cardio_logs;
      DELETE FROM sessions;
      DELETE FROM workout_exercise_sets;
      DELETE FROM workout_exercises;
      DELETE FROM workouts;
      DELETE FROM groups;
      DELETE FROM exercises;
      DELETE FROM settings;
    `);

    // 2. Inserção na ordem direta das foreign keys
    const s = data.settings[0] ?? {};
    rawDb.runSync(
      `INSERT INTO settings (
        id, user_name, unit, default_increment, default_rest_s,
        auto_rest_timer, rest_alert, workout_log_mode, theme_mode,
        onboarded, weekly_goal, one_rm_max_reps, one_rm_formula,
        show_progression_hints, last_backup_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
      [
        asStringOrNull(s.user_name),
        s.unit === 'lb' ? 'lb' : 'kg',
        asNumber(s.default_increment, 2.5),
        asNumber(s.default_rest_s, 90),
        asBoolInt(s.auto_rest_timer, 1),
        asStringOrNull(s.rest_alert) ?? 'vibrate',
        s.workout_log_mode === 'quick' ? 'quick' : 'table',
        asStringOrNull(s.theme_mode) ?? 'warm-dark',
        asNumberOrNull(s.weekly_goal),
        asNumber(s.one_rm_max_reps, 12),
        s.one_rm_formula === 'brzycki' ? 'brzycki' : 'epley',
        asBoolInt(s.show_progression_hints, 1),
        asNumberOrNull(s.last_backup_at),
      ]
    );

    for (const ex of data.exercises) {
      rawDb.runSync(
        `INSERT INTO exercises (
          id, name, muscle_group, equipment, kind, default_increment,
          default_rest_s, notes, is_custom, archived, secondary_muscles,
          default_target_type
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          String(ex.id),
          String(ex.name),
          asStringOrNull(ex.muscle_group) ?? 'Peito',
          asStringOrNull(ex.equipment) ?? 'Barra',
          asStringOrNull(ex.kind) ?? 'composto',
          asNumber(ex.default_increment, 2.5),
          asNumber(ex.default_rest_s, 90),
          asStringOrNull(ex.notes),
          asBoolInt(ex.is_custom, 0),
          asBoolInt(ex.archived, 0),
          asStringOrNull(ex.secondary_muscles) ?? '[]',
          ex.default_target_type === 'time' ? 'time' : 'reps',
        ]
      );
    }

    for (const g of data.groups) {
      rawDb.runSync(
        `INSERT INTO groups (
          id, name, description, frequency_days, position, is_active, badge
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          String(g.id),
          String(g.name),
          asStringOrNull(g.description),
          asNumberOrNull(g.frequency_days),
          asNumber(g.position, 0),
          asBoolInt(g.is_active, 1),
          asStringOrNull(g.badge),
        ]
      );
    }

    for (const w of data.workouts) {
      rawDb.runSync(
        `INSERT INTO workouts (id, group_id, name, position, is_active)
         VALUES (?, ?, ?, ?, ?)`,
        [
          String(w.id),
          asStringOrNull(w.group_id),
          String(w.name),
          asNumber(w.position, 0),
          asBoolInt(w.is_active, 1),
        ]
      );
    }

    for (const we of data.workout_exercises) {
      rawDb.runSync(
        `INSERT INTO workout_exercises (
          id, workout_id, exercise_id, position, target_sets,
          rep_min, rep_max, rest_s, note, superset_id, superset_type
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          String(we.id),
          String(we.workout_id),
          String(we.exercise_id),
          asNumber(we.position, 0),
          asNumber(we.target_sets, 3),
          asNumber(we.rep_min, 8),
          asNumber(we.rep_max, 12),
          asNumber(we.rest_s, 90),
          asStringOrNull(we.note),
          asStringOrNull(we.superset_id),
          asStringOrNull(we.superset_type),
        ]
      );
    }

    for (const wes of data.workout_exercise_sets) {
      rawDb.runSync(
        `INSERT INTO workout_exercise_sets (
          id, workout_exercise_id, position, type, reps_mode,
          min_reps, max_reps, effort_mode, effort_value, effort_value_max,
          effort_ref_exercise_id, rest_s, drop_percent, technique_config
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          String(wes.id),
          String(wes.workout_exercise_id),
          asNumber(wes.position, 0),
          asStringOrNull(wes.type) ?? 'normal',
          asStringOrNull(wes.reps_mode) ?? 'reps_range',
          asNumberOrNull(wes.min_reps),
          asNumberOrNull(wes.max_reps),
          asStringOrNull(wes.effort_mode) ?? 'none',
          asNumberOrNull(wes.effort_value),
          asNumberOrNull(wes.effort_value_max),
          asStringOrNull(wes.effort_ref_exercise_id),
          asNumberOrNull(wes.rest_s),
          asNumberOrNull(wes.drop_percent),
          asStringOrNull(wes.technique_config),
        ]
      );
    }

    for (const sess of data.sessions) {
      rawDb.runSync(
        `INSERT INTO sessions (
          id, workout_id, name_snapshot, started_at, ended_at, status,
          total_paused_s, is_paused, paused_at, rest_end_at, rest_total_s,
          rest_label, rest_triggered_set_id, active_technique_set_id,
          technique_dock_mode, expanded_exercise_id, note
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          String(sess.id),
          asStringOrNull(sess.workout_id),
          asStringOrNull(sess.name_snapshot) ?? 'Treino',
          asNumber(sess.started_at, Date.now()),
          asNumberOrNull(sess.ended_at),
          asStringOrNull(sess.status) ?? 'completed',
          asNumber(sess.total_paused_s, 0),
          asBoolInt(sess.is_paused, 0),
          asNumberOrNull(sess.paused_at),
          asNumberOrNull(sess.rest_end_at),
          asNumberOrNull(sess.rest_total_s),
          asStringOrNull(sess.rest_label),
          asStringOrNull(sess.rest_triggered_set_id),
          asStringOrNull(sess.active_technique_set_id),
          asStringOrNull(sess.technique_dock_mode),
          asStringOrNull(sess.expanded_exercise_id),
          asStringOrNull(sess.note),
        ]
      );
    }

    for (const se of data.session_exercises) {
      rawDb.runSync(
        `INSERT INTO session_exercises (
          id, session_id, exercise_id, position, target_sets,
          rep_min, rep_max, rest_s, note, is_session_only,
          superset_id, superset_type
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          String(se.id),
          String(se.session_id),
          String(se.exercise_id),
          asNumber(se.position, 0),
          asNumber(se.target_sets, 3),
          asNumber(se.rep_min, 8),
          asNumber(se.rep_max, 12),
          asNumber(se.rest_s, 90),
          asStringOrNull(se.note),
          asBoolInt(se.is_session_only, 0),
          asStringOrNull(se.superset_id),
          asStringOrNull(se.superset_type),
        ]
      );
    }

    for (const st of data.sets) {
      rawDb.runSync(
        `INSERT INTO sets (
          id, session_exercise_id, "index", weight, reps, rpe,
          is_warmup, completed_at, is_pr_weight, is_pr_volume,
          type, reps_mode, min_reps, max_reps, effort_mode,
          effort_value, effort_value_max, effort_ref_exercise_id,
          rest_s, is_session_only, drop_percent, technique_config, sub_reps
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          String(st.id),
          String(st.session_exercise_id),
          asNumber(st.index, 0),
          asNumber(st.weight, 0),
          asNumber(st.reps, 0),
          asNumberOrNull(st.rpe),
          asBoolInt(st.is_warmup, 0),
          asNumberOrNull(st.completed_at),
          asBoolInt(st.is_pr_weight, 0),
          asBoolInt(st.is_pr_volume, 0),
          asStringOrNull(st.type) ?? 'normal',
          asStringOrNull(st.reps_mode) ?? 'reps_range',
          asNumberOrNull(st.min_reps),
          asNumberOrNull(st.max_reps),
          asStringOrNull(st.effort_mode) ?? 'none',
          asNumberOrNull(st.effort_value),
          asNumberOrNull(st.effort_value_max),
          asStringOrNull(st.effort_ref_exercise_id),
          asNumberOrNull(st.rest_s),
          asBoolInt(st.is_session_only, 0),
          asNumberOrNull(st.drop_percent),
          asStringOrNull(st.technique_config),
          asStringOrNull(st.sub_reps),
        ]
      );
    }

    for (const c of data.cardio_logs ?? []) {
      const cardioType =
        c.type === 'stairs' || c.type === 'bike' ? c.type : 'treadmill';
      const cardioSource =
        c.source === 'accelerometer' || c.source === 'manual'
          ? c.source
          : 'pedometer';

      rawDb.runSync(
        `INSERT INTO cardio_logs (
          id, workout_session_id, type, duration_seconds,
          steps_or_reps, source, speed_kmh, incline_percent,
          resistance_level, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          String(c.id),
          asStringOrNull(c.workout_session_id),
          cardioType,
          Math.max(0, Math.round(asNumber(c.duration_seconds, 0))),
          Math.max(0, Math.round(asNumber(c.steps_or_reps, 0))),
          cardioSource,
          asNumberOrNull(c.speed_kmh),
          asNumberOrNull(c.incline_percent),
          asNumberOrNull(c.resistance_level),
          asStringOrNull(c.notes),
          Math.round(asNumber(c.created_at, Date.now())),
        ]
      );
    }
  });

  await useSettingsStore.getState().loadSettings();
}
