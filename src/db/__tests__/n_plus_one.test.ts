import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { migrations } from '../migrations';

let memoryDb: InstanceType<typeof DatabaseSync>;
let queryLog: string[] = [];

const mockDbAdapter = {
  runSync: (sql: string, params: any[] = []) => {
    return memoryDb.prepare(sql).run(...params);
  },
  getAllSync: <T = any>(sql: string, params: any[] = []): T[] => {
    queryLog.push(sql);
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

import { getWorkoutGroupsSummary, getGroupDetail } from '../workouts';
import { getCompletedSessionForEdit } from '../sessions';
import { getExerciseSessionHistory } from '../library';
import { getHomeScreenData } from '../home';

function resetQueryLog() {
  queryLog = [];
}

function assertNoEmptyInClause() {
  for (const sql of queryLog) {
    expect(sql).not.toMatch(/\bIN\s*\(\s*\)/i);
  }
}

function seedExercise(id: string, name: string, muscleGroup: string, equipment = 'Barra') {
  memoryDb
    .prepare(
      `INSERT INTO exercises (id, name, muscle_group, equipment, kind)
       VALUES (?, ?, ?, ?, 'composto')`
    )
    .run(id, name, muscleGroup, equipment);
}

function seedGroup(
  id: string,
  name: string,
  opts: { isActive?: number; position?: number; frequencyDays?: number | null; badge?: string | null; description?: string | null } = {}
) {
  memoryDb
    .prepare(
      `INSERT INTO groups (id, name, description, frequency_days, position, is_active, badge)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      name,
      opts.description ?? null,
      opts.frequencyDays ?? null,
      opts.position ?? 0,
      opts.isActive ?? 0,
      opts.badge ?? null
    );
}

function seedWorkout(id: string, groupId: string, name: string, position = 0, isActive = 1) {
  memoryDb
    .prepare(
      `INSERT INTO workouts (id, group_id, name, position, is_active)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(id, groupId, name, position, isActive);
}

function seedWorkoutExercise(
  id: string,
  workoutId: string,
  exerciseId: string,
  position: number,
  targetSets = 3,
  restS = 90
) {
  memoryDb
    .prepare(
      `INSERT INTO workout_exercises (id, workout_id, exercise_id, position, target_sets, rep_min, rep_max, rest_s)
       VALUES (?, ?, ?, ?, ?, 8, 12, ?)`
    )
    .run(id, workoutId, exerciseId, position, targetSets, restS);
}

function seedWorkoutExerciseSet(
  id: string,
  workoutExerciseId: string,
  position: number,
  type = 'normal',
  restS: number | null = null
) {
  memoryDb
    .prepare(
      `INSERT INTO workout_exercise_sets (id, workout_exercise_id, position, type, reps_mode, min_reps, max_reps, effort_mode, rest_s)
       VALUES (?, ?, ?, ?, 'reps_range', 8, 12, 'none', ?)`
    )
    .run(id, workoutExerciseId, position, type, restS);
}

function seedSession(
  id: string,
  opts: {
    workoutId?: string | null;
    name?: string;
    startedAt: number;
    endedAt?: number | null;
    status?: string;
    totalPausedS?: number;
    note?: string | null;
  }
) {
  memoryDb
    .prepare(
      `INSERT INTO sessions (id, workout_id, name_snapshot, started_at, ended_at, status, total_paused_s, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      opts.workoutId ?? null,
      opts.name ?? 'Treino',
      opts.startedAt,
      opts.endedAt === undefined ? opts.startedAt + 3600_000 : opts.endedAt,
      opts.status ?? 'completed',
      opts.totalPausedS ?? 0,
      opts.note ?? null
    );
}

function seedSessionExercise(id: string, sessionId: string, exerciseId: string, position: number, targetSets = 3) {
  memoryDb
    .prepare(
      `INSERT INTO session_exercises (id, session_id, exercise_id, position, target_sets, rep_min, rep_max, rest_s)
       VALUES (?, ?, ?, ?, ?, 8, 12, 90)`
    )
    .run(id, sessionId, exerciseId, position, targetSets);
}

function seedSet(
  id: string,
  sessionExerciseId: string,
  index: number,
  opts: {
    weight: number;
    reps: number;
    rpe?: number | null;
    isWarmup?: number;
    type?: string;
    completedAt?: number | null;
  }
) {
  memoryDb
    .prepare(
      `INSERT INTO sets (id, session_exercise_id, "index", weight, reps, rpe, is_warmup, type, completed_at, is_pr_weight, is_pr_volume)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`
    )
    .run(
      id,
      sessionExerciseId,
      index,
      opts.weight,
      opts.reps,
      opts.rpe ?? null,
      opts.isWarmup ?? 0,
      opts.type ?? (opts.isWarmup ? 'warmup' : 'normal'),
      opts.completedAt === undefined ? 1000 : opts.completedAt
    );
}

describe('Slice 5 — Remoção de queries N+1 em src/db/', () => {
  beforeEach(() => {
    memoryDb = new DatabaseSync(':memory:');
    memoryDb.exec('PRAGMA foreign_keys = ON;');
    for (const m of migrations) {
      for (const statement of m.sql) {
        memoryDb.exec(statement);
      }
    }
    resetQueryLog();
  });

  describe('workouts.ts → getWorkoutGroupsSummary', () => {
    it('trata banco vazio sem emitir IN ()', () => {
      resetQueryLog();
      const summary = getWorkoutGroupsSummary();
      assertNoEmptyInClause();
      expect(summary).toEqual({ totalGroups: 0, totalWorkouts: 0, groups: [] });
      expect(queryLog.length).toBeLessThanOrEqual(2);
    });

    it('mantém número constante de queries e preserva contrato e ordenação', () => {
      seedExercise('ex1', 'Supino Reto', 'Peito');
      seedExercise('ex2', 'Puxada Alta', 'Costas');
      seedExercise('ex3', 'Agachamento', 'Pernas');

      // Cenário pequeno: 1 grupo, 1 treino
      seedGroup('g1', 'PPL', { isActive: 1, position: 0, frequencyDays: 6 });
      seedWorkout('w1', 'g1', 'Push A', 0);
      seedWorkoutExercise('we1', 'w1', 'ex1', 0, 3, 90);
      seedWorkoutExerciseSet('wes1', 'we1', 0, 'warmup', 60);
      seedWorkoutExerciseSet('wes2', 'we1', 1, 'normal', 90);
      seedWorkoutExerciseSet('wes3', 'we1', 2, 'normal', 90);

      resetQueryLog();
      const smallSummary = getWorkoutGroupsSummary();
      const smallQueryCount = queryLog.length;
      assertNoEmptyInClause();

      expect(smallSummary.totalGroups).toBe(1);
      expect(smallSummary.totalWorkouts).toBe(1);
      expect(smallSummary.groups[0].workouts[0].isNext).toBe(true);
      expect(smallSummary.groups[0].workouts[0].totalSets).toBe(3);
      expect(smallSummary.groups[0].workouts[0].exercises?.[0].warmupCount).toBe(1);
      expect(smallSummary.groups[0].workouts[0].exercises?.[0].otherCount).toBe(2);

      // Cenário maior: 3 grupos, 6 treinos, com histórico de sessões
      seedWorkout('w2', 'g1', 'Pull A', 1);
      seedWorkoutExercise('we2', 'w2', 'ex2', 0, 4, 90);
      seedWorkout('w3', 'g1', 'Legs A', 2);
      seedWorkoutExercise('we3', 'w3', 'ex3', 0, 4, 120);

      seedGroup('g2', 'Upper/Lower', { isActive: 0, position: 1 });
      seedWorkout('w4', 'g2', 'Upper A', 0);
      seedWorkoutExercise('we4', 'w4', 'ex1', 0, 3, 90);
      seedWorkout('w5', 'g2', 'Lower A', 1);
      seedWorkoutExercise('we5', 'w5', 'ex3', 0, 3, 90);

      seedGroup('g3', 'Full Body', { isActive: 0, position: 2 });
      seedWorkout('w6', 'g3', 'FB A', 0);
      seedWorkoutExercise('we6', 'w6', 'ex2', 0, 3, 90);

      // Último treino concluído em g1 foi Push A -> próximo deve ser Pull A (idx 1)
      seedSession('s1', { workoutId: 'w1', startedAt: 1000, endedAt: 2000 });

      resetQueryLog();
      const largeSummary = getWorkoutGroupsSummary();
      const largeQueryCount = queryLog.length;
      assertNoEmptyInClause();

      expect(largeSummary.totalGroups).toBe(3);
      expect(largeSummary.totalWorkouts).toBe(6);
      expect(largeSummary.groups.map((g) => g.id)).toEqual(['g1', 'g2', 'g3']);
      expect(largeSummary.groups[0].badge).toBe('Ativo');
      expect(largeSummary.groups[1].badge).toBe('Secundário');
      expect(largeSummary.groups[2].badge).toBe('Manutenção');
      expect(largeSummary.groups[0].workouts.map((w) => w.isNext)).toEqual([false, true, false]);
      expect(largeSummary.groups[0].workouts.map((w) => w.code)).toEqual(['A-1', 'A-2', 'A-3']);
      expect(largeSummary.groups[1].workouts.map((w) => w.code)).toEqual(['B-1', 'B-2']);

      // Query count deve permanecer constante (sem crescer com G ou W)
      expect(largeQueryCount).toBeLessThanOrEqual(6);
      expect(smallQueryCount).toBeLessThanOrEqual(6);
      expect(largeQueryCount).toBe(smallQueryCount);
    });
  });

  describe('workouts.ts → getGroupDetail', () => {
    it('trata grupo sem treinos e grupo inexistente sem emitir IN ()', () => {
      resetQueryLog();
      expect(getGroupDetail('missing')).toBeNull();
      assertNoEmptyInClause();

      seedGroup('g_empty', 'Vazio', { isActive: 1, position: 0 });
      resetQueryLog();
      const detail = getGroupDetail('g_empty');
      assertNoEmptyInClause();
      expect(detail?.workouts).toEqual([]);
      expect(detail?.group.workoutCount).toBe(0);
    });

    it('mantém número constante de queries e preserva isScheduledForToday e lastLogText', () => {
      seedExercise('ex1', 'Supino', 'Peito');
      seedExercise('ex2', 'Remada', 'Costas');
      seedGroup('g1', 'PPL', { isActive: 1, position: 0, frequencyDays: 6 });
      seedGroup('g2', 'Outro', { isActive: 0, position: 1 });

      seedWorkout('w1', 'g1', 'Push', 0);
      seedWorkoutExercise('we1', 'w1', 'ex1', 0, 3, 90);
      seedWorkoutExerciseSet('wes1', 'we1', 0, 'normal', 90);

      resetQueryLog();
      const smallDetail = getGroupDetail('g1');
      const smallQueryCount = queryLog.length;
      assertNoEmptyInClause();
      expect(smallDetail?.workouts.length).toBe(1);

      // Adiciona mais treinos e sessões
      seedWorkout('w2', 'g1', 'Pull', 1);
      seedWorkoutExercise('we2', 'w2', 'ex2', 0, 4, 90);
      seedWorkout('w3', 'g1', 'Legs', 2);
      seedWorkoutExercise('we3', 'w3', 'ex1', 0, 3, 90);
      seedWorkout('w4', 'g1', 'Arms', 3);
      seedWorkoutExercise('we4', 'w4', 'ex2', 0, 3, 60);

      const now = Date.now();
      seedSession('s1', { workoutId: 'w1', startedAt: now - 7200_000, endedAt: now - 3600_000 });
      seedSession('s2', { workoutId: 'w2', startedAt: now - 3000_000, endedAt: now - 1000_000 });

      resetQueryLog();
      const largeDetail = getGroupDetail('g1');
      const largeQueryCount = queryLog.length;
      assertNoEmptyInClause();

      expect(largeDetail?.otherGroups).toEqual([{ id: 'g2', name: 'Outro' }]);
      expect(largeDetail?.workouts.map((w) => w.id)).toEqual(['w1', 'w2', 'w3', 'w4']);
      // Último foi w2 (idx 1) -> programado para hoje é w3 (idx 2)
      expect(largeDetail?.workouts.map((w) => w.isScheduledForToday)).toEqual([false, false, true, false]);
      expect(largeDetail?.workouts[0].lastLogText).not.toBe('');
      expect(largeDetail?.workouts[2].lastLogText).toBe('Nunca treinado');

      expect(largeQueryCount).toBeLessThanOrEqual(7);
      expect(smallQueryCount).toBeLessThanOrEqual(7);
      expect(largeQueryCount).toBe(smallQueryCount);
    });
  });

  describe('sessions.ts → getCompletedSessionForEdit', () => {
    it('retorna null para sessão inexistente e não emite IN () para sessão sem exercícios', () => {
      resetQueryLog();
      expect(getCompletedSessionForEdit('nope')).toBeNull();
      assertNoEmptyInClause();

      seedSession('s_empty', { startedAt: 1000, endedAt: 3601000 });
      resetQueryLog();
      const res = getCompletedSessionForEdit('s_empty');
      assertNoEmptyInClause();
      expect(res?.exercises).toEqual([]);
      expect(queryLog.length).toBeLessThanOrEqual(3);
    });

    it('mantém número constante de queries independente da quantidade de exercícios', () => {
      seedExercise('ex1', 'Ex 1', 'Peito');
      seedExercise('ex2', 'Ex 2', 'Costas');
      seedExercise('ex3', 'Ex 3', 'Pernas');
      seedExercise('ex4', 'Ex 4', 'Ombros');
      seedExercise('ex5', 'Ex 5', 'Braços');

      seedSession('s1', { name: 'Treino A', startedAt: 1000, endedAt: 3601000, note: 'Bom treino' });
      seedSessionExercise('se1', 's1', 'ex1', 0);
      seedSet('set1_2', 'se1', 2, { weight: 80, reps: 8 });
      seedSet('set1_1', 'se1', 1, { weight: 60, reps: 10, isWarmup: 1 });

      resetQueryLog();
      const small = getCompletedSessionForEdit('s1');
      const smallCount = queryLog.length;
      assertNoEmptyInClause();
      expect(small?.exercises[0].sets.map((s) => s.id)).toEqual(['set1_1', 'set1_2']);

      for (let i = 2; i <= 5; i++) {
        seedSessionExercise(`se${i}`, 's1', `ex${i}`, i - 1);
        seedSet(`set${i}_1`, `se${i}`, 1, { weight: 50 + i, reps: 10 });
        seedSet(`set${i}_2`, `se${i}`, 2, { weight: 55 + i, reps: 8 });
      }

      resetQueryLog();
      const large = getCompletedSessionForEdit('s1');
      const largeCount = queryLog.length;
      assertNoEmptyInClause();

      expect(large?.exercises.length).toBe(5);
      expect(large?.exercises.map((e) => e.id)).toEqual(['se1', 'se2', 'se3', 'se4', 'se5']);
      expect(large?.exercises[4].sets.map((s) => s.id)).toEqual(['set5_1', 'set5_2']);
      expect(largeCount).toBeLessThanOrEqual(4);
      expect(largeCount).toBe(smallCount);
    });
  });

  describe('library.ts → getExerciseSessionHistory', () => {
    it('retorna array vazio sem emitir IN () quando não há sessões', () => {
      seedExercise('ex_db', 'Supino Halteres', 'Peito', 'Halteres');
      resetQueryLog();
      const history = getExerciseSessionHistory('ex_db');
      assertNoEmptyInClause();
      expect(history).toEqual([]);
      expect(queryLog.length).toBeLessThanOrEqual(2);
    });

    it('mantém número constante de queries e preserva ordenação, volume 2x halteres e avgRpe', () => {
      seedExercise('ex_db', 'Supino Halteres', 'Peito', 'Halteres');

      seedSession('s1', { startedAt: 1000 });
      seedSessionExercise('se1', 's1', 'ex_db', 0);
      seedSet('set1_1', 'se1', 1, { weight: 20, reps: 10, rpe: 8 });
      seedSet('set1_2', 'se1', 2, { weight: 24, reps: 8, rpe: 9 });
      seedSet('set1_w', 'se1', 0, { weight: 10, reps: 12, isWarmup: 1 }); // ignorado

      resetQueryLog();
      const small = getExerciseSessionHistory('ex_db', 30);
      const smallCount = queryLog.length;
      assertNoEmptyInClause();
      expect(small.length).toBe(1);

      for (let i = 2; i <= 5; i++) {
        seedSession(`s${i}`, { startedAt: i * 1000 });
        seedSessionExercise(`se${i}`, `s${i}`, 'ex_db', 0);
        if (i === 4) {
          // Sessão apenas com aquecimento deve ser ignorada
          seedSet(`set${i}_w`, `se${i}`, 1, { weight: 10, reps: 10, isWarmup: 1 });
        } else {
          seedSet(`set${i}_1`, `se${i}`, 1, { weight: 20 + i * 2, reps: 10, rpe: 8 });
          seedSet(`set${i}_2`, `se${i}`, 2, { weight: 22 + i * 2, reps: 6, rpe: 10 });
        }
      }

      resetQueryLog();
      const large = getExerciseSessionHistory('ex_db', 32);
      const largeCount = queryLog.length;
      assertNoEmptyInClause();

      expect(large.map((h) => h.sessionId)).toEqual(['s5', 's3', 's2', 's1']);
      // s5: bestSet = (32, 6), volume = (30*2*10 + 32*2*6) = 600 + 384 = 984, avgRpe = 9
      expect(large[0]).toEqual({
        sessionId: 's5',
        date: 5000,
        bestWeight: 32,
        bestReps: 6,
        totalVolume: 984,
        avgRpe: 9,
        setCount: 2,
        isAllTimePR: true,
      });
      expect(large[3].isAllTimePR).toBe(false);
      expect(large[3].totalVolume).toBe(20 * 2 * 10 + 24 * 2 * 8);
      expect(large[3].avgRpe).toBe(8.5);

      expect(largeCount).toBeLessThanOrEqual(3);
      expect(largeCount).toBe(smallCount);
    });
  });

  describe('home.ts → getHomeScreenData', () => {
    it('mantém número constante de queries independente da quantidade de exercícios do último treino', () => {
      const refDate = new Date('2026-12-26T15:00:00Z');
      seedExercise('ex1', 'Supino Halteres', 'Peito', 'Halteres');
      seedExercise('ex2', 'Agachamento', 'Pernas', 'Barra');
      seedExercise('ex3', 'Puxada', 'Costas', 'Cabo');
      seedExercise('ex4', 'Desenvolvimento', 'Ombros', 'Halteres');
      seedExercise('ex5', 'Rosca Direta', 'Braços', 'Barra');

      seedSession('s_last', {
        name: 'Último Treino',
        startedAt: refDate.getTime() - 7200_000,
        endedAt: refDate.getTime() - 3600_000,
      });
      seedSessionExercise('se1', 's_last', 'ex1', 0);
      seedSet('set1', 'se1', 1, { weight: 20, reps: 10, completedAt: refDate.getTime() - 5000_000 });

      // Warm-up único para ensureSessionRecoveryColumns não distorcer a primeira contagem
      getHomeScreenData(refDate);
      resetQueryLog();
      const small = getHomeScreenData(refDate);
      const smallCount = queryLog.length;
      assertNoEmptyInClause();
      expect(small.lastCompletedSession?.totalSets).toBe(1);
      // 20 * 2 * 10 = 400 kg
      expect(small.lastCompletedSession?.totalVolumeText).toBe('400 kg');

      for (let i = 2; i <= 5; i++) {
        seedSessionExercise(`se${i}`, 's_last', `ex${i}`, i - 1);
        seedSet(`set${i}`, `se${i}`, 1, {
          weight: 50,
          reps: 10,
          completedAt: refDate.getTime() - 4000_000,
        });
      }

      resetQueryLog();
      const large = getHomeScreenData(refDate);
      const largeCount = queryLog.length;
      assertNoEmptyInClause();

      expect(large.lastCompletedSession?.totalSets).toBe(5);
      // ex1 (Halteres): 400 + ex2 (Barra): 500 + ex3 (Cabo): 500 + ex4 (Halteres): 1000 + ex5 (Barra): 500 = 2900
      expect(large.lastCompletedSession?.totalVolumeText).toBe('2.900 kg');
      expect(largeCount).toBe(smallCount);
    });
  });
});
