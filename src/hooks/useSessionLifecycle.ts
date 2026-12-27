export interface ActionLock {
  tryAcquire: () => boolean;
  release: () => void;
  isLocked: () => boolean;
}

/**
 * Guarda síncrona de reentrância para ações críticas de saída da sessão
 * (concluir / descartar), impedindo duplo disparo antes do re-render.
 */
export function createActionLock(): ActionLock {
  let locked = false;
  return {
    tryAcquire: () => {
      if (locked) return false;
      locked = true;
      return true;
    },
    release: () => {
      locked = false;
    },
    isLocked: () => locked,
  };
}

/**
 * Permite abrir/reabrir no `ActiveSessionScreen` apenas sessões em andamento.
 */
export function isSessionOpenableStatus(status: string | null | undefined): boolean {
  return status === 'in_progress';
}

export interface RemovedExerciseCleanup {
  shouldClearTechnique: boolean;
  shouldClearRest: boolean;
}

/**
 * Determina se a técnica ativa e/ou o descanso em andamento devem ser limpos
 * ao remover um exercício inteiro da sessão.
 */
export function resolveRemovedExerciseCleanup(
  removedSetIds: Iterable<string>,
  activeTechniqueSetId: string | null,
  restTriggeredBySetId: string | null
): RemovedExerciseCleanup {
  const removed = new Set(removedSetIds);
  return {
    shouldClearTechnique: Boolean(activeTechniqueSetId && removed.has(activeTechniqueSetId)),
    shouldClearRest: Boolean(restTriggeredBySetId && removed.has(restTriggeredBySetId)),
  };
}
