import { create } from 'zustand';
import { getExpoDb, initializeDatabase } from '../db/client';
import {
  DEFAULT_THEME_PREFERENCE,
  isThemePreference,
  type ThemePreference,
} from '../theme/colors';
import {
  clampMaxReps,
  DEFAULT_MAX_1RM_REPS,
  type OneRMFormula,
} from '../domain/progressMath';

export type WorkoutLogMode = 'table' | 'quick';

export interface SettingsState {
  userName: string | null;
  unit: 'kg' | 'lb';
  defaultIncrement: number;
  defaultRestS: number;
  autoRestTimer: boolean;
  restAlert: string;
  workoutLogMode: WorkoutLogMode;
  themeMode: ThemePreference;
  oneRmMaxReps: number;
  oneRmFormula: OneRMFormula;
  showProgressionHints: boolean;
  lastBackupAt: number | null;
  onboarded: boolean;
  isReady: boolean;
  dbError: string | null;
  loadSettings: () => Promise<void>;
  setUserName: (name: string) => Promise<void>;
  setUnit: (unit: 'kg' | 'lb') => Promise<void>;
  setDefaultIncrement: (inc: number) => Promise<void>;
  setDefaultRestS: (sec: number) => Promise<void>;
  setAutoRestTimer: (enabled: boolean) => Promise<void>;
  setRestAlert: (alert: string) => Promise<void>;
  setWorkoutLogMode: (mode: WorkoutLogMode) => Promise<void>;
  setThemeMode: (mode: ThemePreference) => Promise<void>;
  setOneRmMaxReps: (maxReps: number) => Promise<void>;
  setOneRmFormula: (formula: OneRMFormula) => Promise<void>;
  setShowProgressionHints: (enabled: boolean) => Promise<void>;
  setLastBackupAt: (timestamp: number | null) => Promise<void>;
  setOnboarded: (onboarded: boolean) => Promise<void>;
  completeOnboarding: (data: {
    unit: 'kg' | 'lb';
    defaultIncrement: number;
    defaultRestS: number;
  }) => Promise<void>;
  resetOnboarding: () => Promise<void>;
  testRecordCount: number;
  insertTestRecord: () => Promise<void>;
  fetchTestRecordCount: () => Promise<void>;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  userName: null,
  unit: 'kg',
  defaultIncrement: 2.5,
  defaultRestS: 90,
  autoRestTimer: true,
  restAlert: 'vibrate',
  workoutLogMode: 'table',
  themeMode: DEFAULT_THEME_PREFERENCE,
  oneRmMaxReps: DEFAULT_MAX_1RM_REPS,
  oneRmFormula: 'epley',
  showProgressionHints: true,
  lastBackupAt: null,
  onboarded: false,
  isReady: false,
  dbError: null,
  testRecordCount: 0,

  loadSettings: async () => {
    try {
      await initializeDatabase();
      const rawDb = getExpoDb();
      const rows = rawDb.getAllSync<{
        user_name?: string | null;
        unit: string;
        default_increment: number;
        default_rest_s?: number;
        auto_rest_timer: number;
        rest_alert: string;
        workout_log_mode?: string;
        theme_mode?: string;
        one_rm_max_reps?: number | null;
        one_rm_formula?: string | null;
        show_progression_hints?: number | null;
        last_backup_at?: number | null;
        onboarded: number;
      }>('SELECT * FROM settings WHERE id = 1 LIMIT 1');

      if (rows.length > 0) {
        const row = rows[0];
        set({
          userName: row.user_name || null,
          unit: (row.unit as 'kg' | 'lb') || 'kg',
          defaultIncrement: row.default_increment ?? 2.5,
          defaultRestS: row.default_rest_s ?? 90,
          autoRestTimer: Boolean(row.auto_rest_timer),
          restAlert: row.rest_alert || 'vibrate',
          workoutLogMode: row.workout_log_mode === 'quick' ? 'quick' : 'table',
          themeMode: isThemePreference(row.theme_mode) ? row.theme_mode : DEFAULT_THEME_PREFERENCE,
          oneRmMaxReps: clampMaxReps(row.one_rm_max_reps),
          oneRmFormula: row.one_rm_formula === 'brzycki' ? 'brzycki' : 'epley',
          showProgressionHints:
            row.show_progression_hints === undefined || row.show_progression_hints === null
              ? true
              : Boolean(row.show_progression_hints),
          lastBackupAt:
            typeof row.last_backup_at === 'number' && Number.isFinite(row.last_backup_at)
              ? row.last_backup_at
              : null,
          onboarded: Boolean(row.onboarded),
          isReady: true,
          dbError: null,
        });
      } else {
        set({ isReady: true });
      }

      await get().fetchTestRecordCount();
    } catch (err: any) {
      set({ dbError: err?.message || 'Erro ao carregar banco de dados', isReady: true });
    }
  },

  setUserName: async (name: string) => {
    const trimmed = name.trim();
    set({ userName: trimmed || null });
    try {
      const rawDb = getExpoDb();
      rawDb.runSync('UPDATE settings SET user_name = ? WHERE id = 1', [trimmed || null]);
    } catch (err) {
      console.warn('Erro ao atualizar nome do usuário:', err);
    }
  },

  setUnit: async (unit: 'kg' | 'lb') => {
    set({ unit });
    try {
      const rawDb = getExpoDb();
      rawDb.runSync('UPDATE settings SET unit = ? WHERE id = 1', [unit]);
    } catch (err) {
      console.warn('Erro ao atualizar unidade:', err);
    }
  },

  setDefaultIncrement: async (inc: number) => {
    set({ defaultIncrement: inc });
    try {
      const rawDb = getExpoDb();
      rawDb.runSync('UPDATE settings SET default_increment = ? WHERE id = 1', [inc]);
    } catch (err) {
      console.warn('Erro ao atualizar incremento:', err);
    }
  },

  setDefaultRestS: async (sec: number) => {
    set({ defaultRestS: sec });
    try {
      const rawDb = getExpoDb();
      rawDb.runSync('UPDATE settings SET default_rest_s = ? WHERE id = 1', [sec]);
    } catch (err) {
      console.warn('Erro ao atualizar descanso padrão:', err);
    }
  },

  setAutoRestTimer: async (enabled: boolean) => {
    set({ autoRestTimer: enabled });
    try {
      const rawDb = getExpoDb();
      rawDb.runSync('UPDATE settings SET auto_rest_timer = ? WHERE id = 1', [enabled ? 1 : 0]);
    } catch (err) {
      console.warn('Erro ao atualizar auto rest timer:', err);
    }
  },

  setRestAlert: async (alert: string) => {
    set({ restAlert: alert });
    try {
      const rawDb = getExpoDb();
      rawDb.runSync('UPDATE settings SET rest_alert = ? WHERE id = 1', [alert]);
    } catch (err) {
      console.warn('Erro ao atualizar alerta sonoro/vibração:', err);
    }
  },

  setWorkoutLogMode: async (mode: WorkoutLogMode) => {
    set({ workoutLogMode: mode });
    try {
      const rawDb = getExpoDb();
      rawDb.runSync('UPDATE settings SET workout_log_mode = ? WHERE id = 1', [mode]);
    } catch (err) {
      console.warn('Erro ao atualizar modo de registro de treino:', err);
    }
  },

  setThemeMode: async (mode: ThemePreference) => {
    if (!isThemePreference(mode)) return;
    set({ themeMode: mode });
    try {
      const rawDb = getExpoDb();
      rawDb.runSync('UPDATE settings SET theme_mode = ? WHERE id = 1', [mode]);
    } catch (err) {
      console.warn('Erro ao atualizar tema:', err);
    }
  },

  setOneRmMaxReps: async (maxReps: number) => {
    const clamped = clampMaxReps(maxReps);
    set({ oneRmMaxReps: clamped });
    try {
      const rawDb = getExpoDb();
      rawDb.runSync('UPDATE settings SET one_rm_max_reps = ? WHERE id = 1', [clamped]);
    } catch (err) {
      console.warn('Erro ao atualizar limite de repetições de 1RM:', err);
    }
  },

  setOneRmFormula: async (formula: OneRMFormula) => {
    const normalized: OneRMFormula = formula === 'brzycki' ? 'brzycki' : 'epley';
    set({ oneRmFormula: normalized });
    try {
      const rawDb = getExpoDb();
      rawDb.runSync('UPDATE settings SET one_rm_formula = ? WHERE id = 1', [normalized]);
    } catch (err) {
      console.warn('Erro ao atualizar fórmula de 1RM:', err);
    }
  },

  setShowProgressionHints: async (enabled: boolean) => {
    const next = Boolean(enabled);
    set({ showProgressionHints: next });
    try {
      const rawDb = getExpoDb();
      rawDb.runSync('UPDATE settings SET show_progression_hints = ? WHERE id = 1', [
        next ? 1 : 0,
      ]);
    } catch (err) {
      console.warn('Erro ao atualizar sugestão de aumento de carga:', err);
    }
  },

  setLastBackupAt: async (timestamp: number | null) => {
    set({ lastBackupAt: timestamp });
    try {
      const rawDb = getExpoDb();
      rawDb.runSync('UPDATE settings SET last_backup_at = ? WHERE id = 1', [timestamp]);
    } catch (err) {
      console.warn('Erro ao atualizar data do último backup:', err);
    }
  },

  setOnboarded: async (onboarded: boolean) => {
    set({ onboarded });
    try {
      const rawDb = getExpoDb();
      rawDb.runSync('UPDATE settings SET onboarded = ? WHERE id = 1', [onboarded ? 1 : 0]);
    } catch (err) {
      console.warn('Erro ao atualizar onboarded:', err);
    }
  },

  completeOnboarding: async (data: {
    unit: 'kg' | 'lb';
    defaultIncrement: number;
    defaultRestS: number;
  }) => {
    const rawDb = getExpoDb();
    // Executa em transação única atômica
    rawDb.runSync(
      `UPDATE settings 
       SET unit = ?, default_increment = ?, default_rest_s = ?, auto_rest_timer = 1, onboarded = 1 
       WHERE id = 1`,
      [data.unit, data.defaultIncrement, data.defaultRestS]
    );

    set({
      unit: data.unit,
      defaultIncrement: data.defaultIncrement,
      defaultRestS: data.defaultRestS,
      autoRestTimer: true,
      onboarded: true,
    });
  },

  resetOnboarding: async () => {
    try {
      const rawDb = getExpoDb();
      rawDb.runSync('UPDATE settings SET onboarded = 0 WHERE id = 1');
      set({ onboarded: false });
    } catch (err) {
      console.warn('Erro ao resetar onboarding:', err);
    }
  },

  fetchTestRecordCount: async () => {
    try {
      const rawDb = getExpoDb();
      const result = rawDb.getAllSync<{ count: number }>(
        "SELECT COUNT(*) as count FROM sessions WHERE name_snapshot LIKE 'Treino de teste%'"
      );
      const count = result[0]?.count ?? 0;
      set({ testRecordCount: count });
    } catch (err) {
      console.warn('Erro ao buscar contagem de testes:', err);
    }
  },

  insertTestRecord: async () => {
    try {
      const rawDb = getExpoDb();
      const testId = `test_sess_${Date.now()}`;
      const now = Date.now();
      rawDb.runSync(
        `INSERT INTO sessions (id, name_snapshot, started_at, ended_at, status, total_paused_s)
         VALUES (?, ?, ?, ?, 'completed', 0)`,
        [testId, `Treino de teste #${Date.now().toString().slice(-4)}`, now, now + 1800000]
      );
      await get().fetchTestRecordCount();
    } catch (err) {
      console.warn('Erro ao inserir registro de teste:', err);
    }
  },
}));
