export type LogMode = 'table' | 'quick';

export interface QuickBarSyncState {
  lastSetId: string | null;
  lastWeightText: string | null;
  lastRepsText: string | null;
}

export interface QuickBarSyncInput {
  setId: string;
  weightText: string;
  repsText: string;
  isWeightFocused: boolean;
  isRepsFocused: boolean;
}

export interface QuickBarSyncResult {
  syncWeight: boolean;
  syncReps: boolean;
  nextState: QuickBarSyncState;
}

export function sanitizeRepsInput(value: string): string {
  return value.replace(/[^0-9]/g, '');
}

export function resolveQuickBarSync(
  prev: QuickBarSyncState,
  input: QuickBarSyncInput
): QuickBarSyncResult {
  if (prev.lastSetId !== input.setId) {
    return {
      syncWeight: true,
      syncReps: true,
      nextState: {
        lastSetId: input.setId,
        lastWeightText: input.weightText,
        lastRepsText: input.repsText,
      },
    };
  }

  const syncWeight = !input.isWeightFocused && input.weightText !== prev.lastWeightText;
  const syncReps = !input.isRepsFocused && input.repsText !== prev.lastRepsText;

  if (!syncWeight && !syncReps) {
    return {
      syncWeight: false,
      syncReps: false,
      nextState: prev,
    };
  }

  return {
    syncWeight,
    syncReps,
    nextState: {
      lastSetId: input.setId,
      lastWeightText: syncWeight ? input.weightText : prev.lastWeightText,
      lastRepsText: syncReps ? input.repsText : prev.lastRepsText,
    },
  };
}

export function shouldClearSelectionOnLogModeChange(
  prevLogMode: LogMode,
  nextLogMode: LogMode
): boolean {
  return prevLogMode !== nextLogMode;
}

export function openTechniqueDockWithFlush(
  setId: string,
  flushWeight: () => void,
  onOpenTechniqueDock?: (setId: string) => void
): void {
  flushWeight();
  onOpenTechniqueDock?.(setId);
}
