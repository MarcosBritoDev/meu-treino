import { PRResult, SetType } from './types';
import { isDumbbellEquipment } from './exerciseCatalog';

export interface PRCandidateSet {
  weight: number;
  reps: number;
  type?: SetType | string | null;
  isWarmup?: boolean | null;
}

export interface EvaluatePROptions {
  /** Define se a primeira série válida (sem histórico) é considerada PR. Padrão: true. */
  firstSetIsPr?: boolean;
  /** Equipamento do exercício (Halteres aplicam fator 2× no volume unitário). */
  equipment?: string | null;
}

/**
 * Verifica se a série é elegível a gerar Recorde Pessoal (PR):
 * - warmup: NUNCA gera PR
 * - drop: NUNCA gera PR
 * - técnicas de micro-pausa: NUNCA geram PR
 * - normal e failure: PODEM gerar PR
 */
export function canGeneratePR(set: {
  type?: SetType | string | null;
  isWarmup?: boolean | null;
}): boolean {
  if (set.type) {
    const normalized = set.type.trim().toLowerCase();
    return normalized === 'normal' || normalized === 'failure';
  }
  return !set.isWarmup;
}

/**
 * Avalia de forma canônica se uma série constitui PR de carga e/ou volume.
 *
 * Regra:
 * - PR de carga = maior carga; empate (tolerância 0,001 kg) desempata por repetições.
 * - PR de volume = maior volume unitário em uma única série (carga × reps × fator).
 * - Halteres multiplicam a carga por 2 no cálculo de volume.
 */
export function evaluatePR(
  historico: PRCandidateSet[],
  novaSerie: PRCandidateSet,
  options: EvaluatePROptions = {}
): PRResult {
  const { firstSetIsPr = true, equipment } = options;

  const weight = Number(novaSerie.weight) || 0;
  const reps = Number(novaSerie.reps) || 0;

  if (!canGeneratePR(novaSerie) || weight <= 0 || reps <= 0) {
    return { isPrWeight: false, isPrVolume: false };
  }

  const validHistory = (historico || []).filter(
    (s) => Number(s.weight) > 0 && Number(s.reps) > 0 && canGeneratePR(s)
  );

  if (validHistory.length === 0) {
    return { isPrWeight: firstSetIsPr, isPrVolume: firstSetIsPr };
  }

  const volumeFactor = isDumbbellEquipment(equipment) ? 2 : 1;
  let maxWeight = 0;
  let maxRepsAtMaxWeight = 0;
  let maxSingleSetVolume = 0;

  for (const s of validHistory) {
    const sWeight = Number(s.weight);
    const sReps = Number(s.reps);
    const sVol = sWeight * sReps * volumeFactor;

    if (sVol > maxSingleSetVolume) {
      maxSingleSetVolume = sVol;
    }

    if (sWeight > maxWeight) {
      maxWeight = sWeight;
      maxRepsAtMaxWeight = sReps;
    } else if (Math.abs(sWeight - maxWeight) < 0.001 && sReps > maxRepsAtMaxWeight) {
      maxRepsAtMaxWeight = sReps;
    }
  }

  const isPrWeight =
    weight > maxWeight ||
    (Math.abs(weight - maxWeight) < 0.001 && reps > maxRepsAtMaxWeight);
  const currentVolume = weight * reps * volumeFactor;
  const isPrVolume = currentVolume > maxSingleSetVolume;

  return { isPrWeight, isPrVolume };
}

/**
 * Detecta se uma nova série constitui Recorde Pessoal (PR).
 * Por padrão, a primeira série válida sem histórico é considerada PR.
 */
export function detectarPR(
  historico: PRCandidateSet[],
  novaSerie: PRCandidateSet,
  equipment?: string | null
): PRResult {
  return evaluatePR(historico, novaSerie, { firstSetIsPr: true, equipment });
}

export interface ChronologicalSetForPR {
  id: string;
  weight: number;
  reps: number;
  type?: string | null;
  isWarmup?: boolean;
  completedAt?: number | null;
}

export interface RecalculatedPRFlag {
  id: string;
  isPrWeight: boolean;
  isPrVolume: boolean;
}

/**
 * Recalcula em ordem cronológica os flags `isPrWeight` e `isPrVolume`
 * para todas as séries de um exercício.
 *
 * Regras:
 * - Séries não concluídas (`completedAt == null`), de aquecimento (`warmup`),
 *   `drop` ou técnicas de micro-pausa nunca geram PR e não entram no histórico.
 * - A primeira série válida histórica estabelece a linha de base (`false, false`),
 *   alinhado ao comportamento da ActiveSessionScreen.
 * - Halteres aplicam fator 2× no cálculo de volume unitário.
 */
export function recalculateExercisePRFlags(
  sets: ChronologicalSetForPR[],
  equipment?: string | null
): RecalculatedPRFlag[] {
  const validHistory: PRCandidateSet[] = [];
  const results: RecalculatedPRFlag[] = [];

  for (const s of sets) {
    const weight = Number(s.weight) || 0;
    const reps = Number(s.reps) || 0;
    const isCompleted = s.completedAt !== null && s.completedAt !== undefined;

    if (
      !isCompleted ||
      weight <= 0 ||
      reps <= 0 ||
      !canGeneratePR({ type: s.type ?? undefined, isWarmup: s.isWarmup })
    ) {
      results.push({ id: s.id, isPrWeight: false, isPrVolume: false });
      continue;
    }

    const evaluated = evaluatePR(validHistory, s, {
      firstSetIsPr: false,
      equipment,
    });
    validHistory.push({ weight, reps, type: s.type, isWarmup: s.isWarmup });
    results.push({ id: s.id, ...evaluated });
  }

  return results;
}
