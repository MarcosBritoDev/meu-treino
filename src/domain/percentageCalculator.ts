export const PERCENTAGE_PRESETS = [50, 60, 70, 75, 80, 85, 90, 95] as const;

export const MIN_CUSTOM_PERCENT = 10;
export const MAX_CUSTOM_PERCENT = 100;
export const CUSTOM_PERCENT_STEP = 5;

/**
 * Calcula o peso alvo a partir de uma carga base (100%) e um percentual.
 *
 * - Se `baseWeight <= 0` ou `percent <= 0` (ou não finitos), retorna `0`.
 * - Se `step > 0`, arredonda para o múltiplo mais próximo de `step`
 *   (`Math.round(raw / step) * step`).
 * - Caso contrário, arredonda para 1 casa decimal.
 */
export function calculatePercentageWeight(
  baseWeight: number,
  percent: number,
  step?: number | null
): number {
  if (
    !Number.isFinite(baseWeight) ||
    !Number.isFinite(percent) ||
    baseWeight <= 0 ||
    percent <= 0
  ) {
    return 0;
  }

  const raw = (baseWeight * percent) / 100;

  if (step !== null && step !== undefined && Number.isFinite(step) && step > 0) {
    const snapped = Math.round(raw / step) * step;
    const cleaned = Math.round(snapped * 1000) / 1000;
    return Object.is(cleaned, -0) ? 0 : cleaned;
  }

  const rounded = Math.round(raw * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Limita o percentual customizado entre MIN_CUSTOM_PERCENT (10%) e MAX_CUSTOM_PERCENT (100%).
 */
export function clampCustomPercentage(percent: number): number {
  if (!Number.isFinite(percent)) return MIN_CUSTOM_PERCENT;
  return Math.min(MAX_CUSTOM_PERCENT, Math.max(MIN_CUSTOM_PERCENT, Math.round(percent)));
}
