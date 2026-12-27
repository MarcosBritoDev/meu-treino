import { describe, it, expect } from 'vitest';
import {
  BAR_OPTIONS_LB,
  DEFAULT_PLATES_LB,
  calculatePlates,
  getPlateVisualSpec,
} from '../plates';

describe('Plate Calculator Domain', () => {
  it('calculates plates correctly for 80kg with a 20kg bar', () => {
    // Total: 80kg, Bar: 20kg -> 60kg total plates -> 30kg per side (25 + 5)
    const result = calculatePlates(80, 20);
    expect(result.weightPerSide).toBe(30);
    expect(result.remainder).toBe(0);
    expect(result.platesPerSide).toEqual([
      { plate: 25, count: 1 },
      { plate: 5, count: 1 },
    ]);
  });

  it('calculates plates correctly for 100kg with 20kg bar', () => {
    // Total: 100kg, Bar: 20kg -> 80kg total plates -> 40kg per side (25 + 15)
    const result = calculatePlates(100, 20);
    expect(result.weightPerSide).toBe(40);
    expect(result.remainder).toBe(0);
    expect(result.platesPerSide).toEqual([
      { plate: 25, count: 1 },
      { plate: 15, count: 1 },
    ]);
  });

  it('handles weights less than or equal to bar weight', () => {
    const result = calculatePlates(20, 20);
    expect(result.weightPerSide).toBe(0);
    expect(result.remainder).toBe(0);
    expect(result.platesPerSide).toEqual([]);

    const underResult = calculatePlates(15, 20);
    expect(underResult.weightPerSide).toBe(0);
    expect(underResult.platesPerSide).toEqual([]);
  });

  it('handles fractional weights with standard available plates', () => {
    // Target 62.5kg with 20kg bar -> 42.5kg total plates -> 21.25kg per side (20 + 1.25)
    const result = calculatePlates(62.5, 20);
    expect(result.weightPerSide).toBe(21.25);
    expect(result.remainder).toBe(0);
    expect(result.platesPerSide).toEqual([
      { plate: 20, count: 1 },
      { plate: 1.25, count: 1 },
    ]);
  });

  it('identifies remainder when weight cannot be matched exactly', () => {
    // Target 20.5kg with 20kg bar -> 0.5kg total -> 0.25kg per side. Smallest default plate is 0.5kg.
    const result = calculatePlates(20.5, 20);
    expect(result.weightPerSide).toBe(0);
    expect(result.remainder).toBe(0.5);
    expect(result.platesPerSide).toEqual([]);

    // Custom available plates without 0.5kg/1kg -> 21kg leaves 1kg remainder.
    const customResult = calculatePlates(21, 20, [25, 20, 15, 10, 5, 2.5, 1.25]);
    expect(customResult.weightPerSide).toBe(0);
    expect(customResult.remainder).toBe(1);
    expect(customResult.platesPerSide).toEqual([]);
  });

  it('ignores non-positive/invalid/duplicate plates and handles NaN/negative weights', () => {
    const res = calculatePlates(80, 20, [0, -5, Number.NaN, 25, 25, 5]);
    expect(res.weightPerSide).toBe(30);
    expect(res.platesPerSide).toEqual([
      { plate: 25, count: 1 },
      { plate: 5, count: 1 },
    ]);

    expect(calculatePlates(Number.NaN, 20)).toEqual({
      targetWeight: 0,
      barWeight: 20,
      weightPerSide: 0,
      platesPerSide: [],
      totalActualWeight: 20,
      remainder: 0,
    });
  });

  it('calculates lb plates and returns visual specs', () => {
    const barLb = BAR_OPTIONS_LB[0].weight; // 45lb
    const res = calculatePlates(135, barLb, DEFAULT_PLATES_LB);
    expect(res.platesPerSide).toEqual([{ plate: 45, count: 1 }]);
    expect(res.remainder).toBe(0);
    expect(getPlateVisualSpec(45, 'lb').color).toBe('#EF4444');
    expect(getPlateVisualSpec(7.5, 'kg').width).toBeGreaterThan(0);
  });
});
