import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  advanceHandsFreeState,
  reconcileManualRest,
  resolveManualMainPress,
  type HandsFreeConfig,
} from '../techniqueDockHelpers';
import { DEFAULT_MYO_REPS_CONFIG } from '../../../domain/techniqueMath';

describe('techniqueDockHelpers (Slice 4)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('advanceHandsFreeState', () => {
    const clusterCfg: HandsFreeConfig = {
      totalBlocks: 4,
      workDurationSec: 6,
      intraRestSec: 15,
      targetBlockReps: 2,
    };

    it('keeps current phase and returns ceil remaining seconds when not expired', () => {
      vi.useFakeTimers();
      vi.setSystemTime(1_500);

      const res = advanceHandsFreeState(
        { phase: 'prep', endAt: 3_000, subReps: [], paused: false },
        clusterCfg,
        Date.now()
      );

      expect(res.advanced).toBe(false);
      expect(res.phase).toBe('prep');
      expect(res.endAt).toBe(3_000);
      expect(res.remainingSec).toBe(2);
      expect(res.subReps).toEqual([]);
      expect(res.completedBlocks).toBe(0);
    });

    it('does not advance when paused or already in review', () => {
      const pausedRes = advanceHandsFreeState(
        { phase: 'work', endAt: 3_000, subReps: [2], paused: true },
        clusterCfg,
        99_000
      );
      expect(pausedRes.advanced).toBe(false);
      expect(pausedRes.phase).toBe('work');
      expect(pausedRes.subReps).toEqual([2]);

      const reviewRes = advanceHandsFreeState(
        { phase: 'review', endAt: 0, subReps: [2, 2, 2, 2], paused: false },
        clusterCfg,
        99_000
      );
      expect(reviewRes.advanced).toBe(false);
      expect(reviewRes.phase).toBe('review');
      expect(reviewRes.remainingSec).toBe(0);
    });

    it('advances a single expired phase preserving elapsed overshoot timestamp', () => {
      vi.useFakeTimers();
      // prep ended at 3_000, now is 4_200 (1.2s already spent inside work)
      vi.setSystemTime(4_200);

      const res = advanceHandsFreeState(
        { phase: 'prep', endAt: 3_000, subReps: [], paused: false },
        clusterCfg,
        Date.now()
      );

      expect(res.advanced).toBe(true);
      expect(res.phase).toBe('work');
      expect(res.enteredWork).toBe(true);
      expect(res.enteredRest).toBe(false);
      expect(res.endAt).toBe(9_000); // 3_000 + 6_000 (not 4_200 + 6_000)
      expect(res.remainingSec).toBe(5);
      expect(res.subReps).toEqual([]);
    });

    it('advances across multiple expired phases during background jump', () => {
      vi.useFakeTimers();
      // t=0..3s prep, t=3..9s work(B1), t=9..24s rest, t=24..30s work(B2), t=30..45s rest
      // At t=35_000 -> should have completed B1 and B2, and be inside rest with 10s left
      vi.setSystemTime(35_000);

      const res = advanceHandsFreeState(
        { phase: 'prep', endAt: 3_000, subReps: [], paused: false },
        clusterCfg,
        Date.now()
      );

      expect(res.advanced).toBe(true);
      expect(res.phase).toBe('rest');
      expect(res.subReps).toEqual([2, 2]);
      expect(res.completedBlocks).toBe(2);
      expect(res.enteredRest).toBe(true);
      expect(res.endedRest).toBe(true);
      expect(res.enteredWork).toBe(true);
      expect(res.reachedReview).toBe(false);
      expect(res.endAt).toBe(45_000);
      expect(res.remainingSec).toBe(10);
    });

    it('completes all remaining blocks and transitions to review after long background jump', () => {
      vi.useFakeTimers();
      vi.setSystemTime(200_000);

      const res = advanceHandsFreeState(
        { phase: 'work', endAt: 9_000, subReps: [2], paused: false },
        clusterCfg,
        Date.now()
      );

      expect(res.advanced).toBe(true);
      expect(res.phase).toBe('review');
      expect(res.endAt).toBe(0);
      expect(res.remainingSec).toBe(0);
      expect(res.subReps).toEqual([2, 2, 2, 2]);
      expect(res.completedBlocks).toBe(3);
      expect(res.reachedReview).toBe(true);
    });
  });

  describe('reconcileManualRest', () => {
    it('returns remaining seconds and progress while rest is still running', () => {
      vi.useFakeTimers();
      vi.setSystemTime(10_500);

      const res = reconcileManualRest(20_000, 15, Date.now());

      expect(res.expired).toBe(false);
      expect(res.remainingSec).toBe(10); // ceil(9_500 / 1000)
      expect(res.progress).toBeCloseTo(9_500 / 15_000, 4);
    });

    it('returns expired=true and zeros when rest has already finished in background', () => {
      vi.useFakeTimers();
      vi.setSystemTime(25_000);

      const res = reconcileManualRest(20_000, 15, Date.now());

      expect(res).toEqual({
        expired: true,
        remainingSec: 0,
        progress: 0,
      });
    });

    it('treats endAt <= 0 as expired', () => {
      expect(reconcileManualRest(0, 15, 1_000)).toEqual({
        expired: true,
        remainingSec: 0,
        progress: 0,
      });
    });
  });

  describe('resolveManualMainPress', () => {
    it('prevents double tap from appending beyond fixed totalBlocks using latest ref snapshot', () => {
      // Simulate ref holding [2, 2, 2] on first tap of a 4-block cluster
      const refSnapshot = [2, 2, 2];
      const first = resolveManualMainPress({
        currentSubReps: refSnapshot,
        stepperValue: 2,
        setType: 'cluster',
        isFixedTotal: true,
        totalBlocks: 4,
        myoRepsCfg: null,
      });

      expect(first).toEqual({
        action: 'finish',
        finalSubReps: [2, 2, 2, 2],
        stoppedByMin: false,
      });

      // Second rapid tap sees updated ref snapshot [2, 2, 2, 2]
      const updatedRef = first.action === 'finish' ? first.finalSubReps : refSnapshot;
      const second = resolveManualMainPress({
        currentSubReps: updatedRef,
        stepperValue: 2,
        setType: 'cluster',
        isFixedTotal: true,
        totalBlocks: 4,
        myoRepsCfg: null,
      });

      expect(second).toEqual({ action: 'noop' });
    });

    it('saves and rests using latest ref snapshot on consecutive rapid taps before re-render', () => {
      const first = resolveManualMainPress({
        currentSubReps: [],
        stepperValue: 2,
        setType: 'cluster',
        isFixedTotal: true,
        totalBlocks: 4,
        myoRepsCfg: null,
      });
      expect(first).toEqual({ action: 'save_and_rest', nextSubReps: [2] });

      const second = resolveManualMainPress({
        currentSubReps: first.action === 'save_and_rest' ? first.nextSubReps : [],
        stepperValue: 3,
        setType: 'cluster',
        isFixedTotal: true,
        totalBlocks: 4,
        myoRepsCfg: null,
      });
      expect(second).toEqual({ action: 'save_and_rest', nextSubReps: [2, 3] });
    });

    it('stops myo_reps early with stoppedByMin=true when mini-set falls below target', () => {
      const res = resolveManualMainPress({
        currentSubReps: [15],
        stepperValue: 2,
        setType: 'myo_reps',
        isFixedTotal: false,
        totalBlocks: 6,
        myoRepsCfg: { ...DEFAULT_MYO_REPS_CONFIG, mini_target_reps: 4 },
      });

      expect(res).toEqual({
        action: 'finish',
        finalSubReps: [15, 2],
        stoppedByMin: true,
      });
    });

    it('returns noop when myo_reps already stopped by min target', () => {
      const res = resolveManualMainPress({
        currentSubReps: [15, 2],
        stepperValue: 4,
        setType: 'myo_reps',
        isFixedTotal: false,
        totalBlocks: 6,
        myoRepsCfg: { ...DEFAULT_MYO_REPS_CONFIG, mini_target_reps: 4 },
      });

      expect(res).toEqual({ action: 'noop' });
    });
  });
});
