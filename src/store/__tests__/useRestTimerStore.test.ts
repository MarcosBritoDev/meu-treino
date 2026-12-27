import { beforeEach, describe, expect, it, vi } from 'vitest';

const runSyncMock = vi.fn();

vi.mock('../../db/client', () => ({
  getExpoDb: () => ({
    runSync: runSyncMock,
    getAllSync: vi.fn(() => []),
  }),
}));

import { useRestTimerStore } from '../useRestTimerStore';

describe('useRestTimerStore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRestTimerStore.setState({
      sessionId: null,
      restEndsAt: null,
      pausedRemainingMs: null,
      totalSeconds: 90,
      label: 'Descanso',
      exerciseName: null,
      nextSetNumber: null,
      triggeredBySetId: null,
    });
  });

  it('adjustRest(-15) reduz totalSeconds e restEndsAt sem valores negativos', () => {
    const now = 1_000_000;
    const end = useRestTimerStore.getState().startRest({
      sessionId: 'sess-1',
      durationSeconds: 90,
      now,
    });
    expect(end).toBe(now + 90_000);

    const nextEnd = useRestTimerStore.getState().adjustRest(-15, now + 10_000);
    const state = useRestTimerStore.getState();

    expect(nextEnd).toBe(now + 75_000);
    expect(state.restEndsAt).toBe(now + 75_000);
    expect(state.totalSeconds).toBe(75);
  });

  it('adjustRest(-15) limpa o descanso quando o resultado ficaria <= now', () => {
    const now = 1_000_000;
    useRestTimerStore.getState().startRest({
      sessionId: 'sess-1',
      durationSeconds: 10,
      now,
    });

    const nextEnd = useRestTimerStore.getState().adjustRest(-15, now);
    const state = useRestTimerStore.getState();

    expect(nextEnd).toBeNull();
    expect(state.restEndsAt).toBeNull();
    expect(state.totalSeconds).toBeGreaterThanOrEqual(1);
  });

  it('pauseRest congela o restante e resumeRest restaura restEndsAt a partir do instante de retomada', () => {
    const t0 = 1_000_000;
    useRestTimerStore.getState().startRest({
      sessionId: 'sess-1',
      durationSeconds: 60,
      label: 'Descanso',
      exerciseName: 'Supino Reto',
      nextSetNumber: 2,
      triggeredBySetId: 'set-1',
      now: t0,
    });

    // Pausa após 20s -> restam 40s
    const pausedMs = useRestTimerStore.getState().pauseRest(t0 + 20_000);
    expect(pausedMs).toBe(40_000);
    expect(useRestTimerStore.getState().restEndsAt).toBeNull();
    expect(useRestTimerStore.getState().pausedRemainingMs).toBe(40_000);

    // Retoma 30s depois -> restEndsAt deve ser t0 + 50s + 40s = t0 + 90s
    const resumedEnd = useRestTimerStore.getState().resumeRest(t0 + 50_000);
    expect(resumedEnd).toBe(t0 + 90_000);
    expect(useRestTimerStore.getState().restEndsAt).toBe(t0 + 90_000);
    expect(useRestTimerStore.getState().pausedRemainingMs).toBeNull();
  });

  it('pauseRest limpa tudo se o descanso já estiver expirado', () => {
    const t0 = 1_000_000;
    useRestTimerStore.getState().startRest({
      sessionId: 'sess-1',
      durationSeconds: 10,
      now: t0,
    });

    const pausedMs = useRestTimerStore.getState().pauseRest(t0 + 12_000);
    expect(pausedMs).toBeNull();
    expect(useRestTimerStore.getState().restEndsAt).toBeNull();
    expect(useRestTimerStore.getState().pausedRemainingMs).toBeNull();
  });
});
