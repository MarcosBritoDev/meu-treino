import { describe, expect, it } from 'vitest';
import {
  canGeneratePR,
  detectarPR,
  evaluatePR,
  recalculateExercisePRFlags,
} from '../pr';

describe('pr domain', () => {
  describe('canGeneratePR', () => {
    it('aceita normal e failure, exclui warmup, drop e micro-pausas', () => {
      expect(canGeneratePR({ type: 'normal' })).toBe(true);
      expect(canGeneratePR({ type: 'failure' })).toBe(true);
      expect(canGeneratePR({ type: 'warmup' })).toBe(false);
      expect(canGeneratePR({ type: 'drop' })).toBe(false);
      expect(canGeneratePR({ type: 'cluster' })).toBe(false);
      expect(canGeneratePR({ type: 'muscle_round' })).toBe(false);
      expect(canGeneratePR({ type: 'myo_reps' })).toBe(false);
      expect(canGeneratePR({ type: 'rest_pause' })).toBe(false);
      expect(canGeneratePR({ isWarmup: true })).toBe(false);
      expect(canGeneratePR({ isWarmup: false })).toBe(true);
    });
  });

  describe('evaluatePR / detectarPR', () => {
    it('exclui séries de micro-pausa tanto da série nova quanto do histórico', () => {
      const history = [
        { weight: 200, reps: 10, type: 'rest_pause' },
        { weight: 80, reps: 8, type: 'normal' },
      ];
      expect(evaluatePR(history, { weight: 210, reps: 10, type: 'cluster' })).toEqual({
        isPrWeight: false,
        isPrVolume: false,
      });
      expect(detectarPR(history, { weight: 85, reps: 8, type: 'normal' })).toEqual({
        isPrWeight: true,
        isPrVolume: true,
      });
    });

    it('respeita firstSetIsPr quando não há histórico válido', () => {
      expect(
        evaluatePR([], { weight: 100, reps: 5, type: 'normal' }, { firstSetIsPr: true })
      ).toEqual({ isPrWeight: true, isPrVolume: true });
      expect(
        evaluatePR([], { weight: 100, reps: 5, type: 'normal' }, { firstSetIsPr: false })
      ).toEqual({ isPrWeight: false, isPrVolume: false });
    });
  });

  describe('recalculateExercisePRFlags', () => {
    it('define linha de base na primeira série válida e ignora incompletas, warmup, drop e micro-pausas', () => {
      const result = recalculateExercisePRFlags(
        [
          { id: 'w1', weight: 100, reps: 10, type: 'warmup', isWarmup: true, completedAt: 1 },
          { id: 's1', weight: 80, reps: 8, type: 'normal', completedAt: 2 },
          { id: 'pending', weight: 120, reps: 10, type: 'normal', completedAt: null },
          { id: 'drop1', weight: 90, reps: 12, type: 'drop', completedAt: 3 },
          { id: 'rp1', weight: 95, reps: 15, type: 'rest_pause', completedAt: 4 },
          { id: 's2', weight: 80, reps: 10, type: 'normal', completedAt: 5 },
          { id: 's3', weight: 90, reps: 5, type: 'failure', completedAt: 6 },
        ],
        'Halteres'
      );

      expect(result).toEqual([
        { id: 'w1', isPrWeight: false, isPrVolume: false },
        { id: 's1', isPrWeight: false, isPrVolume: false },
        { id: 'pending', isPrWeight: false, isPrVolume: false },
        { id: 'drop1', isPrWeight: false, isPrVolume: false },
        { id: 'rp1', isPrWeight: false, isPrVolume: false },
        { id: 's2', isPrWeight: true, isPrVolume: true },
        { id: 's3', isPrWeight: true, isPrVolume: false },
      ]);
    });
  });
});
