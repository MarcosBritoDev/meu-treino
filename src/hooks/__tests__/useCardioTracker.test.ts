import { describe, expect, it, vi } from 'vitest';
import { createRunIdGuard } from '../../domain/cardioDetector';

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe('useCardioTracker runIdRef cancellation', () => {
  it('cancela attachment assíncrono quando reset() ocorre durante diálogo de permissão', async () => {
    const guard = createRunIdGuard();
    const permissionDeferred = createDeferred<{ granted: boolean }>();
    const addListener = vi.fn(() => ({ remove: vi.fn() }));
    const onStarted = vi.fn();

    const attachSensorForModality = async (runId: number) => {
      const isStale = () => !guard.isCurrent(runId);
      const permission = await permissionDeferred.promise;
      if (isStale()) return 'stale';
      if (!permission.granted) return 'denied';
      addListener();
      return 'attached';
    };

    const start = async () => {
      const runId = guard.next();
      const outcome = await attachSensorForModality(runId);
      if (!guard.isCurrent(runId) || outcome !== 'attached') return;
      onStarted();
    };

    const reset = () => {
      guard.cancel();
    };

    const startPromise = start();
    reset();
    permissionDeferred.resolve({ granted: true });
    await startPromise;

    expect(addListener).not.toHaveBeenCalled();
    expect(onStarted).not.toHaveBeenCalled();
  });

  it('cancela attachment assíncrono quando finish() ocorre durante diálogo de permissão', async () => {
    const guard = createRunIdGuard();
    const permissionDeferred = createDeferred<{ granted: boolean }>();
    const cleanup = vi.fn();
    const sub = { remove: cleanup };
    const setStatusRunning = vi.fn();

    const runId = guard.next();
    const attachTask = (async () => {
      await permissionDeferred.promise;
      if (!guard.isCurrent(runId)) {
        sub.remove();
        return;
      }
      setStatusRunning();
    })();

    // Usuário finaliza enquanto a permissão ainda estava pendente
    guard.cancel();
    permissionDeferred.resolve({ granted: true });
    await attachTask;

    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(setStatusRunning).not.toHaveBeenCalled();
  });

  it('permite nova tentativa após cancelamento sem interferência do run anterior', async () => {
    const guard = createRunIdGuard();
    const firstPermission = createDeferred<{ granted: boolean }>();
    const secondPermission = createDeferred<{ granted: boolean }>();
    const events: string[] = [];

    const runFlow = async (label: string, perm: Promise<{ granted: boolean }>) => {
      const runId = guard.next();
      await perm;
      if (!guard.isCurrent(runId)) {
        events.push(`${label}:cancelled`);
        return;
      }
      events.push(`${label}:attached`);
    };

    const first = runFlow('first', firstPermission.promise);
    const second = runFlow('second', secondPermission.promise);

    secondPermission.resolve({ granted: true });
    firstPermission.resolve({ granted: true });
    await Promise.all([first, second]);

    expect(events).toContain('second:attached');
    expect(events).toContain('first:cancelled');
  });
});
