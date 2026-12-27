import { describe, expect, it } from 'vitest';
import { KG_TO_LB, formatarPeso, kgToDisplay } from '../weight';

describe('weight helpers', () => {
  describe('kgToDisplay', () => {
    it('retorna o valor original quando unidade é kg', () => {
      expect(kgToDisplay(100, 'kg')).toBe(100);
      expect(kgToDisplay(0, 'kg')).toBe(0);
    });

    it('converte kg para lb quando unidade é lb', () => {
      expect(kgToDisplay(100, 'lb')).toBeCloseTo(100 * KG_TO_LB, 5);
    });

    it('retorna 0 para valores não finitos', () => {
      expect(kgToDisplay(Number.NaN, 'lb')).toBe(0);
      expect(kgToDisplay(Number.POSITIVE_INFINITY, 'kg')).toBe(0);
    });
  });

  describe('formatarPeso', () => {
    it('formata kg e lb em pt-BR', () => {
      expect(formatarPeso(80, 'kg')).toBe('80 kg');
      expect(formatarPeso(82.5, 'kg')).toBe('82,5 kg');
      expect(formatarPeso(100, 'lb')).toBe('220,5 lb');
    });
  });
});
