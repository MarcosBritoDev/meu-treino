import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { migrations, runMigrations, type MigrationDb } from '../migrations';
import { calcBrzycki1RM, calcEpley1RM, type OneRMFormula } from '../../domain/progressMath';

let memoryDb: InstanceType<typeof DatabaseSync>;
let recordedSelectQueries: string[] = [];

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
    return memoryDb.prepare(sql).run(...params);
  },
  getAllSync: <T = any>(sql: string, params: any[] = []): T[] => {
    recordedSelectQueries.push(sql);
    return memoryDb.prepare(sql).all(...params) as T[];
  },
  execSync: (sql: string) => {
    memoryDb.exec(sql);
  },
};

vi.mock('../client', () => ({
  getExpoDb: () => mockDbAdapter,
  runInTransaction: <T>(rawDb: { execSync: (sql: string) => void }, fn: () => T): T =>
    realLikeRunInTransaction(rawDb, fn),
}));

import { getProgressScreenData } from '../progress';

const MS_DAY = 24 * 60 * 60 * 1000;
const REF_DATE = new Date('2026-12-26T18:00:00.000Z');
const NOW = REF_DATE.getTime();

function seedBasicSchema() {
  memoryDb = new DatabaseSync(':memory:');
  memoryDb.exec('PRAGMA foreign_keys = ON;');
  runMigrations(mockDbAdapter, migrations, realLikeRunInTransaction);

  memoryDb.exec(`
    INSERT INTO groups (id, name, is_active, frequency_days, position)
    VALUES ('grp-1', 'Hipertrofia', 1, 4, 0);

    INSERT INTO workouts (id, group_id, name, is_active, position)
    VALUES ('wrk-a', 'grp-1', 'Treino A', 1, 0);

    INSERT INTO exercises (id, name, muscle_group, secondary_muscles, equipment, kind, is_custom)
    VALUES
      ('ex-bench', 'Supino Reto', 'Peito', '["Tríceps","Ombro"]', 'Barra', 'composto', 0),
      ('ex-curl', 'Rosca Halteres', 'Bíceps', '[]', 'Halteres', 'isolamento', 0),
      ('ex-pause', 'Remada Micro-Pausa', 'Costas', '[]', 'Máquina', 'composto', 0);
  `);
}

function insertSettings(formula: OneRMFormula, maxReps: number) {
  memoryDb.prepare(
    `INSERT INTO settings (id, unit, weekly_goal, one_rm_formula, one_rm_max_reps)
     VALUES (1, 'kg', 4, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       unit = excluded.unit,
       weekly_goal = excluded.weekly_goal,
       one_rm_formula = excluded.one_rm_formula,
       one_rm_max_reps = excluded.one_rm_max_reps`
  ).run(formula, maxReps);
}

function insertCompletedSession(
  id: string,
  startedAt: number,
  endedAt: number,
  workoutId: string | null = 'wrk-a',
  name = 'Treino A'
) {
  memoryDb
    .prepare(
      `INSERT INTO sessions (id, workout_id, name_snapshot, status, started_at, ended_at)
       VALUES (?, ?, ?, 'completed', ?, ?)`
    )
    .run(id, workoutId, name, startedAt, endedAt);
}

function insertSessionExercise(id: string, sessionId: string, exerciseId: string, position: number) {
  memoryDb
    .prepare(
      `INSERT INTO session_exercises (id, session_id, exercise_id, position)
       VALUES (?, ?, ?, ?)`
    )
    .run(id, sessionId, exerciseId, position);
}

function insertSet(params: {
  id: string;
  sessionExerciseId: string;
  position: number;
  weight: number;
  reps: number;
  type?: string | null;
  isWarmup?: number;
  completedAt: number;
}) {
  memoryDb
    .prepare(
      `INSERT INTO sets (
        id, session_exercise_id, "index", weight, reps, type, is_warmup, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      params.id,
      params.sessionExerciseId,
      params.position,
      params.weight,
      params.reps,
      params.type ?? 'normal',
      params.isWarmup ?? 0,
      params.completedAt
    );
}

describe('Slice 2 — Unificação de 1RM e single-pass em src/db/progress.ts', () => {
  beforeEach(() => {
    recordedSelectQueries = [];
    seedBasicSchema();
  });

  describe('1. Consistência de fórmula 1RM (epley / brzycki) e maxReps customizado', () => {
    const cases: Array<{ formula: OneRMFormula; maxReps: number; reps: number }> = [
      { formula: 'epley', maxReps: 8, reps: 8 },
      { formula: 'brzycki', maxReps: 8, reps: 8 },
      { formula: 'epley', maxReps: 12, reps: 10 },
      { formula: 'brzycki', maxReps: 12, reps: 10 },
      { formula: 'epley', maxReps: 20, reps: 15 },
      { formula: 'brzycki', maxReps: 20, reps: 15 },
    ];

    for (const { formula, maxReps, reps } of cases) {
      it(`deve produzir exatamente o mesmo e1rmKg e deltaKg em prs, strengthProgression e evolutionPoints para ${formula} com maxReps=${maxReps}`, () => {
        insertSettings(formula, maxReps);

        const s1Start = NOW - 10 * MS_DAY;
        const s1End = s1Start + 60 * 60 * 1000;
        const s2Start = NOW - 3 * MS_DAY;
        const s2End = s2Start + 60 * 60 * 1000;

        insertCompletedSession('s1', s1Start, s1End);
        insertCompletedSession('s2', s2Start, s2End);

        insertSessionExercise('se-1', 's1', 'ex-bench', 0);
        insertSessionExercise('se-2', 's2', 'ex-bench', 0);

        insertSet({
          id: 'st-1',
          sessionExerciseId: 'se-1',
          position: 0,
          weight: 80,
          reps,
          completedAt: s1Start + 1000,
        });
        insertSet({
          id: 'st-2',
          sessionExerciseId: 'se-2',
          position: 0,
          weight: 90,
          reps,
          completedAt: s2Start + 1000,
        });

        const expectedFirst =
          formula === 'brzycki'
            ? calcBrzycki1RM(80, reps, 'normal', maxReps)
            : calcEpley1RM(80, reps, 'normal', maxReps);
        const expectedRecent =
          formula === 'brzycki'
            ? calcBrzycki1RM(90, reps, 'normal', maxReps)
            : calcEpley1RM(90, reps, 'normal', maxReps);
        const expectedDelta = Math.round((expectedRecent - expectedFirst) * 10) / 10;

        const data = getProgressScreenData('30d', REF_DATE, { exerciseId: 'ex-bench' });

        expect(data.oneRmFormula).toBe(formula);

        const pr = data.prs.find((p) => p.exerciseId === 'ex-bench');
        expect(pr).toBeDefined();
        expect(pr!.e1rmKg).toBe(expectedRecent);

        const prog = data.strengthProgression.find((p) => p.exerciseId === 'ex-bench');
        expect(prog).toBeDefined();
        expect(prog!.currentE1rmKg).toBe(expectedRecent);
        expect(prog!.deltaKg).toBe(expectedDelta);

        expect(data.evolutionPoints).toHaveLength(2);
        const lastPoint = data.evolutionPoints![1];
        const evolutionValue =
          formula === 'brzycki' ? lastPoint.brzycki1rmKg : lastPoint.epley1rmKg;
        expect(evolutionValue).toBe(expectedRecent);
      });
    }
  });

  describe('2. Exclusão de warmup, drop e micro-pausas em prRows', () => {
    it('nunca gera card de recorde para warmup, drop, cluster, muscle_round, myo_reps ou rest_pause (sem e1rmKg: 0)', () => {
      insertSettings('epley', 12);

      const s1Start = NOW - 2 * MS_DAY;
      const s1End = s1Start + 45 * 60 * 1000;
      insertCompletedSession('s1', s1Start, s1End);
      insertSessionExercise('se-pause', 's1', 'ex-pause', 0);

      const excludedTypes = ['warmup', 'drop', 'cluster', 'muscle_round', 'myo_reps', 'rest_pause'];
      excludedTypes.forEach((type, idx) => {
        insertSet({
          id: `st-ex-${idx}`,
          sessionExerciseId: 'se-pause',
          position: idx,
          weight: 100 + idx * 10,
          reps: 8,
          type,
          isWarmup: type === 'warmup' ? 1 : 0,
          completedAt: s1Start + (idx + 1) * 1000,
        });
      });

      const data = getProgressScreenData('30d', REF_DATE);

      expect(data.prs.find((p) => p.exerciseId === 'ex-pause')).toBeUndefined();
      expect(data.prs.every((p) => p.e1rmKg > 0)).toBe(true);
      expect(data.strengthProgression.find((p) => p.exerciseId === 'ex-pause')).toBeUndefined();
    });

    it('ignora micro-pausa mais pesada e mantém a série normal válida como PR', () => {
      insertSettings('brzycki', 12);

      const s1Start = NOW - 2 * MS_DAY;
      const s1End = s1Start + 45 * 60 * 1000;
      insertCompletedSession('s1', s1Start, s1End);
      insertSessionExercise('se-bench', 's1', 'ex-bench', 0);

      insertSet({
        id: 'st-normal',
        sessionExerciseId: 'se-bench',
        position: 0,
        weight: 80,
        reps: 8,
        type: 'normal',
        completedAt: s1Start + 1000,
      });
      insertSet({
        id: 'st-cluster',
        sessionExerciseId: 'se-bench',
        position: 1,
        weight: 120,
        reps: 8,
        type: 'cluster',
        completedAt: s1Start + 2000,
      });
      insertSet({
        id: 'st-rest-pause',
        sessionExerciseId: 'se-bench',
        position: 2,
        weight: 130,
        reps: 6,
        type: 'rest_pause',
        completedAt: s1Start + 3000,
      });

      const data = getProgressScreenData('30d', REF_DATE);
      const pr = data.prs.find((p) => p.exerciseId === 'ex-bench');

      expect(pr).toBeDefined();
      expect(pr!.weight).toBe(80);
      expect(pr!.reps).toBe(8);
      expect(pr!.e1rmKg).toBe(calcBrzycki1RM(80, 8, 'normal', 12));
    });
  });

  describe('3. Consolidação single-pass em sets', () => {
    it('executa apenas 1 consulta FROM sets (sem contar EXISTS has_pr) e preserva agregados', () => {
      insertSettings('epley', 12);

      const s1Start = NOW - 8 * MS_DAY;
      const s1End = s1Start + 60 * 60 * 1000;
      const s2Start = NOW - 2 * MS_DAY;
      const s2End = s2Start + 50 * 60 * 1000;

      insertCompletedSession('s1', s1Start, s1End);
      insertCompletedSession('s2', s2Start, s2End);

      insertSessionExercise('se-1-b', 's1', 'ex-bench', 0);
      insertSessionExercise('se-1-c', 's1', 'ex-curl', 1);
      insertSessionExercise('se-2-b', 's2', 'ex-bench', 0);

      // Supino (barra = 1x): 80x10 = 800
      insertSet({ id: 'a1', sessionExerciseId: 'se-1-b', position: 0, weight: 80, reps: 10, completedAt: s1Start + 1000 });
      // Aquecimento não entra em volume, músculos, PR nem 1RM
      insertSet({ id: 'a2', sessionExerciseId: 'se-1-b', position: 1, weight: 40, reps: 10, type: 'warmup', isWarmup: 1, completedAt: s1Start + 500 });
      // Rosca halteres (2x): 12x10x2 = 240
      insertSet({ id: 'a3', sessionExerciseId: 'se-1-c', position: 0, weight: 12, reps: 10, completedAt: s1Start + 2000 });
      // Sessão 2 supino: 85x10 = 850
      insertSet({ id: 'a4', sessionExerciseId: 'se-2-b', position: 0, weight: 85, reps: 10, completedAt: s2Start + 1000 });

      recordedSelectQueries = [];
      const data = getProgressScreenData('30d', REF_DATE);

      // Apenas 1 query principal lendo sets (sem os 4 scans separados de volume/músculo/e1rm/pr)
      const directSetScans = recordedSelectQueries.filter((sql) => {
        const normalized = sql.replace(/\s+/g, ' ').toUpperCase();
        return normalized.includes('FROM SETS ST') && !normalized.includes('EXISTS (');
      });
      expect(directSetScans).toHaveLength(1);

      expect(data.periodWorkoutCount).toBe(2);
      expect(data.periodValidSetsCount).toBe(3);
      expect(data.periodVolumeKg).toBe(800 + 240 + 850);
      expect(data.muscleDistribution.length).toBeGreaterThanOrEqual(2);
      expect(data.prs.map((p) => p.exerciseId).sort()).toEqual(['ex-bench', 'ex-curl']);
      expect(data.strengthProgression).toHaveLength(1);
      expect(data.strengthProgression[0].exerciseId).toBe('ex-bench');
      expect(data.strengthProgression[0].currentE1rmKg).toBe(calcEpley1RM(85, 10, 'normal', 12));
    });
  });
});
