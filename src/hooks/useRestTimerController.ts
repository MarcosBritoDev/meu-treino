import { useMemo } from 'react';
import { useRestTimerStore } from '../store/useRestTimerStore';
import {
  cancelRestNotification,
  scheduleRestNotification,
} from '../utils/restNotifications';

export interface StartRestControllerParams {
  sessionId: string | null;
  durationSeconds: number;
  label?: string;
  exerciseName?: string | null;
  nextSetNumber?: number | null;
  triggeredBySetId?: string | null;
  restAlert: string;
  now?: number;
}

export interface RestTimerController {
  startRest: (params: StartRestControllerParams) => number;
  adjustRest: (deltaSeconds: number, restAlert: string, now?: number) => number | null;
  pauseRest: (now?: number) => number | null;
  resumeRest: (restAlert: string, now?: number) => number | null;
  clearRest: () => void;
}

/**
 * Controller imperativo que coordena a store de descanso e as notificações nativas
 * em um único ponto, facilitando testes unitários sem montar a tela.
 */
export function createRestTimerController(): RestTimerController {
  return {
    startRest: ({
      sessionId,
      durationSeconds,
      label = 'Descanso',
      exerciseName = null,
      nextSetNumber = null,
      triggeredBySetId = null,
      restAlert,
      now,
    }) => {
      const endTs = useRestTimerStore.getState().startRest({
        sessionId,
        durationSeconds,
        label,
        exerciseName,
        nextSetNumber,
        triggeredBySetId,
        now,
      });
      void scheduleRestNotification(
        endTs,
        {
          sessionId,
          exerciseName,
          nextSetNumber,
          label,
        },
        restAlert
      );
      return endTs;
    },

    adjustRest: (deltaSeconds, restAlert, now = Date.now()) => {
      const store = useRestTimerStore.getState();
      const nextEnd = store.adjustRest(deltaSeconds, now);
      if (nextEnd !== null && nextEnd > now) {
        void scheduleRestNotification(
          nextEnd,
          {
            sessionId: store.sessionId,
            exerciseName: store.exerciseName,
            nextSetNumber: store.nextSetNumber,
            label: store.label,
          },
          restAlert
        );
      } else {
        void cancelRestNotification();
      }
      return nextEnd;
    },

    pauseRest: (now = Date.now()) => {
      const pausedRemainingMs = useRestTimerStore.getState().pauseRest(now);
      void cancelRestNotification();
      return pausedRemainingMs;
    },

    resumeRest: (restAlert, now = Date.now()) => {
      const store = useRestTimerStore.getState();
      const resumedEnd = store.resumeRest(now);
      if (resumedEnd !== null && resumedEnd > now) {
        void scheduleRestNotification(
          resumedEnd,
          {
            sessionId: store.sessionId,
            exerciseName: store.exerciseName,
            nextSetNumber: store.nextSetNumber,
            label: store.label,
          },
          restAlert
        );
      } else {
        void cancelRestNotification();
      }
      return resumedEnd;
    },

    clearRest: () => {
      useRestTimerStore.getState().clearRest();
      void cancelRestNotification();
    },
  };
}

export interface RestFinishGuard {
  shouldFire: (restEndsAt: number) => boolean;
  reset: () => void;
}

/**
 * Garante que `onRestFinished` dispare no máximo uma vez por ciclo de descanso
 * (identificado pelo timestamp `restEndsAt`), mesmo com múltiplos ticks ou remount.
 */
export function createRestFinishGuard(): RestFinishGuard {
  let lastFinishedRestEndsAt: number | null = null;
  return {
    shouldFire: (restEndsAt: number) => {
      if (lastFinishedRestEndsAt === restEndsAt) {
        return false;
      }
      lastFinishedRestEndsAt = restEndsAt;
      return true;
    },
    reset: () => {
      lastFinishedRestEndsAt = null;
    },
  };
}

export function useRestTimerController(): RestTimerController {
  return useMemo(() => createRestTimerController(), []);
}
