import { WeightUnit } from './types';

export const KG_TO_LB = 2.20462262185;
export const LB_TO_KG = 1 / KG_TO_LB;

const ptBrWeightFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/**
 * Converte um valor de peso em kg para a unidade de exibição ('kg' ou 'lb').
 * Valores não finitos retornam 0.
 */
export function kgToDisplay(kg: number, unidade: WeightUnit = 'kg'): number {
  const parsed = Number(kg);
  const numKg = Number.isFinite(parsed) ? parsed : 0;
  return unidade === 'lb' ? numKg * KG_TO_LB : numKg;
}

/**
 * Formata um valor de peso em kg para a unidade desejada ('kg' ou 'lb').
 * Pesos são sempre armazenados internamente em kg com 2 casas decimais.
 *
 * @param kg Peso em quilogramas
 * @param unidade Unidade de exibição ('kg' ou 'lb')
 * @returns String formatada, ex: "80 kg", "82,5 kg", "1.284,5 kg", "176 lb"
 */
export function formatarPeso(kg: number, unidade: WeightUnit = 'kg'): string {
  const converted = kgToDisplay(kg, unidade);

  if (unidade === 'lb') {
    const rounded = Math.round(converted * 10) / 10;
    const normalized = Object.is(rounded, -0) ? 0 : rounded;
    return `${ptBrWeightFormatter.format(normalized)} lb`;
  }

  // Formato kg
  const rounded = Math.round(converted * 100) / 100;
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  return `${ptBrWeightFormatter.format(normalized)} kg`;
}

/**
 * Converte valor de lb para kg (para inserção de dados).
 * Valores inválidos ou negativos retornam 0.
 */
export function converterLbParaKg(lb: number): number {
  const numLb = Number(lb);
  if (!Number.isFinite(numLb) || numLb <= 0) {
    return 0;
  }
  const rounded = Math.round(numLb * LB_TO_KG * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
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
  const parsedAtual = Number(atual);
  const base = Number.isFinite(parsedAtual) && parsedAtual > 0 ? parsedAtual : 0;
  const parsedInc = Number(incremento);
  const inc = Number.isFinite(parsedInc) && parsedInc > 0 ? parsedInc : 2.5;

  const result = Math.max(0, direcao === 'up' ? base + inc : base - inc);
  return Math.round(result * 100) / 100;
}
