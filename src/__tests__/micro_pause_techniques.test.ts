import { describe, it, expect } from 'vitest';
import {
  isMicroPauseTechnique,
  parseTechniqueConfig,
  parseSubReps,
  sumSubReps,
  shouldStopMyoReps,
  calcMicroPauseIntraRest,
  getDefaultSubReps,
  DEFAULT_CLUSTER_CONFIG,
  DEFAULT_MUSCLE_ROUND_CONFIG,
  DEFAULT_MYO_REPS_CONFIG,
  DEFAULT_REST_PAUSE_CONFIG,
  TECHNIQUE_PRESETS,
  ClusterConfig,
  MuscleRoundConfig,
  MyoRepsConfig,
  RestPauseConfig,
} from '../domain/techniqueMath';
import {
  formatRepsTarget,
  formatRepsShort,
  formatEffort,
  formatTarget,
  getSetDisplayLabel,
  setLabels,
  canGeneratePR,
  detectarPR,
  isSetInVolume,
  calcularVolume,
  sanitizePlannedSet,
} from '../domain/sessionMath';
import {
  calcEpley1RM,
  isSetEligibleForE1RM,
  calcMuscleSetsDistribution,
} from '../domain/progressMath';
import { estimarDuracao, calcSetEstimatedDuration } from '../domain/duration';

describe('ETAPA 3 — Micro-pause Techniques (Cluster, Muscle-Round, Myo-Reps, Rest-Pause)', () => {
  describe('1. Presets e Helpers de Tipos', () => {
    it('deve possuir os valores padrão oficiais de cada técnica', () => {
      expect(DEFAULT_CLUSTER_CONFIG).toEqual({
        blocks: 4,
        block_reps: 2,
        intra_rest_s: 15,
      });

      expect(DEFAULT_MUSCLE_ROUND_CONFIG).toEqual({
        blocks: 6,
        block_reps: 4,
        intra_rest_s: 10,
      });

      expect(DEFAULT_MYO_REPS_CONFIG).toEqual({
        activation_min: 12,
        activation_max: 20,
        mini_target_reps: 4,
        max_mini_sets: 5,
        intra_rest_s: 15,
      });

      expect(DEFAULT_REST_PAUSE_CONFIG).toEqual({
        pauses: 2,
        intra_rest_s: 15,
      });

      expect(TECHNIQUE_PRESETS.cluster).toEqual(DEFAULT_CLUSTER_CONFIG);
      expect(TECHNIQUE_PRESETS.muscle_round).toEqual(DEFAULT_MUSCLE_ROUND_CONFIG);
      expect(TECHNIQUE_PRESETS.myo_reps).toEqual(DEFAULT_MYO_REPS_CONFIG);
      expect(TECHNIQUE_PRESETS.rest_pause).toEqual(DEFAULT_REST_PAUSE_CONFIG);
    });

    it('isMicroPauseTechnique identifica corretamente as 4 técnicas e rejeita as demais', () => {
      expect(isMicroPauseTechnique('cluster')).toBe(true);
      expect(isMicroPauseTechnique('muscle_round')).toBe(true);
      expect(isMicroPauseTechnique('myo_reps')).toBe(true);
      expect(isMicroPauseTechnique('rest_pause')).toBe(true);

      expect(isMicroPauseTechnique('normal')).toBe(false);
      expect(isMicroPauseTechnique('warmup')).toBe(false);
      expect(isMicroPauseTechnique('failure')).toBe(false);
      expect(isMicroPauseTechnique('drop')).toBe(false);
      expect(isMicroPauseTechnique(null)).toBe(false);
      expect(isMicroPauseTechnique(undefined)).toBe(false);
      expect(isMicroPauseTechnique('')).toBe(false);
    });
  });

  describe('2. Parse Seguro e Fallback', () => {
    it('parseTechniqueConfig retorna preset padrão quando rawJson for nulo, indefinido ou vazio', () => {
      expect(parseTechniqueConfig('cluster', null)).toEqual(DEFAULT_CLUSTER_CONFIG);
      expect(parseTechniqueConfig('cluster', undefined)).toEqual(DEFAULT_CLUSTER_CONFIG);
      expect(parseTechniqueConfig('cluster', '')).toEqual(DEFAULT_CLUSTER_CONFIG);
      expect(parseTechniqueConfig('cluster', '   ')).toEqual(DEFAULT_CLUSTER_CONFIG);
      expect(parseTechniqueConfig('muscle_round', null)).toEqual(DEFAULT_MUSCLE_ROUND_CONFIG);
      expect(parseTechniqueConfig('myo_reps', null)).toEqual(DEFAULT_MYO_REPS_CONFIG);
      expect(parseTechniqueConfig('rest_pause', null)).toEqual(DEFAULT_REST_PAUSE_CONFIG);
    });

    it('parseTechniqueConfig faz fallback seguro para o preset sem quebrar com JSON inválido', () => {
      expect(parseTechniqueConfig('cluster', '{invalid json')).toEqual(DEFAULT_CLUSTER_CONFIG);
      expect(parseTechniqueConfig('muscle_round', 'not a json')).toEqual(DEFAULT_MUSCLE_ROUND_CONFIG);
      expect(parseTechniqueConfig('myo_reps', '123')).toEqual(DEFAULT_MYO_REPS_CONFIG);
      expect(parseTechniqueConfig('rest_pause', '[]')).toEqual(DEFAULT_REST_PAUSE_CONFIG);
    });

    it('parseTechniqueConfig aceita objeto JS diretamente e faz merge com preset', () => {
      const custom = parseTechniqueConfig<ClusterConfig>('cluster', { blocks: 5, intra_rest_s: 20 });
      expect(custom).toEqual({
        blocks: 5,
        block_reps: 2,
        intra_rest_s: 20,
      });
    });

    it('parseTechniqueConfig parseia JSON válido com customizações', () => {
      const jsonStr = JSON.stringify({ blocks: 5, block_reps: 3, intra_rest_s: 25 });
      const parsed = parseTechniqueConfig<ClusterConfig>('cluster', jsonStr);
      expect(parsed).toEqual({
        blocks: 5,
        block_reps: 3,
        intra_rest_s: 25,
      });
    });

    it('parseTechniqueConfig retorna null para tipos que não são micro-pausa', () => {
      expect(parseTechniqueConfig('normal', null)).toBeNull();
      expect(parseTechniqueConfig('drop', '{"drop_percent": 20}')).toBeNull();
    });

    it('parseSubReps parseia JSON array ou retorna array de números seguro', () => {
      expect(parseSubReps('[4,4,4,4,4,4]')).toEqual([4, 4, 4, 4, 4, 4]);
      expect(parseSubReps('[15, 4, 4, 3]')).toEqual([15, 4, 4, 3]);
      expect(parseSubReps([12, 4, 4])).toEqual([12, 4, 4]);
      expect(parseSubReps(null)).toEqual([]);
      expect(parseSubReps(undefined)).toEqual([]);
      expect(parseSubReps('')).toEqual([]);
      expect(parseSubReps('{invalid')).toEqual([]);
      expect(parseSubReps('{"not": "array"}')).toEqual([]);
    });

    it('sumSubReps soma inteiros corretamente com segurança', () => {
      expect(sumSubReps([4, 4, 4, 4, 4, 4])).toBe(24);
      expect(sumSubReps('[15, 4, 4, 3]')).toBe(26);
      expect(sumSubReps([])).toBe(0);
      expect(sumSubReps(null)).toBe(0);
      expect(sumSubReps(undefined)).toBe(0);
      expect(sumSubReps('invalid')).toBe(0);
    });
  });

  describe('3. shouldStopMyoReps', () => {
    const config: MyoRepsConfig = {
      activation_min: 12,
      activation_max: 20,
      mini_target_reps: 4,
      max_mini_sets: 5,
      intra_rest_s: 15,
    };

    it('retorna false quando apenas a ativação foi feita (subReps.length < 2)', () => {
      expect(shouldStopMyoReps(config, [])).toBe(false);
      expect(shouldStopMyoReps(config, [15])).toBe(false);
      expect(shouldStopMyoReps(config, '[15]')).toBe(false);
    });

    it('retorna false enquanto as mini-séries atingirem mini_target_reps e não baterem o teto', () => {
      // 1 mini-série feita de 4 reps (alvo é 4)
      expect(shouldStopMyoReps(config, [15, 4])).toBe(false);
      // 2 mini-séries feitas de 4 reps
      expect(shouldStopMyoReps(config, [15, 4, 4])).toBe(false);
      // 4 mini-séries feitas de 4 reps
      expect(shouldStopMyoReps(config, [15, 4, 4, 4, 4])).toBe(false);
    });

    it('retorna true quando a última mini-série for menor que mini_target_reps', () => {
      // Fez ativação (15), mini-série 1 (4), mini-série 2 caiu para 3 (< 4) -> parar!
      expect(shouldStopMyoReps(config, [15, 4, 3])).toBe(true);
      expect(shouldStopMyoReps(config, [15, 2])).toBe(true);
    });

    it('retorna true quando atingir max_mini_sets mesmo que mantenha reps', () => {
      // 5 mini-séries realizadas com sucesso -> teto atingido (max_mini_sets = 5)
      expect(shouldStopMyoReps(config, [15, 4, 4, 4, 4, 4])).toBe(true);
      // 6 mini-séries realizadas
      expect(shouldStopMyoReps(config, [15, 4, 4, 4, 4, 4, 4])).toBe(true);
    });

    it('usa DEFAULT_MYO_REPS_CONFIG quando config não for informado', () => {
      expect(shouldStopMyoReps(null, [15, 3])).toBe(true);
      expect(shouldStopMyoReps(undefined, [15, 4])).toBe(false);
    });
  });

  describe('4. Formatação (formatRepsTarget, formatEffort e formatTarget)', () => {
    it('formata metas padrão de repetições conforme especificação', () => {
      expect(formatRepsTarget({ type: 'cluster' })).toBe('4 × 2 reps');
      expect(formatRepsTarget({ type: 'muscle_round' })).toBe('6 × 4 reps');
      expect(formatRepsTarget({ type: 'myo_reps' })).toBe('12–20 + mín. 4');
      expect(formatRepsTarget({ type: 'rest_pause' })).toBe('Falha + 2× RP');
    });

    it('formata metas customizadas de repetições quando technique_config for especificado', () => {
      const customCluster = {
        type: 'cluster',
        technique_config: JSON.stringify({ blocks: 5, block_reps: 3, intra_rest_s: 20 }),
      };
      expect(formatRepsTarget(customCluster)).toBe('5 × 3 reps');

      const customMyo = {
        type: 'myo_reps',
        technique_config: JSON.stringify({
          activation_min: 10,
          activation_max: 15,
          mini_target_reps: 3,
          max_mini_sets: 4,
          intra_rest_s: 15,
        }),
      };
      expect(formatRepsTarget(customMyo)).toBe('10–15 + mín. 3');

      const customRP = {
        type: 'rest_pause',
        technique_config: JSON.stringify({ pauses: 1, intra_rest_s: 20 }),
      };
      expect(formatRepsTarget(customRP)).toBe('Falha + 1× RP');
    });

    it('formata esforço e alvo com separador ponto mediano · e segundos de pausa', () => {
      expect(formatEffort({ type: 'cluster' })).toBe('Cluster · 15s');
      expect(formatTarget({ type: 'cluster' })).toBe('Cluster · 15s');

      expect(formatEffort({ type: 'muscle_round' })).toBe('Muscle-Round · 10s');
      expect(formatTarget({ type: 'muscle_round' })).toBe('Muscle-Round · 10s');

      expect(formatEffort({ type: 'myo_reps' })).toBe('Myo-Reps · 15s');
      expect(formatTarget({ type: 'myo_reps' })).toBe('Myo-Reps · 15s');

      expect(formatEffort({ type: 'rest_pause' })).toBe('Rest-Pause · 15s');
      expect(formatTarget({ type: 'rest_pause' })).toBe('Rest-Pause · 15s');
    });

    it('formata esforço customizado quando intra_rest_s for alterado', () => {
      const customCluster = {
        type: 'cluster',
        technique_config: JSON.stringify({ blocks: 4, block_reps: 2, intra_rest_s: 25 }),
      };
      expect(formatEffort(customCluster)).toBe('Cluster · 25s');
    });

    it('formatRepsShort gera string compacta para prévias', () => {
      expect(formatRepsShort({ type: 'cluster' })).toBe('4×2');
      expect(formatRepsShort({ type: 'muscle_round' })).toBe('6×4');
      expect(formatRepsShort({ type: 'myo_reps' })).toBe('12–20+4');
      expect(formatRepsShort({ type: 'rest_pause' })).toBe('RP (2×)');
    });
  });

  describe('5. Badges curtos na coluna Série (getSetDisplayLabel)', () => {
    it('retorna os badges CL, MR, MYO e RP', () => {
      expect(getSetDisplayLabel([{ type: 'cluster' }], 0)).toBe('CL');
      expect(getSetDisplayLabel([{ type: 'muscle_round' }], 0)).toBe('MR');
      expect(getSetDisplayLabel([{ type: 'myo_reps' }], 0)).toBe('MYO');
      expect(getSetDisplayLabel([{ type: 'rest_pause' }], 0)).toBe('RP');
    });

    it('mantém contagem sequencial 1, 2, 3... das séries normais sem quebrar', () => {
      const sets = [
        { type: 'warmup' },       // 0 -> 'A'
        { type: 'normal' },       // 1 -> '1'
        { type: 'cluster' },      // 2 -> 'CL'
        { type: 'normal' },       // 3 -> '2' (não pula para '3')
        { type: 'muscle_round' }, // 4 -> 'MR'
        { type: 'myo_reps' },     // 5 -> 'MYO'
        { type: 'rest_pause' },   // 6 -> 'RP'
        { type: 'normal' },       // 7 -> '3' (não pula para '7')
        { type: 'drop' },         // 8 -> 'D'
        { type: 'normal' },       // 9 -> '4'
      ];

      expect(setLabels(sets)).toEqual([
        'A',
        '1',
        'CL',
        '2',
        'MR',
        'MYO',
        'RP',
        '3',
        'D',
        '4',
      ]);
    });
  });

  describe('6. Regras de Domínio: PR e e1RM (Exclusão)', () => {
    it('canGeneratePR retorna false para as 4 técnicas (mesma regra do drop)', () => {
      expect(canGeneratePR({ type: 'cluster' })).toBe(false);
      expect(canGeneratePR({ type: 'muscle_round' })).toBe(false);
      expect(canGeneratePR({ type: 'myo_reps' })).toBe(false);
      expect(canGeneratePR({ type: 'rest_pause' })).toBe(false);
      expect(canGeneratePR({ type: 'drop' })).toBe(false);
      expect(canGeneratePR({ type: 'warmup' })).toBe(false);
      expect(canGeneratePR({ type: 'normal' })).toBe(true);
      expect(canGeneratePR({ type: 'failure' })).toBe(true);
    });

    it('detectarPR nunca atribui PR para séries de micro-pausa', () => {
      const history = [{ weight: 50, reps: 10, type: 'normal' }];
      // Mesmo com 100kg e 24 reps, cluster nunca gera PR
      const prCluster = detectarPR(history, { weight: 100, reps: 24, type: 'cluster' });
      expect(prCluster).toEqual({ isPrWeight: false, isPrVolume: false });

      const prMR = detectarPR(history, { weight: 100, reps: 24, type: 'muscle_round' });
      expect(prMR).toEqual({ isPrWeight: false, isPrVolume: false });
    });

    it('isSetEligibleForE1RM retorna false para as 4 técnicas', () => {
      const base = { completedAt: 123456, weight: 100, reps: 10 };
      expect(isSetEligibleForE1RM({ ...base, type: 'cluster' })).toBe(false);
      expect(isSetEligibleForE1RM({ ...base, type: 'muscle_round' })).toBe(false);
      expect(isSetEligibleForE1RM({ ...base, type: 'myo_reps' })).toBe(false);
      expect(isSetEligibleForE1RM({ ...base, type: 'rest_pause' })).toBe(false);
      expect(isSetEligibleForE1RM({ ...base, type: 'drop' })).toBe(false);
      expect(isSetEligibleForE1RM({ ...base, type: 'warmup' })).toBe(false);
      expect(isSetEligibleForE1RM({ ...base, type: 'normal' })).toBe(true);
      expect(isSetEligibleForE1RM({ ...base, type: 'failure' })).toBe(true);
    });

    it('calcEpley1RM retorna 0 quando tipo for técnica de micro-pausa', () => {
      expect(calcEpley1RM(100, 10, 'cluster')).toBe(0);
      expect(calcEpley1RM(100, 10, 'muscle_round')).toBe(0);
      expect(calcEpley1RM(100, 10, 'myo_reps')).toBe(0);
      expect(calcEpley1RM(100, 10, 'rest_pause')).toBe(0);
      expect(calcEpley1RM(100, 10, 'drop')).toBe(0);
      expect(calcEpley1RM(100, 10, 'warmup')).toBe(0);
      // Séries normais continuam calculando: 100 * (1 + 10/30) = 133.3
      expect(calcEpley1RM(100, 10, 'normal')).toBe(133.3);
      expect(calcEpley1RM(100, 10)).toBe(133.3);
    });
  });

  describe('7. Regras de Domínio: Volume e Séries por Músculo', () => {
    it('isSetInVolume retorna true para as 4 técnicas', () => {
      expect(isSetInVolume({ type: 'cluster' })).toBe(true);
      expect(isSetInVolume({ type: 'muscle_round' })).toBe(true);
      expect(isSetInVolume({ type: 'myo_reps' })).toBe(true);
      expect(isSetInVolume({ type: 'rest_pause' })).toBe(true);
    });

    it('calcularVolume calcula normalmente com sets.reps = SUM(sub_reps) e Halteres 2×', () => {
      const setsBarra = [
        {
          weight: 60,
          reps: 24, // 6 blocos de 4 reps
          type: 'muscle_round',
          completedAt: 123456,
        },
      ];
      // 60 kg * 24 reps * 1 = 1440 kg
      expect(calcularVolume(setsBarra, 'Barra')).toBe(1440);

      const setsHalteres = [
        {
          weight: 20,
          reps: 24,
          sub_reps: '[4,4,4,4,4,4]',
          type: 'muscle_round',
          completedAt: 123456,
        },
      ];
      // 20 kg * 24 reps * 2 (Halteres) = 960 kg
      expect(calcularVolume(setsHalteres, 'Halteres')).toBe(960);
    });

    it('calcularVolume usa fallback de sumSubReps se reps for 0 e sub_reps estiver preenchido', () => {
      const setsHalteres = [
        {
          weight: 25,
          reps: 0,
          sub_reps: '[4,4,4,4,4,4]',
          type: 'muscle_round',
          completedAt: 123456,
        },
      ];
      // 25 kg * 24 reps * 2 = 1200 kg
      expect(calcularVolume(setsHalteres, 'Halteres')).toBe(1200);
    });

    it('calcMuscleSetsDistribution conta cada linha de micro-pausa como 1 série válida (nunca multiplica por blocos)', () => {
      const setsWithEx = [
        {
          completedAt: 123456,
          type: 'cluster',
          reps: 8,
          sub_reps: '[2,2,2,2]',
          muscleGroup: 'Peito',
          secondaryMuscles: '["Tríceps", "Ombro anterior"]',
        },
        {
          completedAt: 123456,
          type: 'muscle_round',
          reps: 24,
          sub_reps: '[4,4,4,4,4,4]',
          muscleGroup: 'Peito',
          secondaryMuscles: '["Tríceps"]',
        },
      ];

      const dist = calcMuscleSetsDistribution(setsWithEx);
      // Peito: 2 séries principais = 2.0
      // Tríceps: 2 participações secundárias = 1.0 (0.5 + 0.5)
      // Ombro anterior: 1 participação secundária = 0.5
      const peito = dist.find((d) => d.muscle === 'Peito');
      const triceps = dist.find((d) => d.muscle === 'Tríceps');
      const ombros = dist.find((d) => d.muscle === 'Ombro anterior');

      expect(peito?.sets).toBe(2);
      expect(peito?.primarySets).toBe(2);

      expect(triceps?.sets).toBe(1);
      expect(triceps?.secondarySets).toBe(1);

      expect(ombros?.sets).toBe(0.5);
      expect(ombros?.secondarySets).toBe(0.5);
    });
  });

  describe('8. Duração Estimada com Micro-pausas', () => {
    it('calcMicroPauseIntraRest calcula corretamente a soma das pausas internas', () => {
      // Cluster: (4 - 1) * 15s = 45s
      expect(calcMicroPauseIntraRest('cluster', null)).toBe(45);
      // Muscle-Round: (6 - 1) * 10s = 50s
      expect(calcMicroPauseIntraRest('muscle_round', null)).toBe(50);
      // Rest-Pause: 2 * 15s = 30s
      expect(calcMicroPauseIntraRest('rest_pause', null)).toBe(30);
      // Myo-Reps: 5 * 15s = 75s
      expect(calcMicroPauseIntraRest('myo_reps', null)).toBe(75);
      // Séries normais não têm pausas internas
      expect(calcMicroPauseIntraRest('normal', null)).toBe(0);
    });

    it('calcSetEstimatedDuration soma 45s ativos + pausas internas', () => {
      // Cluster: 45 + 45 = 90s
      expect(calcSetEstimatedDuration({ type: 'cluster' })).toBe(90);
      // Muscle-Round: 45 + 50 = 95s
      expect(calcSetEstimatedDuration({ type: 'muscle_round' })).toBe(95);
      // Rest-Pause: 45 + 30 = 75s
      expect(calcSetEstimatedDuration({ type: 'rest_pause' })).toBe(75);
      // Myo-Reps: 45 + 75 = 120s
      expect(calcSetEstimatedDuration({ type: 'myo_reps' })).toBe(120);
      // Normal: 45s
      expect(calcSetEstimatedDuration({ type: 'normal' })).toBe(45);
    });

    it('estimarDuracao inclui as micro-pausas das séries configuradas', () => {
      // 1 exercício com 1 série normal (45s) e 1 série cluster (45s ativos + 45s intra-rest = 90s)
      // Descanso entre séries: 90s (apenas 1 descanso após a série 1, último descanso desconsiderado)
      // Total esperado: 45s + 90s + 90s = 225s
      const workout = {
        exercises: [
          {
            targetSets: 2,
            restS: 90,
            sets: [
              { type: 'normal' },
              { type: 'cluster' },
            ],
          },
        ],
      };

      expect(estimarDuracao(workout)).toBe(225);
    });
  });

  describe('9. Sanitização de Séries Planejadas', () => {
    it('sanitizePlannedSet limpa valores de esforço para as 4 técnicas de micro-pausa', () => {
      const dirty = {
        id: 'wes_1',
        position: 0,
        type: 'cluster' as const,
        repsMode: 'reps_range' as const,
        minReps: 8,
        maxReps: 12,
        effortMode: 'rpe' as const,
        effortValue: 8,
        effortValueMax: 9,
        drop_percent: 20,
      };

      const sanitized = sanitizePlannedSet(dirty);
      expect(sanitized.effortMode).toBe('none');
      expect(sanitized.effortValue).toBeNull();
      expect(sanitized.effortValueMax).toBeNull();
      expect(sanitized.drop_percent).toBeNull();
    });
  });

  describe('10. getDefaultSubReps (Preenchimento automático para CheckCheck)', () => {
    it('retorna reps-alvo padrão oficiais para as 4 técnicas de micro-pausa', () => {
      // Cluster: 4 blocos de 2 reps
      expect(getDefaultSubReps('cluster')).toEqual([2, 2, 2, 2]);

      // Muscle-Round: 6 blocos de 4 reps
      expect(getDefaultSubReps('muscle_round')).toEqual([4, 4, 4, 4, 4, 4]);

      // Myo-Reps: ativação média (15) + 5 mini-séries de 4 reps
      expect(getDefaultSubReps('myo_reps')).toEqual([15, 4, 4, 4, 4, 4]);

      // Rest-Pause: série base (8) + 2 pausas de 3 reps
      expect(getDefaultSubReps('rest_pause')).toEqual([8, 3, 3]);
    });

    it('respeita baseReps informado para myo_reps e rest_pause', () => {
      expect(getDefaultSubReps('myo_reps', null, 18)).toEqual([18, 4, 4, 4, 4, 4]);
      expect(getDefaultSubReps('rest_pause', null, 12)).toEqual([12, 3, 3]);
    });

    it('respeita configurações customizadas em technique_config', () => {
      const customCluster = JSON.stringify({ blocks: 5, block_reps: 3 });
      expect(getDefaultSubReps('cluster', customCluster)).toEqual([3, 3, 3, 3, 3]);

      const customMR = JSON.stringify({ blocks: 4, block_reps: 5 });
      expect(getDefaultSubReps('muscle_round', customMR)).toEqual([5, 5, 5, 5]);

      const customMyo = JSON.stringify({ max_mini_sets: 3, mini_target_reps: 5 });
      expect(getDefaultSubReps('myo_reps', customMyo, 15)).toEqual([15, 5, 5, 5]);

      const customRP = JSON.stringify({ pauses: 3 });
      expect(getDefaultSubReps('rest_pause', customRP, 10)).toEqual([10, 3, 3, 3]);
    });

    it('retorna array vazio para técnicas normais, drop, warmup ou inválidas', () => {
      expect(getDefaultSubReps('normal')).toEqual([]);
      expect(getDefaultSubReps('drop')).toEqual([]);
      expect(getDefaultSubReps('warmup')).toEqual([]);
      expect(getDefaultSubReps('failure')).toEqual([]);
      expect(getDefaultSubReps(null)).toEqual([]);
      expect(getDefaultSubReps(undefined)).toEqual([]);
    });
  });
});
