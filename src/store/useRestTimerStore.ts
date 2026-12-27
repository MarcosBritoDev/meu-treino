import { create } from 'zustand';
import { getExpoDb } from '../db/client';

export interface StartRestParams {
  sessionId?: string | null;
  durationSeconds: number;
  label?: string;
  exerciseName?: string | null;
  nextSetNumber?: number | null;
  triggeredBySetId?: string | null;
  now?: number;
}

export interface HydrateRestParams {
  sessionId: string;
  restEndsAt: number | null;
  totalSeconds?: number;
  label?: string;
  exerciseName?: string | null;
  nextSetNumber?: number | null;
  triggeredBySetId?: string | null;
}

export interface RestTimerState {
  sessionId: string | null;
  restEndsAt: number | null;
  pausedRemainingMs: number | null;
  totalSeconds: number;
  label: string;
  exerciseName: string | null;
  nextSetNumber: number | null;
  triggeredBySetId: string | null;
  startRest: (params: StartRestParams) => number;
  hydrateRest: (params: HydrateRestParams) => void;
  adjustRest: (deltaSeconds: number, now?: number) => number | null;
  pauseRest: (now?: number) => number | null;
  resumeRest: (now?: number) => number | null;
  clearRest: () => void;
}

function persistRestToSessionDb(
  sessionId: string | null,
  restEndsAt: number | null,
  totalSeconds: number | null,
  label: string | null,
  triggeredBySetId: string | null
): void {
  if (!sessionId || sessionId === '__break_ui__') return;
  try {
    const rawDb = getExpoDb();
    rawDb.runSync(
      `UPDATE sessions
       SET rest_end_at = ?, rest_total_s = ?, rest_label = ?, rest_triggered_set_id = ?
       WHERE id = ?`,
      [restEndsAt, totalSeconds, label, triggeredBySetId, sessionId]
    );
  } catch {
    // Nunca interrompe o fluxo caso o DB ainda não esteja pronto em background/testes
  }
}

export const useRestTimerStore = create<RestTimerState>((set, get) => ({
  sessionId: null,
  restEndsAt: null,
  pausedRemainingMs: null,
  totalSeconds: 90,
  label: 'Descanso',
  exerciseName: null,
  nextSetNumber: null,
  triggeredBySetId: null,

  startRest: ({
    sessionId = get().sessionId,
    durationSeconds,
    label = 'Descanso',
    exerciseName = null,
    nextSetNumber = null,
    triggeredBySetId = null,
    now = Date.now(),
  }) => {
    const safeDuration = Math.max(1, Math.round(durationSeconds));
    const restEndsAt = now + safeDuration * 1000;

    set({
      sessionId: sessionId ?? null,
      restEndsAt,
      pausedRemainingMs: null,
      totalSeconds: safeDuration,
      label,
      exerciseName: exerciseName ?? null,
      nextSetNumber: nextSetNumber ?? null,
      triggeredBySetId: triggeredBySetId ?? null,
    });

    persistRestToSessionDb(sessionId ?? null, restEndsAt, safeDuration, label, triggeredBySetId);
    return restEndsAt;
  },

  hydrateRest: ({
    sessionId,
    restEndsAt,
    totalSeconds = 90,
    label = 'Descanso',
    exerciseName = null,
    nextSetNumber = null,
    triggeredBySetId = null,
  }) => {
    const now = Date.now();
    if (restEndsAt !== null && Number.isFinite(restEndsAt) && restEndsAt > now) {
      set({
        sessionId,
        restEndsAt,
        pausedRemainingMs: null,
        totalSeconds: Math.max(1, totalSeconds),
        label,
        exerciseName: exerciseName ?? null,
        nextSetNumber: nextSetNumber ?? null,
        triggeredBySetId: triggeredBySetId ?? null,
      });
      return;
    }

    set({
      sessionId,
      restEndsAt: null,
      pausedRemainingMs: null,
      totalSeconds: Math.max(1, totalSeconds),
      label: 'Descanso',
      exerciseName: null,
      nextSetNumber: null,
      triggeredBySetId: null,
    });

    if (restEndsAt != null) {
      persistRestToSessionDb(sessionId, null, null, null, null);
    }
  },

  adjustRest: (deltaSeconds, now = Date.now()) => {
    const state = get();
    const baseEnd = state.restEndsAt ?? now;
    const nextEnd = baseEnd + deltaSeconds * 1000;

    if (!Number.isFinite(nextEnd) || nextEnd <= now) {
      set({
        restEndsAt: null,
        pausedRemainingMs: null,
        triggeredBySetId: null,
        exerciseName: null,
        nextSetNumber: null,
      });
      persistRestToSessionDb(state.sessionId, null, null, null, null);
      return null;
    }

    const remainingAfterAdjustS = Math.max(1, Math.ceil((nextEnd - now) / 1000));
    const nextTotal =
      deltaSeconds > 0
        ? Math.max(remainingAfterAdjustS, state.totalSeconds + deltaSeconds)
        : Math.max(remainingAfterAdjustS, state.totalSeconds + deltaSeconds);

    set({
      restEndsAt: nextEnd,
      pausedRemainingMs: null,
      totalSeconds: Math.max(1, nextTotal),
    });

    persistRestToSessionDb(
      state.sessionId,
      nextEnd,
      Math.max(1, nextTotal),
      state.label,
      state.triggeredBySetId
    );
    return nextEnd;
  },

  pauseRest: (now = Date.now()) => {
    const state = get();
    if (state.restEndsAt === null) {
      return state.pausedRemainingMs;
    }
    const remainingMs = state.restEndsAt - now;
    if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
      set({
        restEndsAt: null,
        pausedRemainingMs: null,
        triggeredBySetId: null,
        exerciseName: null,
        nextSetNumber: null,
      });
      persistRestToSessionDb(state.sessionId, null, null, null, null);
      return null;
    }

    set({
      restEndsAt: null,
      pausedRemainingMs: remainingMs,
    });
    persistRestToSessionDb(state.sessionId, null, state.totalSeconds, state.label, state.triggeredBySetId);
    return remainingMs;
  },

  resumeRest: (now = Date.now()) => {
    const state = get();
    if (state.pausedRemainingMs === null) {
      return state.restEndsAt;
    }
    if (!Number.isFinite(state.pausedRemainingMs) || state.pausedRemainingMs <= 0) {
      set({
        restEndsAt: null,
        pausedRemainingMs: null,
        triggeredBySetId: null,
        exerciseName: null,
        nextSetNumber: null,
      });
      persistRestToSessionDb(state.sessionId, null, null, null, null);
      return null;
    }

    const nextEnd = now + state.pausedRemainingMs;
    set({
      restEndsAt: nextEnd,
      pausedRemainingMs: null,
    });
    persistRestToSessionDb(state.sessionId, nextEnd, state.totalSeconds, state.label, state.triggeredBySetId);
    return nextEnd;
  },

  clearRest: () => {
    const { sessionId } = get();
    set({
      restEndsAt: null,
      pausedRemainingMs: null,
      triggeredBySetId: null,
      exerciseName: null,
      nextSetNumber: null,
    });
    persistRestToSessionDb(sessionId, null, null, null, null);
  },
}));
