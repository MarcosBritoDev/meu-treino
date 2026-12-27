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

const mockWriteAsStringAsync = vi.fn<(...args: any[]) => Promise<void>>(async () => undefined);
const mockIsAvailableAsync = vi.fn(async () => true);
const mockShareAsync = vi.fn<(...args: any[]) => Promise<void>>(async () => undefined);
const mockSetLastBackupAt = vi.fn(async () => undefined);
const mockLoadSettings = vi.fn(async () => undefined);

vi.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  EncodingType: { UTF8: 'utf8' },
  writeAsStringAsync: (...args: any[]) => mockWriteAsStringAsync(...args),
}));

vi.mock('expo-sharing', () => ({
  isAvailableAsync: () => mockIsAvailableAsync(),
  shareAsync: (...args: any[]) => mockShareAsync(...args),
}));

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

vi.mock('../../store/useSettingsStore', () => ({
  useSettingsStore: {
    getState: () => ({
      setLastBackupAt: mockSetLastBackupAt,
      loadSettings: mockLoadSettings,
    }),
  },
}));

import {
  BACKUP_APP_ID,
  BACKUP_FORMAT_VERSION,
  buildBackupPayload,
  exportBackupFile,
  parseAndValidateBackup,
  restoreBackupPayload,
  shouldRemindBackup,
} from '../backup';

function setupMemoryDb() {
  memoryDb = new DatabaseSync(':memory:');
  memoryDb.exec('PRAGMA foreign_keys = ON;');
  for (const m of migrations) {
    for (const stmt of m.sql) {
      memoryDb.exec(stmt);
    }
  }
  memoryDb.exec(`
    INSERT INTO settings (id, user_name, unit, default_increment, default_rest_s, auto_rest_timer, rest_alert, onboarded)
    VALUES (1, 'Atleta', 'kg', 2.5, 90, 1, 'vibrate', 1);
  `);
}

function seedSampleData() {
  memoryDb.exec(`
    INSERT INTO exercises (id, name, muscle_group, equipment, kind, is_custom)
    VALUES ('ex_1', 'Supino reto', 'Peito', 'Barra', 'composto', 1);

    INSERT INTO groups (id, name, position)
    VALUES ('grp_1', 'Push/Pull', 0);

    INSERT INTO workouts (id, group_id, name, position)
    VALUES ('wk_1', 'grp_1', 'Treino A', 0);

    INSERT INTO workout_exercises (id, workout_id, exercise_id, position, target_sets, rep_min, rep_max, rest_s)
    VALUES ('we_1', 'wk_1', 'ex_1', 0, 3, 8, 12, 90);

    INSERT INTO workout_exercise_sets (id, workout_exercise_id, position, type, reps_mode, min_reps, max_reps, effort_mode)
    VALUES ('wes_1', 'we_1', 0, 'normal', 'reps_range', 8, 12, 'none');

    INSERT INTO sessions (id, workout_id, name_snapshot, started_at, ended_at, status, total_paused_s, note)
    VALUES
      ('sess_1', 'wk_1', 'Treino A', 1700000000000, 1700003600000, 'completed', 0, 'Ótimo treino'),
      ('sess_2', 'wk_1', 'Treino A', 1700086400000, 1700090000000, 'discarded', 0, NULL);

    INSERT INTO session_exercises (id, session_id, exercise_id, position)
    VALUES ('se_1', 'sess_1', 'ex_1', 0);

    INSERT INTO sets (id, session_exercise_id, "index", weight, reps, completed_at)
    VALUES ('set_1', 'se_1', 0, 80, 10, 1700001000000);
  `);
}

describe('Backup e Restauração — Volt Precision', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupMemoryDb();
  });

  describe('shouldRemindBackup', () => {
    const now = 1_800_000_000_000;
    const dayMs = 24 * 60 * 60 * 1000;

    it('retorna false se houver menos de 3 sessões concluídas', () => {
      expect(shouldRemindBackup(null, 0, now)).toBe(false);
      expect(shouldRemindBackup(null, 2, now)).toBe(false);
    });

    it('retorna true se houver >= 3 sessões e nunca fez backup', () => {
      expect(shouldRemindBackup(null, 3, now)).toBe(true);
    });

    it('retorna false se último backup foi há menos de 15 dias', () => {
      expect(shouldRemindBackup(now - 14 * dayMs, 5, now)).toBe(false);
    });

    it('retorna true se último backup foi há 15 dias ou mais', () => {
      expect(shouldRemindBackup(now - 15 * dayMs, 3, now)).toBe(true);
      expect(shouldRemindBackup(now - 30 * dayMs, 10, now)).toBe(true);
    });
  });

  describe('parseAndValidateBackup', () => {
    it('rejeita JSON inválido e string vazia', () => {
      expect(parseAndValidateBackup('')).toEqual({
        ok: false,
        error: 'O arquivo selecionado está vazio.',
      });
      expect(parseAndValidateBackup('{invalido')).toEqual({
        ok: false,
        error: 'O arquivo não contém um JSON válido.',
      });
    });

    it('rejeita arquivo de outro aplicativo', () => {
      const res = parseAndValidateBackup(
        JSON.stringify({ app: 'outro-app', formatVersion: 1, data: {} })
      );
      expect(res.ok).toBe(false);
    });

    it('rejeita versão futura com mensagem amigável', () => {
      const res = parseAndValidateBackup(
        JSON.stringify({ app: BACKUP_APP_ID, formatVersion: 99, data: {} })
      );
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toContain('versão mais nova');
      }
    });

    it('rejeita quando alguma tabela obrigatória está ausente', () => {
      const payload = buildBackupPayload(123456);
      const incomplete: any = { ...payload, data: { ...payload.data } };
      delete incomplete.data.sets;

      const res = parseAndValidateBackup(JSON.stringify(incomplete));
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toContain('sets');
      }
    });

    it('valida payload completo e conta apenas sessões completed no resumo', () => {
      seedSampleData();
      const payload = buildBackupPayload(1700100000000);
      const res = parseAndValidateBackup(JSON.stringify(payload));

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.summary).toEqual({
          sessionsCount: 1,
          workoutsCount: 1,
          exercisesCount: 1,
          cardioLogsCount: 0,
        });
      }
    });

    it('rejeita registros órfãos de integridade referencial cruzada', () => {
      seedSampleData();
      const base = buildBackupPayload(1700100000000);

      const cases: Array<{ name: string; mutate: (p: any) => void; expected: string }> = [
        {
          name: 'workouts.group_id inexistente',
          mutate: (p) => {
            p.data.workouts[0].group_id = 'grp_missing';
          },
          expected: 'workouts',
        },
        {
          name: 'workout_exercises.workout_id inexistente',
          mutate: (p) => {
            p.data.workout_exercises[0].workout_id = 'wk_missing';
          },
          expected: 'workout_exercises',
        },
        {
          name: 'workout_exercises.exercise_id inexistente',
          mutate: (p) => {
            p.data.workout_exercises[0].exercise_id = 'ex_missing';
          },
          expected: 'workout_exercises',
        },
        {
          name: 'workout_exercise_sets.workout_exercise_id inexistente',
          mutate: (p) => {
            p.data.workout_exercise_sets[0].workout_exercise_id = 'we_missing';
          },
          expected: 'workout_exercise_sets',
        },
        {
          name: 'sessions.workout_id inexistente',
          mutate: (p) => {
            p.data.sessions[0].workout_id = 'wk_missing';
          },
          expected: 'sessions',
        },
        {
          name: 'session_exercises.session_id inexistente',
          mutate: (p) => {
            p.data.session_exercises[0].session_id = 'sess_missing';
          },
          expected: 'session_exercises',
        },
        {
          name: 'session_exercises.exercise_id inexistente',
          mutate: (p) => {
            p.data.session_exercises[0].exercise_id = 'ex_missing';
          },
          expected: 'session_exercises',
        },
        {
          name: 'sets.session_exercise_id inexistente',
          mutate: (p) => {
            p.data.sets[0].session_exercise_id = 'se_missing';
          },
          expected: 'sets',
        },
        {
          name: 'cardio_logs.workout_session_id inexistente',
          mutate: (p) => {
            p.data.cardio_logs = [
              {
                id: 'cardio_1',
                workout_session_id: 'sess_missing',
                type: 'treadmill',
                duration_seconds: 600,
                steps_or_reps: 1000,
                source: 'manual',
                created_at: 1700002000000,
              },
            ];
          },
          expected: 'cardio_logs',
        },
      ];

      for (const tc of cases) {
        const clone = structuredClone(base);
        tc.mutate(clone);
        const res = parseAndValidateBackup(JSON.stringify(clone));
        expect(res.ok, `esperava falha para ${tc.name}`).toBe(false);
        if (!res.ok) {
          expect(res.error, `erro inesperado para ${tc.name}`).toContain(tc.expected);
        }
      }
    });

    it('rejeita NaN, Infinity e valores negativos em campos numéricos obrigatórios', () => {
      seedSampleData();
      const base = buildBackupPayload(1700100000000);
      base.data.cardio_logs = [
        {
          id: 'cardio_1',
          workout_session_id: 'sess_1',
          type: 'bike',
          duration_seconds: 300,
          steps_or_reps: 500,
          source: 'manual',
          created_at: 1700002000000,
        },
      ];

      const invalidTargets: Array<{
        label: string;
        apply: (p: any, badValue: unknown) => void;
      }> = [
        { label: 'sessions.started_at', apply: (p, v) => { p.data.sessions[0].started_at = v; } },
        { label: 'sets.weight', apply: (p, v) => { p.data.sets[0].weight = v; } },
        { label: 'sets.reps', apply: (p, v) => { p.data.sets[0].reps = v; } },
        { label: 'cardio_logs.duration_seconds', apply: (p, v) => { p.data.cardio_logs[0].duration_seconds = v; } },
        { label: 'cardio_logs.steps_or_reps', apply: (p, v) => { p.data.cardio_logs[0].steps_or_reps = v; } },
        { label: 'cardio_logs.created_at', apply: (p, v) => { p.data.cardio_logs[0].created_at = v; } },
      ];

      for (const target of invalidTargets) {
        // Valor negativo via JSON real
        const negClone = structuredClone(base);
        target.apply(negClone, -1);
        const negRes = parseAndValidateBackup(JSON.stringify(negClone));
        expect(negRes.ok, `${target.label} deveria rejeitar -1`).toBe(false);

        // NaN e Infinity via retorno direto do parser
        for (const badValue of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
          const spy = vi.spyOn(JSON, 'parse').mockImplementationOnce(() => {
            const clone = structuredClone(base);
            target.apply(clone, badValue);
            return clone;
          });
          const res = parseAndValidateBackup('{"mock":true}');
          spy.mockRestore();
          expect(res.ok, `${target.label} deveria rejeitar ${String(badValue)}`).toBe(false);
        }
      }
    });
  });

  describe('exportBackupFile e restoreBackupPayload (round-trip)', () => {
    it('exporta JSON, compartilha, atualiza last_backup_at e restaura após limpar banco', async () => {
      seedSampleData();

      const exported = await exportBackupFile();
      expect(exported.payload.app).toBe(BACKUP_APP_ID);
      expect(exported.payload.formatVersion).toBe(BACKUP_FORMAT_VERSION);
      expect(mockWriteAsStringAsync).toHaveBeenCalledTimes(1);
      expect(mockShareAsync).toHaveBeenCalledTimes(1);
      expect(mockSetLastBackupAt).toHaveBeenCalledWith(exported.exportedAt);

      const settingsAfterExport = mockDbAdapter.getAllSync<{ last_backup_at: number | null }>(
        'SELECT last_backup_at FROM settings WHERE id = 1'
      );
      expect(settingsAfterExport[0]?.last_backup_at).toBe(exported.exportedAt);

      // Simula estado limpo/diferente no banco e onboarded = 0 no payload
      const rawJson = String(mockWriteAsStringAsync.mock.calls[0]?.[1] ?? '');
      const parsed = parseAndValidateBackup(rawJson);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;

      parsed.payload.data.settings[0].onboarded = 0;

      memoryDb.exec(`
        DELETE FROM sets;
        DELETE FROM session_exercises;
        DELETE FROM sessions;
        DELETE FROM workout_exercise_sets;
        DELETE FROM workout_exercises;
        DELETE FROM workouts;
        DELETE FROM groups;
        DELETE FROM exercises;
      `);

      await restoreBackupPayload(parsed.payload);

      expect(mockLoadSettings).toHaveBeenCalledTimes(1);

      const restoredExercises = mockDbAdapter.getAllSync('SELECT * FROM exercises');
      const restoredWorkouts = mockDbAdapter.getAllSync('SELECT * FROM workouts');
      const restoredSessions = mockDbAdapter.getAllSync('SELECT * FROM sessions');
      const restoredSets = mockDbAdapter.getAllSync('SELECT * FROM sets');
      const restoredSettings = mockDbAdapter.getAllSync<{ onboarded: number; user_name: string }>(
        'SELECT onboarded, user_name FROM settings WHERE id = 1'
      );

      expect(restoredExercises).toHaveLength(1);
      expect(restoredWorkouts).toHaveLength(1);
      expect(restoredSessions).toHaveLength(2);
      expect(restoredSets).toHaveLength(1);
      expect(restoredSettings[0]?.onboarded).toBe(1);
      expect(restoredSettings[0]?.user_name).toBe('Atleta');
    });

    it('bloqueia restauração se houver sessão in_progress sem apagar os dados atuais', async () => {
      seedSampleData();
      const payload = buildBackupPayload(1700100000000);

      memoryDb.exec(`
        INSERT INTO sessions (id, workout_id, name_snapshot, started_at, status)
        VALUES ('sess_active', 'wk_1', 'Treino Ativo', 1700200000000, 'in_progress');
      `);

      await expect(restoreBackupPayload(payload)).rejects.toThrow('treino em andamento');

      const activeCheck = mockDbAdapter.getAllSync(
        "SELECT id FROM sessions WHERE id = 'sess_active'"
      );
      expect(activeCheck).toHaveLength(1);
    });
  });
});
