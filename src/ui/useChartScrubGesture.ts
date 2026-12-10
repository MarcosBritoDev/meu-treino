import { useCallback, useEffect, useRef } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import { usePanGesture } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

export interface UseChartScrubGestureOptions {
  pointCount: number;
  minPoints?: number;
  viewBoxWidth: number;
  chartStartX: number;
  chartEndX: number;
  selectedIndex: number | null;
  onSelectIndex: (index: number) => void;
}

function resolveChartIndexWorklet(
  x: number,
  count: number,
  widthPx: number,
  viewBoxWidth: number,
  chartStartX: number,
  chartEndX: number
): number {
  'worklet';
  if (count <= 0 || widthPx <= 0 || !Number.isFinite(x)) return -1;
  if (count === 1) return 0;
  const svgX = (x / widthPx) * viewBoxWidth;
  const span = chartEndX - chartStartX;
  const ratio = span > 0 ? (svgX - chartStartX) / span : 0;
  const clamped = Math.max(0, Math.min(1, ratio));
  const idx = Math.round(clamped * (count - 1));
  return Math.max(0, Math.min(count - 1, idx));
}

/**
 * Runs horizontal chart scrubbing on the UI thread via `usePanGesture` + shared values,
 * scheduling a React state update only when the snapped data-point index actually changes.
 */
export function useChartScrubGesture({
  pointCount,
  minPoints = 2,
  viewBoxWidth,
  chartStartX,
  chartEndX,
  selectedIndex,
  onSelectIndex,
}: UseChartScrubGestureOptions) {
  const chartWidthSV = useSharedValue(0);
  const pointCountSV = useSharedValue(pointCount);
  const selectedIndexSV = useSharedValue(selectedIndex ?? -1);
  const chartWidthPxRef = useRef(0);
  const pointCountRef = useRef(pointCount);
  const onSelectIndexRef = useRef(onSelectIndex);

  pointCountRef.current = pointCount;
  onSelectIndexRef.current = onSelectIndex;

  useEffect(() => {
    pointCountSV.set(pointCount);
  }, [pointCount, pointCountSV]);

  useEffect(() => {
    selectedIndexSV.set(selectedIndex ?? -1);
  }, [selectedIndex, selectedIndexSV]);

  const notifySelect = useCallback((idx: number) => {
    onSelectIndexRef.current(idx);
  }, []);

  const handleChartLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const width = e.nativeEvent.layout.width;
      chartWidthPxRef.current = width;
      chartWidthSV.set(width);
    },
    [chartWidthSV]
  );

  const getChartIndexFromLocationX = useCallback(
    (locationX: number): number | null => {
      const count = pointCountRef.current;
      const widthPx = chartWidthPxRef.current;
      if (count <= 0 || widthPx <= 0 || !Number.isFinite(locationX)) return null;
      if (count === 1) return 0;

      const svgX = (locationX / widthPx) * viewBoxWidth;
      const span = chartEndX - chartStartX;
      const ratio = span > 0 ? (svgX - chartStartX) / span : 0;
      const clamped = Math.max(0, Math.min(1, ratio));
      const idx = Math.round(clamped * (count - 1));
      return Math.max(0, Math.min(count - 1, idx));
    },
    [chartEndX, chartStartX, viewBoxWidth]
  );

  const panGesture = usePanGesture({
    enabled: pointCount >= minPoints,
    activeOffsetX: [-6, 6],
    failOffsetY: [-12, 12],
    onActivate: (e) => {
      'worklet';
      const idx = resolveChartIndexWorklet(
        e.x,
        pointCountSV.get(),
        chartWidthSV.get(),
        viewBoxWidth,
        chartStartX,
        chartEndX
      );
      if (idx >= 0 && idx !== selectedIndexSV.get()) {
        selectedIndexSV.set(idx);
        scheduleOnRN(notifySelect, idx);
      }
    },
    onUpdate: (e) => {
      'worklet';
      const idx = resolveChartIndexWorklet(
        e.x,
        pointCountSV.get(),
        chartWidthSV.get(),
        viewBoxWidth,
        chartStartX,
        chartEndX
      );
      if (idx >= 0 && idx !== selectedIndexSV.get()) {
        selectedIndexSV.set(idx);
        scheduleOnRN(notifySelect, idx);
      }
    },
  });

  return {
    panGesture,
    handleChartLayout,
    getChartIndexFromLocationX,
  };
}
