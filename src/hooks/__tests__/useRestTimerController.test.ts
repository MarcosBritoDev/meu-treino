import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  scheduleMock,
  cancelMock,
  runSyncMock,
} = vi.hoisted(() => ({
  scheduleMock: vi.fn().mockResolvedValue(undefined),
  cancelMock: vi.fn().mockResolvedValue(undefined),
  runSyncMock: vi.fn(),
}));

vi.mock('../../utils/restNotifications', () => ({
  scheduleRestNotification: scheduleMock,
  cancelRestNotification: cancelMock,
}));

vi.mock('../../db/client', () => ({
  getExpoDb: () => ({
    runSync: runSyncMock,
    getAllSync: vi.fn(() => []),
  }),
}));

import { useRestTimerStore } from '../../store/useRestTimerStore';
import { createRestFinishGuard, createRestTimerController } from '../useRestTimerController';

describe('createRestTimerController', () => {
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

  it('startRest seguido de clearRest imediato limpa a store e cancela a notificação', () => {
    const controller = createRestTimerController();
    const now = 2_000_000;

    controller.startRest({
      sessionId: 'sess-1',
      durationSeconds: 90,
      label: 'Descanso',
      exerciseName: 'Supino Reto',
      nextSetNumber: 2,
      triggeredBySetId: 'set-1',
      restAlert: 'both',
      now,
    });
    expect(useRestTimerStore.getState().restEndsAt).toBe(now + 90_000);
    expect(scheduleMock).toHaveBeenCalledTimes(1);

    controller.clearRest();
    expect(useRestTimerStore.getState().restEndsAt).toBeNull();
    expect(cancelMock).toHaveBeenCalledTimes(1);
  });

  it('pausar e retomar sessão congela o descanso restante, cancela e reagenda notificação', () => {
    const controller = createRestTimerController();
    const t0 = 3_000_000;

    controller.startRest({
      sessionId: 'sess-1',
      durationSeconds: 60,
      label: 'Descanso',
      exerciseName: 'Agachamento',
      nextSetNumber: 3,
      restAlert: 'vibrate',
      now: t0,
    });
    scheduleMock.mockClear();

    // Pausa 15s depois (restam 45s)
    const pausedMs = controller.pauseRest(t0 + 15_000);
    expect(pausedMs).toBe(45_000);
    expect(useRestTimerStore.getState().restEndsAt).toBeNull();
    expect(useRestTimerStore.getState().pausedRemainingMs).toBe(45_000);
    expect(cancelMock).toHaveBeenCalledTimes(1);

    // Retoma 25s depois (novo fim = t0 + 40s + 45s = t0 + 85s)
    const resumedEnd = controller.resumeRest('vibrate', t0 + 40_000);
    expect(resumedEnd).toBe(t0 + 85_000);
    expect(useRestTimerStore.getState().restEndsAt).toBe(t0 + 85_000);
    expect(scheduleMock).toHaveBeenCalledWith(
      t0 + 85_000,
      expect.objectContaining({
        exerciseName: 'Agachamento',
        nextSetNumber: 3,
        label: 'Descanso',
        sessionId: 'sess-1',
      }),
      'vibrate'
    );
  });

  it('adjustRest(-15) atualiza totalSeconds, restEndsAt e reagenda notificação', () => {
    const controller = createRestTimerController();
    const t0 = 4_000_000;

    controller.startRest({
      sessionId: 'sess-1',
      durationSeconds: 90,
      restAlert: 'sound',
      now: t0,
    });
    scheduleMock.mockClear();

    const nextEnd = controller.adjustRest(-15, 'sound', t0 + 5_000);
    expect(nextEnd).toBe(t0 + 75_000);
    expect(useRestTimerStore.getState().totalSeconds).toBe(75);
    expect(scheduleMock).toHaveBeenCalledTimes(1);
  });
});

describe('createRestFinishGuard', () => {
  it('dispara no máximo uma vez para o mesmo restEndsAt', () => {
    const guard = createRestFinishGuard();
    const ts = 5_000_000;

    expect(guard.shouldFire(ts)).toBe(true);
    expect(guard.shouldFire(ts)).toBe(false);
    expect(guard.shouldFire(ts)).toBe(false);

    // Novo ciclo de descanso (timestamp diferente) volta a disparar uma vez
    expect(guard.shouldFire(ts + 60_000)).toBe(true);
    expect(guard.shouldFire(ts + 60_000)).toBe(false);

    // Reset (restEndsAt null) permite disparar novamente se rearmado
    guard.reset();
    expect(guard.shouldFire(ts + 60_000)).toBe(true);
  });
});
