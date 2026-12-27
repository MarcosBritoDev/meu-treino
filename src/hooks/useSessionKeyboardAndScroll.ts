import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Platform } from 'react-native';
import type { FlashListRef } from '@shopify/flash-list';
import type { ActiveExerciseItem, ActiveSetItem } from '../domain/activeSessionMutations';

const MINI_DOCK_HEIGHT = 96;
const SHEET_DOCK_HEIGHT = 400;
const REST_TIMER_HEIGHT = 136;

interface UseSessionKeyboardAndScrollParams {
  exercises: ActiveExerciseItem[];
  activeTechniqueSetId: string | null;
  activeTechniqueEntry: { exercise: ActiveExerciseItem; set: ActiveSetItem } | null;
  techniqueDockMode: 'sheet' | 'mini';
  isTechniqueSheetOpen: boolean;
  restActive: boolean;
  insetsTop: number;
  insetsBottom: number;
  windowHeight: number;
  reducedMotion: boolean;
}

export function useSessionKeyboardAndScroll({
  exercises,
  activeTechniqueSetId,
  activeTechniqueEntry,
  techniqueDockMode,
  isTechniqueSheetOpen,
  restActive,
  insetsTop,
  insetsBottom,
  windowHeight,
  reducedMotion,
}: UseSessionKeyboardAndScrollParams) {
  const [measuredRestHeight, setMeasuredRestHeight] = useState<number>(0);
  const [miniDockHeight, setMiniDockHeight] = useState<number>(MINI_DOCK_HEIGHT);
  const [measuredSheetHeight, setMeasuredSheetHeight] = useState<number>(0);
  const [sheetMaxHeightOverride, setSheetMaxHeightOverride] = useState<number | null>(null);
  const [scrollViewportHeight, setScrollViewportHeight] = useState<number>(0);
  const [keyboardHeight, setKeyboardHeight] = useState<number>(0);

  const flashListRef = useRef<FlashListRef<ActiveExerciseItem>>(null);
  const currentScrollYRef = useRef<number>(0);
  const exerciseLayoutsRef = useRef<Record<string, { y: number; height: number }>>({});
  const pendingScrollSetIdRef = useRef<string | null>(null);
  const keyboardHeightRef = useRef<number>(0);
  const focusedInputRef = useRef<{ exerciseId: string; setId: string; node: any } | null>(null);
  const focusScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (isTechniqueSheetOpen && activeTechniqueSetId) {
      pendingScrollSetIdRef.current = activeTechniqueSetId;
      setSheetMaxHeightOverride(null);
    } else {
      pendingScrollSetIdRef.current = null;
      setMeasuredSheetHeight(0);
      setSheetMaxHeightOverride(null);
    }
  }, [isTechniqueSheetOpen, activeTechniqueSetId]);

  useEffect(() => {
    if (!restActive) {
      setMeasuredRestHeight(0);
    }
  }, [restActive]);

  useEffect(() => {
    if (
      !isTechniqueSheetOpen ||
      !activeTechniqueEntry ||
      measuredSheetHeight <= 0 ||
      scrollViewportHeight <= 0
    ) {
      return;
    }

    const targetSetId = activeTechniqueEntry.set.id;
    if (pendingScrollSetIdRef.current !== targetSetId) {
      return;
    }

    const { exercise, set } = activeTechniqueEntry;
    const exIdx = exercises.findIndex((e) => e.id === exercise.id);
    if (exIdx < 0) return;

    const exLayout = exerciseLayoutsRef.current[exercise.id];
    const totalSets = Math.max(1, exercise.sets.length);
    const setIdx = Math.max(
      0,
      exercise.sets.findIndex((s) => s.id === set.id)
    );
    const estimatedRowHeight =
      exLayout && exLayout.height > 0
        ? Math.max(58, (exLayout.height - 180) / totalSets)
        : 68;
    const neededAboveSheet = Math.ceil(estimatedRowHeight + 24);

    const minSheetHeight = Math.round(windowHeight * 0.4);
    const availableAboveSheet = scrollViewportHeight - measuredSheetHeight;

    if (availableAboveSheet < neededAboveSheet && measuredSheetHeight > minSheetHeight) {
      const nextMax = Math.max(
        minSheetHeight,
        Math.floor(scrollViewportHeight - neededAboveSheet)
      );
      if (nextMax < measuredSheetHeight && sheetMaxHeightOverride !== nextMax) {
        setSheetMaxHeightOverride(nextMax);
        return;
      }
    }

    const effectiveAvailable = Math.max(0, scrollViewportHeight - measuredSheetHeight);
    const viewRatio =
      effectiveAvailable > 0
        ? Math.min(0.45, Math.max(0.08, (effectiveAvailable * 0.35) / scrollViewportHeight))
        : 0.15;

    const timer = setTimeout(() => {
      try {
        flashListRef.current?.scrollToIndex({
          index: exIdx,
          animated: !reducedMotion,
          viewPosition: viewRatio,
        });
      } catch {
        const y = exLayout?.y ?? 0;
        flashListRef.current?.scrollToOffset({
          offset: Math.max(0, y + setIdx * 58 - 40),
          animated: !reducedMotion,
        });
      }
      pendingScrollSetIdRef.current = null;
    }, 50);
    return () => clearTimeout(timer);
  }, [
    isTechniqueSheetOpen,
    activeTechniqueEntry,
    exercises,
    measuredSheetHeight,
    scrollViewportHeight,
    windowHeight,
    sheetMaxHeightOverride,
    reducedMotion,
  ]);

  const dynamicBottomPadding = useMemo(() => {
    const miniHeight =
      activeTechniqueEntry && techniqueDockMode === 'mini' ? miniDockHeight : 0;
    const restHeight =
      !activeTechniqueEntry && restActive
        ? measuredRestHeight > 0
          ? measuredRestHeight + 16
          : REST_TIMER_HEIGHT
        : 0;
    const sheetExtra = isTechniqueSheetOpen
      ? measuredSheetHeight > 0
        ? measuredSheetHeight
        : SHEET_DOCK_HEIGHT
      : 0;
    const floatingClearance =
      sheetExtra > 0 ? sheetExtra : Math.max(miniHeight, restHeight);
    const devToggleClearance = __DEV__ ? 40 : 0;
    const bottomArea = floatingClearance + devToggleClearance + insetsBottom;
    return 48 + Math.max(bottomArea, keyboardHeight + devToggleClearance);
  }, [
    activeTechniqueEntry,
    techniqueDockMode,
    miniDockHeight,
    isTechniqueSheetOpen,
    measuredSheetHeight,
    restActive,
    measuredRestHeight,
    keyboardHeight,
    insetsBottom,
  ]);

  const ensureFocusedInputVisible = useCallback(
    (
      target: { exerciseId: string; setId: string; node: any },
      kbdHeight: number
    ) => {
      const exIdx = exercises.findIndex((e) => e.id === target.exerciseId);
      if (exIdx < 0) return;

      const miniHeight =
        activeTechniqueEntry && techniqueDockMode === 'mini' ? miniDockHeight : 0;
      const restHeight =
        !activeTechniqueEntry && restActive
          ? measuredRestHeight > 0
            ? measuredRestHeight + 16
            : REST_TIMER_HEIGHT
          : 0;
      const devToggleClearance = __DEV__ ? 44 : 0;
      const bottomArea = Math.max(miniHeight, restHeight) + devToggleClearance + insetsBottom;
      const effectiveKeyboard =
        kbdHeight > 0 ? kbdHeight + devToggleClearance : Platform.OS === 'web' ? 0 : 280;
      const bottomObstruction = Math.max(bottomArea, effectiveKeyboard) + 20;
      const safeBottomY = windowHeight - bottomObstruction;
      const safeTopY = insetsTop + 68;

      if (target.node && typeof target.node.measureInWindow === 'function') {
        target.node.measureInWindow((_x: number, y: number, _w: number, h: number) => {
          if (!Number.isFinite(y) || !Number.isFinite(h)) return;
          const inputBottom = y + h;
          if (inputBottom > safeBottomY) {
            const delta = inputBottom - safeBottomY + 12;
            flashListRef.current?.scrollToOffset({
              offset: Math.max(0, currentScrollYRef.current + delta),
              animated: !reducedMotion,
            });
          } else if (y < safeTopY) {
            const delta = safeTopY - y + 12;
            flashListRef.current?.scrollToOffset({
              offset: Math.max(0, currentScrollYRef.current - delta),
              animated: !reducedMotion,
            });
          }
        });
      } else {
        try {
          flashListRef.current?.scrollToIndex({
            index: exIdx,
            animated: !reducedMotion,
            viewPosition: 0.25,
          });
        } catch (err) {
          console.warn('Erro ao rolar até o exercício focado:', err);
        }
      }
    },
    [
      exercises,
      activeTechniqueEntry,
      techniqueDockMode,
      miniDockHeight,
      restActive,
      measuredRestHeight,
      insetsBottom,
      insetsTop,
      windowHeight,
      reducedMotion,
    ]
  );

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      const h = Math.round(e.endCoordinates?.height ?? 0);
      keyboardHeightRef.current = h;
      setKeyboardHeight(h);
      if (focusedInputRef.current) {
        if (focusScrollTimerRef.current) clearTimeout(focusScrollTimerRef.current);
        focusScrollTimerRef.current = setTimeout(() => {
          if (focusedInputRef.current) {
            ensureFocusedInputVisible(focusedInputRef.current, h);
          }
        }, 60);
      }
    });

    const didShowSub =
      Platform.OS === 'ios'
        ? Keyboard.addListener('keyboardDidShow', (e) => {
            const h = Math.round(e.endCoordinates?.height ?? 0);
            keyboardHeightRef.current = h;
            setKeyboardHeight(h);
            if (focusedInputRef.current) {
              ensureFocusedInputVisible(focusedInputRef.current, h);
            }
          })
        : null;

    const hideSub = Keyboard.addListener(hideEvent, () => {
      keyboardHeightRef.current = 0;
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      didShowSub?.remove();
      hideSub.remove();
      if (focusScrollTimerRef.current) clearTimeout(focusScrollTimerRef.current);
    };
  }, [ensureFocusedInputVisible]);

  const handleFocusSetInput = useCallback(
    (exerciseId: string, setId: string, node: any) => {
      const nextTarget = { exerciseId, setId, node };
      focusedInputRef.current = nextTarget;
      if (focusScrollTimerRef.current) clearTimeout(focusScrollTimerRef.current);
      focusScrollTimerRef.current = setTimeout(() => {
        ensureFocusedInputVisible(nextTarget, keyboardHeightRef.current);
      }, 90);
    },
    [ensureFocusedInputVisible]
  );

  const recordExerciseLayout = useCallback((exerciseId: string, y: number, height: number) => {
    const prev = exerciseLayoutsRef.current[exerciseId];
    if (!prev || Math.abs(prev.y - y) > 1 || Math.abs(prev.height - height) > 1) {
      exerciseLayoutsRef.current[exerciseId] = { y, height };
    }
  }, []);

  const handleListLayout = useCallback((height: number) => {
    const rounded = Math.round(height);
    if (rounded > 0) setScrollViewportHeight(rounded);
  }, []);

  const handleListScroll = useCallback((offsetY: number) => {
    currentScrollYRef.current = offsetY;
  }, []);

  return {
    flashListRef,
    dynamicBottomPadding,
    keyboardHeight,
    setMeasuredRestHeight,
    setMiniDockHeight,
    setMeasuredSheetHeight,
    sheetMaxHeightOverride,
    ensureFocusedInputVisible,
    handleFocusSetInput,
    recordExerciseLayout,
    handleListLayout,
    handleListScroll,
  };
}
