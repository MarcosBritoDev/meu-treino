import { describe, it, expect, vi } from 'vitest';
import {
  sanitizeRepsInput,
  resolveQuickBarSync,
  shouldClearSelectionOnLogModeChange,
  openTechniqueDockWithFlush,
} from '../setTableHelpers';

describe('SetTable Slice 3 helpers', () => {
  describe('sanitizeRepsInput', () => {
    it('keeps only ASCII digits and removes punctuation, spaces, and letters', () => {
      expect(sanitizeRepsInput('12')).toBe('12');
      expect(sanitizeRepsInput('12.5')).toBe('125');
      expect(sanitizeRepsInput('10,')).toBe('10');
      expect(sanitizeRepsInput(' 8 reps! ')).toBe('8');
      expect(sanitizeRepsInput('-3')).toBe('3');
      expect(sanitizeRepsInput('abc')).toBe('');
      expect(sanitizeRepsInput('')).toBe('');
    });
  });

  describe('resolveQuickBarSync', () => {
    it('always resyncs both weight and reps when set.id changes', () => {
      const result = resolveQuickBarSync(
        {
          lastSetId: 's1',
          lastWeightText: '80',
          lastRepsText: '8',
        },
        {
          setId: 's2',
          weightText: '60',
          repsText: '12',
          isWeightFocused: true,
          isRepsFocused: true,
        }
      );

      expect(result).toEqual({
        syncWeight: true,
        syncReps: true,
        nextState: {
          lastSetId: 's2',
          lastWeightText: '60',
          lastRepsText: '12',
        },
      });
    });

    it('resyncs weight and reps when external values change on the same set.id and inputs are blurred', () => {
      const result = resolveQuickBarSync(
        {
          lastSetId: 's1',
          lastWeightText: '80',
          lastRepsText: '8',
        },
        {
          setId: 's1',
          weightText: '82,5',
          repsText: '10',
          isWeightFocused: false,
          isRepsFocused: false,
        }
      );

      expect(result).toEqual({
        syncWeight: true,
        syncReps: true,
        nextState: {
          lastSetId: 's1',
          lastWeightText: '82,5',
          lastRepsText: '10',
        },
      });
    });

    it('does not overwrite focused input when external value changes on the same set.id', () => {
      const result = resolveQuickBarSync(
        {
          lastSetId: 's1',
          lastWeightText: '80',
          lastRepsText: '8',
        },
        {
          setId: 's1',
          weightText: '85',
          repsText: '10',
          isWeightFocused: true,
          isRepsFocused: false,
        }
      );

      expect(result).toEqual({
        syncWeight: false,
        syncReps: true,
        nextState: {
          lastSetId: 's1',
          lastWeightText: '80',
          lastRepsText: '10',
        },
      });
    });

    it('does not sync when set.id and external values are unchanged', () => {
      const prev = {
        lastSetId: 's1',
        lastWeightText: '80',
        lastRepsText: '8',
      };
      const result = resolveQuickBarSync(prev, {
        setId: 's1',
        weightText: '80',
        repsText: '8',
        isWeightFocused: false,
        isRepsFocused: false,
      });

      expect(result).toEqual({
        syncWeight: false,
        syncReps: false,
        nextState: prev,
      });
    });
  });

  describe('shouldClearSelectionOnLogModeChange', () => {
    it('returns true when switching between table and quick modes', () => {
      expect(shouldClearSelectionOnLogModeChange('table', 'quick')).toBe(true);
      expect(shouldClearSelectionOnLogModeChange('quick', 'table')).toBe(true);
    });

    it('returns false when logMode stays the same', () => {
      expect(shouldClearSelectionOnLogModeChange('table', 'table')).toBe(false);
      expect(shouldClearSelectionOnLogModeChange('quick', 'quick')).toBe(false);
    });
  });

  describe('openTechniqueDockWithFlush', () => {
    it('flushes weight before invoking onOpenTechniqueDock', () => {
      const order: string[] = [];
      const flushWeight = vi.fn(() => {
        order.push('flush');
      });
      const onOpenTechniqueDock = vi.fn((setId: string) => {
        order.push(`open:${setId}`);
      });

      openTechniqueDockWithFlush('set-42', flushWeight, onOpenTechniqueDock);

      expect(flushWeight).toHaveBeenCalledTimes(1);
      expect(onOpenTechniqueDock).toHaveBeenCalledWith('set-42');
      expect(order).toEqual(['flush', 'open:set-42']);
    });

    it('still flushes weight when onOpenTechniqueDock is undefined', () => {
      const flushWeight = vi.fn();

      openTechniqueDockWithFlush('set-99', flushWeight, undefined);

      expect(flushWeight).toHaveBeenCalledTimes(1);
    });
  });
});
