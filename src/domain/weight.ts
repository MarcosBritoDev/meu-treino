import { WeightUnit } from './types';

export const KG_TO_LB = 2.20462262185;
export const LB_TO_KG = 1 / KG_TO_LB;

const ptBrWeightFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/**
 * Formata um valor de peso em kg para a unidade desejada ('kg' ou 'lb').
 * Pesos são sempre armazenados internamente em kg com 2 casas decimais.
 *
 * @param kg Peso em quilogramas
 * @param unidade Unidade de exibição ('kg' ou 'lb')
 * @returns String formatada, ex: "80 kg", "82,5 kg", "1.284,5 kg", "176 lb"
 */
export function formatarPeso(kg: number, unidade: WeightUnit = 'kg'): string {
  const parsed = Number(kg);
  const numKg = Number.isFinite(parsed) ? parsed : 0;

  if (unidade === 'lb') {
    const inLb = numKg * KG_TO_LB;
    const rounded = Math.round(inLb * 10) / 10;
    const normalized = Object.is(rounded, -0) ? 0 : rounded;
    return `${ptBrWeightFormatter.format(normalized)} lb`;
  }

  // Formato kg
  const rounded = Math.round(numKg * 100) / 100;
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  return `${ptBrWeightFormatter.format(normalized)} kg`;
}

/**
 * Converte valor de lb para kg (para inserção de dados)
 */
export function converterLbParaKg(lb: number): number {
  return Math.round((Number(lb) * LB_TO_KG) * 100) / 100;
}

/**
 * Calcula a próxima carga com base no incremento e na direção.
 * 
 * @param atual Carga atual em kg
 * @param incremento Valor do incremento (ex: 2.5)
 * @param direcao 'up' para aumentar, 'down' para diminuir
 * @returns Novo valor de carga (mínimo 0)
 */
export function proximaCarga(
  atual: number,
  incremento: number,
  direcao: 'up' | 'down'
): number {
  const base = Number(atual) || 0;
  const inc = Number(incremento) > 0 ? Number(incremento) : 2.5;

  let result = direcao === 'up' ? base + inc : base - inc;
  if (result < 0) {
    result = 0;
  }

  return Math.round(result * 100) / 100;
}
