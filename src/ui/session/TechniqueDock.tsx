import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  AccessibilityInfo,
  AppState,
  BackHandler,
  ScrollView,
  useWindowDimensions,
  findNodeHandle,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  cancelAnimation,
  interpolate,
  Extrapolation,
  Easing,
  useReducedMotion,
  ReduceMotion,
} from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Radio,
  Play,
  Pause,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Undo2,
  Check,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Timer,
  MoreHorizontal,
  X,
} from 'lucide-react-native';
import { triggerHaptic } from '../haptics';
import { Unit, formatWeight } from '../../domain/sessionMath';
import {
  parseTechniqueConfig,
  parseSubReps,
  sumSubReps,
  shouldStopMyoReps,
  ClusterConfig,
  MuscleRoundConfig,
  MyoRepsConfig,
  RestPauseConfig,
  DEFAULT_CLUSTER_CONFIG,
  DEFAULT_MUSCLE_ROUND_CONFIG,
  DEFAULT_MYO_REPS_CONFIG,
  DEFAULT_REST_PAUSE_CONFIG,
} from '../../domain/techniqueMath';
import type { ThemeColors } from '../../theme/colors';
import { useTheme, useThemedStyles } from '../../theme/ThemeContext';
import { BlockGrid } from './BlockGrid';
import {
  advanceHandsFreeState,
  reconcileManualRest,
  resolveManualMainPress,
  type HandsFreePhase,
} from './techniqueDockHelpers';
import { F } from './tokens';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const SHEET_DISMISS_RATIO = 0.4;

// Projeção exponencial (estilo iOS) para decidir fechamento por velocidade de flick.
function project(velocity: number, decelerationRate = 0.998): number {
  'worklet';
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

// Resistência elástica ao puxar acima do topo sem deixar vão no rodapé.
function rubberband(overshoot: number, dimension: number, constant = 0.55): number {
  'worklet';
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

export interface TechniqueDockSetProps {
  id: string;
  type: string;
  weight?: number;
  weightKg?: number;
  reps?: number;
  technique_config?: string | null;
  techniqueConfig?: string | null;
  sub_reps?: string | null;
  subReps?: string | null;
}

export interface TechniqueDockProps {
  set: TechniqueDockSetProps;
  exerciseName?: string;
  unit: Unit;
  mode?: 'sheet' | 'mini';
  onChangeMode?: (nextMode: 'sheet' | 'mini') => void;
  onMiniHeightChange?: (height: number) => void;
  onSheetHeightChange?: (height: number) => void;
  maxHeightOverride?: number | null;
  onMinimizeFocusRestore?: () => void;
  onResetSet?: () => void;
  onClose: () => void;
  onFinishSet: (subReps: number[], stoppedByMin: boolean) => void;
  onUpdateSubReps?: (subReps: number[]) => void;
}

interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  extraActionLabel?: string;
  onExtraAction?: () => void;
}

export const TechniqueDock = React.memo(function TechniqueDock({
  set,
  exerciseName,
  unit,
  mode = 'sheet',
  onChangeMode,
  onMiniHeightChange,
  onSheetHeightChange,
  maxHeightOverride,
  onMinimizeFocusRestore,
  onResetSet,
  onClose,
  onFinishSet,
  onUpdateSubReps,
}: TechniqueDockProps) {
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const setType = set.type || 'cluster';
  const rawCfg = set.technique_config ?? set.techniqueConfig;

  // 1. Configurações da técnica
  const clusterCfg = useMemo(
    () =>
      setType === 'cluster'
        ? parseTechniqueConfig<ClusterConfig>('cluster', rawCfg) || DEFAULT_CLUSTER_CONFIG
        : null,
    [setType, rawCfg]
  );
  const muscleRoundCfg = useMemo(
    () =>
      setType === 'muscle_round'
        ? parseTechniqueConfig<MuscleRoundConfig>('muscle_round', rawCfg) ||
          DEFAULT_MUSCLE_ROUND_CONFIG
        : null,
    [setType, rawCfg]
  );
  const myoRepsCfg = useMemo(
    () =>
      setType === 'myo_reps'
        ? parseTechniqueConfig<MyoRepsConfig>('myo_reps', rawCfg) || DEFAULT_MYO_REPS_CONFIG
        : null,
    [setType, rawCfg]
  );
  const restPauseCfg = useMemo(
    () =>
      setType === 'rest_pause'
        ? parseTechniqueConfig<RestPauseConfig>('rest_pause', rawCfg) || DEFAULT_REST_PAUSE_CONFIG
        : null,
    [setType, rawCfg]
  );

  const isFixedTotal = setType === 'cluster' || setType === 'muscle_round';

  const totalBlocks = useMemo(() => {
    if (setType === 'cluster') return clusterCfg?.blocks || 4;
    if (setType === 'muscle_round') return muscleRoundCfg?.blocks || 6;
    if (setType === 'myo_reps') return 1 + (myoRepsCfg?.max_mini_sets || 5);
    if (setType === 'rest_pause') return 1 + (restPauseCfg?.pauses || 2);
    return 4;
  }, [setType, clusterCfg, muscleRoundCfg, myoRepsCfg, restPauseCfg]);

  const intraRestS = useMemo(() => {
    if (setType === 'cluster') return clusterCfg?.intra_rest_s || 15;
    if (setType === 'muscle_round') return muscleRoundCfg?.intra_rest_s || 10;
    if (setType === 'myo_reps') return myoRepsCfg?.intra_rest_s || 15;
    if (setType === 'rest_pause') return restPauseCfg?.intra_rest_s || 15;
    return 15;
  }, [setType, clusterCfg, muscleRoundCfg, myoRepsCfg, restPauseCfg]);

  const targetBlockReps = useMemo(() => {
    if (setType === 'cluster') return clusterCfg?.block_reps || 2;
    if (setType === 'muscle_round') return muscleRoundCfg?.block_reps || 4;
    return 4;
  }, [setType, clusterCfg, muscleRoundCfg]);

  const canHandsFree = setType === 'cluster' || setType === 'muscle_round';

  // 2. Estado de animação na UI thread, Reduce Motion e gerenciamento de foco (sem <Modal> nativo)
  const reducedMotion = useReducedMotion();
  const reducedMotionSV = useSharedValue(reducedMotion);
  const initialSheetHeight = Math.max(240, Math.round(windowHeight * 0.5));
  const sheetHeight = useSharedValue(initialSheetHeight);
  const translateY = useSharedValue(mode === 'sheet' && !reducedMotion ? initialSheetHeight : 0);
  const dragStartY = useSharedValue(0);
  const backdropProgress = useSharedValue(mode === 'sheet' ? 1 : 0);
  const isDismissing = useSharedValue(false);
  const sheetTitleRef = useRef<React.ElementRef<typeof Text>>(null);
  const miniDockBarRef = useRef<React.ElementRef<typeof Pressable>>(null);

  useEffect(() => {
    reducedMotionSV.set(reducedMotion);
  }, [reducedMotion, reducedMotionSV]);

  useEffect(() => {
    if (mode !== 'sheet') {
      isDismissing.set(false);
      return;
    }

    isDismissing.set(false);
    cancelAnimation(translateY);
    cancelAnimation(backdropProgress);

    if (reducedMotion) {
      translateY.set(0);
      backdropProgress.set(0);
      backdropProgress.set(withTiming(1, { duration: 150, easing: EASE_OUT }));
    } else {
      const startOffset = Math.max(sheetHeight.get(), 240);
      backdropProgress.set(1);
      translateY.set(startOffset);
      translateY.set(
        withSpring(0, {
          duration: 300,
          dampingRatio: 0.92,
          overshootClamping: true,
          reduceMotion: ReduceMotion.System,
        })
      );
    }

    const focusTimer = setTimeout(() => {
      const node = findNodeHandle(sheetTitleRef.current);
      if (node) {
        AccessibilityInfo.setAccessibilityFocus?.(node);
      }
    }, 140);
    return () => clearTimeout(focusTimer);
  }, [mode, reducedMotion, translateY, backdropProgress, sheetHeight, isDismissing]);

  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.get() }],
  }));

  const backdropAnimatedStyle = useAnimatedStyle(() => {
    if (reducedMotionSV.get()) {
      return { opacity: backdropProgress.get() };
    }
    const height = Math.max(sheetHeight.get(), 240);
    return {
      opacity: interpolate(translateY.get(), [0, height], [1, 0], Extrapolation.CLAMP),
    };
  });

  // 3. Estado de blocos realizados
  const initialSubReps = useMemo(
    () => parseSubReps(set.sub_reps ?? set.subReps),
    [set.sub_reps, set.subReps]
  );
  const [subReps, setSubReps] = useState<number[]>(initialSubReps);
  const [moreMenuVisible, setMoreMenuVisible] = useState<boolean>(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const subRepsRef = useRef<number[]>(initialSubReps);
  const onUpdateSubRepsRef = useRef(onUpdateSubReps);
  useEffect(() => {
    onUpdateSubRepsRef.current = onUpdateSubReps;
  }, [onUpdateSubReps]);

  useEffect(() => {
    const parsed = parseSubReps(set.sub_reps ?? set.subReps);
    subRepsRef.current = parsed;
    setSubReps(parsed);
  }, [set.id, set.sub_reps, set.subReps]);

  const currentBlockIdx = subReps.length;

  // 4. Sugestão do 1º bloco vinda SEMPRE da meta da técnica (nunca de set.reps)
  const getDefaultRepsForBlock = (idx: number): number => {
    if (setType === 'cluster') return clusterCfg?.block_reps || 2;
    if (setType === 'muscle_round') return muscleRoundCfg?.block_reps || 4;
    if (setType === 'myo_reps') {
      if (idx === 0) {
        const minA = myoRepsCfg?.activation_min || 12;
        const maxA = myoRepsCfg?.activation_max || 20;
        if (minA === 12 && maxA === 20) return 15;
        return Math.round((minA + maxA) / 2) || 15;
      }
      return myoRepsCfg?.mini_target_reps || 4;
    }
    if (setType === 'rest_pause') {
      if (idx === 0) return 8;
      return 3;
    }
    return 4;
  };

  const [stepperValue, setStepperValue] = useState<number>(() =>
    getDefaultRepsForBlock(initialSubReps.length)
  );
  const restoreValRef = useRef<number | null>(null);

  useEffect(() => {
    setStepperValue(restoreValRef.current ?? getDefaultRepsForBlock(subReps.length));
    restoreValRef.current = null;
  }, [set.id, subReps.length, setType]);

  // Hold-to-repeat do stepper (- / +) para modo manual e editor inline
  const repeatTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const repeatIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const didRepeatRef = useRef<boolean>(false);
  const stepperValRef = useRef<number>(stepperValue);
  useEffect(() => {
    stepperValRef.current = stepperValue;
  }, [stepperValue]);

  const stopStepperRepeat = useCallback(() => {
    if (repeatTimeoutRef.current !== null) {
      clearTimeout(repeatTimeoutRef.current);
      repeatTimeoutRef.current = null;
    }
    if (repeatIntervalRef.current !== null) {
      clearInterval(repeatIntervalRef.current);
      repeatIntervalRef.current = null;
    }
  }, []);

  const startStepperRepeat = useCallback(
    (stepFn: () => void, canStep?: () => boolean) => {
      stopStepperRepeat();
      didRepeatRef.current = false;
      repeatTimeoutRef.current = setTimeout(() => {
        didRepeatRef.current = true;
        if (!canStep || canStep()) {
          triggerHaptic('light');
          stepFn();
        }
        repeatIntervalRef.current = setInterval(() => {
          if (!canStep || canStep()) {
            triggerHaptic('light');
            stepFn();
          }
        }, 110);
      }, 350);
    },
    [stopStepperRepeat]
  );

  const handleStepperTap = useCallback(
    (stepFn: () => void, canStep?: () => boolean) => {
      if (didRepeatRef.current) {
        didRepeatRef.current = false;
        return;
      }
      if (!canStep || canStep()) {
        triggerHaptic('light');
        stepFn();
      }
    },
    []
  );

  useEffect(() => stopStepperRepeat, [stopStepperRepeat]);

  // 5. Modo Manual: Pausa intra-série baseada em timestamp real (polling 50ms, zero drift)
  const [isManualResting, setIsManualResting] = useState<boolean>(false);
  const [manualRestRemaining, setManualRestRemaining] = useState<number>(0);
  const [liveRestAnnouncement, setLiveRestAnnouncement] = useState<string>('');
  const manualEndAtRef = useRef<number>(0);
  const manualLastSecRef = useRef<number>(0);
  const manualTotalRef = useRef<number>(0);
  const manualMilestoneRef = useRef<{ ten: boolean; five: boolean; end: boolean }>({
    ten: false,
    five: false,
    end: false,
  });
  const isManualRestingRef = useRef<boolean>(false);
  useEffect(() => {
    isManualRestingRef.current = isManualResting;
  }, [isManualResting]);
  const restTrackWidth = useSharedValue(0);
  const restProgress = useSharedValue(0);

  const restProgressAnimatedStyle = useAnimatedStyle(() => {
    const trackW = restTrackWidth.get();
    const p = Math.min(1, Math.max(0, restProgress.get()));
    if (trackW <= 0) {
      return {
        opacity: 0,
        transform: [{ translateX: 0 }, { scaleX: 0 }],
      };
    }
    return {
      opacity: p > 0 ? 1 : 0,
      transform: [{ translateX: ((p - 1) * trackW) / 2 }, { scaleX: p }],
    };
  });

  const stopManualRest = () => {
    cancelAnimation(restProgress);
    restProgress.set(0);
    manualEndAtRef.current = 0;
    manualLastSecRef.current = 0;
    manualTotalRef.current = 0;
    manualMilestoneRef.current = { ten: false, five: false, end: false };
    isManualRestingRef.current = false;
    setIsManualResting(false);
    setManualRestRemaining(0);
    setLiveRestAnnouncement('');
  };

  const reconcileManualRestTick = useCallback(
    (now: number, resyncAnimation = false) => {
      const result = reconcileManualRest(
        manualEndAtRef.current,
        manualTotalRef.current,
        now
      );

      if (result.expired) {
        if (!manualMilestoneRef.current.end) {
          manualMilestoneRef.current.end = true;
          manualLastSecRef.current = 0;
          cancelAnimation(restProgress);
          restProgress.set(0);
          triggerHaptic('success');
          isManualRestingRef.current = false;
          setIsManualResting(false);
          setManualRestRemaining(0);
          setLiveRestAnnouncement('Pausa encerrada, próximo bloco');
          AccessibilityInfo.announceForAccessibility?.('Pausa encerrada, próximo bloco');
        }
        return;
      }

      if (resyncAnimation && !reducedMotionSV.get()) {
        const msLeft = Math.max(0, manualEndAtRef.current - now);
        cancelAnimation(restProgress);
        restProgress.set(result.progress);
        restProgress.set(
          withTiming(0, {
            duration: Math.max(100, msLeft),
            easing: Easing.linear,
          })
        );
      }

      const secLeft = result.remainingSec;
      if (secLeft !== manualLastSecRef.current) {
        manualLastSecRef.current = secLeft;
        setManualRestRemaining(secLeft);
        if (reducedMotionSV.get()) {
          restProgress.set(result.progress);
        }

        if (
          secLeft === 10 &&
          manualTotalRef.current > 10 &&
          !manualMilestoneRef.current.ten
        ) {
          manualMilestoneRef.current.ten = true;
          setLiveRestAnnouncement('10 segundos restantes');
          AccessibilityInfo.announceForAccessibility?.('10 segundos restantes');
        }
        if (
          secLeft === 5 &&
          manualTotalRef.current > 5 &&
          !manualMilestoneRef.current.five
        ) {
          manualMilestoneRef.current.five = true;
          setLiveRestAnnouncement('5 segundos restantes');
          AccessibilityInfo.announceForAccessibility?.('5 segundos restantes');
        }
        if (secLeft === 3 || secLeft === 2 || secLeft === 1) {
          triggerHaptic('light');
        }
      }
    },
    [reducedMotionSV, restProgress]
  );

  useEffect(() => {
    if (!isManualResting) return;

    const timer = setInterval(() => {
      reconcileManualRestTick(Date.now());
    }, 50);

    return () => clearInterval(timer);
  }, [isManualResting, reconcileManualRestTick]);

  // 6. Modo Mãos Livres (Piloto Automático baseado em timestamp real, polling 50ms)
  const [handsFree, setHandsFree] = useState<boolean>(false);
  const [hfPhase, setHfPhase] = useState<HandsFreePhase>('prep');
  const [hfPaused, setHfPaused] = useState<boolean>(false);
  const [hfRemaining, setHfRemaining] = useState<number>(3);
  const [fullScreenVisible, setFullScreenVisible] = useState<boolean>(false);

  const hfPhaseRef = useRef<HandsFreePhase>('prep');
  const hfEndAtRef = useRef<number>(0);
  const hfPausedMsRef = useRef<number>(0);
  const hfLastSecRef = useRef<number>(3);
  const hfRestTotalRef = useRef<number>(0);
  const hfRestMilestoneRef = useRef<{ ten: boolean; five: boolean }>({
    ten: false,
    five: false,
  });
  const handsFreeRef = useRef<boolean>(false);
  const hfPausedRef = useRef<boolean>(false);
  useEffect(() => {
    handsFreeRef.current = handsFree;
  }, [handsFree]);
  useEffect(() => {
    hfPausedRef.current = hfPaused;
  }, [hfPaused]);

  // Editor inline de bloco concluído (índice N) dentro do próprio Sheet
  const [editingBlock, setEditingBlock] = useState<{ index: number; val: number } | null>(
    null
  );
  const editingBlockValRef = useRef<number>(0);
  useEffect(() => {
    editingBlockValRef.current = editingBlock?.val ?? 0;
  }, [editingBlock]);

  useEffect(() => {
    if (editingBlock === null) {
      stopStepperRepeat();
    }
  }, [editingBlock, stopStepperRepeat]);

  const workDuration = useMemo(() => {
    return Math.min(16, Math.max(6, Math.round(targetBlockReps * 2.5)));
  }, [targetBlockReps]);

  const startHfPhase = (nextPhase: HandsFreePhase, durationSec: number) => {
    setHfPaused(false); // toda fase nova começa rodando
    hfPausedMsRef.current = 0;
    hfPhaseRef.current = nextPhase;
    setHfPhase(nextPhase);
    if (nextPhase === 'review') {
      hfEndAtRef.current = 0;
      hfLastSecRef.current = 0;
      hfRestTotalRef.current = 0;
      setHfRemaining(0);
      AccessibilityInfo.announceForAccessibility?.('Revisão dos blocos concluídos');
      return;
    }
    hfEndAtRef.current = Date.now() + durationSec * 1000;
    hfLastSecRef.current = durationSec;
    setHfRemaining(durationSec);
    if (nextPhase === 'prep') {
      AccessibilityInfo.announceForAccessibility?.(`Prepare-se: ${durationSec} segundos`);
    } else if (nextPhase === 'work') {
      AccessibilityInfo.announceForAccessibility?.(
        `Bloco ${subRepsRef.current.length + 1}: execute ${targetBlockReps} repetições`
      );
    } else if (nextPhase === 'rest') {
      hfRestTotalRef.current = durationSec;
      hfRestMilestoneRef.current = { ten: false, five: false };
      setLiveRestAnnouncement(`Pausa curta iniciada: ${durationSec} segundos`);
      AccessibilityInfo.announceForAccessibility?.(
        `Pausa curta iniciada: ${durationSec} segundos`
      );
    }
  };

  // Conclui o bloco atual do Mãos Livres (bloqueio de toque duplo via hfPhaseRef)
  const completeCurrentHfWorkBlock = () => {
    if (hfPhaseRef.current !== 'work') return;
    const nextSubReps = [...subRepsRef.current, targetBlockReps];
    subRepsRef.current = nextSubReps;
    setSubReps(nextSubReps);
    onUpdateSubRepsRef.current?.(nextSubReps);

    if (nextSubReps.length >= totalBlocks) {
      triggerHaptic('success');
      startHfPhase('review', 0);
    } else {
      triggerHaptic('medium');
      startHfPhase('rest', intraRestS);
    }
  };

  const toggleHandsFree = () => {
    triggerHaptic('light');
    if (!handsFreeRef.current) {
      stopManualRest();
      handsFreeRef.current = true;
      hfPausedRef.current = false;
      setHandsFree(true);
      setHfPaused(false);
      if (subRepsRef.current.length >= totalBlocks) {
        startHfPhase('review', 0);
      } else {
        startHfPhase('prep', 3);
      }
    } else {
      handsFreeRef.current = false;
      hfPausedRef.current = false;
      setHandsFree(false);
      setHfPaused(false);
      setFullScreenVisible(false);
      stopManualRest();
    }
  };

  const handleToggleHfPause = () => {
    triggerHaptic('light');
    if (!hfPausedRef.current) {
      // Retoma com o segundo mostrado na tela por inteiro
      hfPausedMsRef.current = hfLastSecRef.current * 1000;
      hfPausedRef.current = true;
      setHfPaused(true);
    } else {
      hfEndAtRef.current = Date.now() + hfPausedMsRef.current;
      hfPausedRef.current = false;
      setHfPaused(false);
    }
  };

  const handleResumeFromReview = () => {
    triggerHaptic('light');
    setHfPaused(false);
    startHfPhase('prep', 3);
  };

  const handleExtendHfWork = () => {
    if (hfPhaseRef.current !== 'work') return;
    triggerHaptic('light');
    if (hfPaused) {
      hfPausedMsRef.current += 5000;
      const nextSec = Math.max(0, Math.ceil(hfPausedMsRef.current / 1000));
      hfLastSecRef.current = nextSec;
      setHfRemaining(nextSec);
    } else {
      hfEndAtRef.current += 5000;
      const msLeft = hfEndAtRef.current - Date.now();
      const nextSec = Math.max(1, Math.ceil(msLeft / 1000));
      hfLastSecRef.current = nextSec;
      setHfRemaining(nextSec);
    }
    AccessibilityInfo.announceForAccessibility?.('Mais 5 segundos adicionados');
  };

  // Reseta timers e estados transitórios apenas quando trocar de série (set.id)
  useEffect(() => {
    stopStepperRepeat();
    stopManualRest();
    setHandsFree(false);
    setHfPaused(false);
    setFullScreenVisible(false);
    setEditingBlock(null);
    setMoreMenuVisible(false);
    setConfirmDialog(null);
  }, [set.id, stopStepperRepeat]);

  const reconcileHandsFreeTick = useCallback(
    (now: number) => {
      const transition = advanceHandsFreeState(
        {
          phase: hfPhaseRef.current,
          endAt: hfEndAtRef.current,
          subReps: subRepsRef.current,
          paused: hfPausedRef.current,
        },
        {
          totalBlocks,
          workDurationSec: workDuration,
          intraRestSec: intraRestS,
          targetBlockReps,
        },
        now
      );

      if (!transition.advanced) {
        const secLeft = transition.remainingSec;
        if (secLeft === hfLastSecRef.current) return;
        hfLastSecRef.current = secLeft;
        setHfRemaining(secLeft);

        if (
          hfPhaseRef.current === 'rest' &&
          secLeft === 10 &&
          hfRestTotalRef.current > 10 &&
          !hfRestMilestoneRef.current.ten
        ) {
          hfRestMilestoneRef.current.ten = true;
          setLiveRestAnnouncement('10 segundos restantes');
          AccessibilityInfo.announceForAccessibility?.('10 segundos restantes');
        }
        if (
          hfPhaseRef.current === 'rest' &&
          secLeft === 5 &&
          hfRestTotalRef.current > 5 &&
          !hfRestMilestoneRef.current.five
        ) {
          hfRestMilestoneRef.current.five = true;
          setLiveRestAnnouncement('5 segundos restantes');
          AccessibilityInfo.announceForAccessibility?.('5 segundos restantes');
        }
        if (
          (hfPhaseRef.current === 'prep' || hfPhaseRef.current === 'rest') &&
          secLeft <= 3
        ) {
          triggerHaptic('light');
        }
        return;
      }

      if (transition.completedBlocks > 0) {
        subRepsRef.current = transition.subReps;
        setSubReps(transition.subReps);
        onUpdateSubRepsRef.current?.(transition.subReps);
      }

      hfPhaseRef.current = transition.phase;
      hfEndAtRef.current = transition.endAt;
      hfLastSecRef.current = transition.remainingSec;
      hfPausedMsRef.current = 0;
      setHfPhase(transition.phase);
      setHfRemaining(transition.remainingSec);

      if (transition.reachedReview) {
        hfRestTotalRef.current = 0;
        triggerHaptic('success');
        AccessibilityInfo.announceForAccessibility?.('Revisão dos blocos concluídos');
        return;
      }

      if (transition.phase === 'rest') {
        hfRestTotalRef.current = intraRestS;
        hfRestMilestoneRef.current = { ten: false, five: false };
        triggerHaptic('medium');
        setLiveRestAnnouncement(`Pausa curta iniciada: ${transition.remainingSec} segundos`);
        AccessibilityInfo.announceForAccessibility?.(
          `Pausa curta iniciada: ${transition.remainingSec} segundos`
        );
      } else if (transition.phase === 'work') {
        triggerHaptic('medium');
        if (transition.endedRest) {
          setLiveRestAnnouncement('Pausa encerrada, próximo bloco');
        }
        AccessibilityInfo.announceForAccessibility?.(
          `Bloco ${subRepsRef.current.length + 1}: execute ${targetBlockReps} repetições`
        );
      }
    },
    [totalBlocks, workDuration, intraRestS, targetBlockReps]
  );

  // Timer do Mãos Livres: 1 único interval leve (50ms), renderizando só na virada do segundo
  useEffect(() => {
    if (!handsFree || hfPaused || hfPhase === 'review') return;

    const timer = setInterval(() => {
      reconcileHandsFreeTick(Date.now());
    }, 50);

    return () => clearInterval(timer);
  }, [handsFree, hfPaused, hfPhase, reconcileHandsFreeTick]);

  // Reconciliação ao retornar do background (AppState -> 'active')
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') return;
      const now = Date.now();
      if (isManualRestingRef.current) {
        reconcileManualRestTick(now, true);
      }
      if (handsFreeRef.current && !hfPausedRef.current && hfPhaseRef.current !== 'review') {
        reconcileHandsFreeTick(now);
      }
    });

    return () => subscription.remove();
  }, [reconcileManualRestTick, reconcileHandsFreeTick]);

  // 7. Desfazer último bloco (modo manual e Mãos Livres)
  const handleUndoLastBlock = () => {
    const currentSubs = subRepsRef.current;
    if (currentSubs.length === 0) return;
    triggerHaptic('light');
    stopManualRest();
    const removedVal = currentSubs[currentSubs.length - 1];
    const nextSubs = currentSubs.slice(0, -1);
    subRepsRef.current = nextSubs;
    setSubReps(nextSubs);
    restoreValRef.current = removedVal;
    onUpdateSubRepsRef.current?.(nextSubs);
    if (handsFreeRef.current) {
      startHfPhase('prep', 3);
      hfPausedMsRef.current = 3000;
      setHfPaused(true);
      AccessibilityInfo.announceForAccessibility?.(
        `Último bloco desfeito, pronto para o bloco ${nextSubs.length + 1}`
      );
    }
  };

  // 8. Dados visuais do cabeçalho (alinhados aos tokens Volt Precision Warm)
  let techBadge = 'CL';
  let techName = 'Cluster Set';
  let badgeBg: string = colors.primaryContainer;
  let badgeTextColor: string = colors.onPrimaryContainer;

  if (setType === 'muscle_round') {
    techBadge = 'MR';
    techName = 'Muscle-Round';
    badgeBg = colors.techniquePlumContainer;
    badgeTextColor = colors.techniquePlum;
  } else if (setType === 'myo_reps') {
    techBadge = 'MYO';
    techName = 'Myo-Reps';
    badgeBg = colors.successContainer;
    badgeTextColor = colors.successText;
  } else if (setType === 'rest_pause') {
    techBadge = 'RP';
    techName = 'Rest-Pause';
    badgeBg = colors.errorContainer;
    badgeTextColor = colors.onErrorContainer;
  }

  const rawWeight = set.weightKg ?? set.weight;
  const weightText =
    rawWeight !== undefined && rawWeight !== null
      ? `${formatWeight(rawWeight, unit)} ${unit}`
      : `0 ${unit}`;

  // 9. Lógica de teto de técnica e botão principal do modo Manual
  const myoMinTarget = myoRepsCfg?.mini_target_reps || 4;
  const isMyoAtCap = useMemo(() => {
    if (setType !== 'myo_reps') return false;
    return shouldStopMyoReps(myoRepsCfg, subReps) || subReps.length >= totalBlocks;
  }, [setType, myoRepsCfg, subReps, totalBlocks]);

  const isAtFixedCap = isFixedTotal && subReps.length >= totalBlocks;
  const isAtCompletedCap = isAtFixedCap || isMyoAtCap;

  const isMyoRepsBelowMin =
    setType === 'myo_reps' &&
    currentBlockIdx >= 1 &&
    myoRepsCfg !== null &&
    stepperValue < myoMinTarget;

  // Em técnicas fixas (Cluster / Muscle-Round) ou ao atingir o máximo de mini-séries do Myo-Reps,
  // o último bloco permitido conclui a série sem permitir ultrapassar o teto.
  const isLastAllowedBlock =
    (isFixedTotal || setType === 'myo_reps') && currentBlockIdx >= totalBlocks - 1;
  const doneSum = sumSubReps(subReps);

  const startManualPauseAndSaveBlock = (nextSubs: number[]) => {
    triggerHaptic('success');
    subRepsRef.current = nextSubs;
    setSubReps(nextSubs);
    onUpdateSubRepsRef.current?.(nextSubs);

    manualTotalRef.current = intraRestS;
    manualMilestoneRef.current = { ten: false, five: false, end: false };
    manualEndAtRef.current = Date.now() + intraRestS * 1000;
    manualLastSecRef.current = intraRestS;
    cancelAnimation(restProgress);
    restProgress.set(1);
    if (!reducedMotion) {
      restProgress.set(
        withTiming(0, {
          duration: Math.max(100, intraRestS * 1000),
          easing: Easing.linear,
        })
      );
    }
    setManualRestRemaining(intraRestS);
    isManualRestingRef.current = true;
    setIsManualResting(true);
    setLiveRestAnnouncement(`Pausa curta iniciada: ${intraRestS} segundos`);
    AccessibilityInfo.announceForAccessibility?.(
      `Pausa curta iniciada: ${intraRestS} segundos`
    );
  };

  const executeManualMainPress = () => {
    const outcome = resolveManualMainPress({
      currentSubReps: subRepsRef.current,
      stepperValue: stepperValRef.current,
      setType,
      isFixedTotal,
      totalBlocks,
      myoRepsCfg,
    });

    if (outcome.action === 'noop') return;
    if (outcome.action === 'finish') {
      subRepsRef.current = outcome.finalSubReps;
      triggerHaptic(outcome.stoppedByMin ? 'warning' : 'success');
      onFinishSet(outcome.finalSubReps, outcome.stoppedByMin);
    } else {
      startManualPauseAndSaveBlock(outcome.nextSubReps);
    }
  };

  const handleManualMainPress = () => {
    const currentSubs = subRepsRef.current;
    const outcomePreview = resolveManualMainPress({
      currentSubReps: currentSubs,
      stepperValue: stepperValRef.current,
      setType,
      isFixedTotal,
      totalBlocks,
      myoRepsCfg,
    });
    if (outcomePreview.action === 'noop') return;

    if (stepperValRef.current === 0) {
      triggerHaptic('warning');
      setConfirmDialog({
        title:
          currentSubs.length === 0
            ? 'Registrar 0 reps no Bloco 1?'
            : 'Registrar 0 reps neste bloco?',
        message:
          currentSubs.length > 0
            ? 'O contador está em 0 repetições. Deseja realmente registrar 0 reps neste bloco ou encerrar a série?'
            : 'O contador está em 0 repetições. Deseja realmente registrar 0 reps neste bloco?',
        confirmLabel: 'Registrar 0 reps',
        onConfirm: () => {
          setConfirmDialog(null);
          executeManualMainPress();
        },
        ...(currentSubs.length > 0
          ? {
              extraActionLabel: 'Encerrar série',
              onExtraAction: () => {
                setConfirmDialog(null);
                const latestSubs = subRepsRef.current;
                const belowMin =
                  setType === 'myo_reps' &&
                  latestSubs.length >= 1 &&
                  myoRepsCfg !== null &&
                  stepperValRef.current < myoMinTarget;
                onFinishSet(latestSubs, belowMin);
              },
            }
          : {}),
      });
      return;
    }
    executeManualMainPress();
  };

  // 10. Minimizar, Swipe-down na UI thread, BackHandler, Reiniciar e Descartar com diálogo temático
  const minimizeFocusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearMinimizeFocusTimer = useCallback(() => {
    if (minimizeFocusTimerRef.current !== null) {
      clearTimeout(minimizeFocusTimerRef.current);
      minimizeFocusTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearMinimizeFocusTimer, [clearMinimizeFocusTimer]);

  const commitMinimize = useCallback(() => {
    stopStepperRepeat();
    clearMinimizeFocusTimer();
    setConfirmDialog(null);
    setFullScreenVisible(false);
    setMoreMenuVisible(false);
    if (onChangeMode) {
      onChangeMode('mini');
      minimizeFocusTimerRef.current = setTimeout(() => {
        minimizeFocusTimerRef.current = null;
        const node = findNodeHandle(miniDockBarRef.current);
        if (node) {
          AccessibilityInfo.setAccessibilityFocus?.(node);
        }
        onMinimizeFocusRestore?.();
      }, 180);
    } else {
      onClose();
    }
  }, [
    clearMinimizeFocusTimer,
    onChangeMode,
    onMinimizeFocusRestore,
    onClose,
    stopStepperRepeat,
  ]);

  const fireSnapHomeHaptic = useCallback(() => {
    triggerHaptic('light');
  }, []);

  const handleMinimize = useCallback(() => {
    if (isDismissing.get()) return;
    triggerHaptic('light');
    isDismissing.set(true);
    cancelAnimation(translateY);

    if (reducedMotion) {
      backdropProgress.set(
        withTiming(0, { duration: 120, easing: EASE_OUT }, (finished) => {
          isDismissing.set(false);
          if (finished) {
            scheduleOnRN(commitMinimize);
          }
        })
      );
      return;
    }

    const targetHeight = Math.max(sheetHeight.get(), 240);
    translateY.set(
      withSpring(
        targetHeight,
        {
          duration: 280,
          dampingRatio: 1,
          overshootClamping: true,
          reduceMotion: ReduceMotion.System,
        },
        (finished) => {
          isDismissing.set(false);
          if (finished) {
            scheduleOnRN(commitMinimize);
          }
        }
      )
    );
  }, [
    backdropProgress,
    commitMinimize,
    isDismissing,
    reducedMotion,
    sheetHeight,
    translateY,
  ]);

  const handleMinimizeRef = useRef(handleMinimize);
  useEffect(() => {
    handleMinimizeRef.current = handleMinimize;
  }, [handleMinimize]);

  const sheetPanGesture = usePanGesture({
    enabled:
      mode === 'sheet' &&
      !moreMenuVisible &&
      editingBlock === null &&
      confirmDialog === null &&
      !fullScreenVisible,
    activeOffsetY: [-10, 10],
    failOffsetX: [-20, 20],
    onActivate: () => {
      'worklet';
      cancelAnimation(translateY);
      isDismissing.set(false);
      dragStartY.set(translateY.get());
    },
    onUpdate: (e) => {
      'worklet';
      const next = dragStartY.get() + e.translationY;
      const height = Math.max(sheetHeight.get(), 240);
      if (next >= 0) {
        translateY.set(next);
      } else if (reducedMotionSV.get()) {
        translateY.set(0);
      } else {
        translateY.set(rubberband(next, height));
      }
    },
    onDeactivate: (e) => {
      'worklet';
      const height = Math.max(sheetHeight.get(), 240);
      const currentY = translateY.get();
      const projected = currentY + project(e.velocityY);
      const shouldDismiss = !e.canceled && projected > height * SHEET_DISMISS_RATIO;

      if (shouldDismiss) {
        if (reducedMotionSV.get()) {
          isDismissing.set(true);
          backdropProgress.set(
            withTiming(0, { duration: 120, easing: EASE_OUT }, (finished) => {
              isDismissing.set(false);
              if (finished) {
                scheduleOnRN(commitMinimize);
              }
            })
          );
          return;
        }

        isDismissing.set(true);
        translateY.set(
          withSpring(
            height,
            {
              duration: 280,
              dampingRatio: 1,
              velocity: Math.max(0, e.velocityY),
              overshootClamping: true,
              reduceMotion: ReduceMotion.System,
            },
            (finished) => {
              isDismissing.set(false);
              if (finished) {
                scheduleOnRN(commitMinimize);
              }
            }
          )
        );
        return;
      }

      isDismissing.set(false);
      if (reducedMotionSV.get()) {
        translateY.set(0);
      } else {
        translateY.set(
          withSpring(0, {
            duration: 300,
            dampingRatio: 0.9,
            velocity: e.velocityY,
            overshootClamping: true,
            reduceMotion: ReduceMotion.System,
          })
        );
      }

      if (currentY > 12) {
        scheduleOnRN(fireSnapHomeHaptic);
      }
    },
  });

  // Pilha de BackHandler do Android: overlays -> fullScreen -> sheet->mini -> false
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (confirmDialog !== null) {
        setConfirmDialog(null);
        return true;
      }
      if (moreMenuVisible) {
        setMoreMenuVisible(false);
        return true;
      }
      if (editingBlock !== null) {
        setEditingBlock(null);
        return true;
      }
      if (fullScreenVisible) {
        setFullScreenVisible(false);
        return true;
      }
      if (mode === 'sheet') {
        handleMinimizeRef.current();
        return true;
      }
      return false;
    });

    return () => subscription.remove();
  }, [confirmDialog, moreMenuVisible, editingBlock, fullScreenVisible, mode]);

  const handleExpand = () => {
    triggerHaptic('light');
    if (onChangeMode) {
      onChangeMode('sheet');
    }
  };

  // Reiniciar série: limpa subReps = [], para timers e PERMANECE no dock pronto no Bloco 1
  const executeRestartSetInDock = () => {
    stopStepperRepeat();
    stopManualRest();
    setHandsFree(false);
    setHfPaused(false);
    setFullScreenVisible(false);
    setEditingBlock(null);
    setMoreMenuVisible(false);
    setConfirmDialog(null);

    subRepsRef.current = [];
    setSubReps([]);
    const firstDefault = getDefaultRepsForBlock(0);
    restoreValRef.current = firstDefault;
    setStepperValue(firstDefault);
    onUpdateSubRepsRef.current?.([]);
    AccessibilityInfo.announceForAccessibility?.('Série reiniciada no bloco 1');
  };

  // Descartar e sair: reseta a série e fecha o dock
  const executeDiscardAndExit = () => {
    stopStepperRepeat();
    stopManualRest();
    setHandsFree(false);
    setHfPaused(false);
    setFullScreenVisible(false);
    setEditingBlock(null);
    setMoreMenuVisible(false);
    setConfirmDialog(null);
    if (onResetSet) {
      onResetSet();
    } else {
      onClose();
    }
  };

  const handleRequestResetSet = () => {
    triggerHaptic('medium');
    setMoreMenuVisible(false);
    setConfirmDialog({
      title: 'Reiniciar série?',
      message:
        'Isso apaga todos os blocos registrados e volta para o Bloco 1. Não dá para desfazer.',
      confirmLabel: 'Reiniciar',
      destructive: true,
      onConfirm: executeRestartSetInDock,
    });
  };

  const handleRequestDiscardAndExit = () => {
    triggerHaptic('medium');
    setMoreMenuVisible(false);
    setConfirmDialog({
      title: 'Descartar e sair?',
      message: 'Apagar todos os blocos registrados nesta série e fechar o painel?',
      confirmLabel: 'Descartar e sair',
      destructive: true,
      onConfirm: executeDiscardAndExit,
    });
  };

  const executeTruncateFromBlock = (targetIdx: number) => {
    triggerHaptic('medium');
    const currentSubs = subRepsRef.current;
    const removedVal = currentSubs[targetIdx];
    const truncated = currentSubs.slice(0, targetIdx);

    stopManualRest();
    if (handsFreeRef.current) {
      setHfPaused(false);
      startHfPhase('prep', 3);
    }

    subRepsRef.current = truncated;
    setSubReps(truncated);
    restoreValRef.current = removedVal;
    onUpdateSubRepsRef.current?.(truncated);
    setEditingBlock(null);
    setConfirmDialog(null);
    AccessibilityInfo.announceForAccessibility?.(
      `Bloco ${targetIdx + 1} pronto para trabalhar`
    );
  };

  const handleRequestResetFromBlock = (targetIdx: number) => {
    const trailingCount = subRepsRef.current.length - 1 - targetIdx;
    if (trailingCount > 0) {
      triggerHaptic('medium');
      const trailingLabel =
        trailingCount === 1
          ? '1 bloco seguinte'
          : `${trailingCount} blocos seguintes`;
      setConfirmDialog({
        title: `Resetar a partir do bloco ${targetIdx + 1}?`,
        message: `Isso apagará o bloco ${targetIdx + 1} e mais ${trailingLabel}.`,
        confirmLabel: 'Resetar blocos',
        destructive: true,
        onConfirm: () => executeTruncateFromBlock(targetIdx),
      });
      return;
    }
    executeTruncateFromBlock(targetIdx);
  };

  // 11. Rótulos explícitos (fixo Bloco X de Y vs aberto Bloco X)
  const displayBlockNumber = isFixedTotal
    ? Math.min(subReps.length + 1, totalBlocks)
    : subReps.length + 1;
  const blockCounterLabel = isFixedTotal
    ? `Bloco ${displayBlockNumber} de ${totalBlocks}`
    : `Bloco ${displayBlockNumber}`;

  let progressStatusText = '';
  if (handsFree) {
    if (hfPhase === 'prep') {
      progressStatusText = `Prepare-se · ${blockCounterLabel}`;
    } else if (hfPhase === 'work') {
      progressStatusText = `${blockCounterLabel} · meta ${targetBlockReps} reps`;
    } else if (hfPhase === 'rest') {
      progressStatusText = `Pausa curta · próximo ${blockCounterLabel}`;
    } else if (hfPhase === 'review') {
      progressStatusText =
        subReps.length > 0
          ? isFixedTotal
            ? `Revisão · ${subReps.length}/${totalBlocks} blocos`
            : `Revisão · ${subReps.length} blocos`
          : 'Nenhum bloco registrado ainda';
    }
  } else if (isManualResting) {
    progressStatusText = `Pausa curta · próximo ${blockCounterLabel}`;
  } else if (isAtCompletedCap) {
    progressStatusText = isFixedTotal
      ? `Série concluída · ${subReps.length}/${totalBlocks} blocos`
      : `Série concluída · ${subReps.length} blocos`;
  } else {
    if (setType === 'myo_reps') {
      const minA = myoRepsCfg?.activation_min || 12;
      const maxA = myoRepsCfg?.activation_max || 20;
      progressStatusText =
        currentBlockIdx === 0
          ? `${blockCounterLabel} · Ativação (${minA}–${maxA} reps)`
          : `${blockCounterLabel} · Mini-série (mín. ${myoMinTarget} reps)`;
    } else if (setType === 'rest_pause') {
      progressStatusText =
        currentBlockIdx === 0
          ? `${blockCounterLabel} · Série base até a falha`
          : `${blockCounterLabel} · Rest-Pause até a falha`;
    } else {
      progressStatusText = `${blockCounterLabel} · meta ${targetBlockReps} reps`;
    }
  }

  // Mini-dock status string (sem inventar Bloco 1/Y antes de concluir o 1º bloco)
  const miniStatusText = useMemo(() => {
    if (isManualResting) {
      return `Pausa · ${String(manualRestRemaining).padStart(2, '0')}s`;
    }
    if (handsFree) {
      if (hfPhase === 'prep') {
        return `Prepare-se · ${String(hfRemaining).padStart(2, '0')}s`;
      }
      if (hfPhase === 'work') {
        return `${blockCounterLabel} · ${String(hfRemaining).padStart(2, '0')}s`;
      }
      if (hfPhase === 'rest') {
        return `Pausa · ${String(hfRemaining).padStart(2, '0')}s`;
      }
      return isFixedTotal
        ? `Revisão · ${subReps.length}/${totalBlocks}`
        : `Revisão · ${subReps.length} blocos`;
    }
    if (isAtCompletedCap) {
      return `Concluída · ${doneSum} reps`;
    }
    if (subReps.length === 0) {
      return 'Em andamento';
    }
    return blockCounterLabel;
  }, [
    isManualResting,
    manualRestRemaining,
    handsFree,
    hfPhase,
    hfRemaining,
    blockCounterLabel,
    subReps.length,
    totalBlocks,
    isFixedTotal,
    isAtCompletedCap,
    doneSum,
  ]);

  const miniSummaryText =
    subReps.length > 0
      ? `${subReps.join('+')} · ${doneSum} reps`
      : `${techName} · ${weightText}`;

  const currentBlockSuggestedReps = getDefaultRepsForBlock(currentBlockIdx);
  const isManualActive = !handsFree && !isManualResting && !isAtCompletedCap;
  const isRestingNow = isManualResting || (handsFree && hfPhase === 'rest');
  const currentBlockDisplayReps = isManualActive
    ? stepperValue
    : isFixedTotal
      ? targetBlockReps
      : currentBlockSuggestedReps;

  const totalRepsCount = isManualActive ? doneSum + stepperValue : doneSum;
  const showTotalSummary = isManualActive || subReps.length > 0;
  const totalPrimaryText = `${totalRepsCount} ${totalRepsCount === 1 ? 'rep' : 'reps'}`;
  const totalBreakdownText = isManualActive
    ? subReps.length >= 1
      ? `(${doneSum} ${doneSum === 1 ? 'feita' : 'feitas'} + ${stepperValue} neste bloco)`
      : null
    : subReps.length >= 1
      ? `(${subReps.join(' + ')})`
      : null;

  const minSheetFloor = Math.round(windowHeight * 0.4);
  const defaultMaxSheetHeight = Math.round(windowHeight * 0.72);
  const resolvedMaxSheetHeight =
    maxHeightOverride !== undefined && maxHeightOverride !== null && maxHeightOverride > 0
      ? Math.max(minSheetFloor, Math.min(defaultMaxSheetHeight, Math.round(maxHeightOverride)))
      : defaultMaxSheetHeight;

  const horizontalBlocksScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const horizontalViewportWidthRef = useRef<number>(0);

  const scrollHorizontalBlocksToCurrent = useCallback(
    (viewportWidth: number) => {
      if (isFixedTotal || mode !== 'sheet' || viewportWidth <= 0) return;
      const scrollView = horizontalBlocksScrollRef.current;
      if (!scrollView) return;
      const cellWidth = 56;
      const cellGap = 8;
      const targetIdx = isAtCompletedCap ? Math.max(0, subReps.length - 1) : subReps.length;
      const itemRight = targetIdx * (cellWidth + cellGap) + cellWidth;
      const targetX = Math.max(0, itemRight - viewportWidth + 12);
      scrollView.scrollTo({ x: targetX, animated: true });
    },
    [isFixedTotal, mode, isAtCompletedCap, subReps.length]
  );

  useEffect(() => {
    if (isFixedTotal || mode !== 'sheet') return;
    const timer = setTimeout(() => {
      scrollHorizontalBlocksToCurrent(horizontalViewportWidthRef.current);
    }, 50);
    return () => clearTimeout(timer);
  }, [
    isFixedTotal,
    mode,
    subReps.length,
    isAtCompletedCap,
    set.id,
    scrollHorizontalBlocksToCurrent,
  ]);

  return (
    <View
      style={mode === 'sheet' ? s.rootSheet : s.rootMini}
      pointerEvents="box-none"
    >
      {/* =====================================================================
          MODO 'mini': Mini-Dock fixo no rodapé (sem desmontar e sem pausar)
         ===================================================================== */}
      {mode === 'mini' && (
        <View
          onLayout={(e) => {
            const h = Math.round(e.nativeEvent.layout.height);
            if (h > 0) onMiniHeightChange?.(h);
          }}
          style={[
            s.miniDockContainer,
            { paddingBottom: Math.max(insets.bottom, 12) },
          ]}
        >
          <Pressable
            ref={miniDockBarRef}
            onPress={handleExpand}
            style={({ pressed }) => [
              s.miniDockBar,
              pressed && { opacity: 0.9 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Expandir painel da técnica ${techName}. Status: ${miniStatusText}. ${miniSummaryText}`}
          >
            <View style={s.miniDockLeft}>
              <View style={[s.techBadge, { backgroundColor: badgeBg }]}>
                <Text
                  allowFontScaling={true}
                  style={[s.techBadgeText, { color: badgeTextColor }]}
                >
                  {techBadge}
                </Text>
              </View>

              <View style={s.miniDockInfo}>
                <View style={s.miniDockStatusRow}>
                  {(isManualResting || (handsFree && hfPhase === 'rest')) && (
                    <Timer size={14} color={colors.onSurfaceVariant} strokeWidth={2.3} />
                  )}
                  <Text allowFontScaling={true} style={s.miniDockStatusText}>
                    {miniStatusText}
                  </Text>
                </View>
                <Text
                  allowFontScaling={true}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                  style={s.miniDockSummaryText}
                >
                  {miniSummaryText}
                </Text>
              </View>
            </View>

            <View
              style={s.miniExpandBtn}
              importantForAccessibility="no-hide-descendants"
            >
              <ChevronUp size={16} color={colors.background} strokeWidth={2.5} />
              <Text allowFontScaling={true} style={s.miniExpandBtnText}>
                Expandir
              </Text>
            </View>
          </Pressable>
        </View>
      )}

      {/* =====================================================================
          MODO 'sheet': Bottom Sheet de Foco (~50% da tela, sem <Modal>)
         ===================================================================== */}
      {mode === 'sheet' && (
        <View style={s.sheetLayer} pointerEvents="box-none">
          {/* Backdrop animado */}
          <Animated.View style={[s.backdrop, backdropAnimatedStyle]}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={handleMinimize}
              accessibilityRole="button"
              accessibilityLabel="Minimizar painel da técnica"
            />
          </Animated.View>

          {/* Sheet animado */}
          <Animated.View
            accessibilityViewIsModal={true}
            onLayout={(e) => {
              const h = Math.round(e.nativeEvent.layout.height);
              if (h > 0) {
                sheetHeight.set(h);
                onSheetHeightChange?.(h);
              }
            }}
            style={[
              s.sheetContainer,
              {
                maxHeight: resolvedMaxSheetHeight,
                paddingBottom: Math.max(insets.bottom, 10),
              },
              sheetAnimatedStyle,
            ]}
          >
            {/* Extensão inferior fora do fluxo para evitar vão ao esticar para cima */}
            <View pointerEvents="none" style={s.sheetBottomBleed} />

            {/* Alça + cabeçalho como área de arrasto 1:1 na UI thread */}
            <GestureDetector gesture={sheetPanGesture}>
              <View collapsable={false}>
                <View style={s.sheetHandleArea}>
                  <View style={s.sheetHandle} />
                </View>

                {/* 1. CABEÇALHO FIXO NO TOPO (badge + nome + menu ⋯ + minimizar ⌄) */}
                <View style={s.header}>
                  <View style={s.headerTopRow}>
                    <View style={s.headerTitleLeft}>
                      <View style={[s.techBadge, { backgroundColor: badgeBg }]}>
                        <Text
                          allowFontScaling={true}
                          style={[s.techBadgeText, { color: badgeTextColor }]}
                        >
                          {techBadge}
                        </Text>
                      </View>

                      <Text
                        ref={sheetTitleRef}
                        allowFontScaling={true}
                        style={s.techNameText}
                      >
                        {techName}
                      </Text>
                    </View>

                    <View style={s.headerRight}>
                      <Pressable
                        onPress={() => {
                          triggerHaptic('light');
                          setMoreMenuVisible(true);
                        }}
                        hitSlop={{ top: 2, bottom: 2, left: 2, right: 2 }}
                        style={({ pressed }) => [
                          s.headerNeutralIconBtn,
                          pressed && { opacity: 0.75 },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel="Mais ações"
                      >
                        <MoreHorizontal size={19} color={colors.onSurface} strokeWidth={2.2} />
                      </Pressable>

                      <Pressable
                        onPress={handleMinimize}
                        hitSlop={{ top: 2, bottom: 2, left: 2, right: 2 }}
                        style={({ pressed }) => [
                          s.headerNeutralIconBtn,
                          pressed && { opacity: 0.75 },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel="Minimizar painel"
                      >
                        <ChevronDown size={19} color={colors.onSurface} strokeWidth={2.4} />
                      </Pressable>
                    </View>
                  </View>
                </View>
              </View>
            </GestureDetector>

            {/* 2. MIOLO ROLÁVEL: EXERCÍCIO, MÃOS LIVRES, BLOCOS E TOTAL */}
            <ScrollView
              style={s.sheetBodyScroll}
              contentContainerStyle={s.sheetBodyContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {/* Nome do exercício + carga (quebra livre sem reticências) */}
              <Text allowFontScaling={true} style={s.weightText}>
                {exerciseName ? `${exerciseName} · ${weightText}` : weightText}
              </Text>

              {/* Chip Mãos Livres + aviso explícito da janela de execução (apenas Cluster e Muscle-Round) */}
              {canHandsFree && (
                <View style={s.headerChipRow}>
                  <Pressable
                    onPress={toggleHandsFree}
                    style={[s.handsFreeChip, handsFree && s.handsFreeChipActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: handsFree }}
                    accessibilityLabel={
                      handsFree
                        ? 'Mãos livres ligado, tocar para voltar ao modo manual'
                        : `Mãos livres desligado, execução de aproximadamente ${workDuration} segundos com avanço automático, tocar para ativar`
                    }
                  >
                    {handsFree ? (
                      <View style={s.handsFreeDotOn} />
                    ) : (
                      <Radio size={15} color={colors.onSurfaceVariant} strokeWidth={2.2} />
                    )}
                    <Text
                      allowFontScaling={true}
                      style={[
                        s.handsFreeChipText,
                        handsFree && s.handsFreeChipTextActive,
                      ]}
                    >
                      {handsFree ? 'Mãos livres: ligado' : 'Mãos livres'}
                    </Text>
                  </Pressable>

                  {!handsFree && (
                    <Text allowFontScaling={true} style={s.handsFreeHintText}>
                      {`Execução: ~${workDuration}s · auto-avança (toque em Terminei para adiantar)`}
                    </Text>
                  )}
                </View>
              )}

              <View style={s.blocksSectionGroup}>
                <View style={s.progressLabelsRow}>
                  <View style={s.progressLabelCol}>
                    {setType === 'rest_pause' && subReps.length >= totalBlocks && (
                      <Text allowFontScaling={true} style={s.restPauseExtraHint}>
                        Bloco extra · opcional
                      </Text>
                    )}
                    <Text
                      allowFontScaling={true}
                      style={s.progressStatusText}
                      accessibilityLiveRegion="polite"
                    >
                      {progressStatusText}
                    </Text>
                  </View>

                  {subReps.length > 0 && (
                    <Pressable
                      onPress={handleUndoLastBlock}
                      style={({ pressed }) => [s.undoChip, pressed && { opacity: 0.75 }]}
                      accessibilityRole="button"
                      accessibilityLabel="Desfazer último bloco"
                    >
                      <Undo2 size={14} color={colors.onSurfaceVariant} />
                      <Text allowFontScaling={true} style={s.undoChipText}>
                        Desfazer
                      </Text>
                    </Pressable>
                  )}
                </View>

                {/* Caixinhas de blocos: BlockGrid para Cluster/Muscle-Round; ScrollView horizontal para Myo-Reps/Rest-Pause */}
                {isFixedTotal ? (
                  <BlockGrid
                    totalBlocks={totalBlocks}
                    subReps={subReps}
                    targetBlockReps={targetBlockReps}
                    currentBlockDisplayReps={currentBlockDisplayReps}
                    isRestingNow={isRestingNow}
                    onPressDoneBlock={(idx, reps) => {
                      setEditingBlock({ index: idx, val: reps });
                    }}
                  />
                ) : (
                  <ScrollView
                    ref={horizontalBlocksScrollRef}
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={s.horizontalBlocksScroll}
                    contentContainerStyle={s.horizontalBlocksContent}
                    keyboardShouldPersistTaps="handled"
                    onLayout={(e) => {
                      const w = e.nativeEvent.layout.width;
                      horizontalViewportWidthRef.current = w;
                      scrollHorizontalBlocksToCurrent(w);
                    }}
                    onContentSizeChange={() => {
                      scrollHorizontalBlocksToCurrent(horizontalViewportWidthRef.current);
                    }}
                  >
                    {/* Blocos concluídos em técnica aberta */}
                    {subReps.map((repsVal, idx) => (
                      <Pressable
                        key={`open_done_${idx}`}
                        onPress={() => {
                          triggerHaptic('selection');
                          setEditingBlock({ index: idx, val: repsVal });
                        }}
                        style={({ pressed }) => [
                          s.blockBoxHorizontal,
                          s.blockBoxDone,
                          pressed && { opacity: 0.85 },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={`Bloco ${idx + 1} concluído com ${repsVal} repetições. Tocar para editar ou resetar`}
                      >
                        <View style={s.blockBoxTopRow}>
                          <Text allowFontScaling={true} style={s.blockBoxIndexDone}>
                            {`B${idx + 1}`}
                          </Text>
                          <Check size={12} color={colors.onSuccess} strokeWidth={3} />
                        </View>
                        <Text allowFontScaling={true} style={s.blockBoxValDone}>
                          {repsVal}
                        </Text>
                      </Pressable>
                    ))}

                    {/* Bloco atual apenas quando a técnica aberta ainda não atingiu o teto */}
                    {!isAtCompletedCap && (
                      <View
                        style={[s.blockBoxHorizontal, s.blockBoxCurrent]}
                        accessible={true}
                        accessibilityLabel={`Bloco ${subReps.length + 1} em execução agora, ${currentBlockDisplayReps} repetições, meta ${currentBlockSuggestedReps}`}
                      >
                        <Text allowFontScaling={true} style={s.blockBoxIndexCurrent}>
                          {`B${subReps.length + 1}`}
                        </Text>
                        <Text allowFontScaling={true} style={s.blockBoxValCurrent}>
                          {currentBlockDisplayReps}
                        </Text>
                        <Text allowFontScaling={true} style={s.blockBoxNowLabel}>
                          {isRestingNow ? 'Próximo' : 'Agora'}
                        </Text>
                      </View>
                    )}
                  </ScrollView>
                )}
              </View>

              {showTotalSummary && (
                <View
                  style={s.totalSummaryWrap}
                  accessible={true}
                  accessibilityLabel={
                    totalBreakdownText
                      ? `Total: ${totalPrimaryText} ${totalBreakdownText}`
                      : `Total: ${totalPrimaryText}`
                  }
                >
                  <Text allowFontScaling={true} style={s.totalSummaryPrimary}>
                    {totalPrimaryText}
                  </Text>
                  {totalBreakdownText && (
                    <Text allowFontScaling={true} style={s.totalSummarySecondary}>
                      {totalBreakdownText}
                    </Text>
                  )}
                </View>
              )}

              {/* Aviso claro de encerramento no Myo-Reps (sem usar âmbar de PR) */}
              {!handsFree && !isManualResting && !isAtCompletedCap && isMyoRepsBelowMin && (
                <View style={s.myoWarningBanner}>
                  <AlertTriangle size={14} color={colors.error} />
                  <Text allowFontScaling={true} style={s.myoWarningText}>
                    {`Abaixo do mínimo (${myoMinTarget} reps) · encerrará a série`}
                  </Text>
                </View>
              )}
            </ScrollView>

            {/* 3. RODAPÉ DE AÇÃO (MANUAL VS MÃOS LIVRES VS SÉRIE JÁ CONCLUÍDA) */}
            <View style={s.footerActionArea}>
              {!handsFree ? (
                isManualResting ? (
                  <View style={s.restActiveWrap}>
                    <Text
                      allowFontScaling={true}
                      style={s.restCountdownDigits}
                      accessibilityLabel={
                        liveRestAnnouncement ||
                        `Faltam ${manualRestRemaining} segundos de pausa`
                      }
                      accessibilityLiveRegion="polite"
                    >
                      {`${String(manualRestRemaining).padStart(2, '0')}s`}
                    </Text>

                    <View
                      style={s.restProgressTrack}
                      accessibilityElementsHidden={true}
                      importantForAccessibility="no-hide-descendants"
                      onLayout={(e) => {
                        const w = e.nativeEvent.layout.width;
                        if (w > 0) restTrackWidth.set(w);
                      }}
                    >
                      <Animated.View style={[s.restProgressFill, restProgressAnimatedStyle]} />
                    </View>

                    <View style={s.restActionsRow}>
                      {!isFixedTotal && subReps.length >= 1 && (
                        <Pressable
                          onPress={() => {
                            triggerHaptic('success');
                            stopManualRest();
                            onFinishSet(subReps, false);
                          }}
                          style={({ pressed }) => [
                            s.finishEarlyRestBtn,
                            pressed && { opacity: 0.85 },
                          ]}
                          accessibilityRole="button"
                          accessibilityLabel={`Encerrar série com ${doneSum} repetições`}
                        >
                          <Text allowFontScaling={true} style={s.finishEarlyRestBtnText}>
                            Encerrar série
                          </Text>
                        </Pressable>
                      )}

                      <Pressable
                        onPress={() => {
                          triggerHaptic('light');
                          stopManualRest();
                        }}
                        style={({ pressed }) => [
                          s.skipRestBtn,
                          pressed && { opacity: 0.85 },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel="Pular pausa intra-série"
                      >
                        <Text allowFontScaling={true} style={s.skipRestBtnText}>
                          Pular
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                ) : isAtCompletedCap ? (
                  <View style={s.completedCapWrap}>
                    <View style={s.completedCapCopyCol}>
                      <Text
                        allowFontScaling={true}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                        style={s.completedCapSummaryText}
                      >
                        {`Série concluída · ${doneSum} ${doneSum === 1 ? 'rep' : 'reps'} (${subReps.join('+')})`}
                      </Text>
                      <Text allowFontScaling={true} style={s.completedCapHintText}>
                        Toque em um bloco para editar
                      </Text>
                    </View>

                    <Pressable
                      onPress={() => {
                        triggerHaptic('light');
                        onClose();
                      }}
                      style={({ pressed }) => [
                        s.completedCapPrimaryBtn,
                        pressed && { opacity: 0.88 },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Fechar painel da série concluída"
                    >
                      <Text allowFontScaling={true} style={s.completedCapPrimaryBtnText}>
                        Fechar
                      </Text>
                    </Pressable>
                  </View>
                ) : (
                  <View style={s.manualControlsColumn}>
                    <View style={s.manualControlsRow}>
                      <View style={s.stepperBox}>
                        <StepperPressButton
                          onPressIn={() =>
                            startStepperRepeat(
                              () => setStepperValue((v) => Math.max(0, v - 1)),
                              () => stepperValRef.current > 0
                            )
                          }
                          onPressOut={stopStepperRepeat}
                          onPress={() =>
                            handleStepperTap(
                              () => setStepperValue((v) => Math.max(0, v - 1)),
                              () => stepperValRef.current > 0
                            )
                          }
                          reducedMotion={reducedMotion}
                          accessibilityLabel="Diminuir repetições"
                          accessibilityValue={{ now: stepperValue, min: 0 }}
                        >
                          <Minus size={20} color={colors.onSurface} strokeWidth={2.4} />
                        </StepperPressButton>

                        <View
                          style={s.stepperValCol}
                          accessible={true}
                          accessibilityLabel={`${stepperValue} ${stepperValue === 1 ? 'repetição' : 'repetições'}`}
                          accessibilityValue={{ now: stepperValue, min: 0 }}
                        >
                          <Text allowFontScaling={true} style={s.stepperValText}>
                            {stepperValue}
                          </Text>
                          <Text allowFontScaling={true} style={s.stepperUnitText}>
                            {stepperValue === 1 ? 'rep' : 'reps'}
                          </Text>
                        </View>

                        <StepperPressButton
                          onPressIn={() =>
                            startStepperRepeat(() => setStepperValue((v) => v + 1))
                          }
                          onPressOut={stopStepperRepeat}
                          onPress={() =>
                            handleStepperTap(() => setStepperValue((v) => v + 1))
                          }
                          reducedMotion={reducedMotion}
                          accessibilityLabel="Aumentar repetições"
                          accessibilityValue={{ now: stepperValue, min: 0 }}
                        >
                          <Plus size={20} color={colors.onSurface} strokeWidth={2.4} />
                        </StepperPressButton>
                      </View>

                      <Pressable
                        onPress={handleManualMainPress}
                        pressRetentionOffset={16}
                        style={s.mainActionBtnSlot}
                        accessibilityRole="button"
                        accessibilityLabel={
                          isMyoRepsBelowMin
                            ? `Registrar bloco de ${stepperValue} repetições e encerrar série`
                            : isLastAllowedBlock
                              ? `Registrar bloco de ${stepperValue} repetições e concluir série`
                              : `Registrar bloco de ${stepperValue} repetições e pausar ${intraRestS} segundos`
                        }
                      >
                        {({ pressed }) => (
                          <View
                            style={[
                              s.mainActionBtn,
                              isMyoRepsBelowMin
                                ? s.mainActionBtnAlert
                                : isLastAllowedBlock
                                  ? s.mainActionBtnGreen
                                  : s.mainActionBtnCoral,
                              pressed && { opacity: 0.85 },
                            ]}
                          >
                            <Text
                              allowFontScaling={true}
                              style={[
                                s.mainActionBtnText,
                                isMyoRepsBelowMin && s.mainActionBtnAlertText,
                              ]}
                            >
                              {isMyoRepsBelowMin
                                ? 'Encerrar série'
                                : isLastAllowedBlock
                                  ? 'Concluir série'
                                  : `Feito · Pausar ${intraRestS}s`}
                            </Text>
                          </View>
                        )}
                      </Pressable>
                    </View>

                    {!isFixedTotal && subReps.length >= 1 && (
                      <Pressable
                        onPress={() => {
                          triggerHaptic('success');
                          onFinishSet(subReps, false);
                        }}
                        style={({ pressed }) => [
                          s.secondaryFinishOpenBtn,
                          pressed && { opacity: 0.85 },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={`Concluir série agora com ${doneSum} repetições registradas`}
                      >
                        <Check size={16} color={colors.successText} strokeWidth={2.6} />
                        <Text
                          allowFontScaling={true}
                          style={s.secondaryFinishOpenBtnText}
                        >
                          Concluir série
                        </Text>
                      </Pressable>
                    )}
                  </View>
                )
              ) : hfPhase === 'review' ? (
                <View style={s.reviewActionsRow}>
                  {subReps.length < totalBlocks && (
                    <Pressable
                      onPress={handleResumeFromReview}
                      style={({ pressed }) => [
                        s.reviewResumeBtn,
                        pressed && { opacity: 0.85 },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Continuar blocos restantes"
                    >
                      <Text allowFontScaling={true} style={s.reviewResumeBtnText}>
                        Continuar
                      </Text>
                    </Pressable>
                  )}

                  <Pressable
                    disabled={subReps.length === 0}
                    onPress={() => {
                      triggerHaptic('success');
                      onFinishSet(subReps, false);
                    }}
                    pressRetentionOffset={16}
                    style={s.mainActionBtnSlot}
                    accessibilityRole="button"
                    accessibilityLabel={
                      subReps.length === 0
                        ? 'Conclua ao menos um bloco para salvar'
                        : `Concluir série com ${doneSum} repetições`
                    }
                  >
                    {({ pressed }) => (
                      <View
                        style={[
                          s.mainActionBtn,
                          s.mainActionBtnGreen,
                          subReps.length === 0 && s.mainActionBtnDisabled,
                          pressed && subReps.length > 0 && { opacity: 0.85 },
                        ]}
                      >
                        <Text
                          allowFontScaling={true}
                          style={[
                            s.mainActionBtnText,
                            subReps.length === 0 && s.mainActionBtnTextDisabled,
                          ]}
                        >
                          {subReps.length === 0 ? 'Nenhum bloco feito' : 'Concluir série'}
                        </Text>
                      </View>
                    )}
                  </Pressable>
                </View>
              ) : (
                <View style={s.hfActiveRow}>
                  <View style={s.hfTimerGroup}>
                    <Text allowFontScaling={true} style={s.hfTimerText}>
                      {`${String(hfRemaining).padStart(2, '0')}s`}
                    </Text>
                    <View
                      style={[
                        s.hfPhaseBadge,
                        hfPhase === 'work' ? s.hfPhaseWork : s.hfPhaseRest,
                      ]}
                    >
                      <Text
                        allowFontScaling={true}
                        style={[
                          s.hfPhaseBadgeText,
                          hfPhase === 'work' ? s.hfPhaseWorkText : s.hfPhaseRestText,
                        ]}
                      >
                        {hfPhase === 'prep'
                          ? 'Prepare-se'
                          : hfPhase === 'work'
                            ? `Execute ${targetBlockReps} reps`
                            : 'Pausa curta'}
                      </Text>
                    </View>
                  </View>

                  <View style={s.hfControlsGroup}>
                    {hfPhase === 'work' && (
                      <>
                        <Pressable
                          onPress={handleExtendHfWork}
                          style={({ pressed }) => [
                            s.hfExtendBtn,
                            pressed && { opacity: 0.75 },
                          ]}
                          accessibilityRole="button"
                          accessibilityLabel="Adicionar 5 segundos ao bloco atual"
                        >
                          <Text allowFontScaling={true} style={s.hfExtendBtnText}>
                            +5s
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={completeCurrentHfWorkBlock}
                          style={({ pressed }) => [
                            s.hfDoneNowBtn,
                            pressed && { opacity: 0.85 },
                          ]}
                          accessibilityRole="button"
                          accessibilityLabel="Terminei o bloco, iniciar pausa agora"
                        >
                          <Check size={16} color={colors.onPrimary} strokeWidth={2.8} />
                          <Text allowFontScaling={true} style={s.hfDoneNowBtnText}>
                            Terminei
                          </Text>
                        </Pressable>
                      </>
                    )}

                    <Pressable
                      onPress={handleToggleHfPause}
                      style={({ pressed }) => [s.hfIconBtn, pressed && { opacity: 0.75 }]}
                      accessibilityRole="button"
                      accessibilityLabel={
                        hfPaused ? 'Retomar mãos livres' : 'Pausar mãos livres'
                      }
                    >
                      {hfPaused ? (
                        <Play size={18} color={colors.onSurface} fill={colors.onSurface} />
                      ) : (
                        <Pause size={18} color={colors.onSurface} fill={colors.onSurface} />
                      )}
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        triggerHaptic('light');
                        setFullScreenVisible(true);
                      }}
                      style={({ pressed }) => [
                        s.hfScreenBtn,
                        pressed && { opacity: 0.75 },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Abrir modo tela cheia de alto contraste"
                    >
                      <Maximize2 size={18} color={colors.onSurface} />
                      {hfPhase !== 'work' && (
                        <Text allowFontScaling={true} style={s.hfScreenBtnText}>
                          Tela
                        </Text>
                      )}
                    </Pressable>
                  </View>
                </View>
              )}
            </View>

          </Animated.View>

          {/* 4. MENU INLINE 'MAIS AÇÕES' (⋯) FORA DO SHEET (sem corte em 40% de altura) */}
          {moreMenuVisible && (
            <View
              style={s.inlineEditorOverlay}
              accessibilityViewIsModal={true}
            >
              <View style={s.adjustCard}>
                <ScrollView
                  style={s.adjustCardScroll}
                  contentContainerStyle={s.adjustCardContent}
                  showsVerticalScrollIndicator={false}
                  bounces={false}
                  keyboardShouldPersistTaps="handled"
                >
                  <View style={s.moreMenuHeader}>
                    <Text allowFontScaling={true} style={s.adjustCardTitle}>
                      Ações da série
                    </Text>
                    <Pressable
                      onPress={() => setMoreMenuVisible(false)}
                      style={({ pressed }) => [
                        s.moreMenuCloseBtn,
                        pressed && { opacity: 0.75 },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Fechar menu de ações"
                    >
                      <X size={20} color={colors.onSurface} />
                    </Pressable>
                  </View>

                  <Pressable
                    onPress={handleRequestResetSet}
                    style={({ pressed }) => [
                      s.moreMenuItemBtn,
                      pressed && { opacity: 0.8 },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Reiniciar série e continuar no bloco 1"
                  >
                    <RotateCcw size={18} color={colors.onSurface} strokeWidth={2.2} />
                    <Text allowFontScaling={true} style={s.moreMenuItemText}>
                      Reiniciar série
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={handleRequestDiscardAndExit}
                    style={({ pressed }) => [
                      s.moreMenuItemBtn,
                      pressed && { opacity: 0.8 },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Descartar blocos e sair do painel"
                  >
                    <X size={18} color={colors.error} strokeWidth={2.2} />
                    <Text allowFontScaling={true} style={[s.moreMenuItemText, s.moreMenuItemDangerText]}>
                      Descartar e sair
                    </Text>
                  </Pressable>
                </ScrollView>
              </View>
            </View>
          )}

          {/* 5. EDITOR INLINE / OVERLAY FORA DO SHEET PARA BLOCO CONCLUÍDO */}
          {editingBlock !== null && (
            <View
              style={s.inlineEditorOverlay}
              accessibilityViewIsModal={true}
            >
              <View style={s.adjustCard}>
                <ScrollView
                  style={s.adjustCardScroll}
                  contentContainerStyle={s.adjustCardContent}
                  showsVerticalScrollIndicator={false}
                  bounces={false}
                  keyboardShouldPersistTaps="handled"
                >
                  <Text allowFontScaling={true} style={s.adjustCardTitle}>
                    {`Editar bloco ${editingBlock.index + 1}`}
                  </Text>

                  <View style={s.adjustStepperRow}>
                    <StepperPressButton
                      onPressIn={() =>
                        startStepperRepeat(
                          () =>
                            setEditingBlock((prev) =>
                              prev ? { ...prev, val: Math.max(0, prev.val - 1) } : null
                            ),
                          () => editingBlockValRef.current > 0
                        )
                      }
                      onPressOut={stopStepperRepeat}
                      onPress={() =>
                        handleStepperTap(
                          () =>
                            setEditingBlock((prev) =>
                              prev ? { ...prev, val: Math.max(0, prev.val - 1) } : null
                            ),
                          () => editingBlockValRef.current > 0
                        )
                      }
                      reducedMotion={reducedMotion}
                      accessibilityLabel="Diminuir repetições do bloco"
                      accessibilityValue={{ now: editingBlock.val, min: 0 }}
                    >
                      <Minus size={20} color={colors.onSurface} />
                    </StepperPressButton>

                    <View
                      style={s.stepperValCol}
                      accessible={true}
                      accessibilityLabel={`${editingBlock.val} ${editingBlock.val === 1 ? 'repetição' : 'repetições'}`}
                      accessibilityValue={{ now: editingBlock.val, min: 0 }}
                    >
                      <Text allowFontScaling={true} style={s.adjustValText}>
                        {editingBlock.val}
                      </Text>
                      <Text allowFontScaling={true} style={s.stepperUnitText}>
                        {editingBlock.val === 1 ? 'rep' : 'reps'}
                      </Text>
                    </View>

                    <StepperPressButton
                      onPressIn={() =>
                        startStepperRepeat(() =>
                          setEditingBlock((prev) =>
                            prev ? { ...prev, val: prev.val + 1 } : null
                          )
                        )
                      }
                      onPressOut={stopStepperRepeat}
                      onPress={() =>
                        handleStepperTap(() =>
                          setEditingBlock((prev) =>
                            prev ? { ...prev, val: prev.val + 1 } : null
                          )
                        )
                      }
                      reducedMotion={reducedMotion}
                      accessibilityLabel="Aumentar repetições do bloco"
                      accessibilityValue={{ now: editingBlock.val, min: 0 }}
                    >
                      <Plus size={20} color={colors.onSurface} />
                    </StepperPressButton>
                  </View>

                  {/* Ação 1: Salvar reps (não pausa nem reinicia timer de pausa em andamento) */}
                  <View style={s.adjustActionsRow}>
                    <Pressable
                      onPress={() => setEditingBlock(null)}
                      style={s.adjustCancelBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Cancelar edição do bloco"
                    >
                      <Text allowFontScaling={true} style={s.adjustCancelBtnText}>
                        Cancelar
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        if (!editingBlock) return;
                        if (editingBlock.val === 0) {
                          triggerHaptic('warning');
                          const targetBlock = editingBlock;
                          const remainingWithoutZero = subReps.filter(
                            (_, idx) => idx !== targetBlock.index
                          );
                          setConfirmDialog({
                            title: `Salvar 0 reps no bloco ${targetBlock.index + 1}?`,
                            message:
                              remainingWithoutZero.length > 0
                                ? 'Deseja realmente salvar 0 repetições neste bloco ou encerrar a série sem ele?'
                                : 'Deseja realmente salvar 0 repetições neste bloco?',
                            confirmLabel: 'Salvar 0 reps',
                            onConfirm: () => {
                              triggerHaptic('light');
                              const updated = [...subReps];
                              updated[targetBlock.index] = 0;
                              subRepsRef.current = updated;
                              setSubReps(updated);
                              onUpdateSubReps?.(updated);
                              setConfirmDialog(null);
                              setEditingBlock(null);
                            },
                            ...(remainingWithoutZero.length > 0
                              ? {
                                  extraActionLabel: 'Encerrar série',
                                  onExtraAction: () => {
                                    setConfirmDialog(null);
                                    setEditingBlock(null);
                                    onFinishSet(remainingWithoutZero, false);
                                  },
                                }
                              : {}),
                          });
                          return;
                        }
                        triggerHaptic('light');
                        const updated = [...subReps];
                        updated[editingBlock.index] = editingBlock.val;
                        subRepsRef.current = updated;
                        setSubReps(updated);
                        onUpdateSubReps?.(updated);
                        setEditingBlock(null);
                      }}
                      style={s.adjustConfirmBtn}
                      accessibilityRole="button"
                      accessibilityLabel={`Salvar ${editingBlock.val} repetições no bloco ${editingBlock.index + 1}`}
                    >
                      <Text allowFontScaling={true} style={s.adjustConfirmBtnText}>
                        Salvar reps
                      </Text>
                    </Pressable>
                  </View>

                  {/* Ação 2: Resetar a partir do bloco N (pede confirmação se houver blocos seguintes) */}
                  <Pressable
                    onPress={() => {
                      if (!editingBlock) return;
                      handleRequestResetFromBlock(editingBlock.index);
                    }}
                    style={({ pressed }) => [
                      s.resetFromBlockBtn,
                      pressed && { opacity: 0.8 },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Resetar a partir do bloco ${editingBlock.index + 1}`}
                  >
                    <RotateCcw size={15} color={colors.onSurface} />
                    <Text allowFontScaling={true} style={s.resetFromBlockBtnText}>
                      {`Resetar a partir do bloco ${editingBlock.index + 1}`}
                    </Text>
                  </Pressable>
                </ScrollView>
              </View>
            </View>
          )}

          {/* 6. DIÁLOGO TEMÁTICO DE CONFIRMAÇÃO FORA DO SHEET (sem Alert.alert nativo) */}
          {confirmDialog !== null && (
            <View
              style={s.confirmDialogOverlay}
              accessibilityViewIsModal={true}
            >
              <View style={s.adjustCard}>
                <ScrollView
                  style={s.adjustCardScroll}
                  contentContainerStyle={s.adjustCardContent}
                  showsVerticalScrollIndicator={false}
                  bounces={false}
                  keyboardShouldPersistTaps="handled"
                >
                  <Text allowFontScaling={true} style={s.adjustCardTitle}>
                    {confirmDialog.title}
                  </Text>
                  <Text allowFontScaling={true} style={s.confirmDialogMessage}>
                    {confirmDialog.message}
                  </Text>

                  <View style={s.adjustActionsRow}>
                    <Pressable
                      onPress={() => setConfirmDialog(null)}
                      style={({ pressed }) => [
                        s.adjustCancelBtn,
                        pressed && { opacity: 0.8 },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Cancelar"
                    >
                      <Text allowFontScaling={true} style={s.adjustCancelBtnText}>
                        Cancelar
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={confirmDialog.onConfirm}
                      style={({ pressed }) => [
                        confirmDialog.destructive
                          ? s.confirmDialogDangerBtn
                          : s.adjustConfirmBtn,
                        pressed && { opacity: 0.85 },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={confirmDialog.confirmLabel}
                    >
                      <Text
                        allowFontScaling={true}
                        style={
                          confirmDialog.destructive
                            ? s.confirmDialogDangerBtnText
                            : s.adjustConfirmBtnText
                        }
                      >
                        {confirmDialog.confirmLabel}
                      </Text>
                    </Pressable>
                  </View>

                  {confirmDialog.extraActionLabel && confirmDialog.onExtraAction && (
                    <Pressable
                      onPress={confirmDialog.onExtraAction}
                      style={({ pressed }) => [
                        s.resetFromBlockBtn,
                        pressed && { opacity: 0.8 },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={confirmDialog.extraActionLabel}
                    >
                      <Text allowFontScaling={true} style={s.resetFromBlockBtnText}>
                        {confirmDialog.extraActionLabel}
                      </Text>
                    </Pressable>
                  )}
                </ScrollView>
              </View>
            </View>
          )}

          {/* 7. OVERLAY TELA CHEIA DE ALTO CONTRASTE (Mãos Livres, sem <Modal>) */}
          {fullScreenVisible && handsFree && (
            <View
              accessibilityViewIsModal={true}
              style={[
                s.fullScreenContainer,
                {
                  paddingTop: Math.max(insets.top, 24),
                  paddingBottom: Math.max(insets.bottom, 24),
                },
              ]}
            >
              <View style={s.fullScreenHeader}>
                <View style={{ flex: 1, marginRight: 12 }}>
                  <Text allowFontScaling={true} style={s.fullScreenExerciseName}>
                    {exerciseName || 'Exercício'}
                  </Text>
                  <Text allowFontScaling={true} style={s.fullScreenTechSubtitle}>
                    {`${techName} · ${weightText}`}
                  </Text>
                </View>

                <Pressable
                  onPress={() => {
                    triggerHaptic('light');
                    setFullScreenVisible(false);
                  }}
                  style={s.fullScreenMinimizeBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Minimizar tela cheia"
                >
                  <Minimize2 size={24} color={colors.onSurface} />
                </Pressable>
              </View>

              {hfPhase === 'review' ? (
                <>
                  <View style={s.fullScreenCenter}>
                    <View style={s.fullScreenReviewCard}>
                      <Text allowFontScaling={true} style={s.fullScreenReviewTitle}>
                        Revisão dos blocos
                      </Text>
                      <Text allowFontScaling={true} style={s.fullScreenReviewTotal}>
                        {`${doneSum} ${doneSum === 1 ? 'rep' : 'reps'}`}
                      </Text>
                      <Text
                        allowFontScaling={true}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                        style={[
                          s.fullScreenReviewSummary,
                          subReps.length === 0 && s.fullScreenReviewSummaryEmpty,
                        ]}
                      >
                        {subReps.length > 0
                          ? `Feitos: ${subReps.join('+')}`
                          : 'Nenhum bloco registrado ainda'}
                      </Text>
                      {subReps.length > 0 && (
                        <Pressable
                          onPress={handleUndoLastBlock}
                          style={({ pressed }) => [
                            s.fullScreenReviewUndoBtn,
                            pressed && { opacity: 0.75 },
                          ]}
                          accessibilityRole="button"
                          accessibilityLabel="Desfazer último bloco"
                        >
                          <Undo2 size={16} color={colors.onSurface} />
                          <Text allowFontScaling={true} style={s.fullScreenReviewUndoBtnText}>
                            Desfazer último bloco
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  </View>

                  <View style={s.fullScreenBottomStack}>
                    {subReps.length < totalBlocks && (
                      <Pressable
                        onPress={handleResumeFromReview}
                        style={({ pressed }) => [
                          s.fullScreenSecondaryBtn,
                          { flex: 0 },
                          pressed && { opacity: 0.85 },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel="Continuar blocos restantes"
                      >
                        <Text allowFontScaling={true} style={s.fullScreenSecondaryBtnText}>
                          Continuar blocos
                        </Text>
                      </Pressable>
                    )}

                    <View style={s.fullScreenActionsRow}>
                      <Pressable
                        onPress={() => {
                          triggerHaptic('light');
                          setFullScreenVisible(false);
                        }}
                        style={({ pressed }) => [
                          s.fullScreenSecondaryBtn,
                          pressed && { opacity: 0.8 },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel="Ajustar blocos no painel"
                      >
                        <Text allowFontScaling={true} style={s.fullScreenSecondaryBtnText}>
                          Ajustar blocos
                        </Text>
                      </Pressable>

                      <Pressable
                        disabled={subReps.length === 0}
                        onPress={() => {
                          triggerHaptic('success');
                          onFinishSet(subReps, false);
                        }}
                        style={({ pressed }) => [
                          s.fullScreenFinishBtn,
                          subReps.length === 0 && s.mainActionBtnDisabled,
                          pressed && { opacity: 0.88 },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={
                          subReps.length === 0
                            ? 'Conclua ao menos um bloco para salvar'
                            : `Concluir série com ${doneSum} repetições`
                        }
                      >
                        <Text
                          allowFontScaling={true}
                          style={[
                            s.fullScreenFinishBtnText,
                            subReps.length === 0 && s.mainActionBtnTextDisabled,
                          ]}
                        >
                          Concluir série
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                </>
              ) : (
                <>
                  <View style={s.fullScreenCenter}>
                    <View
                      style={[
                        s.fullScreenPhasePill,
                        hfPhase === 'work' ? s.hfPhaseWork : s.hfPhaseRest,
                      ]}
                    >
                      <Text
                        allowFontScaling={true}
                        accessibilityLiveRegion="polite"
                        style={[
                          s.fullScreenPhasePillText,
                          hfPhase === 'work' ? s.hfPhaseWorkText : s.hfPhaseRestText,
                        ]}
                      >
                        {hfPhase === 'prep'
                          ? 'Prepare-se'
                          : hfPhase === 'work'
                            ? `Execute ${targetBlockReps} reps`
                            : 'Pausa curta'}
                      </Text>
                    </View>

                    <Text
                      allowFontScaling={true}
                      accessibilityLabel={`${hfRemaining} segundos`}
                      style={[
                        s.fullScreenGiantTimer,
                        hfPhase === 'work' ? s.fullScreenTimerWork : s.fullScreenTimerRest,
                      ]}
                    >
                      {String(hfRemaining).padStart(2, '0')}
                    </Text>

                    <Text
                      allowFontScaling={true}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      style={s.fullScreenBlockInfo}
                    >
                      {subReps.length > 0
                        ? `${blockCounterLabel} · Feitos: ${subReps.join('+')}`
                        : blockCounterLabel}
                    </Text>
                  </View>

                  <View style={s.fullScreenBottomStack}>
                    {hfPhase === 'work' && (
                      <View style={s.fullScreenWorkRow}>
                        <Pressable
                          onPress={completeCurrentHfWorkBlock}
                          style={({ pressed }) => [
                            s.fullScreenDoneNowBtn,
                            { flex: 1 },
                            pressed && { opacity: 0.85 },
                          ]}
                          accessibilityRole="button"
                          accessibilityLabel="Terminei o bloco, iniciar pausa agora"
                        >
                          <Check size={20} color={colors.onPrimary} strokeWidth={2.8} />
                          <Text allowFontScaling={true} style={s.fullScreenDoneNowBtnText}>
                            Terminei o bloco
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={handleExtendHfWork}
                          style={({ pressed }) => [
                            s.fullScreenExtendBtn,
                            pressed && { opacity: 0.8 },
                          ]}
                          accessibilityRole="button"
                          accessibilityLabel="Adicionar 5 segundos ao bloco atual"
                        >
                          <Text allowFontScaling={true} style={s.fullScreenExtendBtnText}>
                            +5s
                          </Text>
                        </Pressable>
                      </View>
                    )}

                    <View style={s.fullScreenActionsRow}>
                      <Pressable
                        onPress={handleToggleHfPause}
                        style={({ pressed }) => [
                          s.fullScreenSecondaryBtn,
                          pressed && { opacity: 0.8 },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={hfPaused ? 'Retomar' : 'Pausar'}
                      >
                        <Text allowFontScaling={true} style={s.fullScreenSecondaryBtnText}>
                          {hfPaused ? 'Retomar' : 'Pausar'}
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() => {
                          triggerHaptic('light');
                          startHfPhase('review', 0);
                        }}
                        style={({ pressed }) => [
                          s.fullScreenPrimaryBtn,
                          pressed && { opacity: 0.8 },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel="Revisar blocos concluídos"
                      >
                        <Text allowFontScaling={true} style={s.fullScreenPrimaryBtnText}>
                          Revisar blocos
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                </>
              )}
            </View>
          )}
        </View>
      )}
    </View>
  );
});

interface StepperPressButtonProps {
  onPressIn: () => void;
  onPressOut: () => void;
  onPress: () => void;
  reducedMotion: boolean;
  accessibilityLabel: string;
  accessibilityValue: { now: number; min: number };
  children: React.ReactNode;
}

const StepperPressButton = React.memo(function StepperPressButton({
  onPressIn,
  onPressOut,
  onPress,
  reducedMotion,
  accessibilityLabel,
  accessibilityValue,
  children,
}: StepperPressButtonProps) {
  const s = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      onPress={onPress}
      hitSlop={4}
      pressRetentionOffset={16}
      style={s.stepperBtnSlot}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={accessibilityValue}
    >
      {({ pressed }) => (
        <View
          style={[
            s.stepperBtn,
            pressed && s.stepperBtnPressed,
            pressed && { opacity: 0.82 },
          ]}
        >
          {children}
        </View>
      )}
    </Pressable>
  );
});

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  rootSheet: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 999,
  },
  rootMini: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 999,
  },
  sheetLayer: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
  },
  sheetContainer: {
    width: '100%',
    backgroundColor: colors.surfaceContainer,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    borderColor: colors.outlineVariant,
    paddingTop: 4,
    paddingHorizontal: 16,
  },
  sheetBottomBleed: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '100%',
    height: 48,
    backgroundColor: colors.surfaceContainer,
  },
  sheetHandleArea: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 8,
    paddingBottom: 6,
    minHeight: 24,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.outline,
  },

  // Mini-Dock
  miniDockContainer: {
    paddingHorizontal: 12,
    paddingTop: 6,
    backgroundColor: colors.transparent,
  },
  miniDockBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 64,
    backgroundColor: colors.surfaceContainer,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  miniDockLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  miniDockInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  miniDockStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  miniDockStatusText: {
    fontFamily: F.numberBold,
    fontSize: 14,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
  },
  miniDockSummaryText: {
    fontFamily: F.number,
    fontSize: 12,
    color: colors.onSurfaceVariant,
    fontVariant: ['tabular-nums'],
  },
  miniExpandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 24,
    backgroundColor: colors.onSurface,
    flexShrink: 0,
  },
  miniExpandBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 13,
    color: colors.background,
  },

  // Header fixo no topo do Sheet
  header: {
    marginBottom: 6,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 40,
    gap: 8,
  },
  headerTitleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  techBadge: {
    minWidth: 38,
    height: 26,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  techBadgeText: {
    fontFamily: F.numberBold,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  techNameText: {
    flexShrink: 1,
    fontFamily: F.bodyMedium,
    fontSize: 16,
    color: colors.onSurface,
  },
  weightText: {
    fontFamily: F.number,
    fontSize: 13,
    lineHeight: 18,
    color: colors.onSurfaceVariant,
    fontVariant: ['tabular-nums'],
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexShrink: 0,
  },
  headerNeutralIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 8,
  },
  handsFreeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minWidth: 48,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 9999,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  handsFreeChipActive: {
    backgroundColor: colors.successContainer,
    borderColor: colors.success,
  },
  handsFreeDotOn: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.success,
  },
  handsFreeChipText: {
    fontFamily: F.bodyMedium,
    fontSize: 13,
    color: colors.onSurface,
  },
  handsFreeChipTextActive: {
    fontFamily: F.bodyMedium,
    color: colors.onSurface,
  },
  handsFreeHintText: {
    fontFamily: F.body,
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.onSurfaceVariant,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },

  // Corpo & Blocos
  sheetBodyScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  sheetBodyContent: {
    paddingBottom: 10,
  },
  blocksSectionGroup: {
    marginTop: 8,
    gap: 6,
  },
  progressLabelsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  progressLabelCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  restPauseExtraHint: {
    fontFamily: F.bodyMedium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.primaryText,
  },
  progressStatusText: {
    fontFamily: F.bodyMedium,
    fontSize: 13.5,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
  },
  undoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minWidth: 48,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 9999,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  undoChipText: {
    fontFamily: F.bodyMedium,
    fontSize: 13,
    color: colors.onSurface,
  },
  horizontalBlocksScroll: {
    width: '100%',
  },
  horizontalBlocksContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingRight: 4,
  },
  blockBoxHorizontal: {
    width: 56,
    height: 56,
    flexGrow: 0,
    flexShrink: 0,
    borderRadius: 12,
    paddingHorizontal: 4,
    paddingVertical: 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  blockBoxTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  blockBoxDone: {
    backgroundColor: colors.success,
    borderWidth: 1,
    borderColor: colors.success,
  },
  blockBoxIndexDone: {
    fontFamily: F.numberBold,
    fontSize: 10.5,
    lineHeight: 12,
    color: colors.onSuccess,
    fontVariant: ['tabular-nums'],
  },
  blockBoxValDone: {
    fontFamily: F.numberBold,
    fontSize: 18,
    lineHeight: 21,
    color: colors.onSuccess,
    fontVariant: ['tabular-nums'],
  },
  blockBoxCurrent: {
    backgroundColor: colors.primaryContainer,
    borderWidth: 2.5,
    borderColor: colors.primary,
    paddingVertical: 1,
    gap: 0,
  },
  blockBoxIndexCurrent: {
    fontFamily: F.numberBold,
    fontSize: 10.5,
    lineHeight: 12,
    color: colors.onPrimaryContainer,
    fontVariant: ['tabular-nums'],
  },
  blockBoxValCurrent: {
    fontFamily: F.numberBold,
    fontSize: 17,
    lineHeight: 19,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
  },
  blockBoxNowLabel: {
    fontFamily: F.bodyMedium,
    fontSize: 10,
    lineHeight: 11,
    color: colors.onPrimaryContainer,
  },
  totalSummaryWrap: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 8,
  },
  totalSummaryPrimary: {
    fontFamily: F.numberBold,
    fontSize: 26,
    lineHeight: 30,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
  },
  totalSummarySecondary: {
    flexShrink: 1,
    fontFamily: F.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.onSurfaceVariant,
    fontVariant: ['tabular-nums'],
  },

  myoWarningBanner: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.errorContainer,
  },
  myoWarningText: {
    flex: 1,
    fontFamily: F.bodyMedium,
    fontSize: 12,
    color: colors.onErrorContainer,
    fontVariant: ['tabular-nums'],
  },

  // Rodapé de Ação
  footerActionArea: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
  },
  manualControlsColumn: {
    gap: 8,
  },
  manualControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1.5,
    borderColor: colors.outline,
    borderRadius: 9999,
    paddingHorizontal: 4,
    height: 56,
  },
  stepperBtnSlot: {
    width: 48,
    height: 48,
  },
  stepperBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnPressed: {
    backgroundColor: colors.surfaceBright,
  },
  stepperValCol: {
    minWidth: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValText: {
    textAlign: 'center',
    fontFamily: F.numberBold,
    fontSize: 22,
    lineHeight: 24,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
  },
  stepperUnitText: {
    fontFamily: F.body,
    fontSize: 14,
    lineHeight: 16,
    color: colors.onSurfaceVariant,
  },
  mainActionBtnSlot: {
    flex: 1,
    minHeight: 56,
  },
  mainActionBtn: {
    width: '100%',
    minHeight: 56,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  mainActionBtnCoral: {
    backgroundColor: colors.primary,
  },
  mainActionBtnGreen: {
    backgroundColor: colors.success,
  },
  mainActionBtnAlert: {
    backgroundColor: colors.error,
  },
  mainActionBtnDisabled: {
    backgroundColor: colors.surfaceDisabled,
  },
  mainActionBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 14,
    color: colors.onPrimary,
    fontVariant: ['tabular-nums'],
  },
  mainActionBtnAlertText: {
    color: colors.onError,
  },
  mainActionBtnTextDisabled: {
    color: colors.onSurfaceDisabled,
  },
  secondaryFinishOpenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 56,
    borderRadius: 9999,
    backgroundColor: colors.successContainer,
    borderWidth: 1,
    borderColor: colors.success,
  },
  secondaryFinishOpenBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 14,
    color: colors.onSurface,
  },

  // Rodapé de série já concluída (cap fixo / Myo-Reps finalizado)
  completedCapWrap: {
    gap: 10,
  },
  completedCapCopyCol: {
    gap: 2,
  },
  completedCapSummaryText: {
    fontFamily: F.bodyMedium,
    fontSize: 13.5,
    lineHeight: 18,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
  },
  completedCapHintText: {
    fontFamily: F.body,
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.onSurfaceVariant,
  },
  completedCapPrimaryBtn: {
    width: '100%',
    minHeight: 56,
    borderRadius: 9999,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  completedCapPrimaryBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 14,
    color: colors.onPrimary,
  },

  // Pausa manual no rodapé (contador 48 px em linha própria acima dos botões)
  restActiveWrap: {
    gap: 8,
  },
  restCountdownDigits: {
    fontFamily: F.numberBold,
    fontSize: 48,
    lineHeight: 50,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  restProgressTrack: {
    position: 'relative',
    width: '100%',
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surfaceContainerHigh,
    overflow: 'hidden',
  },
  restProgressFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
    width: '100%',
    borderRadius: 2,
    backgroundColor: colors.primary,
  },
  restActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  finishEarlyRestBtn: {
    flex: 1,
    minWidth: 48,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 9999,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  finishEarlyRestBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 14,
    color: colors.onSurface,
  },
  skipRestBtn: {
    flex: 1,
    minWidth: 72,
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 9999,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipRestBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 14,
    color: colors.onPrimary,
  },

  // Mãos Livres
  hfActiveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    minHeight: 56,
    gap: 8,
  },
  hfTimerGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  hfTimerText: {
    fontFamily: F.numberBold,
    fontSize: 26,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
  },
  hfPhaseBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 9999,
  },
  hfPhaseWork: {
    backgroundColor: colors.primaryContainer,
  },
  hfPhaseWorkText: {
    color: colors.onPrimaryContainer,
  },
  hfPhaseRest: {
    backgroundColor: colors.successContainer,
  },
  hfPhaseRestText: {
    color: colors.successText,
  },
  hfPhaseBadgeText: {
    fontFamily: F.numberBold,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  hfControlsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    flexShrink: 0,
  },
  hfExtendBtn: {
    minWidth: 48,
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 24,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hfExtendBtnText: {
    fontFamily: F.numberBold,
    fontSize: 13,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
  },
  hfDoneNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minWidth: 48,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 24,
    backgroundColor: colors.primary,
  },
  hfDoneNowBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 13,
    color: colors.onPrimary,
  },
  hfIconBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hfScreenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minWidth: 48,
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 24,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  hfScreenBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 13,
    color: colors.onSurface,
  },
  reviewActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  reviewResumeBtn: {
    minWidth: 48,
    minHeight: 56,
    paddingHorizontal: 18,
    borderRadius: 9999,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewResumeBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 14,
    color: colors.onSurface,
  },

  // Overlay Tela Cheia (sem <Modal>)
  fullScreenContainer: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.surfaceDim,
    paddingHorizontal: 20,
    justifyContent: 'space-between',
    zIndex: 1000,
  },
  fullScreenHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  fullScreenExerciseName: {
    fontFamily: F.numberBold,
    fontSize: 22,
    color: colors.onSurface,
  },
  fullScreenTechSubtitle: {
    fontFamily: F.number,
    fontSize: 14,
    color: colors.onSurfaceVariant,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  fullScreenMinimizeBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullScreenCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 32,
  },
  fullScreenPhasePill: {
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 9999,
    marginBottom: 24,
  },
  fullScreenPhasePillText: {
    fontFamily: F.numberBold,
    fontSize: 18,
    fontVariant: ['tabular-nums'],
  },
  fullScreenGiantTimer: {
    fontFamily: F.numberBold,
    fontSize: 96,
    lineHeight: 104,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  fullScreenTimerWork: {
    color: colors.primaryText,
  },
  fullScreenTimerRest: {
    color: colors.successText,
  },
  fullScreenBlockInfo: {
    fontFamily: F.number,
    fontSize: 18,
    color: colors.onSurfaceVariant,
    fontVariant: ['tabular-nums'],
    marginTop: 20,
    textAlign: 'center',
  },
  fullScreenBottomStack: {
    gap: 12,
  },
  fullScreenWorkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  fullScreenExtendBtn: {
    minWidth: 72,
    height: 56,
    paddingHorizontal: 16,
    borderRadius: 9999,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullScreenExtendBtnText: {
    fontFamily: F.numberBold,
    fontSize: 16,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
  },
  fullScreenReviewCard: {
    width: '100%',
    backgroundColor: colors.surfaceContainer,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  fullScreenReviewTitle: {
    fontFamily: F.bodyMedium,
    fontSize: 15,
    color: colors.onSurfaceVariant,
  },
  fullScreenReviewTotal: {
    fontFamily: F.numberBold,
    fontSize: 36,
    lineHeight: 42,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
  },
  fullScreenReviewSummary: {
    fontFamily: F.number,
    fontSize: 15,
    lineHeight: 22,
    color: colors.successText,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  fullScreenReviewSummaryEmpty: {
    color: colors.onSurfaceVariant,
  },
  fullScreenReviewUndoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minWidth: 48,
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 24,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    marginTop: 6,
  },
  fullScreenReviewUndoBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 14,
    color: colors.onSurface,
  },
  fullScreenFinishBtn: {
    flex: 1.2,
    height: 56,
    borderRadius: 9999,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullScreenFinishBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 16,
    color: colors.onSuccess,
  },
  fullScreenDoneNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 56,
    borderRadius: 9999,
    backgroundColor: colors.primary,
  },
  fullScreenDoneNowBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 16,
    color: colors.onPrimary,
  },
  fullScreenActionsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  fullScreenSecondaryBtn: {
    flex: 1,
    height: 56,
    borderRadius: 9999,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullScreenSecondaryBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 16,
    color: colors.onSurface,
  },
  fullScreenPrimaryBtn: {
    flex: 1.2,
    height: 56,
    borderRadius: 9999,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullScreenPrimaryBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 16,
    color: colors.onSurface,
  },

  // Editor Inline/Overlay dentro do sheetLayer (sem <Modal>, sem corte em 40%)
  inlineEditorOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    zIndex: 50,
  },
  confirmDialogOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    zIndex: 50,
  },
  adjustCard: {
    width: '100%',
    maxWidth: 340,
    maxHeight: '85%',
    backgroundColor: colors.surfaceContainerHigh,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    overflow: 'hidden',
  },
  adjustCardScroll: {
    width: '100%',
  },
  adjustCardContent: {
    padding: 18,
    alignItems: 'center',
    gap: 14,
  },
  adjustCardTitle: {
    fontFamily: F.bodyMedium,
    fontSize: 16,
    color: colors.onSurface,
    textAlign: 'center',
  },
  confirmDialogMessage: {
    fontFamily: F.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
  adjustStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
  },
  adjustValText: {
    minWidth: 48,
    textAlign: 'center',
    fontFamily: F.numberBold,
    fontSize: 28,
    lineHeight: 30,
    color: colors.primaryText,
    fontVariant: ['tabular-nums'],
  },
  adjustActionsRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  adjustCancelBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 24,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  adjustCancelBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 13,
    color: colors.onSurface,
    textAlign: 'center',
  },
  adjustConfirmBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 24,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  adjustConfirmBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 13,
    color: colors.onSuccess,
    textAlign: 'center',
  },
  confirmDialogDangerBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 24,
    backgroundColor: colors.error,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  confirmDialogDangerBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 13,
    color: colors.onError,
    textAlign: 'center',
  },
  resetFromBlockBtn: {
    width: '100%',
    minHeight: 48,
    borderRadius: 24,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
  resetFromBlockBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 13,
    color: colors.onSurface,
  },
  moreMenuHeader: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  moreMenuCloseBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreMenuItemBtn: {
    width: '100%',
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  moreMenuItemText: {
    fontFamily: F.bodyMedium,
    fontSize: 14,
    color: colors.onSurface,
  },
  moreMenuItemDangerText: {
    color: colors.error,
  },
});
