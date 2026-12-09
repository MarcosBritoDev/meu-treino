import { describe, it, expect, vi } from 'vitest';

vi.mock('../../db/client', () => ({
  getExpoDb: () => ({}),
  getDb: () => ({}),
}));
import {
  calcEpley1RM,
  calcBrzycki1RM,
  calcEstimated1RM,
  clampMaxReps,
  isExcludedFrom1RM,
  isSetEligibleForE1RM,
  calcVolumeDeltaPercent,
  calcMuscleSetsDistribution,
  calcWeeklyStreak,
  calcWeeklyAverageSets,
  formatMuscleSeriesCount,
  MIN_PREVIOUS_SESSIONS_FOR_DELTA,
  shouldShowVolumeDelta,
} from '../progressMath';
import { getProgressFixture } from '../../dev/progressFixtures';

describe('Serviços de Domínio — Métricas de Progresso (progressMath)', () => {
  describe('calcEpley1RM', () => {
    it('deve retornar 0 quando carga ou repetições forem menores ou iguais a zero', () => {
      expect(calcEpley1RM(0, 10)).toBe(0);
      expect(calcEpley1RM(-50, 10)).toBe(0);
      expect(calcEpley1RM(80, 0)).toBe(0);
      expect(calcEpley1RM(80, -2)).toBe(0);
    });

    it('deve retornar 0 para valores nulos, indefinidos ou NaN', () => {
      expect(calcEpley1RM(null, 10)).toBe(0);
      expect(calcEpley1RM(80, null)).toBe(0);
      expect(calcEpley1RM(undefined, undefined)).toBe(0);
      expect(calcEpley1RM(NaN, 5)).toBe(0);
      expect(calcEpley1RM(80, NaN)).toBe(0);
    });

    it('deve retornar a própria carga quando repetições forem exatamente 1', () => {
      expect(calcEpley1RM(100, 1)).toBe(100);
      expect(calcEpley1RM(82.5, 1)).toBe(82.5);
    });

    it('deve calcular Epley: carga * (1 + reps / 30) arredondado a 1 casa decimal para reps > 1', () => {
      // 85 * (1 + 8 / 30) = 85 * (1 + 0.26666...) = 107.6666... -> 107.7
      expect(calcEpley1RM(85, 8)).toBe(107.7);

      // 100 * (1 + 10 / 30) = 100 * (1 + 0.33333...) = 133.3333... -> 133.3
      expect(calcEpley1RM(100, 10)).toBe(133.3);

      // 60 * (1 + 12 / 30) = 60 * 1.4 = 84.0 -> 84
      expect(calcEpley1RM(60, 12)).toBe(84);

      // 70 * (1 + 5 / 30) = 70 * 1.16666... = 81.6666... -> 81.7
      expect(calcEpley1RM(70, 5)).toBe(81.7);
    });

    describe('calcBrzycki1RM', () => {
      it('deve retornar 0 para entradas inválidas, nulas, negativas ou tipos excluídos', () => {
        expect(calcBrzycki1RM(0, 10)).toBe(0);
        expect(calcBrzycki1RM(80, 0)).toBe(0);
        expect(calcBrzycki1RM(null, 8)).toBe(0);
        expect(calcBrzycki1RM(80, NaN)).toBe(0);
        expect(calcBrzycki1RM(80, 8, 'warmup')).toBe(0);
        expect(calcBrzycki1RM(80, 8, 'drop')).toBe(0);
      });

      it('deve retornar a própria carga quando reps === 1', () => {
        expect(calcBrzycki1RM(100, 1)).toBe(100);
        expect(calcBrzycki1RM(82.5, 1)).toBe(82.5);
      });

      it('deve calcular Brzycki: carga * (36 / (37 - reps)) com 1 casa decimal', () => {
        // 100 * (36 / (37 - 10)) = 100 * (36 / 27) = 133.333... -> 133.3
        expect(calcBrzycki1RM(100, 10)).toBe(133.3);
        // 85 * (36 / (37 - 8)) = 85 * (36 / 29) = 105.517... -> 105.5
        expect(calcBrzycki1RM(85, 8)).toBe(105.5);
        // 80 * (36 / (37 - 5)) = 80 * (36 / 32) = 90
        expect(calcBrzycki1RM(80, 5)).toBe(90);
      });

      it('deve respeitar o teto padrão (12 reps) e teto configurável via maxReps', () => {
        // Com padrão (12): 12 aceito, 13 rejeitado
        expect(calcEpley1RM(60, 12)).toBe(84);
        expect(calcEpley1RM(60, 13)).toBe(0);
        expect(calcBrzycki1RM(60, 12)).toBe(86.4);
        expect(calcBrzycki1RM(60, 13)).toBe(0);

        // Com maxReps = 15: 15 aceito, 16 rejeitado (inclusive failure)
        expect(calcEpley1RM(60, 15, 'failure', 15)).toBe(90);
        expect(calcEpley1RM(60, 16, 'failure', 15)).toBe(0);
        expect(calcBrzycki1RM(60, 15, 'failure', 15)).toBe(98.2);
        expect(calcBrzycki1RM(60, 16, 'failure', 15)).toBe(0);
      });
    });

    describe('clampMaxReps', () => {
      it('deve aplicar limites 8..30 e padrão 12 para inválidos', () => {
        expect(clampMaxReps(undefined)).toBe(12);
        expect(clampMaxReps(null)).toBe(12);
        expect(clampMaxReps(NaN)).toBe(12);
        expect(clampMaxReps(3)).toBe(8);
        expect(clampMaxReps(100)).toBe(30);
        expect(clampMaxReps(12.7)).toBe(12);
      });
    });

    describe('isExcludedFrom1RM', () => {
      it('deve excluir warmup, drop e técnicas de micro-pausa', () => {
        expect(isExcludedFrom1RM('warmup')).toBe(true);
        expect(isExcludedFrom1RM(' DROP ')).toBe(true);
        expect(isExcludedFrom1RM('cluster')).toBe(true);
        expect(isExcludedFrom1RM('rest_pause')).toBe(true);
        expect(isExcludedFrom1RM('normal')).toBe(false);
        expect(isExcludedFrom1RM('failure')).toBe(false);
        expect(isExcludedFrom1RM(null)).toBe(false);
      });
    });

    describe('calcEstimated1RM', () => {
      it('deve despachar corretamente entre epley e brzycki', () => {
        expect(calcEstimated1RM(85, 8, 'epley')).toBe(107.7);
        expect(calcEstimated1RM(85, 8, 'brzycki')).toBe(105.5);
      });

      it('deve manter compatibilidade para 1 a 12 reps sem passar maxReps', () => {
        for (let r = 1; r <= 12; r++) {
          expect(calcEstimated1RM(80, r, 'epley')).toBeGreaterThanOrEqual(80);
          expect(calcEstimated1RM(80, r, 'brzycki')).toBeGreaterThanOrEqual(80);
        }
      });
    });

    describe('isSetEligibleForE1RM', () => {
      it('deve aceitar séries normais e até a falha concluídas com peso e repetições válidos', () => {
        expect(
          isSetEligibleForE1RM({
            type: 'normal',
            completedAt: 1700000000,
            weight: 80,
            reps: 8,
          })
        ).toBe(true);

        expect(
          isSetEligibleForE1RM({
            type: 'failure',
            completedAt: 1700000000,
            weight: 70,
            reps: 10,
          })
        ).toBe(true);

        // Quando type for omitido/nulo, padrão é normal
        expect(
          isSetEligibleForE1RM({
            type: null,
            completedAt: 1700000000,
            weight: 50,
            reps: 12,
          })
        ).toBe(true);

        // Suporte a completed_at em snake_case (SQLite)
        expect(
          isSetEligibleForE1RM({
            type: 'normal',
            completed_at: 1700000000,
            weight: 80,
            reps: 8,
          })
        ).toBe(true);
      });

      it('deve respeitar o teto maxReps configurado', () => {
        const set15 = {
          type: 'normal',
          completedAt: 1700000000,
          weight: 60,
          reps: 15,
        };
        expect(isSetEligibleForE1RM(set15)).toBe(false);
        expect(isSetEligibleForE1RM(set15, 15)).toBe(true);
        expect(isSetEligibleForE1RM({ ...set15, reps: 16 }, 15)).toBe(false);
      });

      it('deve ignorar séries do tipo warmup e drop', () => {
        expect(
          isSetEligibleForE1RM({
            type: 'warmup',
            completedAt: 1700000000,
            weight: 40,
            reps: 15,
          })
        ).toBe(false);

        expect(
          isSetEligibleForE1RM({
            type: 'drop',
            completedAt: 1700000000,
            weight: 60,
            reps: 10,
          })
        ).toBe(false);

        expect(
          isSetEligibleForE1RM({
            type: 'normal',
            isWarmup: true,
            completedAt: 1700000000,
            weight: 50,
            reps: 12,
          })
        ).toBe(false);
      });

      it('deve rejeitar séries não concluídas ou sem carga/repetições', () => {
        expect(
          isSetEligibleForE1RM({
            type: 'normal',
            completedAt: null,
            weight: 80,
            reps: 8,
          })
        ).toBe(false);

        expect(
          isSetEligibleForE1RM({
            type: 'normal',
            completedAt: 1700000000,
            weight: 0,
            reps: 10,
          })
        ).toBe(false);

        expect(
          isSetEligibleForE1RM({
            type: 'normal',
            completedAt: 1700000000,
            weight: 80,
            reps: 0,
          })
        ).toBe(false);
      });
    });
  });

  describe('calcVolumeDeltaPercent', () => {
    it('deve retornar null se previousVol for zero, negativo ou nulo (sem Infinity nem NaN)', () => {
      expect(calcVolumeDeltaPercent(1000, 0)).toBeNull();
      expect(calcVolumeDeltaPercent(1000, -500)).toBeNull();
      expect(calcVolumeDeltaPercent(1000, null)).toBeNull();
      expect(calcVolumeDeltaPercent(1000, undefined)).toBeNull();
      expect(calcVolumeDeltaPercent(1000, NaN)).toBeNull();
    });

    it('deve calcular variação percentual positiva corretamente', () => {
      // (1120 - 1000) / 1000 * 100 = 12%
      expect(calcVolumeDeltaPercent(1120, 1000)).toBe(12);

      // (1500 - 1000) / 1000 * 100 = 50%
      expect(calcVolumeDeltaPercent(1500, 1000)).toBe(50);

      // Arredondamento
      // (1025 - 1000) / 1000 * 100 = 2.5% -> 3%
      expect(calcVolumeDeltaPercent(1025, 1000)).toBe(3);
    });

    it('deve calcular variação percentual negativa corretamente', () => {
      // (900 - 1000) / 1000 * 100 = -10%
      expect(calcVolumeDeltaPercent(900, 1000)).toBe(-10);

      // (0 - 1000) / 1000 * 100 = -100%
      expect(calcVolumeDeltaPercent(0, 1000)).toBe(-100);
      expect(calcVolumeDeltaPercent(null, 1000)).toBe(-100);
    });

    it('deve retornar 0 para volumes iguais', () => {
      expect(calcVolumeDeltaPercent(1000, 1000)).toBe(0);
    });
  });

  describe('calcMuscleSetsDistribution', () => {
    it('deve retornar array vazio para entrada vazia ou nula', () => {
      expect(calcMuscleSetsDistribution([])).toEqual([]);
      expect(calcMuscleSetsDistribution(null as any)).toEqual([]);
    });

    it('deve ignorar séries não concluídas e de aquecimento', () => {
      const sets = [
        {
          completed_at: null,
          type: 'normal',
          muscle_group: 'Peito',
        },
        {
          completed_at: 1700000000,
          type: 'warmup',
          muscle_group: 'Peito',
        },
        {
          completed_at: 1700000000,
          type: 'normal',
          is_warmup: 1,
          muscle_group: 'Peito',
        },
      ];
      expect(calcMuscleSetsDistribution(sets)).toEqual([]);
    });

    it('deve contabilizar séries normal, failure e drop', () => {
      const sets = [
        { completed_at: 1700000001, type: 'normal', muscle_group: 'Peito' },
        { completed_at: 1700000002, type: 'failure', muscle_group: 'Peito' },
        { completed_at: 1700000003, type: 'drop', muscle_group: 'Peito' },
      ];
      const result = calcMuscleSetsDistribution(sets);
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        muscle: 'Peito',
        sets: 3,
        primarySets: 3,
        secondarySets: 0,
      });
    });

    it('deve somar 1.0 para músculo principal e 0.5 para cada músculo secundário', () => {
      // Supino reto: Peito (principal 1x), Tríceps (secundário 0.5x), Ombro anterior (secundário 0.5x)
      const sets = [
        {
          completed_at: 1700000001,
          type: 'normal',
          muscle_group: 'Peito',
          secondary_muscles: JSON.stringify(['Tríceps', 'Ombro anterior']),
        },
        {
          completed_at: 1700000002,
          type: 'normal',
          muscle_group: 'Peito',
          secondary_muscles: JSON.stringify(['Tríceps', 'Ombro anterior']),
        },
        // Tríceps corda: Tríceps (principal 1x)
        {
          completed_at: 1700000003,
          type: 'normal',
          muscle_group: 'Tríceps',
          secondary_muscles: '[]',
        },
      ];

      const result = calcMuscleSetsDistribution(sets);

      // Peito: 2 séries principais = 2.0
      // Tríceps: 2 secundárias (0.5 + 0.5) + 1 principal (1.0) = 2.0 (empate, Peito tem 2 primárias vs 1 de Tríceps)
      // Ombro anterior: 2 secundárias (0.5 + 0.5) = 1.0
      expect(result[0].muscle).toBe('Peito');
      expect(result[0].sets).toBe(2);
      expect(result[0].primarySets).toBe(2);
      expect(result[0].secondarySets).toBe(0);

      expect(result[1].muscle).toBe('Tríceps');
      expect(result[1].sets).toBe(2);
      expect(result[1].primarySets).toBe(1);
      expect(result[1].secondarySets).toBe(1);

      expect(result[2].muscle).toBe('Ombro anterior');
      expect(result[2].sets).toBe(1);
      expect(result[2].primarySets).toBe(0);
      expect(result[2].secondarySets).toBe(1);
    });

    it('não deve duplicar se o músculo principal constar indevidamente nos secundários', () => {
      const sets = [
        {
          completed_at: 1700000001,
          type: 'normal',
          muscle_group: 'Peito',
          secondary_muscles: JSON.stringify(['Peito', 'Tríceps']),
        },
      ];
      const result = calcMuscleSetsDistribution(sets);
      const peito = result.find((r) => r.muscle === 'Peito');
      expect(peito?.sets).toBe(1);
      expect(peito?.primarySets).toBe(1);
      expect(peito?.secondarySets).toBe(0);
    });

    it('deve suportar propriedades camelCase (muscleGroup, secondaryMuscles, completedAt)', () => {
      const sets = [
        {
          completedAt: 1700000001,
          type: 'normal',
          muscleGroup: 'Dorsais',
          secondaryMuscles: ['Bíceps'],
        },
      ];
      const result = calcMuscleSetsDistribution(sets);
      expect(result).toEqual([
        { muscle: 'Dorsais', sets: 1, primarySets: 1, secondarySets: 0 },
        { muscle: 'Bíceps', sets: 0.5, primarySets: 0, secondarySets: 0.5 },
      ]);
    });
  });

  describe('calcWeeklyStreak', () => {
    // Helper para gerar datas em relação a uma referência
    function createDateOffset(baseDate: Date, dayOffset: number, hour: number = 10): number {
      const d = new Date(baseDate);
      d.setDate(baseDate.getDate() + dayOffset);
      d.setHours(hour, 0, 0, 0);
      return d.getTime();
    }

    it('deve retornar 0 quando não houver treinos', () => {
      expect(calcWeeklyStreak([])).toBe(0);
      expect(calcWeeklyStreak(null as any)).toBe(0);
    });

    it('deve usar meta padrão de 3 dias quando targetDaysPerWeek for <= 0 ou nulo', () => {
      // Criando uma semana passada com 3 treinos
      const now = new Date(2026, 10, 27); // Uma sexta-feira
      // Semana passada (7 dias atrás)
      const prevWeekDates = [
        createDateOffset(now, -7),
        createDateOffset(now, -8),
        createDateOffset(now, -9),
      ];
      expect(calcWeeklyStreak(prevWeekDates, 0, now)).toBe(1);
      expect(calcWeeklyStreak(prevWeekDates, -1, now)).toBe(1);
    });

    it('não deve zerar o streak prematuramente se a semana atual ainda não bateu a meta', () => {
      // Referência: Quarta-feira, 25/11/2026
      const now = new Date(2026, 10, 25); // Quarta-feira
      const target = 3;

      // Semana atual: 1 treino (ainda não bateu a meta de 3)
      const currentWeekSession = createDateOffset(now, 0);

      // Semana passada (-1): 3 treinos (bateu a meta)
      const prevWeekSessions = [
        createDateOffset(now, -7),
        createDateOffset(now, -8),
        createDateOffset(now, -9),
      ];

      // Semana retrasada (-2): 4 treinos (bateu a meta)
      const twoWeeksAgoSessions = [
        createDateOffset(now, -14),
        createDateOffset(now, -15),
        createDateOffset(now, -16),
        createDateOffset(now, -17),
      ];

      // Semana (-3): 1 treino (quebrou a sequência)
      const threeWeeksAgoSessions = [createDateOffset(now, -21)];

      const allDates = [
        currentWeekSession,
        ...prevWeekSessions,
        ...twoWeeksAgoSessions,
        ...threeWeeksAgoSessions,
      ];

      // A semana atual não zera; conta semanas -1 e -2 -> streak = 2!
      expect(calcWeeklyStreak(allDates, target, now)).toBe(2);
    });

    it('deve incluir a semana atual na contagem quando ela já bateu a meta', () => {
      // Referência: Sexta-feira
      const now = new Date(2026, 10, 27);
      const target = 3;

      // Semana atual: 3 treinos já concluídos
      const currentWeekSessions = [
        createDateOffset(now, 0),
        createDateOffset(now, -2),
        createDateOffset(now, -4),
      ];

      // Semana passada: 3 treinos
      const prevWeekSessions = [
        createDateOffset(now, -7),
        createDateOffset(now, -8),
        createDateOffset(now, -9),
      ];

      const allDates = [...currentWeekSessions, ...prevWeekSessions];

      // Semana atual (1) + semana passada (1) = streak 2
      expect(calcWeeklyStreak(allDates, target, now)).toBe(2);
    });

    it('deve retornar 0 se a última semana fechada não bateu a meta e a atual também não', () => {
      const now = new Date(2026, 10, 27);
      const target = 3;

      // Semana atual: 1 treino
      const currentWeekSessions = [createDateOffset(now, 0)];

      // Semana passada: apenas 2 treinos (meta era 3)
      const prevWeekSessions = [createDateOffset(now, -7), createDateOffset(now, -8)];

      const allDates = [...currentWeekSessions, ...prevWeekSessions];
      expect(calcWeeklyStreak(allDates, target, now)).toBe(0);
    });

    it('deve retornar 1 se a semana atual bateu a meta, mesmo que a semana anterior não tenha batido', () => {
      const now = new Date(2026, 10, 27);
      const target = 3;

      // Semana atual: 3 treinos
      const currentWeekSessions = [
        createDateOffset(now, 0),
        createDateOffset(now, -2),
        createDateOffset(now, -3),
      ];

      // Semana passada: 1 treino
      const prevWeekSessions = [createDateOffset(now, -8)];

      const allDates = [...currentWeekSessions, ...prevWeekSessions];
      expect(calcWeeklyStreak(allDates, target, now)).toBe(1);
    });

    it('deve contar dias distintos (duas sessões no mesmo dia contam como 1 dia)', () => {
      const now = new Date(2026, 10, 27); // Sexta-feira
      // Duas sessões na mesma segunda-feira (manhã e noite) + uma quarta = apenas 2 dias
      const mondayMorning = new Date(2026, 10, 23, 7, 30).getTime();
      const mondayNight = new Date(2026, 10, 23, 20, 0).getTime();
      const wednesday = new Date(2026, 10, 25, 18, 0).getTime();

      expect(calcWeeklyStreak([mondayMorning, mondayNight, wednesday], 3, now)).toBe(0);

      // Adicionando um 3º dia distinto (sexta) bate a meta de 3 dias
      const friday = new Date(2026, 10, 27, 10, 0).getTime();
      expect(calcWeeklyStreak([mondayMorning, mondayNight, wednesday, friday], 3, now)).toBe(1);
    });

    it('deve separar domingo 23h e segunda 00h30 em semanas diferentes (horário local)', () => {
      // Referência: Quarta-feira, 25/11/2026
      const now = new Date(2026, 10, 25, 12, 0);
      // Semana anterior (-1): 16 a 22/11/2026 (domingo 22/11 às 23:00 pertence à semana -1)
      const prevFri = new Date(2026, 10, 20, 10, 0).getTime();
      const prevSat = new Date(2026, 10, 21, 10, 0).getTime();
      const prevSun23h = new Date(2026, 10, 22, 23, 0).getTime();
      // Semana atual (0): segunda 23/11 às 00:30 pertence à semana 0
      const currMon00h30 = new Date(2026, 10, 23, 0, 30).getTime();
      const currTue = new Date(2026, 10, 24, 10, 0).getTime();
      const currWed = new Date(2026, 10, 25, 10, 0).getTime();

      // Ambas as semanas fecham 3 dias distintos -> streak 2
      expect(
        calcWeeklyStreak([prevFri, prevSat, prevSun23h, currMon00h30, currTue, currWed], 3, now)
      ).toBe(2);

      // Sem o terceiro dia na semana -1 (se domingo 23h fosse para semana 0), daria apenas 1
      expect(calcWeeklyStreak([prevFri, prevSat, currMon00h30, currTue, currWed], 3, now)).toBe(1);
    });
  });

  describe('formatMuscleSeriesCount', () => {
    it('deve formatar séries com singular até 1 inclusive e plural acima de 1', () => {
      expect(formatMuscleSeriesCount(0)).toBe('0 séries');
      expect(formatMuscleSeriesCount(0.5)).toBe('0,5 série');
      expect(formatMuscleSeriesCount(1)).toBe('1 série');
      expect(formatMuscleSeriesCount(1.5)).toBe('1,5 séries');
      expect(formatMuscleSeriesCount(9.5)).toBe('9,5 séries');
      expect(formatMuscleSeriesCount(14)).toBe('14 séries');
      expect(formatMuscleSeriesCount(1284.5)).toBe('1.284,5 séries');
    });

    it('deve acrescentar "/sem" respeitando singular e plural quando for média semanal', () => {
      expect(formatMuscleSeriesCount(0.5, true)).toBe('0,5 série/sem');
      expect(formatMuscleSeriesCount(1, true)).toBe('1 série/sem');
      expect(formatMuscleSeriesCount(1.5, true)).toBe('1,5 séries/sem');
      expect(formatMuscleSeriesCount(14, true)).toBe('14 séries/sem');
    });
  });

  describe('calcWeeklyAverageSets', () => {
    const sampleDistribution = [
      { muscle: 'Peito', sets: 12, primarySets: 10, secondarySets: 2 },
      { muscle: 'Tríceps', sets: 8, primarySets: 4, secondarySets: 4 },
      { muscle: 'Costas', sets: 14, primarySets: 14, secondarySets: 0 },
    ];

    it('deve retornar os mesmos valores da entrada quando periodDays = 7', () => {
      const result = calcWeeklyAverageSets(sampleDistribution, 7);
      expect(result).toEqual([
        { muscle: 'Costas', sets: 14, primarySets: 14, secondarySets: 0 },
        { muscle: 'Peito', sets: 12, primarySets: 10, secondarySets: 2 },
        { muscle: 'Tríceps', sets: 8, primarySets: 4, secondarySets: 4 },
      ]);
    });

    it('deve dividir por (30/7) e arredondar a 1 casa em 30 dias (12 -> 2,8/sem)', () => {
      const result = calcWeeklyAverageSets(
        [{ muscle: 'Peito', sets: 12, primarySets: 10, secondarySets: 2 }],
        30
      );
      expect(result).toEqual([
        { muscle: 'Peito', sets: 2.8, primarySets: 2.3, secondarySets: 0.5 },
      ]);
    });

    it('deve calcular corretamente para 90 dias e 14 dias', () => {
      const res90 = calcWeeklyAverageSets(
        [{ muscle: 'Peito', sets: 90, primarySets: 77, secondarySets: 13 }],
        90
      );
      // 90 / (90 / 7) = 7
      expect(res90[0].sets).toBe(7);
      expect(res90[0].primarySets).toBe(6);
      expect(res90[0].secondarySets).toBe(1);

      const res14 = calcWeeklyAverageSets(
        [{ muscle: 'Peito', sets: 15, primarySets: 10, secondarySets: 5 }],
        14
      );
      expect(res14).toEqual([
        { muscle: 'Peito', sets: 7.5, primarySets: 5, secondarySets: 2.5 },
      ]);
    });

    it('deve limitar weeks mínimo a 1 quando periodDays = 1 e tratar inválidos como 7', () => {
      const input = [{ muscle: 'Peito', sets: 12, primarySets: 10, secondarySets: 2 }];
      expect(calcWeeklyAverageSets(input, 1)).toEqual(input);
      expect(calcWeeklyAverageSets(input, 0)).toEqual(input);
      expect(calcWeeklyAverageSets(input, -10)).toEqual(input);
      expect(calcWeeklyAverageSets(input, Number.NaN)).toEqual(input);
      expect(calcWeeklyAverageSets(input, Number.POSITIVE_INFINITY)).toEqual(input);
    });

    it('deve reordenar mantendo o critério de desempate (sets desc, primarySets desc, nome pt-BR)', () => {
      const tied = [
        { muscle: 'Tríceps', sets: 10, primarySets: 4, secondarySets: 6 },
        { muscle: 'Ombros', sets: 10, primarySets: 8, secondarySets: 2 },
        { muscle: 'Bíceps', sets: 10, primarySets: 8, secondarySets: 2 },
      ];
      const result = calcWeeklyAverageSets(tied, 7);
      expect(result.map((r) => r.muscle)).toEqual(['Bíceps', 'Ombros', 'Tríceps']);
    });

    it('deve retornar [] para entrada vazia ou inválida sem erro', () => {
      expect(calcWeeklyAverageSets([], 30)).toEqual([]);
      expect(calcWeeklyAverageSets(null as any, 30)).toEqual([]);
    });
  });

  describe('shouldShowVolumeDelta', () => {
    it('deve usar MIN_PREVIOUS_SESSIONS_FOR_DELTA igual a 2', () => {
      expect(MIN_PREVIOUS_SESSIONS_FOR_DELTA).toBe(2);
    });

    it('deve ocultar quando a contagem anterior for menor que 2, nula, undefined ou NaN', () => {
      expect(shouldShowVolumeDelta(-59, 1)).toBe(false);
      expect(shouldShowVolumeDelta(12, 0)).toBe(false);
      expect(shouldShowVolumeDelta(null, 5)).toBe(false);
      expect(shouldShowVolumeDelta(15, undefined)).toBe(false);
      expect(shouldShowVolumeDelta(15, null)).toBe(false);
      expect(shouldShowVolumeDelta(15, Number.NaN)).toBe(false);
    });

    it('deve exibir quando deltaPercent for válido e previousCount >= 2', () => {
      expect(shouldShowVolumeDelta(-59, 2)).toBe(true);
      expect(shouldShowVolumeDelta(0, 2)).toBe(true);
      expect(shouldShowVolumeDelta(24, 3)).toBe(true);
    });

    it('deve ocultar no fixture com 1 sessão anterior e exibir no fixture com 3+ sessões anteriores', () => {
      const refDate = new Date(2026, 11, 8, 12, 0, 0);
      // Fixture demo em 30d possui exatamente 1 sessão no período anterior (demo_sess_8 há 42d)
      const onePrevFixture = getProgressFixture('demo', '30d', refDate);
      expect(onePrevFixture.previousPeriodWorkoutCount).toBe(1);
      expect(
        shouldShowVolumeDelta(
          onePrevFixture.volumeDeltaPercent,
          onePrevFixture.previousPeriodWorkoutCount
        )
      ).toBe(false);

      // Fixture worst em 7d possui 3 sessões anteriores e volumeDeltaPercent numérico válido
      const threePrevFixture = getProgressFixture('worst', '7d', refDate);
      expect(threePrevFixture.previousPeriodWorkoutCount).toBe(3);
      expect(
        shouldShowVolumeDelta(
          threePrevFixture.volumeDeltaPercent,
          threePrevFixture.previousPeriodWorkoutCount
        )
      ).toBe(true);
    });
  });
});
