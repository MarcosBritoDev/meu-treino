import { describe, expect, it } from 'vitest';
import {
  computeE1rmTrends30d,
  computeStagnantExercises,
  computeWeeklyMuscleSets,
  type AnalyticsSessionInput,
} from '../aiExportAnalytics';

const MS_DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 14, 12, 0, 0).getTime();

function makeSession(
  id: string,
  daysAgo: number,
  exercises: AnalyticsSessionInput['exercises']
): AnalyticsSessionInput {
  return {
    id,
    timestamp: NOW - daysAgo * MS_DAY,
    exercises,
  };
}

describe('aiExportAnalytics', () => {
  describe('computeE1rmTrends30d', () => {
    it('calcula tendência de e1RM dos últimos 30 dias ignorando sessões mais antigas e aquecimento', () => {
      const sessions: AnalyticsSessionInput[] = [
        // Fora da janela de 30 dias (deve ser ignorada)
        makeSession('s-old', 35, [
          {
            exerciseId: 'ex-supino',
            name: 'Supino Reto',
            muscleGroup: 'Peito',
            equipment: 'Barra',
            sets: [{ weightKg: 60, reps: 10, isWarmup: false, type: 'normal' }],
          },
        ]),
        makeSession('s-1', 25, [
          {
            exerciseId: 'ex-supino',
            name: 'Supino Reto',
            muscleGroup: 'Peito',
            equipment: 'Barra',
            sets: [
              { weightKg: 100, reps: 1, isWarmup: true, type: 'warmup' },
              { weightKg: 80, reps: 8, isWarmup: false, type: 'normal' }, // e1RM 101.3
            ],
          },
        ]),
        makeSession('s-2', 5, [
          {
            exerciseId: 'ex-supino',
            name: 'Supino Reto',
            muscleGroup: 'Peito',
            equipment: 'Barra',
            sets: [{ weightKg: 90, reps: 6, isWarmup: false, type: 'normal' }], // e1RM 108
          },
        ]),
      ];

      const trends = computeE1rmTrends30d(sessions, { referenceTs: NOW });
      expect(trends).toHaveLength(1);
      expect(trends[0]).toMatchObject({
        exerciseId: 'ex-supino',
        sessionCount: 2,
        startE1rmKg: 101.3,
        endE1rmKg: 108,
        deltaKg: 6.7,
        deltaPercent: 6.6,
        direction: 'up',
      });
    });

    it('marca direção single quando há apenas 1 sessão nos últimos 30 dias', () => {
      const sessions: AnalyticsSessionInput[] = [
        makeSession('s-1', 4, [
          {
            exerciseId: 'ex-agacho',
            name: 'Agachamento',
            muscleGroup: 'Quadríceps',
            equipment: 'Barra',
            sets: [{ weightKg: 100, reps: 5, isWarmup: false, type: 'normal' }],
          },
        ]),
      ];

      const trends = computeE1rmTrends30d(sessions, { referenceTs: NOW });
      expect(trends).toHaveLength(1);
      expect(trends[0].direction).toBe('single');
      expect(trends[0].deltaKg).toBeNull();
    });
  });

  describe('computeWeeklyMuscleSets', () => {
    it('conta apenas séries válidas nos últimos 7 dias com multiplicador de halteres', () => {
      const sessions: AnalyticsSessionInput[] = [
        // 10 dias atrás -> fora da semana
        makeSession('s-old', 10, [
          {
            exerciseId: 'ex-1',
            name: 'Supino Reto',
            muscleGroup: 'Peito',
            equipment: 'Barra',
            sets: [{ weightKg: 80, reps: 8, isWarmup: false, type: 'normal' }],
          },
        ]),
        // 3 dias atrás -> dentro da semana
        makeSession('s-1', 3, [
          {
            exerciseId: 'ex-1',
            name: 'Supino Reto',
            muscleGroup: 'Peito',
            equipment: 'Barra',
            sets: [
              { weightKg: 40, reps: 10, isWarmup: true, type: 'warmup' },
              { weightKg: 80, reps: 8, isWarmup: false, type: 'normal' },
              { weightKg: 80, reps: 8, isWarmup: false, type: 'normal' },
            ],
          },
        ]),
        // 1 dia atrás -> dentro da semana, com halteres
        makeSession('s-2', 1, [
          {
            exerciseId: 'ex-2',
            name: 'Crucifixo com Halteres',
            muscleGroup: 'Peito',
            equipment: 'Halteres',
            sets: [{ weightKg: 16, reps: 10, isWarmup: false, type: 'normal' }],
          },
        ]),
      ];

      const weekly = computeWeeklyMuscleSets(sessions, NOW);
      expect(weekly).toEqual([
        {
          muscleGroup: 'Peito',
          validSets: 3,
          sessionCount: 2,
          volumeKg: 80 * 8 * 2 + 16 * 2 * 10,
        },
      ]);
    });
  });

  describe('computeStagnantExercises', () => {
    it('detecta exercícios com 3+ sessões seguidas sem progressão de carga ou repetições', () => {
      const sessions: AnalyticsSessionInput[] = [
        makeSession('s-1', 21, [
          {
            exerciseId: 'ex-remada',
            name: 'Remada Curvada',
            muscleGroup: 'Costas',
            equipment: 'Barra',
            sets: [{ weightKg: 70, reps: 8, isWarmup: false, type: 'normal' }],
          },
        ]),
        makeSession('s-2', 14, [
          {
            exerciseId: 'ex-remada',
            name: 'Remada Curvada',
            muscleGroup: 'Costas',
            equipment: 'Barra',
            sets: [{ weightKg: 75, reps: 8, isWarmup: false, type: 'normal' }],
          },
        ]),
        makeSession('s-3', 7, [
          {
            exerciseId: 'ex-remada',
            name: 'Remada Curvada',
            muscleGroup: 'Costas',
            equipment: 'Barra',
            sets: [{ weightKg: 75, reps: 8, isWarmup: false, type: 'normal' }],
          },
        ]),
        makeSession('s-4', 2, [
          {
            exerciseId: 'ex-remada',
            name: 'Remada Curvada',
            muscleGroup: 'Costas',
            equipment: 'Barra',
            sets: [{ weightKg: 75, reps: 8, isWarmup: false, type: 'normal' }],
          },
        ]),
      ];

      const stagnant = computeStagnantExercises(sessions, { minStagnantSessions: 3 });
      expect(stagnant).toHaveLength(1);
      expect(stagnant[0]).toMatchObject({
        exerciseId: 'ex-remada',
        consecutiveSessions: 3,
        lastBestSet: { weightKg: 75, reps: 8 },
      });
    });

    it('não marca como estagnado quando houve progressão recente de repetições ou carga', () => {
      const sessions: AnalyticsSessionInput[] = [
        makeSession('s-1', 14, [
          {
            exerciseId: 'ex-rosca',
            name: 'Rosca Direta',
            muscleGroup: 'Bíceps',
            equipment: 'Barra',
            sets: [{ weightKg: 30, reps: 8, isWarmup: false, type: 'normal' }],
          },
        ]),
        makeSession('s-2', 7, [
          {
            exerciseId: 'ex-rosca',
            name: 'Rosca Direta',
            muscleGroup: 'Bíceps',
            equipment: 'Barra',
            sets: [{ weightKg: 30, reps: 8, isWarmup: false, type: 'normal' }],
          },
        ]),
        makeSession('s-3', 2, [
          {
            exerciseId: 'ex-rosca',
            name: 'Rosca Direta',
            muscleGroup: 'Bíceps',
            equipment: 'Barra',
            sets: [{ weightKg: 30, reps: 9, isWarmup: false, type: 'normal' }],
          },
        ]),
      ];

      const stagnant = computeStagnantExercises(sessions, { minStagnantSessions: 3 });
      expect(stagnant).toHaveLength(0);
    });

    it('ignora micro-pausas e não considera queda de carga como progressão', () => {
      const sessions: AnalyticsSessionInput[] = [
        makeSession('s-1', 21, [
          {
            exerciseId: 'ex-sup',
            name: 'Supino Reto',
            muscleGroup: 'Peito',
            equipment: 'Barra',
            sets: [{ weightKg: 80, reps: 8, isWarmup: false, type: 'normal' }],
          },
        ]),
        makeSession('s-2', 14, [
          {
            exerciseId: 'ex-sup',
            name: 'Supino Reto',
            muscleGroup: 'Peito',
            equipment: 'Barra',
            sets: [
              { weightKg: 80, reps: 8, isWarmup: false, type: 'normal' },
              { weightKg: 80, reps: 20, isWarmup: false, type: 'rest_pause' },
            ],
          },
        ]),
        makeSession('s-3', 7, [
          {
            exerciseId: 'ex-sup',
            name: 'Supino Reto',
            muscleGroup: 'Peito',
            equipment: 'Barra',
            sets: [{ weightKg: 70, reps: 10, isWarmup: false, type: 'normal' }],
          },
        ]),
      ];

      const stagnant = computeStagnantExercises(sessions, { minStagnantSessions: 3 });
      expect(stagnant).toHaveLength(1);
      expect(stagnant[0].consecutiveSessions).toBe(3);
    });
  });

  describe('fórmula Brzycki e direções down/flat', () => {
    it('detecta direção down usando Brzycki', () => {
      const sessions: AnalyticsSessionInput[] = [
        makeSession('s-1', 14, [
          {
            exerciseId: 'ex-1',
            name: 'Agachamento',
            muscleGroup: 'Quadríceps',
            equipment: 'Barra',
            sets: [{ weightKg: 100, reps: 5, isWarmup: false, type: 'normal' }],
          },
        ]),
        makeSession('s-2', 3, [
          {
            exerciseId: 'ex-1',
            name: 'Agachamento',
            muscleGroup: 'Quadríceps',
            equipment: 'Barra',
            sets: [{ weightKg: 90, reps: 5, isWarmup: false, type: 'normal' }],
          },
        ]),
      ];

      const trends = computeE1rmTrends30d(sessions, {
        referenceTs: NOW,
        oneRmFormula: 'brzycki',
      });
      expect(trends[0].direction).toBe('down');
      expect(trends[0].deltaKg).toBeLessThan(0);
    });
  });
});
