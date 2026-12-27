import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CLUSTER_CONFIG,
  calcMicroPauseIntraRest,
  formatSubRepsCompact,
  getDefaultSubReps,
  parseSubReps,
  parseTechniqueConfig,
} from '../techniqueMath';

describe('techniqueMath', () => {
  describe('parseTechniqueConfig', () => {
    it('valida tipos e faixas numéricas ao mesclar JSON customizado', () => {
      expect(
        parseTechniqueConfig('cluster', { blocks: -3, block_reps: 'abc', intra_rest_s: 0 })
      ).toEqual({
        blocks: DEFAULT_CLUSTER_CONFIG.blocks,
        block_reps: DEFAULT_CLUSTER_CONFIG.block_reps,
        intra_rest_s: 0,
      });
    });

    it('preserva descanso intra-série explícito de 0s em calcMicroPauseIntraRest', () => {
      expect(calcMicroPauseIntraRest('cluster', { blocks: 4, block_reps: 2, intra_rest_s: 0 })).toBe(0);
      expect(calcMicroPauseIntraRest('rest_pause', { pauses: 0, intra_rest_s: 15 })).toBe(0);
      expect(calcMicroPauseIntraRest('myo_reps', { max_mini_sets: 0, intra_rest_s: 15 })).toBe(0);
    });
  });

  describe('parseSubReps', () => {
    it('descarta entradas inválidas sem convertê-las em 0', () => {
      expect(parseSubReps(['10', 'abc', null, -2, 4.9, true] as unknown as number[])).toEqual([10, 4]);
      expect(parseSubReps('[12, "x", 4, null]')).toEqual([12, 4]);
      expect(parseSubReps('invalid')).toEqual([]);
    });
  });

  describe('getDefaultSubReps', () => {
    it('respeita 0 pausas em rest_pause e 0 mini-séries em myo_reps', () => {
      expect(getDefaultSubReps('rest_pause', { pauses: 0, intra_rest_s: 15 }, 10)).toEqual([10]);
      expect(getDefaultSubReps('myo_reps', { max_mini_sets: 0 }, 15)).toEqual([15]);
    });
  });

  describe('formatSubRepsCompact', () => {
    it('formata blocos iguais, sequências curtas e sequências longas', () => {
      expect(formatSubRepsCompact([])).toBe('');
      expect(formatSubRepsCompact([4, 4, 4, 4, 4, 4])).toBe('6×4');
      expect(formatSubRepsCompact([15, 4, 4, 4])).toBe('15+4+4+4');
      expect(formatSubRepsCompact([12, 4, 4, 4, 3, 2])).toBe('6 blocos · 12 → 2');
    });
  });
});
