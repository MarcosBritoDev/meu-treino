import { KG_TO_LB } from '../weight';
import type { Unit } from '../types';

export type { Unit };

export const round2 = (n: number) => Math.round(n * 100) / 100;
export const round1 = (n: number) => Math.round(n * 10) / 10;

export { KG_TO_LB };

export const RPE_OPTIONS = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10] as const;

export const RIR_OPTIONS = [0, 1, 2, 3, 4, 5] as const;

export const DROP_PERCENT_PRESETS = [10, 15, 20, 25, 30, 40] as const;

export const REPS_MODE_OPTIONS = [
  'reps',
  'reps_range',
  'reps_max',
  'amrap',
  'time',
  'time_range',
] as const;

export const EFFORT_MODE_OPTIONS = [
  'none',
  'rpe',
  'rpe_range',
  'rir',
  'percent_1rm',
  'percent_1rm_exercise',
  'last_week_plus',
  'last_session_plus',
] as const;

export const REST_PRESETS = [60, 90, 120, 180] as const;

export const SET_REST_OPTIONS: readonly (number | null)[] = [
  null,
  0,
  30,
  60,
  90,
  120,
  180,
];

export const getEffortModeOptions = (
  unit: Unit
): Array<{ value: string; label: string }> => [
  { value: 'none', label: 'Nenhum' },
  { value: 'rpe', label: 'RPE' },
  { value: 'rpe_range', label: 'Faixa de RPE (RPE Range)' },
  { value: 'rir', label: 'RIR' },
  { value: 'percent_1rm', label: '% de 1RM' },
  { value: 'percent_1rm_exercise', label: '% de 1RM de X Exercício' },
  { value: 'last_week_plus', label: `Semana passada + X ${unit}` },
  { value: 'last_session_plus', label: `Sessão passada + X ${unit}` },
];
