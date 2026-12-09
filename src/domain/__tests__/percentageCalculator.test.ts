import { describe, it, expect } from 'vitest';
import {
  calculatePercentageWeight,
  clampCustomPercentage,
  PERCENTAGE_PRESETS,
} from '../percentageCalculator';

describe('Percentage Calculator Domain', () => {
  it('retorna 0 quando baseWeight <= 0 ou percent <= 0 ou não finitos', () => {
    expect(calculatePercentageWeight(0, 80)).toBe(0);
    expect(calculatePercentageWeight(-50, 80)).toBe(0);
    expect(calculatePercentageWeight(100, 0)).toBe(0);
    expect(calculatePercentageWeight(100, -10)).toBe(0);
    expect(calculatePercentageWeight(Number.NaN, 80)).toBe(0);
    expect(calculatePercentageWeight(100, Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('arredonda para 1 casa decimal quando step não é informado, é null ou <= 0', () => {
    expect(calculatePercentageWeight(83, 75)).toBe(62.3); // 62.25 -> 62.3
    expect(calculatePercentageWeight(83, 75, null)).toBe(62.3);
    expect(calculatePercentageWeight(83, 75, 0)).toBe(62.3);
    expect(calculatePercentageWeight(83, 75, -2.5)).toBe(62.3);
    expect(calculatePercentageWeight(100, 50)).toBe(50);
  });

  it('arredonda para o múltiplo mais próximo quando step > 0', () => {
    expect(calculatePercentageWeight(100, 75, 2.5)).toBe(75);
    expect(calculatePercentageWeight(83, 75, 2.5)).toBe(62.5); // 62.25 / 2.5 = 24.9 -> 25 * 2.5 = 62.5
    expect(calculatePercentageWeight(83, 75, 5)).toBe(60); // 62.25 / 5 = 12.45 -> 12 * 5 = 60
    expect(calculatePercentageWeight(91, 85, 1.25)).toBe(77.5); // 77.35 / 1.25 = 61.88 -> 62 * 1.25 = 77.5
    expect(calculatePercentageWeight(105, 70, 1)).toBe(74); // 73.5 -> 74
  });

  it('calcula todos os presets padrão corretamente', () => {
    const weights = PERCENTAGE_PRESETS.map((p) => calculatePercentageWeight(100, p, 2.5));
    expect(weights).toEqual([50, 60, 70, 75, 80, 85, 90, 95]);
  });

  it('limita percentual customizado entre 10% e 100%', () => {
    expect(clampCustomPercentage(5)).toBe(10);
    expect(clampCustomPercentage(120)).toBe(100);
    expect(clampCustomPercentage(75.4)).toBe(75);
    expect(clampCustomPercentage(Number.NaN)).toBe(10);
  });
});
