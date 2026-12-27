/**
 * Regras puras para a Calculadora de Divisão de Anilhas por lado da barra.
 * Volt Precision — Etapa 4.3
 */

export interface PlateCount {
  plate: number;
  count: number;
}

export interface PlateCalculationResult {
  targetWeight: number;
  barWeight: number;
  weightPerSide: number;
  platesPerSide: PlateCount[];
  totalActualWeight: number;
  remainder: number;
}

export const DEFAULT_PLATES_KG = [25, 20, 15, 10, 5, 2.5, 2, 1.25, 1, 0.5] as const;
export const DEFAULT_PLATES_LB = [45, 35, 25, 10, 5, 2.5] as const;

export interface BarOption {
  label: string;
  weight: number;
}

export const BAR_OPTIONS_KG: readonly BarOption[] = [
  { label: 'Padrão (20kg)', weight: 20 },
  { label: 'Curta (15kg)', weight: 15 },
  { label: 'Barra W (10kg)', weight: 10 },
  { label: 'Sem barra (0kg)', weight: 0 },
];

export const BAR_OPTIONS_LB: readonly BarOption[] = [
  { label: 'Padrão (45lb)', weight: 45 },
  { label: 'Curta (35lb)', weight: 35 },
  { label: 'Barra W (25lb)', weight: 25 },
  { label: 'Sem barra (0lb)', weight: 0 },
];

export interface PlateVisualSpec {
  color: string;
  heightRatio: number;
  width: number;
}

const KG_PLATE_SPECS: Record<number, PlateVisualSpec> = {
  25: { color: '#EF4444', heightRatio: 1.0, width: 22 },
  20: { color: '#3B82F6', heightRatio: 0.94, width: 20 },
  15: { color: '#EAB308', heightRatio: 0.86, width: 18 },
  10: { color: '#22C55E', heightRatio: 0.78, width: 17 },
  5: { color: '#E2E8F0', heightRatio: 0.62, width: 15 },
  2.5: { color: '#DC2626', heightRatio: 0.50, width: 13 },
  2: { color: '#60A5FA', heightRatio: 0.46, width: 12 },
  1.25: { color: '#94A3B8', heightRatio: 0.42, width: 11 },
  1: { color: '#4ADE80', heightRatio: 0.38, width: 11 },
  0.5: { color: '#CBD5E1', heightRatio: 0.34, width: 10 },
};

const LB_PLATE_SPECS: Record<number, PlateVisualSpec> = {
  45: { color: '#EF4444', heightRatio: 1.0, width: 22 },
  35: { color: '#EAB308', heightRatio: 0.90, width: 19 },
  25: { color: '#22C55E', heightRatio: 0.80, width: 17 },
  10: { color: '#E2E8F0', heightRatio: 0.62, width: 15 },
  5: { color: '#3B82F6', heightRatio: 0.50, width: 13 },
  2.5: { color: '#94A3B8', heightRatio: 0.40, width: 11 },
};

export function getPlateVisualSpec(plate: number, unit: 'kg' | 'lb'): PlateVisualSpec {
  const map = unit === 'kg' ? KG_PLATE_SPECS : LB_PLATE_SPECS;
  if (map[plate]) return map[plate];
  const maxRef = unit === 'kg' ? 25 : 45;
  const ratio = Math.min(1, Math.max(0.32, plate / maxRef));
  return {
    color: '#94A3B8',
    heightRatio: ratio,
    width: Math.round(10 + ratio * 10),
  };
}

/**
 * Calcula a quantidade de anilhas necessárias por lado da barra para atingir a carga alvo.
 */
export function calculatePlates(
  targetWeight: number,
  barWeight: number = 20,
  availablePlates: readonly number[] = DEFAULT_PLATES_KG
): PlateCalculationResult {
  const target = Number.isFinite(targetWeight) ? Math.max(0, targetWeight) : 0;
  const bar = Number.isFinite(barWeight) ? Math.max(0, barWeight) : 0;

  if (target <= bar) {
    return {
      targetWeight: target,
      barWeight: bar,
      weightPerSide: 0,
      platesPerSide: [],
      totalActualWeight: bar,
      remainder: 0,
    };
  }

  let neededPerSide = Number(((target - bar) / 2).toFixed(2));
  const sortedPlates = Array.from(
    new Set(availablePlates.filter((p) => Number.isFinite(p) && p > 0))
  ).sort((a, b) => b - a);
  const platesPerSide: PlateCount[] = [];

  for (const plate of sortedPlates) {
    if (neededPerSide >= plate) {
      const count = Math.floor(neededPerSide / plate);
      if (count > 0) {
        platesPerSide.push({ plate, count });
        neededPerSide = Number((neededPerSide - count * plate).toFixed(2));
      }
    }
  }

  const actualWeightPerSide = platesPerSide.reduce(
    (sum, p) => sum + p.plate * p.count,
    0
  );
  const totalActualWeight = Number((bar + actualWeightPerSide * 2).toFixed(2));
  const remainder = Number((target - totalActualWeight).toFixed(2));

  return {
    targetWeight: target,
    barWeight: bar,
    weightPerSide: actualWeightPerSide,
    platesPerSide,
    totalActualWeight,
    remainder,
  };
}
