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
  deleteCompletedSession,
  getCompletedSessionForEdit,
  updateCompletedSession,
} from '../sessions';
import { KG_TO_LB, displayToKg, kgToDisplay } from '../../domain/sessionMath';

function seedBaseExercise(id = 'ex_bench', name = 'Supino Reto', equipment = 'Barra') {
  memoryDb.exec(`
    INSERT INTO exercises (id, name, muscle_group, equipment, kind)
    VALUES ('${id}', '${name}', 'Peito', '${equipment}', 'composto');
  `);
}

function insertCompletedSession(opts: {
  id: string;
  name?: string;
  startedAt: number;
  endedAt: number;
  totalPausedS?: number;
  note?: string | null;
}) {
  memoryDb
    .prepare(
      `INSERT INTO sessions (id, name_snapshot, started_at, ended_at, status, total_paused_s, note)
       VALUES (?, ?, ?, ?, 'completed', ?, ?)`
    )
    .run(
      opts.id,
      opts.name ?? 'Treino A',
      opts.startedAt,
      opts.endedAt,
      opts.totalPausedS ?? 0,
      opts.note ?? null
    );
}

function insertSessionExercise(id: string, sessionId: string, exerciseId: string, position = 0) {
  memoryDb
    .prepare(
      `INSERT INTO session_exercises (id, session_id, exercise_id, position)
       VALUES (?, ?, ?, ?)`
    )
    .run(id, sessionId, exerciseId, position);
}

function insertSet(opts: {
  id: string;
  sessionExerciseId: string;
  index: number;
  weight: number;
  reps: number;
  type?: string;
  isWarmup?: boolean;
  completedAt?: number | null;
  isPrWeight?: boolean;
  isPrVolume?: boolean;
}) {
  const isWarmup = opts.isWarmup ? 1 : 0;
  memoryDb
    .prepare(
      `INSERT INTO sets (
        id, session_exercise_id, "index", weight, reps, type, is_warmup, completed_at, is_pr_weight, is_pr_volume
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      opts.id,
      opts.sessionExerciseId,
      opts.index,
      opts.weight,
      opts.reps,
      opts.type ?? (isWarmup ? 'warmup' : 'normal'),
      isWarmup,
      opts.completedAt === undefined ? 1000 : opts.completedAt,
      opts.isPrWeight ? 1 : 0,
      opts.isPrVolume ? 1 : 0
    );
}

function getSetFlags(setId: string) {
  return memoryDb
    .prepare('SELECT weight, reps, "index", is_pr_weight, is_pr_volume FROM sets WHERE id = ?')
    .get(setId) as
    | { weight: number; reps: number; index: number; is_pr_weight: number; is_pr_volume: number }
    | undefined;
}

describe('Edição e exclusão de sessões concluídas (sessions.ts)', () => {
  beforeEach(() => {
    memoryDb = new DatabaseSync(':memory:');
    memoryDb.exec('PRAGMA foreign_keys = ON;');
    for (const m of migrations) {
      for (const statement of m.sql) {
        memoryDb.exec(statement);
      }
    }
    seedBaseExercise('ex_bench', 'Supino Reto', 'Barra');
  });

  it('recalcula PRs cronologicamente ao corrigir peso errado para baixo (200 kg -> 20 kg)', () => {
    // Sessão 1 (t=1000): 60 kg x 10 (base -> false) e 70 kg x 10 (PR -> true)
    insertCompletedSession({ id: 's1', startedAt: 1000, endedAt: 2000 });
    insertSessionExercise('se1', 's1', 'ex_bench');
    insertSet({ id: 'set_1_1', sessionExerciseId: 'se1', index: 1, weight: 60, reps: 10, completedAt: 1100 });
    insertSet({
      id: 'set_1_2',
      sessionExerciseId: 'se1',
      index: 2,
      weight: 70,
      reps: 10,
      completedAt: 1200,
      isPrWeight: true,
      isPrVolume: true,
    });

    // Sessão 2 (t=5000): erro de digitação 200 kg x 10 (recebeu PR falso)
    insertCompletedSession({ id: 's2', startedAt: 5000, endedAt: 6000 });
    insertSessionExercise('se2', 's2', 'ex_bench');
    insertSet({
      id: 'set_2_1',
      sessionExerciseId: 'se2',
      index: 1,
      weight: 200,
      reps: 10,
      completedAt: 5100,
      isPrWeight: true,
      isPrVolume: true,
    });
    // Aquecimento e drop pesados não devem receber PR
    insertSet({
      id: 'set_2_warm',
      sessionExerciseId: 'se2',
      index: 2,
      weight: 250,
      reps: 10,
      type: 'warmup',
      isWarmup: true,
      completedAt: 5150,
    });
    insertSet({
      id: 'set_2_drop',
      sessionExerciseId: 'se2',
      index: 3,
      weight: 250,
      reps: 10,
      type: 'drop',
      completedAt: 5200,
    });

    // Sessão 3 (t=9000): 80 kg x 10 (antes não era PR por causa dos 200 kg)
    insertCompletedSession({ id: 's3', startedAt: 9000, endedAt: 10000 });
    insertSessionExercise('se3', 's3', 'ex_bench');
    insertSet({
      id: 'set_3_1',
      sessionExerciseId: 'se3',
      index: 1,
      weight: 80,
      reps: 10,
      completedAt: 9100,
      isPrWeight: false,
      isPrVolume: false,
    });

    // Corrige 200 kg -> 20 kg na Sessão 2
    const result = updateCompletedSession('s2', {
      unit: 'kg',
      sets: [{ id: 'set_2_1', weight: 20, reps: 10 }],
    });

    expect(result.updated).toBe(true);
    expect(result.affectedExerciseIds).toEqual(['ex_bench']);

    // Sessão 2 perdeu o PR falso
    expect(getSetFlags('set_2_1')).toMatchObject({
      weight: 20,
      reps: 10,
      is_pr_weight: 0,
      is_pr_volume: 0,
    });
    expect(getSetFlags('set_2_warm')).toMatchObject({ is_pr_weight: 0, is_pr_volume: 0 });
    expect(getSetFlags('set_2_drop')).toMatchObject({ is_pr_weight: 0, is_pr_volume: 0 });

    // Sessão 1 manteve seu PR legítimo
    expect(getSetFlags('set_1_2')).toMatchObject({ is_pr_weight: 1, is_pr_volume: 1 });

    // Sessão 3 agora recebeu o PR legítimo de 80 kg x 10
    expect(getSetFlags('set_3_1')).toMatchObject({ is_pr_weight: 1, is_pr_volume: 1 });
  });

  it('recalcula PRs após excluir uma sessão concluída que continha um PR', () => {
    // Sessão 1: 60 kg x 10 (base), 70 kg x 10 (PR)
    insertCompletedSession({ id: 's1', startedAt: 1000, endedAt: 2000 });
    insertSessionExercise('se1', 's1', 'ex_bench');
    insertSet({ id: 'set_1_1', sessionExerciseId: 'se1', index: 1, weight: 60, reps: 10, completedAt: 1100 });
    insertSet({
      id: 'set_1_2',
      sessionExerciseId: 'se1',
      index: 2,
      weight: 70,
      reps: 10,
      completedAt: 1200,
      isPrWeight: true,
      isPrVolume: true,
    });

    // Sessão 2: 100 kg x 10 (PR que será excluído)
    insertCompletedSession({ id: 's2', startedAt: 5000, endedAt: 6000 });
    insertSessionExercise('se2', 's2', 'ex_bench');
    insertSet({
      id: 'set_2_1',
      sessionExerciseId: 'se2',
      index: 1,
      weight: 100,
      reps: 10,
      completedAt: 5100,
      isPrWeight: true,
      isPrVolume: true,
    });

    // Sessão 3: 85 kg x 10 (antes sem PR por causa da Sessão 2)
    insertCompletedSession({ id: 's3', startedAt: 9000, endedAt: 10000 });
    insertSessionExercise('se3', 's3', 'ex_bench');
    insertSet({
      id: 'set_3_1',
      sessionExerciseId: 'se3',
      index: 1,
      weight: 85,
      reps: 10,
      completedAt: 9100,
      isPrWeight: false,
      isPrVolume: false,
    });

    const delResult = deleteCompletedSession('s2');
    expect(delResult.deleted).toBe(true);
    expect(delResult.affectedExerciseIds).toEqual(['ex_bench']);

    // Sessão 2 e suas séries foram removidas
    const remainingSess = memoryDb.prepare('SELECT id FROM sessions WHERE id = ?').all('s2');
    const remainingSets = memoryDb.prepare('SELECT id FROM sets WHERE id = ?').all('set_2_1');
    expect(remainingSess).toHaveLength(0);
    expect(remainingSets).toHaveLength(0);

    // Sessão 3 passa a ser PR legítimo
    expect(getSetFlags('set_3_1')).toMatchObject({ is_pr_weight: 1, is_pr_volume: 1 });
  });

  it('preserva total_paused_s e ajusta ended_at e nota ao editar duração', () => {
    const startedAt = 1_700_000_000_000;
    // Sessão esquecida aberta por 5 horas (300 min) com 120s de pausa
    insertCompletedSession({
      id: 's_dur',
      startedAt,
      endedAt: startedAt + 300 * 60 * 1000,
      totalPausedS: 120,
      note: 'Nota antiga',
    });

    const res = updateCompletedSession('s_dur', {
      durationMin: 48,
      note: 'Treino ajustado manualmente',
    });

    expect(res.updated).toBe(true);

    const updatedRow = memoryDb
      .prepare('SELECT started_at, ended_at, total_paused_s, note FROM sessions WHERE id = ?')
      .get('s_dur') as {
      started_at: number;
      ended_at: number;
      total_paused_s: number;
      note: string | null;
    };

    expect(updatedRow.total_paused_s).toBe(120);
    expect(updatedRow.ended_at).toBe(startedAt + 48 * 60 * 1000 + 120 * 1000);
    expect(updatedRow.note).toBe('Treino ajustado manualmente');

    const reloaded = getCompletedSessionForEdit('s_dur');
    expect(reloaded?.durationMin).toBe(48);
  });

  it('preserva o weightKg exato em séries não editadas no round-trip em lb (sem deriva de arredondamento)', () => {
    insertCompletedSession({ id: 's_lb_rt', startedAt: 1000, endedAt: 61000 });
    insertSessionExercise('se_lb_rt', 's_lb_rt', 'ex_bench');
    // 80 kg -> 176,37 lb -> arredondado para 176,4 lb -> volta para 80,01 kg (deriva!)
    // 62.5 kg -> 137,79 lb -> arredondado para 137,8 lb -> volta para 62,51 kg (deriva!)
    insertSet({ id: 'set_rt_1', sessionExerciseId: 'se_lb_rt', index: 1, weight: 80, reps: 8, completedAt: 2000 });
    insertSet({ id: 'set_rt_2', sessionExerciseId: 'se_lb_rt', index: 2, weight: 62.5, reps: 10, completedAt: 3000 });

    const displayedLb1 = Math.round(kgToDisplay(80, 'lb') * 10) / 10; // 176.4
    const displayedLb2 = Math.round(kgToDisplay(62.5, 'lb') * 10) / 10; // 137.8
    // Confirma que a reconversão ingênua realmente causaria deriva
    expect(displayToKg(displayedLb1, 'lb')).not.toBe(80);
    expect(displayToKg(displayedLb2, 'lb')).not.toBe(62.5);

    updateCompletedSession('s_lb_rt', {
      unit: 'lb',
      exercises: [
        {
          id: 'se_lb_rt',
          exerciseId: 'ex_bench',
          targetSets: 2,
          repMin: 8,
          repMax: 12,
          restS: 90,
          sets: [
            // Série não editada: informa weightKg original -> deve preservar exatamente 80 kg
            { id: 'set_rt_1', weight: displayedLb1, weightKg: 80, reps: 8, completedAt: 2000 },
            // Série editada pelo usuário para 140 lb -> converte lb -> kg
            { id: 'set_rt_2', weight: 140, reps: 10, completedAt: 3000 },
          ],
        },
      ],
    });

    expect(getSetFlags('set_rt_1')?.weight).toBe(80);
    expect(getSetFlags('set_rt_2')?.weight).toBe(displayToKg(140, 'lb'));
  });

  it('converte carga de lb para kg ao salvar e reindexa séries após remoção', () => {
    insertCompletedSession({ id: 's_lb', startedAt: 1000, endedAt: 61000 });
    insertSessionExercise('se_lb', 's_lb', 'ex_bench');
    insertSet({ id: 'set_a', sessionExerciseId: 'se_lb', index: 1, weight: 50, reps: 10, completedAt: 2000 });
    insertSet({ id: 'set_b', sessionExerciseId: 'se_lb', index: 2, weight: 200, reps: 10, completedAt: 3000, isPrWeight: true });
    insertSet({ id: 'set_c', sessionExerciseId: 'se_lb', index: 3, weight: 60, reps: 10, completedAt: 4000 });

    const weightInLb = Math.round(100 * KG_TO_LB * 10) / 10; // ~220.5 lb
    updateCompletedSession('s_lb', {
      unit: 'lb',
      removedSetIds: ['set_b'],
      sets: [{ id: 'set_c', weight: weightInLb, reps: 12 }],
    });

    expect(getSetFlags('set_b')).toBeUndefined();
    const setC = getSetFlags('set_c');
    expect(setC?.index).toBe(2); // reindexado de 3 para 2
    expect(setC?.reps).toBe(12);
    expect(setC?.weight).toBeCloseTo(100, 0);
    expect(setC?.is_pr_weight).toBe(1);
    expect(setC?.is_pr_volume).toBe(1);
  });

  it('rejeita duração <= 0 e valores negativos', () => {
    insertCompletedSession({ id: 's_val', startedAt: 1000, endedAt: 61000 });
    insertSessionExercise('se_val', 's_val', 'ex_bench');
    insertSet({ id: 'set_v1', sessionExerciseId: 'se_val', index: 1, weight: 50, reps: 10, completedAt: 2000 });

    expect(() =>
      updateCompletedSession('s_val', { durationMin: 0 })
    ).toThrow();

    expect(() =>
      updateCompletedSession('s_val', {
        sets: [{ id: 'set_v1', weight: -10, reps: 10 }],
      })
    ).toThrow();
  });
});
