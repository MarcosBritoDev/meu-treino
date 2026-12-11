import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { migrations } from '../migrations';

let memoryDb: InstanceType<typeof DatabaseSync>;

const mockDbAdapter = {
  runSync: (sql: string, params: any[] = []) => {
    return memoryDb.prepare(sql).run(...params);
  },
  getAllSync: <T = any>(sql: string, params: any[] = []): T[] => {
    return memoryDb.prepare(sql).all(...params) as T[];
  },
  execSync: (sql: string) => {
    memoryDb.exec(sql);
  },
};

vi.mock('../client', () => ({
  getExpoDb: () => mockDbAdapter,
  runInTransaction: <T>(rawDb: { execSync: (sql: string) => void }, fn: () => T): T => {
    rawDb.execSync('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      rawDb.execSync('COMMIT;');
      return result;
    } catch (error) {
      try {
        rawDb.execSync('ROLLBACK;');
      } catch {
        // ignora erro secundário de rollback
      }
      throw error;
    }
  },
}));

import {
  saveWorkoutExerciseSets,
  getWorkoutExerciseSets,
  saveSessionSet,
  getSessionSets,
  startWorkoutSession,
} from '../workouts';

describe('ETAPA 3 — SQLite Migration 0007 & Repository for Micro-pause Techniques', () => {
  beforeEach(() => {
    memoryDb = new DatabaseSync(':memory:');
    memoryDb.exec('PRAGMA foreign_keys = ON;');

    // Aplica todas as migrações (1 a 9)
    for (const m of migrations) {
      for (const statement of m.sql) {
        memoryDb.exec(statement);
      }
    }
  });

  it('deve conter a migração versionada 0007_micro_pause_techniques', () => {
    const m0007 = migrations.find(
      (m) => m.name.includes('0007') || m.name.includes('micro_pause')
    );
    expect(m0007).toBeDefined();
    expect(m0007?.version).toBe(9);
  });

  it('deve aceitar os 8 tipos de série na tabela workout_exercise_sets sem violar CHECK constraint', () => {
    // Cria grupo, treino e exercício para satisfazer foreign keys
    memoryDb.prepare(`INSERT INTO groups (id, name) VALUES ('g1', 'Grupo 1')`).run();
    memoryDb.prepare(`INSERT INTO workouts (id, group_id, name) VALUES ('w1', 'g1', 'Treino 1')`).run();
    memoryDb.prepare(`INSERT INTO exercises (id, name, muscle_group, equipment, kind) VALUES ('e1', 'Supino Reto', 'Peito', 'Barra', 'composto')`).run();
    memoryDb.prepare(`INSERT INTO workout_exercises (id, workout_id, exercise_id) VALUES ('we1', 'w1', 'e1')`).run();

    const types = [
      'warmup',
      'normal',
      'failure',
      'drop',
      'cluster',
      'muscle_round',
      'myo_reps',
      'rest_pause',
    ];

    for (let i = 0; i < types.length; i++) {
      const type = types[i];
      expect(() => {
        memoryDb.prepare(
          `INSERT INTO workout_exercise_sets (id, workout_exercise_id, position, type, reps_mode)
           VALUES (?, 'we1', ?, ?, 'reps_range')`
        ).run(`wes_${i}`, i, type);
      }).not.toThrow();
    }

    // Tipo inválido deve violar a CHECK constraint
    expect(() => {
      memoryDb.prepare(
        `INSERT INTO workout_exercise_sets (id, workout_exercise_id, position, type, reps_mode)
         VALUES ('wes_inv', 'we1', 99, 'invalid_technique', 'reps_range')`
      ).run();
    }).toThrow();
  });

  it('preserva 100% dos dados existentes ao aplicar a migração 9 sobre um banco anterior', () => {
    const db = new DatabaseSync(':memory:');
    // Aplica migrações 1 a 8
    for (let i = 0; i < 8; i++) {
      for (const st of migrations[i].sql) {
        db.exec(st);
      }
    }

    db.prepare(`INSERT INTO groups (id, name) VALUES ('g1', 'Grupo 1')`).run();
    db.prepare(`INSERT INTO workouts (id, group_id, name) VALUES ('w1', 'g1', 'Treino 1')`).run();
    db.prepare(`INSERT INTO exercises (id, name, muscle_group, equipment, kind) VALUES ('e1', 'Leg Press', 'Pernas', 'Máquina', 'composto')`).run();
    db.prepare(`INSERT INTO workout_exercises (id, workout_id, exercise_id) VALUES ('we1', 'w1', 'e1')`).run();

    // Insere dados prévios
    db.prepare(
      `INSERT INTO workout_exercise_sets (id, workout_exercise_id, position, type, min_reps, max_reps)
       VALUES ('wes_pre_1', 'we1', 0, 'normal', 8, 12)`
    ).run();
    db.prepare(
      `INSERT INTO workout_exercise_sets (id, workout_exercise_id, position, type, drop_percent)
       VALUES ('wes_pre_2', 'we1', 1, 'drop', 25)`
    ).run();

    // Aplica a migração 9
    const m9 = migrations[8];
    for (const st of m9.sql) {
      db.exec(st);
    }

    // Verifica que os dados foram totalmente preservados
    const rows = db.prepare(`SELECT id, type, min_reps, max_reps, drop_percent FROM workout_exercise_sets ORDER BY position ASC`).all() as any[];
    expect(rows).toHaveLength(2);
    expect(rows[0].id).toBe('wes_pre_1');
    expect(rows[0].type).toBe('normal');
    expect(rows[0].min_reps).toBe(8);
    expect(rows[0].max_reps).toBe(12);

    expect(rows[1].id).toBe('wes_pre_2');
    expect(rows[1].type).toBe('drop');
    expect(rows[1].drop_percent).toBe(25);
  });

  it('startWorkoutSession clona technique_config de workout_exercise_sets para sets com sub_reps = null', () => {
    // Configura exercício e planejamento com cluster e muscle_round
    memoryDb.prepare(`INSERT INTO groups (id, name) VALUES ('g1', 'Grupo 1')`).run();
    memoryDb.prepare(`INSERT INTO workouts (id, group_id, name) VALUES ('w1', 'g1', 'Treino Técnicas')`).run();
    memoryDb.prepare(`INSERT INTO exercises (id, name, muscle_group, equipment, kind) VALUES ('e1', 'Supino', 'Peito', 'Barra', 'composto')`).run();
    memoryDb.prepare(`INSERT INTO workout_exercises (id, workout_id, exercise_id) VALUES ('we1', 'w1', 'e1')`).run();

    const clusterConfig = JSON.stringify({ blocks: 4, block_reps: 2, intra_rest_s: 15 });
    const mrConfig = JSON.stringify({ blocks: 6, block_reps: 4, intra_rest_s: 10 });

    saveWorkoutExerciseSets('we1', [
      { id: 'wes_1', type: 'normal', minReps: 10, maxReps: 12 },
      { id: 'wes_2', type: 'cluster', technique_config: clusterConfig },
      { id: 'wes_3', type: 'muscle_round', technique_config: mrConfig },
    ]);

    // Inicia sessão
    const sessionId = startWorkoutSession('w1', 'Treino Técnicas');

    // Consulta os sets criados
    const createdSets = memoryDb.prepare(`
      SELECT st."index", st.type, st.technique_config, st.sub_reps
      FROM sets st
      JOIN session_exercises se ON st.session_exercise_id = se.id
      WHERE se.session_id = ?
      ORDER BY st."index" ASC
    `).all(sessionId) as any[];

    expect(createdSets).toHaveLength(3);

    // Série 1: normal
    expect(createdSets[0].index).toBe(1);
    expect(createdSets[0].type).toBe('normal');
    expect(createdSets[0].technique_config).toBeNull();
    expect(createdSets[0].sub_reps).toBeNull();

    // Série 2: cluster com technique_config clonado e sub_reps null
    expect(createdSets[1].index).toBe(2);
    expect(createdSets[1].type).toBe('cluster');
    expect(createdSets[1].technique_config).toBe(clusterConfig);
    expect(createdSets[1].sub_reps).toBeNull();

    // Série 3: muscle_round com technique_config clonado e sub_reps null
    expect(createdSets[2].index).toBe(3);
    expect(createdSets[2].type).toBe('muscle_round');
    expect(createdSets[2].technique_config).toBe(mrConfig);
    expect(createdSets[2].sub_reps).toBeNull();
  });

  it('saveSessionSet e getSessionSets persistem e retornam technique_config e sub_reps', () => {
    memoryDb.prepare(`INSERT INTO sessions (id, name_snapshot, started_at) VALUES ('s1', 'Sessão 1', 1000)`).run();
    memoryDb.prepare(`INSERT INTO exercises (id, name, muscle_group, equipment, kind) VALUES ('e1', 'Rosca', 'Braços', 'Halteres', 'isolamento')`).run();
    memoryDb.prepare(`INSERT INTO session_exercises (id, session_id, exercise_id) VALUES ('se1', 's1', 'e1')`).run();

    const myoConfig = JSON.stringify({
      activation_min: 12,
      activation_max: 20,
      mini_target_reps: 4,
      max_mini_sets: 5,
      intra_rest_s: 15,
    });
    const subReps = JSON.stringify([15, 4, 4, 3]);

    saveSessionSet({
      id: 'set_myo_1',
      sessionExerciseId: 'se1',
      index: 1,
      weight: 14,
      reps: 26, // Soma total de sub_reps: 15 + 4 + 4 + 3
      type: 'myo_reps',
      technique_config: myoConfig,
      sub_reps: subReps,
      completedAt: 2000,
    });

    const sets = getSessionSets('se1');
    expect(sets).toHaveLength(1);
    expect(sets[0].type).toBe('myo_reps');
    expect(sets[0].weight).toBe(14);
    expect(sets[0].reps).toBe(26);
    expect(sets[0].techniqueConfig).toBe(myoConfig);
    expect(sets[0].technique_config).toBe(myoConfig);
    expect(sets[0].subReps).toBe(subReps);
    expect(sets[0].sub_reps).toBe(subReps);
  });
});
