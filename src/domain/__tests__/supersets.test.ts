import { describe, it, expect } from 'vitest';
import { suggestPairType, shouldSkipRestForPair } from '../sessionMath';
import { estimarDuracao, AVG_SET_DURATION_S } from '../duration';

describe('ETAPA 1 — Regras puras de domínio para Bi-set e SuperSet', () => {
  describe('suggestPairType', () => {
    it('deve retornar "biset" quando o grupo muscular principal for igual', () => {
      expect(suggestPairType('Peito', 'Peito')).toBe('biset');
      expect(suggestPairType('Costas', 'Costas')).toBe('biset');
      expect(suggestPairType('Pernas', 'Pernas')).toBe('biset');
    });

    it('deve ignorar diferenças de maiúsculas/minúsculas e espaços em branco', () => {
      expect(suggestPairType('peito', 'Peito')).toBe('biset');
      expect(suggestPairType(' Braços ', 'braços')).toBe('biset');
      expect(suggestPairType('OMBROS', 'ombros')).toBe('biset');
    });

    it('deve retornar "superset" quando os grupos musculares forem diferentes', () => {
      expect(suggestPairType('Peito', 'Costas')).toBe('superset');
      expect(suggestPairType('Bíceps', 'Tríceps')).toBe('superset');
      expect(suggestPairType('Quadríceps', 'Isquiotibiais')).toBe('superset');
      expect(suggestPairType('Peito', 'Pernas')).toBe('superset');
    });

    it('deve retornar "superset" como fallback se um ou ambos forem vazios', () => {
      expect(suggestPairType('', 'Peito')).toBe('superset');
      expect(suggestPairType('Costas', '')).toBe('superset');
      expect(suggestPairType('', '')).toBe('superset');
    });
  });

  describe('shouldSkipRestForPair', () => {
    const pairId = 'pair-uuid-123';

    describe('Séries com quantidades iguais (ex: 3 no A e 3 no B)', () => {
      const exercisesEqualSets = [
        {
          id: 'ex-a',
          name: 'Supino Reto',
          supersetId: pairId,
          supersetType: 'biset' as const,
          targetSets: 3,
        },
        {
          id: 'ex-b',
          name: 'Crucifixo Reto',
          supersetId: pairId,
          supersetType: 'biset' as const,
          targetSets: 3,
        },
      ];

      it('deve retornar { skip: true, nextExerciseName } para o Exercício A em todas as séries correspondentes', () => {
        // Série 0 do Exercício A
        const res0 = shouldSkipRestForPair(exercisesEqualSets, 0, 0);
        expect(res0).toEqual({ skip: true, nextExerciseName: 'Crucifixo Reto' });

        // Série 1 do Exercício A
        const res1 = shouldSkipRestForPair(exercisesEqualSets, 0, 1);
        expect(res1).toEqual({ skip: true, nextExerciseName: 'Crucifixo Reto' });

        // Série 2 do Exercício A
        const res2 = shouldSkipRestForPair(exercisesEqualSets, 0, 2);
        expect(res2).toEqual({ skip: true, nextExerciseName: 'Crucifixo Reto' });
      });

      it('deve retornar { skip: false } para o Exercício B (2º do par) pois o descanso ocorre após ele', () => {
        expect(shouldSkipRestForPair(exercisesEqualSets, 1, 0)).toEqual({ skip: false });
        expect(shouldSkipRestForPair(exercisesEqualSets, 1, 1)).toEqual({ skip: false });
        expect(shouldSkipRestForPair(exercisesEqualSets, 1, 2)).toEqual({ skip: false });
      });
    });

    describe('Séries com quantidades diferentes (ex: 4 no A e 3 no B)', () => {
      const exercisesDiffSets = [
        {
          id: 'ex-a',
          name: 'Puxada Alta',
          supersetId: pairId,
          supersetType: 'superset' as const,
          targetSets: 4,
        },
        {
          id: 'ex-b',
          name: 'Desenvolvimento Militar',
          supersetId: pairId,
          supersetType: 'superset' as const,
          targetSets: 3,
        },
      ];

      it('deve retornar skip: true para o Exercício A nas séries que têm correspondente no B (0, 1, 2)', () => {
        expect(shouldSkipRestForPair(exercisesDiffSets, 0, 0)).toEqual({
          skip: true,
          nextExerciseName: 'Desenvolvimento Militar',
        });
        expect(shouldSkipRestForPair(exercisesDiffSets, 0, 1)).toEqual({
          skip: true,
          nextExerciseName: 'Desenvolvimento Militar',
        });
        expect(shouldSkipRestForPair(exercisesDiffSets, 0, 2)).toEqual({
          skip: true,
          nextExerciseName: 'Desenvolvimento Militar',
        });
      });

      it('deve retornar skip: false para o Exercício A quando já passou da última série do B (série 3)', () => {
        expect(shouldSkipRestForPair(exercisesDiffSets, 0, 3)).toEqual({ skip: false });
      });

      it('deve retornar skip: false para o Exercício B em todas as séries', () => {
        expect(shouldSkipRestForPair(exercisesDiffSets, 1, 0)).toEqual({ skip: false });
        expect(shouldSkipRestForPair(exercisesDiffSets, 1, 1)).toEqual({ skip: false });
        expect(shouldSkipRestForPair(exercisesDiffSets, 1, 2)).toEqual({ skip: false });
      });
    });

    describe('Exercícios com array de séries detalhadas (sets com completedAt)', () => {
      it('deve retornar skip: false se a série correspondente no B já estiver concluída', () => {
        const exercisesWithCompleted = [
          {
            id: 'ex-a',
            name: 'Supino',
            supersetId: pairId,
            sets: [{ completedAt: null }, { completedAt: null }],
          },
          {
            id: 'ex-b',
            name: 'Remada',
            supersetId: pairId,
            sets: [{ completedAt: 123456 }, { completedAt: null }],
          },
        ];

        // Na série 0, B já foi completado -> não pula
        expect(shouldSkipRestForPair(exercisesWithCompleted, 0, 0)).toEqual({ skip: false });

        // Na série 1, B está pendente -> pula descanso e aponta para B
        expect(shouldSkipRestForPair(exercisesWithCompleted, 0, 1)).toEqual({
          skip: true,
          nextExerciseName: 'Remada',
        });
      });
    });

    describe('Casos limites e sem agrupamento', () => {
      it('deve retornar skip: false para exercícios sem supersetId', () => {
        const exercises = [
          { name: 'Agachamento', targetSets: 4 },
          { name: 'Leg Press', targetSets: 4 },
        ];
        expect(shouldSkipRestForPair(exercises, 0, 0)).toEqual({ skip: false });
        expect(shouldSkipRestForPair(exercises, 1, 0)).toEqual({ skip: false });
      });

      it('deve retornar skip: false se supersetId for órfão (apenas 1 exercício)', () => {
        const exercises = [
          { name: 'Agachamento', supersetId: 'alone-id', targetSets: 4 },
          { name: 'Leg Press', targetSets: 4 },
        ];
        expect(shouldSkipRestForPair(exercises, 0, 0)).toEqual({ skip: false });
      });

      it('deve retornar skip: false se os índices forem inválidos ou fora dos limites', () => {
        const exercises = [{ name: 'A', supersetId: 'p1', targetSets: 3 }];
        expect(shouldSkipRestForPair(exercises, -1, 0)).toEqual({ skip: false });
        expect(shouldSkipRestForPair(exercises, 5, 0)).toEqual({ skip: false });
        expect(shouldSkipRestForPair([], 0, 0)).toEqual({ skip: false });
      });
    });
  });

  describe('estimarDuracao com Bi-set / SuperSet', () => {
    it('deve calcular normalmente quando não houver agrupamentos', () => {
      // 2 exercícios normais: 3 séries cada, descanso 90s
      // Total de séries: 6. Tempo de execução ativa: 6 * 45 = 270s
      // Descansos: 6 * 90 = 540s. Menos último descanso: 540 - 90 = 450s
      // Duração total: 270 + 450 = 720s
      const duration = estimarDuracao({
        exercises: [
          { targetSets: 3, restS: 90 },
          { targetSets: 3, restS: 90 },
        ],
      });
      expect(duration).toBe(720);
    });

    it('deve descontar os descansos do Exercício A nas séries pareadas com Exercício B', () => {
      // Exercício A: 3 séries, descanso 90s
      // Exercício B: 3 séries, descanso 60s
      // Ambos em supersetId: 'pair-1'
      // Execução:
      // A1 (45s) -> B1 (45s) -> descanso 60s
      // A2 (45s) -> B2 (45s) -> descanso 60s
      // A3 (45s) -> B3 (45s) -> fim do treino (sem descanso)
      // Trabalho ativo: 6 * 45 = 270s
      // Descansos reais: 60 + 60 = 120s
      // Total: 270 + 120 = 390s
      const duration = estimarDuracao({
        exercises: [
          { targetSets: 3, restS: 90, supersetId: 'pair-1' },
          { targetSets: 3, restS: 60, supersetId: 'pair-1' },
        ],
      });
      expect(duration).toBe(390);
    });

    it('deve manter o descanso das séries excedentes do Exercício A quando A tiver mais séries que B (ex: 4 no A e 3 no B)', () => {
      // Exercício A: 4 séries, descanso 90s
      // Exercício B: 3 séries, descanso 60s
      // Trabalho ativo: 7 * 45s = 315s
      // Execução:
      // A1 -> B1 -> descanso 60s
      // A2 -> B2 -> descanso 60s
      // A3 -> B3 -> descanso 60s
      // A4 -> fim do treino (sem descanso de A4)
      // Descansos reais: 60 + 60 + 60 = 180s
      // Total estimado: 315 + 180 = 495s
      const duration = estimarDuracao({
        exercises: [
          { targetSets: 4, restS: 90, supersetId: 'pair-1' },
          { targetSets: 3, restS: 60, supersetId: 'pair-1' },
        ],
      });
      expect(duration).toBe(495);
    });

    it('deve lidar corretamente com treino contendo Bi-set seguido de exercício avulso', () => {
      // Bi-set:
      // A: 3 séries, rest 90s (pair-1)
      // B: 3 séries, rest 60s (pair-1)
      // Avulso:
      // C: 3 séries, rest 90s
      // Trabalho ativo: 9 * 45 = 405s
      // Descansos:
      // A1 -> B1 -> rest 60
      // A2 -> B2 -> rest 60
      // A3 -> B3 -> rest 60 (para transição ao exercício C)
      // C1 -> rest 90
      // C2 -> rest 90
      // C3 -> fim (sem descanso)
      // Total descanso: 60 + 60 + 60 + 90 + 90 = 360s
      // Duração total: 405 + 360 = 765s
      const duration = estimarDuracao({
        exercises: [
          { targetSets: 3, restS: 90, supersetId: 'pair-1' },
          { targetSets: 3, restS: 60, supersetId: 'pair-1' },
          { targetSets: 3, restS: 90 },
        ],
      });
      expect(duration).toBe(765);
    });
  });
});
