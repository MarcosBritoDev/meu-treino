import { shouldStopMyoReps, type MyoRepsConfig } from '../../domain/techniqueMath';

export type HandsFreePhase = 'prep' | 'work' | 'rest' | 'review';

export interface HandsFreeState {
  phase: HandsFreePhase;
  endAt: number;
  subReps: number[];
  paused: boolean;
}

export interface HandsFreeConfig {
  totalBlocks: number;
  workDurationSec: number;
  intraRestSec: number;
  targetBlockReps: number;
}

export interface HandsFreeTransition {
  phase: HandsFreePhase;
  endAt: number;
  remainingSec: number;
  subReps: number[];
  completedBlocks: number;
  enteredRest: boolean;
  endedRest: boolean;
  enteredWork: boolean;
  reachedReview: boolean;
  advanced: boolean;
}

/**
 * Avança a máquina de estados do modo Mãos Livres com base no timestamp real (`now`).
 * Em caso de salto de tempo (retorno de background longo), percorre todas as fases vencidas
 * preservando o timestamp de expiração de cada fase até alcançar uma fase ainda em andamento
 * ou a conclusão em `'review'`.
 */
export function advanceHandsFreeState(
  state: HandsFreeState,
  config: HandsFreeConfig,
  now: number
): HandsFreeTransition {
  let phase: HandsFreePhase = state.phase;
  let endAt = state.endAt;
  let subReps = state.subReps;
  let completedBlocks = 0;
  let enteredRest = false;
  let endedRest = false;
  let enteredWork = false;
  let reachedReview = false;
  let advanced = false;

  if (state.paused || phase === 'review') {
    const remainingSec =
      phase === 'review' ? 0 : Math.max(0, Math.ceil((endAt - now) / 1000));
    return {
      phase,
      endAt,
      remainingSec,
      subReps,
      completedBlocks,
      enteredRest,
      endedRest,
      enteredWork,
      reachedReview,
      advanced,
    };
  }

  const workMs = Math.max(0, config.workDurationSec * 1000);
  const restMs = Math.max(0, config.intraRestSec * 1000);

  while (now >= endAt) {
    advanced = true;

    if (phase === 'prep') {
      phase = 'work';
      endAt += workMs;
      enteredWork = true;
      if (workMs <= 0) break;
    } else if (phase === 'rest') {
      phase = 'work';
      endAt += workMs;
      endedRest = true;
      enteredWork = true;
      if (workMs <= 0) break;
    } else if (phase === 'work') {
      const nextSubReps = [...subReps, config.targetBlockReps];
      subReps = nextSubReps;
      completedBlocks += 1;

      if (nextSubReps.length >= config.totalBlocks) {
        phase = 'review';
        endAt = 0;
        reachedReview = true;
        break;
      }

      phase = 'rest';
      endAt += restMs;
      enteredRest = true;
      if (restMs <= 0) break;
    }
  }

  const remainingSec =
    phase === 'review' ? 0 : Math.max(0, Math.ceil((endAt - now) / 1000));

  return {
    phase,
    endAt,
    remainingSec,
    subReps,
    completedBlocks,
    enteredRest,
    endedRest,
    enteredWork,
    reachedReview,
    advanced,
  };
}

export interface ManualRestReconcileResult {
  expired: boolean;
  remainingSec: number;
  progress: number;
}

/**
 * Reconcilia o tempo restante e o progresso (0..1) do descanso manual usando timestamp real.
 */
export function reconcileManualRest(
  endAt: number,
  totalSec: number,
  now: number
): ManualRestReconcileResult {
  if (endAt <= 0 || now >= endAt) {
    return {
      expired: true,
      remainingSec: 0,
      progress: 0,
    };
  }

  const msLeft = endAt - now;
  const remainingSec = Math.max(0, Math.ceil(msLeft / 1000));
  const safeTotalMs = Math.max(1, totalSec * 1000);
  const progress = Math.max(0, Math.min(1, msLeft / safeTotalMs));

  return {
    expired: false,
    remainingSec,
    progress,
  };
}

export interface ManualMainPressInput {
  currentSubReps: number[];
  stepperValue: number;
  setType: string;
  isFixedTotal: boolean;
  totalBlocks: number;
  myoRepsCfg: MyoRepsConfig | null;
}

export type ManualMainPressOutcome =
  | { action: 'noop' }
  | { action: 'finish'; finalSubReps: number[]; stoppedByMin: boolean }
  | { action: 'save_and_rest'; nextSubReps: number[] };

/**
 * Resolve o clique principal do modo manual a partir do snapshot mais recente (`subRepsRef.current`),
 * evitando stale closure e registros duplicados além do teto da técnica.
 */
export function resolveManualMainPress(
  input: ManualMainPressInput
): ManualMainPressOutcome {
  const { currentSubReps, stepperValue, setType, isFixedTotal, totalBlocks, myoRepsCfg } =
    input;

  const isAtFixedCap = isFixedTotal && currentSubReps.length >= totalBlocks;
  const isMyoAtCap =
    setType === 'myo_reps' &&
    (shouldStopMyoReps(myoRepsCfg, currentSubReps) ||
      currentSubReps.length >= totalBlocks);

  if (isAtFixedCap || isMyoAtCap) {
    return { action: 'noop' };
  }

  const currentBlockIdx = currentSubReps.length;
  const myoMinTarget = myoRepsCfg?.mini_target_reps || 4;
  const isMyoRepsBelowMin =
    setType === 'myo_reps' &&
    currentBlockIdx >= 1 &&
    myoRepsCfg !== null &&
    stepperValue < myoMinTarget;

  const isLastAllowedBlock =
    (isFixedTotal || setType === 'myo_reps') && currentBlockIdx >= totalBlocks - 1;

  const nextSubReps = [...currentSubReps, stepperValue];

  if (isMyoRepsBelowMin) {
    return { action: 'finish', finalSubReps: nextSubReps, stoppedByMin: true };
  }
  if (isLastAllowedBlock) {
    return { action: 'finish', finalSubReps: nextSubReps, stoppedByMin: false };
  }
  return { action: 'save_and_rest', nextSubReps };
}
