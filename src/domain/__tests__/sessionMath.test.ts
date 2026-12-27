import { describe, it, expect } from 'vitest';
import {
  sanitizePlannedSet,
  getSetDisplayLabel,
  computeSetDisplayLabels,
  setLabels,
  type SetType,
} from '../sessionMath';

describe('sessionMath — testes de domínio (Slice 5.2)', () => {
  describe('sanitizePlannedSet', () => {
    it('normaliza payload camelCase para warmup com effortMode inválido', () => {
      const result = sanitizePlannedSet({
        type: 'warmup',
        effortMode: 'rpe',
        effortValue: 8,
        effortValueMax: 9,
        effortRefExerciseId: 'ex-1',
        minReps: 10,
        maxReps: 12,
        dropPercent: 20,
      });

      expect(result.effortMode).toBe('none');
      expect(result.effortValue).toBeNull();
      expect(result.effortValueMax).toBeNull();
      expect(result.effortRefExerciseId).toBeNull();
      expect(result.dropPercent).toBeNull();
      expect(result.minReps).toBe(10);
      expect(result.maxReps).toBe(12);
    });

    it('normaliza payload snake_case para warmup com percent_1rm dentro e fora dos limites', () => {
      const clampedLow = sanitizePlannedSet({
        type: 'warmup',
        effort_mode: 'percent_1rm',
        effort_value: 5,
        effort_value_max: 60,
        effort_ref_exercise_id: 'ex-ref',
        drop_percent: 15,
      });

      expect(clampedLow.effortMode).toBe('percent_1rm');
      expect(clampedLow.effort_mode).toBe('percent_1rm');
      expect(clampedLow.effortValue).toBe(10);
      expect(clampedLow.effort_value).toBe(10);
      expect(clampedLow.effortValueMax).toBeNull();
      expect(clampedLow.effort_value_max).toBeNull();
      expect(clampedLow.effortRefExerciseId).toBeNull();
      expect(clampedLow.effort_ref_exercise_id).toBeNull();
      expect(clampedLow.drop_percent).toBeNull();

      const clampedHigh = sanitizePlannedSet({
        type: 'warmup',
        effort_mode: 'percent_1rm',
        effort_value: 140,
      });
      expect(clampedHigh.effortValue).toBe(100);
      expect(clampedHigh.effort_value).toBe(100);
    });

    it('usa fallback 50% para warmup percent_1rm com valor ausente ou inválido', () => {
      const missingVal = sanitizePlannedSet({
        type: 'warmup',
        effortMode: 'percent_1rm',
        effortValue: null,
      });
      expect(missingVal.effortMode).toBe('percent_1rm');
      expect(missingVal.effortValue).toBe(50);

      const zeroVal = sanitizePlannedSet({
        type: 'warmup',
        effort_mode: 'percent_1rm',
        effort_value: 0,
      });
      expect(zeroVal.effortValue).toBe(50);
      expect(zeroVal.effort_value).toBe(50);
    });

    it('limpa effortMode, valores de esforço e reps quando drop tem effortMode inválido', () => {
      const result = sanitizePlannedSet({
        type: 'drop',
        effort_mode: 'rpe_range',
        effort_value: 8,
        effort_value_max: 9,
        effort_ref_exercise_id: 'ex-1',
        min_reps: 8,
        max_reps: 12,
        drop_percent: 25,
        dropPercent: 25,
      });

      expect(result.effortMode).toBe('none');
      expect(result.effort_mode).toBe('none');
      expect(result.effortValue).toBeNull();
      expect(result.effort_value).toBeNull();
      expect(result.effortValueMax).toBeNull();
      expect(result.effort_value_max).toBeNull();
      expect(result.effortRefExerciseId).toBeNull();
      expect(result.effort_ref_exercise_id).toBeNull();
      expect(result.minReps).toBeNull();
      expect(result.min_reps).toBeNull();
      expect(result.maxReps).toBeNull();
      expect(result.max_reps).toBeNull();
      expect(result.drop_percent).toBe(25);
      expect(result.dropPercent).toBe(25);
    });

    it('limpa campos incompatíveis em drop com drop_percent extremo', () => {
      const low = sanitizePlannedSet({ type: 'drop', drop_percent: 0, dropPercent: 0 });
      expect(low.drop_percent).toBe(1);
      expect(low.dropPercent).toBe(1);

      const high = sanitizePlannedSet({ type: 'drop', drop_percent: 99, dropPercent: 99 });
      expect(high.drop_percent).toBe(90);
      expect(high.dropPercent).toBe(90);
    });

    it('trata cluster sem technique_config limpando esforço e drop_percent sem lançar erro', () => {
      const result = sanitizePlannedSet({
        type: 'cluster',
        effort_mode: 'rir',
        effort_value: 1,
        effort_value_max: 2,
        effort_ref_exercise_id: 'ex-1',
        drop_percent: 20,
        dropPercent: 20,
      });

      expect(result.effortMode).toBe('none');
      expect(result.effort_mode).toBe('none');
      expect(result.effortValue).toBeNull();
      expect(result.effort_value).toBeNull();
      expect(result.effortValueMax).toBeNull();
      expect(result.effort_value_max).toBeNull();
      expect(result.effortRefExerciseId).toBeNull();
      expect(result.effort_ref_exercise_id).toBeNull();
      expect(result.drop_percent).toBeNull();
      expect(result.dropPercent).toBeNull();
    });

    it('trata payload com campos ausentes assumindo type normal', () => {
      const result = sanitizePlannedSet({});
      expect(result.effortValue).toBeNull();
      expect(result.effortValueMax).toBeNull();
      expect(result.effortRefExerciseId).toBeNull();
    });

    it('respeita regras de normal em snake_case para amrap, reps_max, reps, time e percent_1rm_exercise', () => {
      const amrap = sanitizePlannedSet({
        type: 'normal',
        reps_mode: 'amrap',
        min_reps: 8,
        max_reps: 12,
        effort_mode: 'rpe',
        effort_value: 9,
        effort_value_max: 10,
        effort_ref_exercise_id: 'ex-1',
      });
      expect(amrap.minReps).toBeNull();
      expect(amrap.min_reps).toBeNull();
      expect(amrap.maxReps).toBeNull();
      expect(amrap.max_reps).toBeNull();
      expect(amrap.effortValueMax).toBeNull();
      expect(amrap.effort_value_max).toBeNull();
      expect(amrap.effortRefExerciseId).toBeNull();
      expect(amrap.effort_ref_exercise_id).toBeNull();

      const repsMax = sanitizePlannedSet({
        type: 'normal',
        reps_mode: 'reps_max',
        min_reps: 6,
        max_reps: 10,
      });
      expect(repsMax.minReps).toBeNull();
      expect(repsMax.min_reps).toBeNull();
      expect(repsMax.max_reps).toBe(10);

      const singleReps = sanitizePlannedSet({
        type: 'normal',
        reps_mode: 'reps',
        min_reps: 8,
        max_reps: 10,
      });
      expect(singleReps.min_reps).toBe(8);
      expect(singleReps.maxReps).toBeNull();
      expect(singleReps.max_reps).toBeNull();

      const refEx = sanitizePlannedSet({
        type: 'normal',
        effort_mode: 'percent_1rm_exercise',
        effort_value: 70,
        effort_ref_exercise_id: 'ex-squat',
      });
      expect(refEx.effort_ref_exercise_id).toBe('ex-squat');
      expect(refEx.effortValueMax).toBeNull();
    });

    it('não muta o objeto de entrada', () => {
      const input = {
        type: 'drop' as const,
        effortMode: 'rpe' as const,
        effortValue: 9,
        minReps: 10,
      };
      const snapshot = { ...input };
      sanitizePlannedSet(input);
      expect(input).toEqual(snapshot);
    });
  });

  describe('consistência entre getSetDisplayLabel e computeSetDisplayLabels', () => {
    it('produz rótulos idênticos para sequência mista incluindo failure e micro-pausas', () => {
      const sets: Array<{ type?: SetType; isWarmup?: boolean }> = [
        { type: 'warmup' },
        { isWarmup: true },
        { type: 'normal' },
        { type: 'failure' },
        { type: 'drop' },
        { type: 'cluster' },
        { type: 'muscle_round' },
        { type: 'myo_reps' },
        { type: 'rest_pause' },
        { type: 'normal' },
        { type: 'failure' },
      ];

      const expected = ['A', 'A', '1', 'F', 'D', 'CL', 'MR', 'MYO', 'RP', '3', 'F'];
      const batch = computeSetDisplayLabels(sets);
      const individual = sets.map((_, i) => getSetDisplayLabel(sets, i));

      expect(batch).toEqual(expected);
      expect(individual).toEqual(expected);
      expect(setLabels(sets)).toEqual(expected);
    });

    it('retorna vazio para lista vazia ou índice inválido', () => {
      expect(computeSetDisplayLabels([])).toEqual([]);
      expect(getSetDisplayLabel([], 0)).toBe('');
      expect(getSetDisplayLabel([{ type: 'normal' }], -1)).toBe('');
      expect(getSetDisplayLabel([{ type: 'normal' }], 1)).toBe('');
    });
  });
});
