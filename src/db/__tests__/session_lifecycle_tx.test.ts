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

import { finishSessionTx, discardSessionTx } from '../sessions';

describe('Slice 2 — Atomicidade de finishSessionTx e discardSessionTx', () => {
  beforeEach(() => {
    failOnSqlSubstring = null;
    txCallLog.length = 0;
    memoryDb = new DatabaseSync(':memory:');
    memoryDb.exec('PRAGMA foreign_keys = ON;');
    runMigrations(mockDbAdapter, migrations, realLikeRunInTransaction);

    memoryDb.exec(`
      INSERT INTO sessions (
        id, name_snapshot, started_at, status, total_paused_s,
        is_paused, paused_at, rest_end_at, rest_total_s, rest_label,
        rest_triggered_set_id, active_technique_set_id, technique_dock_mode,
        expanded_exercise_id
      ) VALUES (
        'sess_active', 'Treino Push', 1000000, 'in_progress', 30,
        1, 1050000, 1140000, 90, 'Descanso',
        'set_1', 'set_1', 'sheet', 'se_1'
      );

      INSERT INTO sessions (
        id, name_snapshot, started_at, ended_at, status, total_paused_s
      ) VALUES (
        'sess_done', 'Treino Concluído', 900000, 960000, 'completed', 0
      );

      INSERT INTO sessions (
        id, name_snapshot, started_at, ended_at, status, total_paused_s
      ) VALUES (
        'sess_disc', 'Treino Descartado', 800000, 810000, 'discarded', 0
      );
    `);
  });

  it('finishSessionTx conclui a sessão dentro de runInTransaction, soma pausa ativa e limpa campos de recovery', () => {
    const now = 1070000; // 20s após paused_at (1050000) -> 30 + 20 = 50s total
    const result = finishSessionTx('sess_active', {
      now,
      isPaused: true,
      pausedAt: 1050000,
      totalPausedS: 30,
    });

    expect(txCallLog).toContain('runInTransaction');
    expect(result).toEqual({
      status: 'completed',
      endedAt: now,
      totalPausedS: 50,
    });

    const row = memoryDb
      .prepare('SELECT * FROM sessions WHERE id = ?')
      .get('sess_active') as Record<string, any>;

    expect(row.status).toBe('completed');
    expect(row.ended_at).toBe(now);
    expect(row.total_paused_s).toBe(50);
    expect(row.is_paused).toBe(0);
    expect(row.paused_at).toBeNull();
    expect(row.rest_end_at).toBeNull();
    expect(row.rest_total_s).toBeNull();
    expect(row.rest_label).toBeNull();
    expect(row.rest_triggered_set_id).toBeNull();
    expect(row.active_technique_set_id).toBeNull();
    expect(row.technique_dock_mode).toBeNull();
    expect(row.expanded_exercise_id).toBeNull();
  });

  it('finishSessionTx faz rollback completo quando ocorre erro no UPDATE', () => {
    failOnSqlSubstring = 'UPDATE sessions';

    expect(() =>
      finishSessionTx('sess_active', { now: 1070000 })
    ).toThrow(/Simulated SQL failure/);

    expect(txCallLog).toContain('runInTransaction');

    const row = memoryDb
      .prepare('SELECT status, ended_at, rest_end_at, active_technique_set_id FROM sessions WHERE id = ?')
      .get('sess_active') as Record<string, any>;

    expect(row.status).toBe('in_progress');
    expect(row.ended_at).toBeNull();
    expect(row.rest_end_at).toBe(1140000);
    expect(row.active_technique_set_id).toBe('set_1');
  });

  it('finishSessionTx rejeita sessão já concluída, descartada ou inexistente', () => {
    expect(() => finishSessionTx('sess_done')).toThrow(/in_progress|não está em andamento/i);
    expect(() => finishSessionTx('sess_disc')).toThrow(/in_progress|não está em andamento/i);
    expect(() => finishSessionTx('sess_missing')).toThrow(/não encontrada/i);
  });

  it('discardSessionTx descarta a sessão dentro de runInTransaction e limpa campos de recovery', () => {
    const now = 1080000;
    const result = discardSessionTx('sess_active', { now });

    expect(txCallLog).toContain('runInTransaction');
    expect(result).toEqual({
      status: 'discarded',
      endedAt: now,
    });

    const row = memoryDb
      .prepare('SELECT * FROM sessions WHERE id = ?')
      .get('sess_active') as Record<string, any>;

    expect(row.status).toBe('discarded');
    expect(row.ended_at).toBe(now);
    expect(row.is_paused).toBe(0);
    expect(row.paused_at).toBeNull();
    expect(row.rest_end_at).toBeNull();
    expect(row.rest_total_s).toBeNull();
    expect(row.rest_label).toBeNull();
    expect(row.rest_triggered_set_id).toBeNull();
    expect(row.active_technique_set_id).toBeNull();
    expect(row.technique_dock_mode).toBeNull();
    expect(row.expanded_exercise_id).toBeNull();
  });

  it('discardSessionTx faz rollback completo quando ocorre erro no UPDATE', () => {
    failOnSqlSubstring = 'UPDATE sessions';

    expect(() =>
      discardSessionTx('sess_active', { now: 1080000 })
    ).toThrow(/Simulated SQL failure/);

    expect(txCallLog).toContain('runInTransaction');

    const row = memoryDb
      .prepare('SELECT status, ended_at, rest_end_at, active_technique_set_id FROM sessions WHERE id = ?')
      .get('sess_active') as Record<string, any>;

    expect(row.status).toBe('in_progress');
    expect(row.ended_at).toBeNull();
    expect(row.rest_end_at).toBe(1140000);
    expect(row.active_technique_set_id).toBe('set_1');
  });

  it('discardSessionTx rejeita sessão já concluída, descartada ou inexistente', () => {
    expect(() => discardSessionTx('sess_done')).toThrow(/in_progress|não está em andamento/i);
    expect(() => discardSessionTx('sess_disc')).toThrow(/in_progress|não está em andamento/i);
    expect(() => discardSessionTx('sess_missing')).toThrow(/não encontrada/i);
  });
});
