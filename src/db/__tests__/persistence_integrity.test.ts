import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { migrations, runMigrations, type MigrationDb } from '../migrations';

let memoryDb: InstanceType<typeof DatabaseSync>;
let failOnSqlSubstring: string | null = null;
const txCallLog: string[] = [];

const txDepthByDb = new WeakMap<object, number>();

function realLikeRunInTransaction<T>(
  rawDb: { execSync: (sql: string) => void },
  fn: () => T
): T {
  const depth = txDepthByDb.get(rawDb) ?? 0;
  txDepthByDb.set(rawDb, depth + 1);

  if (depth === 0) {
    rawDb.execSync('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      rawDb.execSync('COMMIT;');
      return result;
    } catch (error) {
      try {
        rawDb.execSync('ROLLBACK;');
      } catch {
        // ignore secondary rollback error
      }
      throw error;
    } finally {
      txDepthByDb.set(rawDb, 0);
    }
  }

  const savepoint = `sp_tx_${depth}`;
  rawDb.execSync(`SAVEPOINT ${savepoint};`);
  try {
    const result = fn();
    rawDb.execSync(`RELEASE ${savepoint};`);
    return result;
  } catch (error) {
    try {
      rawDb.execSync(`ROLLBACK TO ${savepoint}; RELEASE ${savepoint};`);
    } catch {
      // ignore secondary rollback error
    }
    throw error;
  } finally {
    txDepthByDb.set(rawDb, depth);
  }
}

const mockDbAdapter: MigrationDb = {
  runSync: (sql: string, params: any[] = []) => {
    if (failOnSqlSubstring && sql.includes(failOnSqlSubstring)) {
      throw new Error(`Simulated SQL failure on: ${failOnSqlSubstring}`);
    }
    return memoryDb.prepare(sql).run(...params);
  },
  getAllSync: <T = any>(sql: string, params: any[] = []): T[] => {
    return memoryDb.prepare(sql).all(...params) as T[];
  },
  execSync: (sql: string) => {
    if (failOnSqlSubstring && sql.includes(failOnSqlSubstring)) {
      throw new Error(`Simulated SQL failure on: ${failOnSqlSubstring}`);
    }
    memoryDb.exec(sql);
  },
};

vi.mock('../client', () => ({
  getExpoDb: () => mockDbAdapter,
  runInTransaction: <T>(rawDb: { execSync: (sql: string) => void }, fn: () => T): T => {
    txCallLog.push('runInTransaction');
    return realLikeRunInTransaction(rawDb, fn);
  },
}));

import {
  saveWorkout,
  deleteGroup,
  saveWorkoutExerciseSets,
} from '../workouts';

function createMigrationDbAdapter(db: InstanceType<typeof DatabaseSync>): MigrationDb {
  return {
    runSync: (sql: string, params: any[] = []) => db.prepare(sql).run(...params),
    getAllSync: <T = any>(sql: string, params: any[] = []): T[] =>
      db.prepare(sql).all(...params) as T[],
    execSync: (sql: string) => db.exec(sql),
  };
}

describe('Slice 1 — Migration 20 idempotente e atomicidade de migrações', () => {
  it('adiciona sessions.note em banco limpo e registra migration 20', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    const adapter = createMigrationDbAdapter(db);

    runMigrations(adapter, migrations, realLikeRunInTransaction);

    const cols = db.prepare('PRAGMA table_info(sessions)').all() as Array<{ name: string }>;
    expect(cols.some((c) => c.name === 'note')).toBe(true);

    const applied = db
      .prepare('SELECT version FROM _migrations WHERE version = 20')
      .all() as Array<{ version: number }>;
    expect(applied).toHaveLength(1);

    const fkState = db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number };
    expect(fkState.foreign_keys).toBe(1);
  });

  it('é idempotente quando sessions.note já existe (banco legado com paliativo)', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    const adapter = createMigrationDbAdapter(db);

    const upTo19 = migrations.filter((m) => m.version <= 19);
    runMigrations(adapter, upTo19, realLikeRunInTransaction);

    // Simula paliativo antigo que já criou a coluna note
    db.exec('ALTER TABLE sessions ADD COLUMN note TEXT;');
    db.prepare(
      `INSERT INTO sessions (id, name_snapshot, started_at, status, note)
       VALUES ('s_old', 'Treino Antigo', 1000, 'completed', 'Nota preservada')`
    ).run();

    expect(() => runMigrations(adapter, migrations, realLikeRunInTransaction)).not.toThrow();

    const row = db
      .prepare(`SELECT note FROM sessions WHERE id = 's_old'`)
      .get() as { note: string };
    expect(row.note).toBe('Nota preservada');

    const applied = db
      .prepare('SELECT version FROM _migrations WHERE version = 20')
      .all() as Array<{ version: number }>;
    expect(applied).toHaveLength(1);
  });

  it('faz rollback de migration que falha no meio e não grava em _migrations', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    const adapter = createMigrationDbAdapter(db);

    runMigrations(adapter, migrations, realLikeRunInTransaction);

    const brokenMigration = {
      version: 99,
      name: 'broken_migration',
      sql: [
        `INSERT INTO groups (id, name) VALUES ('g_should_rollback', 'Não Deve Existir');`,
        `INVALID SQL STATEMENT;`,
      ],
    };

    expect(() =>
      runMigrations(adapter, [...migrations, brokenMigration], realLikeRunInTransaction)
    ).toThrow();

    const groups = db
      .prepare(`SELECT id FROM groups WHERE id = 'g_should_rollback'`)
      .all();
    expect(groups).toHaveLength(0);

    const applied = db
      .prepare('SELECT version FROM _migrations WHERE version = 99')
      .all();
    expect(applied).toHaveLength(0);
  });
});

describe('Slice 2 — Atomicidade em mutações multi-tabela (workouts.ts)', () => {
  beforeEach(() => {
    failOnSqlSubstring = null;
    txCallLog.length = 0;
    memoryDb = new DatabaseSync(':memory:');
    memoryDb.exec('PRAGMA foreign_keys = ON;');
    runMigrations(mockDbAdapter, migrations, realLikeRunInTransaction);

    memoryDb.exec(`
      INSERT INTO exercises (id, name, muscle_group, equipment, kind)
      VALUES ('ex_1', 'Supino Reto', 'Peito', 'Barra', 'composto');

      INSERT INTO groups (id, name, position, is_active)
      VALUES ('grp_1', 'Push Pull Legs', 0, 1);

      INSERT INTO workouts (id, group_id, name, position, is_active)
      VALUES ('w_1', 'grp_1', 'Push A', 0, 1);

      INSERT INTO workout_exercises (id, workout_id, exercise_id, position, target_sets, rep_min, rep_max, rest_s)
      VALUES ('we_1', 'w_1', 'ex_1', 0, 2, 8, 12, 90);

      INSERT INTO workout_exercise_sets (id, workout_exercise_id, position, type, reps_mode, min_reps, max_reps, effort_mode)
      VALUES ('wes_1', 'we_1', 0, 'normal', 'reps_range', 8, 12, 'none'),
             ('wes_2', 'we_1', 1, 'normal', 'reps_range', 8, 12, 'none');
    `);
  });

  it('saveWorkoutExerciseSets roda em runInTransaction e faz rollback se falhar no INSERT', () => {
    failOnSqlSubstring = 'INSERT INTO workout_exercise_sets';

    expect(() =>
      saveWorkoutExerciseSets('we_1', [
        { id: 'new_1', type: 'normal', minReps: 6, maxReps: 8 },
      ])
    ).toThrow(/Simulated SQL failure/);

    expect(txCallLog.length).toBeGreaterThanOrEqual(1);

    const remaining = memoryDb
      .prepare('SELECT id FROM workout_exercise_sets WHERE workout_exercise_id = ?')
      .all('we_1') as Array<{ id: string }>;
    expect(remaining.map((r) => r.id)).toEqual(['wes_1', 'wes_2']);
  });

  it('saveWorkout roda em runInTransaction e faz rollback se falhar ao reinserir exercícios', () => {
    failOnSqlSubstring = 'INSERT INTO workout_exercises';

    expect(() =>
      saveWorkout('w_1', {
        name: 'Push A Editado',
        groupId: 'grp_1',
        isActive: true,
        exercises: [
          {
            id: 'we_1',
            exerciseId: 'ex_1',
            name: 'Supino Reto',
            muscleGroup: 'Peito',
            equipment: 'Barra',
            position: 0,
            targetSets: 2,
            repMin: 8,
            repMax: 12,
            restS: 90,
          },
        ],
      })
    ).toThrow(/Simulated SQL failure/);

    expect(txCallLog.length).toBeGreaterThanOrEqual(1);

    const workout = memoryDb
      .prepare('SELECT name FROM workouts WHERE id = ?')
      .get('w_1') as { name: string };
    expect(workout.name).toBe('Push A');

    const exRows = memoryDb
      .prepare('SELECT id FROM workout_exercises WHERE workout_id = ?')
      .all('w_1');
    expect(exRows).toHaveLength(1);
  });

  it('deleteGroup roda em runInTransaction e faz rollback se falhar ao deletar o grupo', () => {
    failOnSqlSubstring = 'DELETE FROM groups';

    expect(() => deleteGroup('grp_1')).toThrow(/Simulated SQL failure/);

    expect(txCallLog.length).toBeGreaterThanOrEqual(1);

    expect(memoryDb.prepare('SELECT id FROM groups WHERE id = ?').all('grp_1')).toHaveLength(1);
    expect(memoryDb.prepare('SELECT id FROM workouts WHERE id = ?').all('w_1')).toHaveLength(1);
    expect(
      memoryDb.prepare('SELECT id FROM workout_exercises WHERE workout_id = ?').all('w_1')
    ).toHaveLength(1);
  });
});
