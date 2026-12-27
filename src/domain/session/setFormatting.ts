import type { EffortMode, RepsMode, SetType, TechniqueConfig } from '../types';
import {
  isMicroPauseTechnique,
  parseTechniqueConfig,
  type ClusterConfig,
  type MuscleRoundConfig,
  type MyoRepsConfig,
  type RestPauseConfig,
} from '../techniqueMath';
import { KG_TO_LB, round1, round2, type Unit } from './constants';
import { readTechniqueConfig } from './setNormalization';

/** O banco guarda SEMPRE kg. Converta só na exibição e na digitação. */
export const kgToDisplay = (kg: number, unit: Unit): number =>
  unit === 'kg' ? kg : kg * KG_TO_LB;

export const displayToKg = (value: number, unit: Unit): number =>
  round2(unit === 'kg' ? value : value / KG_TO_LB);

/** "62,5" (pt-BR) para inputs editáveis. kg com até 2 casas; lb com até 1. */
export function formatWeight(kg: number | null | undefined, unit: Unit): string {
  if (kg === null || kg === undefined || !Number.isFinite(kg)) return '—';
  const v = unit === 'kg' ? round2(kg) : round1(kgToDisplay(kg, unit));
  return String(v).replace('.', ',');
}

/** Formata números somente leitura com separador de milhar pt-BR (ex: 1.284 ou 1.003,1). */
export function formatNumberBR(
  val: number | null | undefined,
  maxDecimals = 2
): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return new Intl.NumberFormat('pt-BR', {
    maximumFractionDigits: maxDecimals,
  }).format(val);
}

/** Formata peso somente leitura com separador de milhar pt-BR. */
export function formatWeightDisplay(kg: number | null | undefined, unit: Unit): string {
  if (kg === null || kg === undefined || !Number.isFinite(kg)) return '—';
  const v = unit === 'kg' ? round2(kg) : round1(kgToDisplay(kg, unit));
  return formatNumberBR(v, unit === 'kg' ? 2 : 1);
}

/** Formata número com vírgula decimal pt-BR (ex: 7,5 ou 8). */
export function formatDecimalBR(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const rounded = Math.round(val * 10) / 10;
  return String(rounded).replace('.', ',');
}

/** Aceita "62,5" ou "62.5". Retorna null se vazio, inválido ou negativo. */
export function parseNumber(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const n = Number(trimmed.replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const pad = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

export const formatRpe = (v: number): string => String(v).replace('.', ',');

export function getTypeLabel(type?: string): string {
  switch (type) {
    case 'warmup':
      return 'Aquecimento';
    case 'normal':
      return 'Normal';
    case 'failure':
      return 'Falha';
    case 'drop':
      return 'Drop';
    case 'cluster':
      return 'Cluster';
    case 'muscle_round':
      return 'Muscle-Round';
    case 'myo_reps':
      return 'Myo-Reps';
    case 'rest_pause':
      return 'Rest-Pause';
    default:
      return 'Normal';
  }
}

export function formatRestShort(seconds?: number | null): string {
  if (seconds === null || seconds === undefined) return 'Herdar';
  if (seconds === 0) return '0s';
  if (seconds >= 60 && seconds % 60 === 0) return `${seconds / 60} min`;
  return `${seconds}s`;
}

export interface SetTargetLike {
  type?: SetType | string;
  repsMode?: RepsMode | string;
  reps_mode?: RepsMode | string;
  minReps?: number | null;
  min_reps?: number | null;
  maxReps?: number | null;
  max_reps?: number | null;
  technique_config?: string | TechniqueConfig | null;
  techniqueConfig?: string | TechniqueConfig | null;
}

/**
 * Formata a meta de repetições/tempo de forma descritiva.
 * Ex: "até a falha", "10 reps", "8–10 reps", "Reps Max", "AMRAP", "45s", "30–45s".
 */
export function formatRepsTarget(set: SetTargetLike): string {
  const type = set.type || 'normal';
  if (type === 'failure' || type === 'drop') {
    return 'até a falha';
  }

  if (isMicroPauseTechnique(type)) {
    const rawCfg = readTechniqueConfig(set);
    if (type === 'cluster') {
      const cfg = parseTechniqueConfig<ClusterConfig>('cluster', rawCfg);
      return `${cfg?.blocks ?? 4} × ${cfg?.block_reps ?? 2} reps`;
    }
    if (type === 'muscle_round') {
      const cfg = parseTechniqueConfig<MuscleRoundConfig>('muscle_round', rawCfg);
      return `${cfg?.blocks ?? 6} × ${cfg?.block_reps ?? 4} reps`;
    }
    if (type === 'myo_reps') {
      const cfg = parseTechniqueConfig<MyoRepsConfig>('myo_reps', rawCfg);
      return `${cfg?.activation_min ?? 12}–${cfg?.activation_max ?? 20} + mín. ${cfg?.mini_target_reps ?? 4}`;
    }
    if (type === 'rest_pause') {
      const cfg = parseTechniqueConfig<RestPauseConfig>('rest_pause', rawCfg);
      return `Falha + ${cfg?.pauses ?? 2}× RP`;
    }
  }

  const mode = (set.repsMode || set.reps_mode || 'reps_range') as RepsMode;
  const min = set.minReps ?? set.min_reps ?? null;
  const max = set.maxReps ?? set.max_reps ?? null;

  const repWord = (n: number) => (n === 1 ? 'rep' : 'reps');

  if (mode === 'reps') {
    return min !== null ? `${min} ${repWord(min)}` : '—';
  }
  if (mode === 'reps_range') {
    if (min !== null && max !== null) {
      return min === max ? `${min} ${repWord(min)}` : `${min}–${max} reps`;
    }
    return min !== null ? `${min} ${repWord(min)}` : '—';
  }
  if (mode === 'reps_max') {
    const val = max ?? min;
    return val !== null ? `Até ${val} ${repWord(val)}` : 'Reps Max';
  }
  if (mode === 'amrap') {
    return 'AMRAP';
  }
  if (mode === 'time') {
    return min !== null ? `${min}s` : '—';
  }
  if (mode === 'time_range') {
    if (min !== null && max !== null) {
      return min === max ? `${min}s` : `${min}–${max}s`;
    }
    return min !== null ? `${min}s` : '—';
  }

  return '—';
}

/**
 * Formatação curta para a coluna Reps na Prévia.
 * Ex: "Falha", "8–10", "10", "Max", "AMRAP", "45s", "30–45s" ou "—".
 */
export function formatRepsShort(set: SetTargetLike): string {
  const type = set.type || 'normal';
  if (type === 'failure' || type === 'drop') {
    return 'Falha';
  }

  if (isMicroPauseTechnique(type)) {
    const rawCfg = readTechniqueConfig(set);
    if (type === 'cluster') {
      const cfg = parseTechniqueConfig<ClusterConfig>('cluster', rawCfg);
      return `${cfg?.blocks ?? 4}×${cfg?.block_reps ?? 2}`;
    }
    if (type === 'muscle_round') {
      const cfg = parseTechniqueConfig<MuscleRoundConfig>('muscle_round', rawCfg);
      return `${cfg?.blocks ?? 6}×${cfg?.block_reps ?? 4}`;
    }
    if (type === 'myo_reps') {
      const cfg = parseTechniqueConfig<MyoRepsConfig>('myo_reps', rawCfg);
      return `${cfg?.activation_min ?? 12}–${cfg?.activation_max ?? 20}+${cfg?.mini_target_reps ?? 4}`;
    }
    if (type === 'rest_pause') {
      const cfg = parseTechniqueConfig<RestPauseConfig>('rest_pause', rawCfg);
      return `RP (${cfg?.pauses ?? 2}×)`;
    }
  }

  const mode = (set.repsMode || set.reps_mode || 'reps_range') as RepsMode;
  const min = set.minReps ?? set.min_reps ?? null;
  const max = set.maxReps ?? set.max_reps ?? null;

  if (mode === 'reps') {
    return min !== null ? String(min) : '—';
  }
  if (mode === 'reps_range') {
    if (min !== null && max !== null) {
      return min === max ? String(min) : `${min}–${max}`;
    }
    return min !== null ? String(min) : '—';
  }
  if (mode === 'reps_max') {
    const val = max ?? min;
    return val !== null ? `Máx ${val}` : 'Max';
  }
  if (mode === 'amrap') {
    return 'AMRAP';
  }
  if (mode === 'time') {
    return min !== null ? `${min}s` : '—';
  }
  if (mode === 'time_range') {
    if (min !== null && max !== null) {
      return min === max ? `${min}s` : `${min}–${max}s`;
    }
    return min !== null ? `${min}s` : '—';
  }

  return '—';
}

export interface SetEffortLike {
  type?: SetType | string;
  effortMode?: EffortMode | string;
  effort_mode?: EffortMode | string;
  effortValue?: number | null;
  effort_value?: number | null;
  effortValueMax?: number | null;
  effort_value_max?: number | null;
  effortRefExerciseId?: string | null;
  effort_ref_exercise_id?: string | null;
  drop_percent?: number | null;
  dropPercent?: number | null;
  technique_config?: string | TechniqueConfig | null;
  techniqueConfig?: string | TechniqueConfig | null;
}

/**
 * Formata a meta de esforço ou referência pré-definida.
 * Para séries drop com drop_percent configurado, exibe a redução (-{drop_percent}% da anterior).
 * Retorna string vazia para tipos que não são "normal" ou quando esforço for "none".
 */
export function formatEffort(
  set: SetEffortLike,
  unit: Unit = 'kg',
  refExerciseName?: string
): string {
  const type = set.type || 'normal';

  if (type === 'drop') {
    const rawDrop = set.drop_percent ?? set.dropPercent;
    if (rawDrop !== null && rawDrop !== undefined && Number.isFinite(Number(rawDrop))) {
      const dropPercent = Math.min(90, Math.max(1, Number(rawDrop)));
      const formattedPercent = Number.isInteger(dropPercent)
        ? String(dropPercent)
        : String(round2(dropPercent)).replace('.', ',');
      return `-${formattedPercent}% da anterior`;
    }
    return '';
  }

  if (isMicroPauseTechnique(type)) {
    const rawCfg = readTechniqueConfig(set);
    if (type === 'cluster') {
      const cfg = parseTechniqueConfig<ClusterConfig>('cluster', rawCfg);
      return `Cluster · ${cfg?.intra_rest_s ?? 15}s`;
    }
    if (type === 'muscle_round') {
      const cfg = parseTechniqueConfig<MuscleRoundConfig>('muscle_round', rawCfg);
      return `Muscle-Round · ${cfg?.intra_rest_s ?? 10}s`;
    }
    if (type === 'myo_reps') {
      const cfg = parseTechniqueConfig<MyoRepsConfig>('myo_reps', rawCfg);
      return `Myo-Reps · ${cfg?.intra_rest_s ?? 15}s`;
    }
    if (type === 'rest_pause') {
      const cfg = parseTechniqueConfig<RestPauseConfig>('rest_pause', rawCfg);
      return `Rest-Pause · ${cfg?.intra_rest_s ?? 15}s`;
    }
  }

  if (type !== 'normal' && type !== 'warmup') return '';

  const mode = (set.effortMode || set.effort_mode || 'none') as EffortMode;
  if (type === 'warmup' && mode !== 'percent_1rm') return '';
  const val = set.effortValue ?? set.effort_value ?? null;
  const valMax = set.effortValueMax ?? set.effort_value_max ?? null;

  if (mode === 'none' || val === null || val === undefined) {
    return '';
  }

  if (mode === 'rpe') {
    return `RPE ${formatDecimalBR(val)}`;
  }
  if (mode === 'rpe_range') {
    if (valMax !== null && valMax !== undefined) {
      return `${formatDecimalBR(val)}–${formatDecimalBR(valMax)} RPE`;
    }
    return `RPE ${formatDecimalBR(val)}`;
  }
  if (mode === 'rir') {
    return `${formatDecimalBR(val)} RIR`;
  }
  if (mode === 'percent_1rm') {
    return type === 'warmup'
      ? `${formatDecimalBR(val)}%`
      : `${formatDecimalBR(val)}% de 1RM`;
  }
  if (mode === 'percent_1rm_exercise') {
    return refExerciseName
      ? `${formatDecimalBR(val)}% 1RM ${refExerciseName}`
      : `${formatDecimalBR(val)}% de 1RM`;
  }
  if (mode === 'last_week_plus') {
    return `Sem. pass. +${formatWeight(val, unit)} ${unit}`;
  }
  if (mode === 'last_session_plus') {
    return `Sessão +${formatWeight(val, unit)} ${unit}`;
  }

  return '';
}

/**
 * Formata o alvo/esforço da série. Para drop sets, exibe -{drop_percent}% da anterior
 * (padrão 20% caso drop_percent não seja especificado).
 */
export function formatTarget(
  set: SetEffortLike,
  unit: Unit = 'kg',
  refExerciseName?: string
): string {
  const type = set.type || 'normal';
  if (type === 'drop') {
    const rawDrop = set.drop_percent ?? set.dropPercent ?? 20;
    const numDrop = Number(rawDrop);
    const dropPercent = Number.isFinite(numDrop) ? Math.min(90, Math.max(1, numDrop)) : 20;
    const formattedPercent = Number.isInteger(dropPercent)
      ? String(dropPercent)
      : String(round2(dropPercent)).replace('.', ',');
    return `-${formattedPercent}% da anterior`;
  }
  return formatEffort(set, unit, refExerciseName);
}

/**
 * Retorna o rótulo de exibição da série:
 * 'A' (warmup), 'F' (failure), 'D' (drop) ou contagem sequencial ('1', '2', ...)
 * ignorando tanto warmup quanto drop (nunca pula número por causa de um D).
 */
export function getSetDisplayLabel(
  sets: Array<{ type?: SetType | string; isWarmup?: boolean }>,
  index: number
): string {
  if (!sets || index < 0 || index >= sets.length) return '';
  const set = sets[index];
  const type = (set.type || (set.isWarmup ? 'warmup' : 'normal')) as SetType;

  if (type === 'warmup') return 'A';
  if (type === 'failure') return 'F';
  if (type === 'drop') return 'D';
  if (type === 'cluster') return 'CL';
  if (type === 'muscle_round') return 'MR';
  if (type === 'myo_reps') return 'MYO';
  if (type === 'rest_pause') return 'RP';

  let normalCount = 0;
  for (let i = 0; i <= index; i++) {
    const t = (sets[i].type || (sets[i].isWarmup ? 'warmup' : 'normal')) as SetType;
    if (t !== 'warmup' && t !== 'drop' && !isMicroPauseTechnique(t)) {
      normalCount++;
    }
  }
  return String(normalCount);
}

/**
 * Pré-computa todos os rótulos de exibição em O(N) (evita loop O(N²) no render de listas grandes).
 */
export function computeSetDisplayLabels(
  sets: Array<{ type?: SetType | string; isWarmup?: boolean }>
): string[] {
  if (!sets || sets.length === 0) return [];
  let normalCount = 0;
  return sets.map((set) => {
    const type = (set.type || (set.isWarmup ? 'warmup' : 'normal')) as SetType;
    if (type === 'warmup') return 'A';
    if (type === 'failure') {
      normalCount++;
      return 'F';
    }
    if (type === 'drop') return 'D';
    if (type === 'cluster') return 'CL';
    if (type === 'muscle_round') return 'MR';
    if (type === 'myo_reps') return 'MYO';
    if (type === 'rest_pause') return 'RP';

    normalCount++;
    return String(normalCount);
  });
}

/**
 * Mantém compatibilidade com a função legada setLabels.
 */
export function setLabels(sets: Array<{ isWarmup?: boolean; type?: SetType | string }>): string[] {
  return computeSetDisplayLabels(sets);
}
