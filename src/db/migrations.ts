/**
 * Migrações SQLite Versionadas — Volt Precision
 * 
 * Permite que o banco de dados seja criado e atualizado incrementalmente,
 * mantendo compatibilidade total 100% offline.
 */

export interface Migration {
  version: number;
  name: string;
  sql: string[];
}

export interface MigrationDb {
  execSync: (sql: string) => void;
  runSync: (sql: string, params: any[]) => unknown;
  getAllSync: <T = any>(sql: string) => T[];
}

function isForeignKeyPragma(statement: string): boolean {
  return /^\s*PRAGMA\s+foreign_keys\s*=\s*(OFF|ON)\s*;?\s*$/i.test(statement);
}

function extractAlterAddColumn(statement: string): { table: string; column: string } | null {
  const match = statement.match(
    /^\s*ALTER\s+TABLE\s+["'`]?(\w+)["'`]?\s+ADD\s+COLUMN\s+["'`]?(\w+)["'`]?\b/i
  );
  if (!match) return null;
  return { table: match[1], column: match[2] };
}

function columnExists(rawDb: MigrationDb, table: string, column: string): boolean {
  const cols = rawDb.getAllSync<{ name: string }>(`PRAGMA table_info(${table})`);
  return cols.some((c) => c.name === column);
}

/**
 * Executa migrações pendentes de forma atômica (1 transação por migration).
 * - Toggles de `PRAGMA foreign_keys` são executados fora da transação (SQLite exige isso).
 * - Statements `ALTER TABLE ... ADD COLUMN` são verificados via `PRAGMA table_info` para idempotência.
 */
export function runMigrations(
  rawDb: MigrationDb,
  migrationList: Migration[],
  runInTx: <T>(db: { execSync: (sql: string) => void }, fn: () => T) => T
): void {
  rawDb.execSync(`
    CREATE TABLE IF NOT EXISTS _migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );
  `);

  const appliedRows = rawDb.getAllSync<{ version: number }>(
    'SELECT version FROM _migrations ORDER BY version ASC'
  );
  const appliedVersions = new Set(appliedRows.map((r) => r.version));

  for (const m of migrationList) {
    if (appliedVersions.has(m.version)) continue;

    const togglesForeignKeys = m.sql.some(isForeignKeyPragma);
    const bodyStatements = m.sql.filter((stmt) => !isForeignKeyPragma(stmt));

    if (togglesForeignKeys) {
      rawDb.execSync('PRAGMA foreign_keys = OFF;');
    }

    try {
      runInTx(rawDb, () => {
        for (const statement of bodyStatements) {
          const alterTarget = extractAlterAddColumn(statement);
          if (alterTarget && columnExists(rawDb, alterTarget.table, alterTarget.column)) {
            continue;
          }
          rawDb.execSync(statement);
        }
        rawDb.runSync(
          'INSERT INTO _migrations (version, name, applied_at) VALUES (?, ?, ?)',
          [m.version, m.name, Date.now()]
        );
      });
    } finally {
      if (togglesForeignKeys) {
        rawDb.execSync('PRAGMA foreign_keys = ON;');
      }
    }
  }
}

export const migrations: Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    sql: [
      // 1. settings
      `CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY DEFAULT 1,
        unit TEXT NOT NULL DEFAULT 'kg',
        default_increment REAL NOT NULL DEFAULT 2.5,
        auto_rest_timer INTEGER NOT NULL DEFAULT 1,
        rest_alert TEXT NOT NULL DEFAULT 'vibrate',
        onboarded INTEGER NOT NULL DEFAULT 0
      );`,

      // 2. exercises
      `CREATE TABLE IF NOT EXISTS exercises (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        muscle_group TEXT NOT NULL,
        equipment TEXT NOT NULL,
        kind TEXT NOT NULL,
        default_increment REAL NOT NULL DEFAULT 2.5,
        default_rest_s INTEGER NOT NULL DEFAULT 90,
        notes TEXT,
        is_custom INTEGER NOT NULL DEFAULT 0,
        archived INTEGER NOT NULL DEFAULT 0
      );`,

      // 3. groups
      `CREATE TABLE IF NOT EXISTS groups (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        frequency_days INTEGER,
        position INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1
      );`,

      // 4. workouts
      `CREATE TABLE IF NOT EXISTS workouts (
        id TEXT PRIMARY KEY,
        group_id TEXT REFERENCES groups(id),
        name TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1
      );`,

      // 5. workout_exercises
      `CREATE TABLE IF NOT EXISTS workout_exercises (
        id TEXT PRIMARY KEY,
        workout_id TEXT NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
        exercise_id TEXT NOT NULL REFERENCES exercises(id),
        position INTEGER NOT NULL DEFAULT 0,
        target_sets INTEGER NOT NULL DEFAULT 3,
        rep_min INTEGER NOT NULL DEFAULT 8,
        rep_max INTEGER NOT NULL DEFAULT 12,
        rest_s INTEGER NOT NULL DEFAULT 90,
        note TEXT
      );`,

      // 6. sessions
      `CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        workout_id TEXT REFERENCES workouts(id),
        name_snapshot TEXT NOT NULL,
        started_at INTEGER NOT NULL,
        ended_at INTEGER,
        status TEXT NOT NULL DEFAULT 'in_progress',
        total_paused_s INTEGER NOT NULL DEFAULT 0
      );`,

      // 7. session_exercises
      `CREATE TABLE IF NOT EXISTS session_exercises (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        exercise_id TEXT NOT NULL REFERENCES exercises(id),
        position INTEGER NOT NULL DEFAULT 0,
        target_sets INTEGER NOT NULL DEFAULT 3,
        rep_min INTEGER NOT NULL DEFAULT 8,
        rep_max INTEGER NOT NULL DEFAULT 12,
        rest_s INTEGER NOT NULL DEFAULT 90,
        note TEXT,
        is_session_only INTEGER NOT NULL DEFAULT 0
      );`,

      // 8. sets
      `CREATE TABLE IF NOT EXISTS sets (
        id TEXT PRIMARY KEY,
        session_exercise_id TEXT NOT NULL REFERENCES session_exercises(id) ON DELETE CASCADE,
        "index" INTEGER NOT NULL,
        weight REAL NOT NULL,
        reps INTEGER NOT NULL,
        rpe REAL,
        is_warmup INTEGER NOT NULL DEFAULT 0,
        completed_at INTEGER,
        is_pr_weight INTEGER NOT NULL DEFAULT 0,
        is_pr_volume INTEGER NOT NULL DEFAULT 0
      );`,

      // Tabela interna para controle de migrações
      `CREATE TABLE IF NOT EXISTS _migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at INTEGER NOT NULL
      );`,
    ],
  },
  {
    version: 2,
    name: 'add_default_rest_s_to_settings',
    sql: [
      `ALTER TABLE settings ADD COLUMN default_rest_s INTEGER NOT NULL DEFAULT 90;`,
    ],
  },
  {
    version: 3,
    name: 'add_badge_to_groups',
    sql: [
      `ALTER TABLE groups ADD COLUMN badge TEXT;`,
    ],
  },
  {
    version: 4,
    name: 'add_user_name_to_settings',
    sql: [
      `ALTER TABLE settings ADD COLUMN user_name TEXT;`,
    ],
  },
  {
    version: 5,
    name: '0003_planned_sets',
    sql: [
      `CREATE TABLE IF NOT EXISTS workout_exercise_sets (
        id TEXT PRIMARY KEY,
        workout_exercise_id TEXT NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('warmup','normal','failure','drop')) DEFAULT 'normal',
        reps_mode TEXT NOT NULL CHECK (reps_mode IN ('reps','reps_range','reps_max','amrap','time','time_range')) DEFAULT 'reps_range',
        min_reps INTEGER,
        max_reps INTEGER,
        effort_mode TEXT NOT NULL CHECK (effort_mode IN ('none','rpe','rpe_range','rir','percent_1rm','percent_1rm_exercise','last_week_plus','last_session_plus')) DEFAULT 'none',
        effort_value REAL,
        effort_value_max REAL,
        effort_ref_exercise_id TEXT,
        rest_s INTEGER
      );`,
      `ALTER TABLE sets ADD COLUMN type TEXT NOT NULL DEFAULT 'normal';`,
      `ALTER TABLE sets ADD COLUMN reps_mode TEXT NOT NULL DEFAULT 'reps_range';`,
      `ALTER TABLE sets ADD COLUMN min_reps INTEGER;`,
      `ALTER TABLE sets ADD COLUMN max_reps INTEGER;`,
      `ALTER TABLE sets ADD COLUMN effort_mode TEXT NOT NULL DEFAULT 'none';`,
      `ALTER TABLE sets ADD COLUMN effort_value REAL;`,
      `ALTER TABLE sets ADD COLUMN effort_value_max REAL;`,
      `ALTER TABLE sets ADD COLUMN effort_ref_exercise_id TEXT;`,
      `ALTER TABLE sets ADD COLUMN rest_s INTEGER;`,
      `ALTER TABLE sets ADD COLUMN is_session_only INTEGER NOT NULL DEFAULT 0;`,
      `UPDATE sets SET type = 'warmup' WHERE is_warmup = 1;`,
      `INSERT INTO workout_exercise_sets (id, workout_exercise_id, position, type, reps_mode, min_reps, max_reps, effort_mode, rest_s)
       SELECT 
         'wes_' || we.id || '_' || n.pos AS id,
         we.id AS workout_exercise_id,
         n.pos AS position,
         'normal' AS type,
         'reps_range' AS reps_mode,
         we.rep_min AS min_reps,
         we.rep_max AS max_reps,
         'none' AS effort_mode,
         NULL AS rest_s
       FROM workout_exercises we
       JOIN (
         WITH RECURSIVE cnt(pos) AS (
           SELECT 0
           UNION ALL
           SELECT pos + 1 FROM cnt WHERE pos < 100
         )
         SELECT pos FROM cnt
       ) n ON n.pos < we.target_sets
       WHERE NOT EXISTS (
         SELECT 1 FROM workout_exercise_sets wes WHERE wes.workout_exercise_id = we.id
       );`,
    ],
  },
  {
    version: 6,
    name: '0004_drop_percent',
    sql: [
      `ALTER TABLE workout_exercise_sets ADD COLUMN drop_percent REAL NULL;`,
      `ALTER TABLE sets ADD COLUMN drop_percent REAL NULL;`,
      `UPDATE workout_exercise_sets SET drop_percent = 20 WHERE type = 'drop' AND drop_percent IS NULL;`,
      `UPDATE sets SET drop_percent = 20 WHERE type = 'drop' AND drop_percent IS NULL;`,
    ],
  },
  {
    version: 7,
    name: '0005_expanded_exercise_catalog',
    sql: [
      `ALTER TABLE exercises ADD COLUMN secondary_muscles TEXT NOT NULL DEFAULT '[]';`,
      `ALTER TABLE exercises ADD COLUMN default_target_type TEXT NOT NULL DEFAULT 'reps';`,
      `UPDATE exercises SET default_target_type = 'time' WHERE id IN ('ex_abdomen_03', 'ex_cardio_01');`,
    ],
  },
  {
    version: 8,
    name: '0006_biset_superset',
    sql: [
      `ALTER TABLE workout_exercises ADD COLUMN superset_id TEXT NULL;`,
      `ALTER TABLE workout_exercises ADD COLUMN superset_type TEXT NULL CHECK (superset_type IN ('biset', 'superset'));`,
      `ALTER TABLE session_exercises ADD COLUMN superset_id TEXT NULL;`,
      `ALTER TABLE session_exercises ADD COLUMN superset_type TEXT NULL CHECK (superset_type IN ('biset', 'superset'));`,
    ],
  },
  {
    version: 9,
    name: '0007_micro_pause_techniques',
    sql: [
      `PRAGMA foreign_keys = OFF;`,
      `CREATE TABLE IF NOT EXISTS workout_exercise_sets_new (
        id TEXT PRIMARY KEY,
        workout_exercise_id TEXT NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('warmup','normal','failure','drop','cluster','muscle_round','myo_reps','rest_pause')) DEFAULT 'normal',
        reps_mode TEXT NOT NULL CHECK (reps_mode IN ('reps','reps_range','reps_max','amrap','time','time_range')) DEFAULT 'reps_range',
        min_reps INTEGER,
        max_reps INTEGER,
        effort_mode TEXT NOT NULL CHECK (effort_mode IN ('none','rpe','rpe_range','rir','percent_1rm','percent_1rm_exercise','last_week_plus','last_session_plus')) DEFAULT 'none',
        effort_value REAL,
        effort_value_max REAL,
        effort_ref_exercise_id TEXT,
        rest_s INTEGER,
        drop_percent REAL,
        technique_config TEXT
      );`,
      `INSERT INTO workout_exercise_sets_new (
        id, workout_exercise_id, position, type, reps_mode, min_reps, max_reps,
        effort_mode, effort_value, effort_value_max, effort_ref_exercise_id, rest_s, drop_percent
      )
      SELECT 
        id, workout_exercise_id, position, type, reps_mode, min_reps, max_reps,
        effort_mode, effort_value, effort_value_max, effort_ref_exercise_id, rest_s, drop_percent
      FROM workout_exercise_sets;`,
      `DROP TABLE workout_exercise_sets;`,
      `ALTER TABLE workout_exercise_sets_new RENAME TO workout_exercise_sets;`,
      `PRAGMA foreign_keys = ON;`,
      `ALTER TABLE sets ADD COLUMN technique_config TEXT NULL;`,
      `ALTER TABLE sets ADD COLUMN sub_reps TEXT NULL;`,
    ],
  },
  {
    version: 10,
    name: 'add_workout_log_mode_to_settings',
    sql: [
      `ALTER TABLE settings ADD COLUMN workout_log_mode TEXT NOT NULL DEFAULT 'table';`,
    ],
  },
  {
    version: 11,
    name: 'add_theme_mode_to_settings',
    sql: [
      `ALTER TABLE settings ADD COLUMN theme_mode TEXT NOT NULL DEFAULT 'warm-dark';`,
    ],
  },
  {
    version: 12,
    name: 'add_weekly_goal_to_settings',
    sql: [
      `ALTER TABLE settings ADD COLUMN weekly_goal INTEGER;`,
    ],
  },
  {
    version: 13,
    name: 'add_one_rm_settings_to_settings',
    sql: [
      `ALTER TABLE settings ADD COLUMN one_rm_max_reps INTEGER NOT NULL DEFAULT 12;`,
      `ALTER TABLE settings ADD COLUMN one_rm_formula TEXT NOT NULL DEFAULT 'epley';`,
    ],
  },
  {
    version: 14,
    name: 'add_show_progression_hints_to_settings',
    sql: [
      `ALTER TABLE settings ADD COLUMN show_progression_hints INTEGER NOT NULL DEFAULT 1;`,
    ],
  },
  {
    version: 15,
    name: 'add_session_recovery_fields',
    sql: [
      `ALTER TABLE sessions ADD COLUMN is_paused INTEGER NOT NULL DEFAULT 0;`,
      `ALTER TABLE sessions ADD COLUMN paused_at INTEGER;`,
      `ALTER TABLE sessions ADD COLUMN rest_end_at INTEGER;`,
      `ALTER TABLE sessions ADD COLUMN rest_total_s INTEGER;`,
      `ALTER TABLE sessions ADD COLUMN rest_label TEXT;`,
      `ALTER TABLE sessions ADD COLUMN rest_triggered_set_id TEXT;`,
      `ALTER TABLE sessions ADD COLUMN active_technique_set_id TEXT;`,
      `ALTER TABLE sessions ADD COLUMN technique_dock_mode TEXT;`,
      `ALTER TABLE sessions ADD COLUMN expanded_exercise_id TEXT;`,
    ],
  },
  {
    version: 16,
    name: 'add_last_backup_at_to_settings',
    sql: [
      `ALTER TABLE settings ADD COLUMN last_backup_at INTEGER NULL;`,
    ],
  },
  {
    version: 17,
    name: 'add_fk_and_timestamp_indexes',
    sql: [
      `CREATE INDEX IF NOT EXISTS idx_workouts_group_id ON workouts(group_id);`,
      `CREATE INDEX IF NOT EXISTS idx_workout_exercises_workout_id ON workout_exercises(workout_id);`,
      `CREATE INDEX IF NOT EXISTS idx_workout_exercises_exercise_id ON workout_exercises(exercise_id);`,
      `CREATE INDEX IF NOT EXISTS idx_workout_exercise_sets_we_id ON workout_exercise_sets(workout_exercise_id);`,
      `CREATE INDEX IF NOT EXISTS idx_sessions_workout_id ON sessions(workout_id);`,
      `CREATE INDEX IF NOT EXISTS idx_sessions_started_at ON sessions(started_at);`,
      `CREATE INDEX IF NOT EXISTS idx_sessions_ended_at ON sessions(ended_at);`,
      `CREATE INDEX IF NOT EXISTS idx_sessions_status_ended_started ON sessions(status, ended_at, started_at);`,
      `CREATE INDEX IF NOT EXISTS idx_session_exercises_session_id ON session_exercises(session_id);`,
      `CREATE INDEX IF NOT EXISTS idx_session_exercises_exercise_id ON session_exercises(exercise_id);`,
      `CREATE INDEX IF NOT EXISTS idx_sets_session_exercise_id ON sets(session_exercise_id);`,
      `CREATE INDEX IF NOT EXISTS idx_sets_completed_at ON sets(completed_at);`,
    ],
  },
  {
    version: 18,
    name: '0008_cardio_logs',
    sql: [
      `CREATE TABLE IF NOT EXISTS cardio_logs (
        id TEXT PRIMARY KEY,
        workout_session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL,
        type TEXT NOT NULL CHECK (type IN ('treadmill', 'stairs', 'bike')),
        duration_seconds INTEGER NOT NULL,
        steps_or_reps INTEGER NOT NULL,
        source TEXT NOT NULL CHECK (source IN ('pedometer', 'accelerometer', 'manual')),
        created_at INTEGER NOT NULL
      );`,
      `CREATE INDEX IF NOT EXISTS idx_cardio_logs_workout_session_id ON cardio_logs(workout_session_id);`,
      `CREATE INDEX IF NOT EXISTS idx_cardio_logs_created_at ON cardio_logs(created_at);`,
    ],
  },
  {
    version: 19,
    name: '0009_cardio_details',
    sql: [
      `ALTER TABLE cardio_logs ADD COLUMN speed_kmh REAL NULL;`,
      `ALTER TABLE cardio_logs ADD COLUMN incline_percent REAL NULL;`,
      `ALTER TABLE cardio_logs ADD COLUMN resistance_level INTEGER NULL;`,
      `ALTER TABLE cardio_logs ADD COLUMN notes TEXT NULL;`,
    ],
  },
  {
    version: 20,
    name: 'add_note_to_sessions',
    sql: [
      `ALTER TABLE sessions ADD COLUMN note TEXT;`,
    ],
  },
];
