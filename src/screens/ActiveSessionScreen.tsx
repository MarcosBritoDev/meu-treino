import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  AppState,
  View,
  StyleSheet,
  Pressable,
  TextInput,
  Modal,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { FlashList, FlashListRef } from '@shopify/flash-list';
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeepAwake } from 'expo-keep-awake';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  Timer,
  Check,
  Plus,
  Calculator,
  MoreVertical,
  ChevronDown,
  ChevronUp,
  Dumbbell,
  AlertTriangle,
  Minus,
  X,
  Clock,
  Trophy,
  Flame,
  Trash2,
  FileText,
  ChevronRight,
  Percent,
  Footprints,
} from 'lucide-react-native';
import { RootStackParamList } from '../navigation/types';
import { radii, fontFamilies, withAlpha, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { getSessionTokens } from '../ui/session/tokens';
import { Text } from '../ui/Text';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { PRBadge } from '../ui/PRBadge';
import { Toast } from '../ui/Toast';
import { ConfirmModal } from '../ui/ConfirmModal';
import { PlateCalculatorSheet, type CalculatorTab } from '../ui/PlateCalculatorSheet';
import { ActiveExerciseActionSheet } from '../ui/ActiveExerciseActionSheet';
import { EditSessionExerciseSheet } from '../ui/EditSessionExerciseSheet';
import { QuickNumberPadSheet } from '../ui/QuickNumberPadSheet';
import { ExerciseCard, type ExerciseCardProps } from '../ui/ExerciseCard';
import { SetTypeSheet, SetTypeOptionKey } from '../ui/SetTypeSheet';
import { triggerHaptic } from '../ui/haptics';
import { useShallow } from 'zustand/react/shallow';
import { useSettingsStore } from '../store/useSettingsStore';
import { useRestTimerStore } from '../store/useRestTimerStore';
import { useRestTimerController } from '../hooks/useRestTimerController';
import {
  createActionLock,
  isSessionOpenableStatus,
  resolveRemovedExerciseCleanup,
} from '../hooks/useSessionLifecycle';
import { getExpoDb } from '../db/client';
import {
  discardSessionTx,
  ensureSessionRecoveryColumns,
  finishSessionTx,
} from '../db/sessions';
import { tryAutoBackupToGist } from '../db/githubBackup';
import {
  cancelRestNotification,
  scheduleRestNotification,
} from '../utils/restNotifications';
import {
  getActiveSessionFixture,
  type DevFixtureMode,
} from '../dev/activeSessionFixtures';
import {
  BreakUIToggle,
  getInitialDevFixtureMode,
  persistDevFixtureMode,
} from '../dev/BreakUIToggle';
import { SetTable, type SetMenuAction, type SetVM } from '../ui/session/SetTable';
import { RestFooter } from '../ui/session/RestFooter';
import { SessionTimerPill } from '../ui/session/SessionTimerPill';
import { TechniqueDock } from '../ui/session/TechniqueDock';
import {
  Unit,
  formatWeight,
  formatWeightDisplay,
  parseNumber,
  displayToKg,
  detectarPR,
  cycleRest,
  defaultRestFor,
  suggestDropWeightKg,
  calcDropFromWeightKg,
  recalculateDropCascade,
  recalculateWarmupLoads,
  canGeneratePR,
  shouldSkipRestForPair,
  calcularVolume,
  SupersetType,
  SetType,
  RepsMode,
  EffortMode,
} from '../domain/sessionMath';
import {
  isMicroPauseTechnique,
  parseTechniqueConfig,
  parseSubReps,
  shouldStopMyoReps,
  sumSubReps,
  getDefaultSubReps,
  MyoRepsConfig,
  DEFAULT_CLUSTER_CONFIG,
  DEFAULT_MUSCLE_ROUND_CONFIG,
  DEFAULT_MYO_REPS_CONFIG,
  DEFAULT_REST_PAUSE_CONFIG,
} from '../domain/techniqueMath';
import { calcEstimated1RM, isExcludedFrom1RM, isSetEligibleForE1RM } from '../domain/progressMath';
import {
  calcDoubleProgressionSuggestion,
  canCompleteSetWithWeight,
  type DoubleProgressionSuggestion,
  type ProgressionSet,
} from '../domain/doubleProgression';

const MINI_DOCK_HEIGHT = 96;
const SHEET_DOCK_HEIGHT = 400;
const REST_TIMER_HEIGHT = 136;
const EXERCISE_LIST_OVERRIDE_PROPS = { initialDrawBatchSize: 8 };

// Persistência em memória por sessão para restaurar técnica ativa ao navegar/retornar sem alterar SQLite
const persistedActiveTechniqueBySession = new Map<
  string,
  { setId: string; mode: 'sheet' | 'mini' }
>();

type RouteParams = RouteProp<RootStackParamList, 'ActiveSession'>;
type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

interface SetItem {
  id: string;
  sessionExerciseId: string;
  index: number;
  weight: number;
  reps: number;
  rpe: number | null;
  isWarmup: boolean;
  completedAt: number | null;
  isPrWeight: boolean;
  isPrVolume: boolean;
  type: SetType;
  repsMode: RepsMode;
  minReps?: number | null;
  maxReps?: number | null;
  effortMode: EffortMode;
  effortValue?: number | null;
  effortValueMax?: number | null;
  effortRefExerciseId?: string | null;
  restS?: number | null;
  is_session_only: boolean;
  drop_percent?: number | null;
  manual_weight?: boolean;
  technique_config?: string | null;
  techniqueConfig?: string | null;
  sub_reps?: string | null;
  subReps?: string | null;
}

interface ActiveExerciseItem {
  id: string; // session_exercises.id
  exerciseId: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  defaultIncrement?: number;
  targetSets: number;
  repMin: number;
  repMax: number;
  restS: number;
  note: string | null;
  previousLog: string;
  previousSets: { weight: number; reps: number }[];
  previousWarmupSets?: { weight: number; reps: number }[];
  lastSessionAt?: number | null;
  lastSessionSets?: ProgressionSet[];
  sets: SetItem[];
  supersetId?: string | null;
  supersetType?: SupersetType | null;
}

export const ActiveSessionScreen: React.FC = () => {
  // Mantém a tela acesa durante todo o treino em andamento
  useKeepAwake();
  const { colors, themeId } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isNarrow = windowWidth <= 360;
  const reducedMotion = useReducedMotion();

  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteParams>();
  const sessionId = route.params?.sessionId;

  const isSandboxRoute = __DEV__ && sessionId === '__break_ui__';
  const [devFixtureMode, setDevFixtureMode] = useState<DevFixtureMode>(() =>
    getInitialDevFixtureMode(isSandboxRoute ? 'demo' : 'live')
  );
  const isDevFixtureActive = __DEV__ && devFixtureMode !== 'live';

  const handleChangeDevFixture = useCallback((next: DevFixtureMode) => {
    setDevFixtureMode(next);
    persistDevFixtureMode(next);
  }, []);

  const getSessionDb = useCallback(() => {
    if (isDevFixtureActive) {
      return {
        runSync: () => {},
        getAllSync: <T = any>() => [] as T[],
      };
    }
    return getExpoDb();
  }, [isDevFixtureActive]);

  const {
    unit,
    defaultIncrement,
    defaultRestS,
    autoRestTimer,
    restAlert,
    showProgressionHints,
    workoutLogMode,
    oneRmFormula,
    oneRmMaxReps,
  } = useSettingsStore(
    useShallow((s) => ({
      unit: s.unit,
      defaultIncrement: s.defaultIncrement,
      defaultRestS: s.defaultRestS,
      autoRestTimer: s.autoRestTimer,
      restAlert: s.restAlert,
      showProgressionHints: s.showProgressionHints,
      workoutLogMode: s.workoutLogMode,
      oneRmFormula: s.oneRmFormula,
      oneRmMaxReps: s.oneRmMaxReps,
    }))
  );

  // Estados principais da sessão
  const [sessionName, setSessionName] = useState('Treino em andamento');
  const [sessionWorkoutId, setSessionWorkoutId] = useState<string | null>(null);
  const [groupName, setGroupName] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number>(Date.now());
  const [totalPausedS, setTotalPausedS] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [pausedAt, setPausedAt] = useState<number | null>(null);

  const [exercises, setExercises] = useState<ActiveExerciseItem[]>([]);
  const exercisesRef = useRef<ActiveExerciseItem[]>(exercises);
  exercisesRef.current = exercises;
  const [refExerciseNamesMap, setRefExerciseNamesMap] = useState<Record<string, string>>({});
  const [expandedExerciseId, setExpandedExerciseIdState] = useState<string | null>(null);
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});

  // Descanso (Timer fixo inferior — fonte única de verdade em useRestTimerStore.restEndsAt)
  const {
    restEndsAt,
    totalSeconds: restTotalSeconds,
    label: restLabel,
    triggeredBySetId: restTriggeredBySetId,
  } = useRestTimerStore(
    useShallow((s) => ({
      restEndsAt: s.restEndsAt,
      totalSeconds: s.totalSeconds,
      label: s.label,
      triggeredBySetId: s.triggeredBySetId,
    }))
  );
  const restController = useRestTimerController();
  const restActive = restEndsAt !== null;
  const [measuredRestHeight, setMeasuredRestHeight] = useState<number>(0);

  // Estado único da técnica de micro-pausa ativa (sheet | mini)
  const [activeTechniqueSetId, setActiveTechniqueSetIdState] = useState<string | null>(null);
  const [techniqueDockMode, setTechniqueDockModeState] = useState<'sheet' | 'mini'>('sheet');
  const [miniDockHeight, setMiniDockHeight] = useState<number>(MINI_DOCK_HEIGHT);
  const [measuredSheetHeight, setMeasuredSheetHeight] = useState<number>(0);
  const [sheetMaxHeightOverride, setSheetMaxHeightOverride] = useState<number | null>(null);
  const [scrollViewportHeight, setScrollViewportHeight] = useState<number>(0);
  const [resetTechniqueConfirmSetId, setResetTechniqueConfirmSetId] = useState<string | null>(null);
  const [weightErrorSetId, setWeightErrorSetId] = useState<string | null>(null);

  const flashListRef = useRef<FlashListRef<ActiveExerciseItem>>(null);
  const currentScrollYRef = useRef<number>(0);
  const exerciseLayoutsRef = useRef<Record<string, { y: number; height: number }>>({});
  const pendingScrollSetIdRef = useRef<string | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState<number>(0);
  const keyboardHeightRef = useRef<number>(0);
  const focusedInputRef = useRef<{ exerciseId: string; setId: string; node: any } | null>(null);
  const focusScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasHydratedProgressRef = useRef(false);
  const pendingInitialProgressSnapRef = useRef(false);
  const setToggleSeqRef = useRef<Map<string, number>>(new Map());
  const pendingDbTasksRef = useRef<(() => void)[]>([]);
  const dbFlushScheduledRef = useRef<boolean>(false);
  const dbFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dbFlushRafRef = useRef<number | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const sessionExitLockRef = useRef(createActionLock());
  const hydratedRestSessionIdRef = useRef<string | null>(null);

  const flushDeferredDb = useCallback(() => {
    dbFlushScheduledRef.current = false;
    if (dbFlushTimerRef.current !== null) {
      clearTimeout(dbFlushTimerRef.current);
      dbFlushTimerRef.current = null;
    }
    if (dbFlushRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(dbFlushRafRef.current);
      dbFlushRafRef.current = null;
    }
    const tasks = pendingDbTasksRef.current;
    if (tasks.length === 0) return;
    pendingDbTasksRef.current = [];
    for (const task of tasks) {
      try {
        task();
      } catch (err) {
        console.warn('Erro ao persistir tarefa pendente no SQLite:', err);
      }
    }
  }, []);

  const scheduleDeferredDb = useCallback(
    (task: () => void) => {
      pendingDbTasksRef.current.push(task);
      if (dbFlushScheduledRef.current) return;
      dbFlushScheduledRef.current = true;
      if (typeof requestAnimationFrame === 'function') {
        dbFlushRafRef.current = requestAnimationFrame(() => {
          dbFlushRafRef.current = null;
          flushDeferredDb();
        });
      } else {
        dbFlushTimerRef.current = setTimeout(() => {
          dbFlushTimerRef.current = null;
          flushDeferredDb();
        }, 0);
      }
    },
    [flushDeferredDb]
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (dbFlushTimerRef.current !== null) {
        clearTimeout(dbFlushTimerRef.current);
        dbFlushTimerRef.current = null;
      }
      if (dbFlushRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(dbFlushRafRef.current);
        dbFlushRafRef.current = null;
      }
      flushDeferredDb();
    };
  }, [flushDeferredDb]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        flushDeferredDb();
      }
    });
    return () => subscription.remove();
  }, [flushDeferredDb]);

  const persistSessionRuntime = useCallback(
    (fields: {
      is_paused?: number;
      paused_at?: number | null;
      total_paused_s?: number;
      rest_end_at?: number | null;
      rest_total_s?: number | null;
      rest_label?: string | null;
      rest_triggered_set_id?: string | null;
      active_technique_set_id?: string | null;
      technique_dock_mode?: 'sheet' | 'mini' | null;
      expanded_exercise_id?: string | null;
    }) => {
      if (isDevFixtureActive || !sessionId) return;
      const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
      if (entries.length === 0) return;
      try {
        const rawDb = getExpoDb();
        ensureSessionRecoveryColumns(rawDb);
        const setClause = entries.map(([col]) => `${col} = ?`).join(', ');
        const params = entries.map(([, val]) => val ?? null);
        params.push(sessionId);
        rawDb.runSync(`UPDATE sessions SET ${setClause} WHERE id = ?`, params);
      } catch (err) {
        console.warn('Erro ao persistir estado da sessão ativa:', err);
      }
    },
    [isDevFixtureActive, sessionId]
  );

  const setExpandedExerciseId = useCallback(
    (nextId: string | null) => {
      setExpandedExerciseIdState(nextId);
      persistSessionRuntime({ expanded_exercise_id: nextId });
    },
    [persistSessionRuntime]
  );

  const nextSetToggleSeq = useCallback((setId: string) => {
    const next = (setToggleSeqRef.current.get(setId) ?? 0) + 1;
    setToggleSeqRef.current.set(setId, next);
    return next;
  }, []);

  const setActiveTechniqueSetId = useCallback(
    (
      updater: string | null | ((prev: string | null) => string | null)
    ) => {
      setActiveTechniqueSetIdState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        if (sessionId) {
          if (next) {
            const current = persistedActiveTechniqueBySession.get(sessionId);
            const nextMode = current?.setId === next ? current.mode : 'sheet';
            persistedActiveTechniqueBySession.set(sessionId, {
              setId: next,
              mode: nextMode,
            });
            persistSessionRuntime({
              active_technique_set_id: next,
              technique_dock_mode: nextMode,
            });
          } else {
            persistedActiveTechniqueBySession.delete(sessionId);
            persistSessionRuntime({
              active_technique_set_id: null,
              technique_dock_mode: null,
            });
          }
        }
        return next;
      });
    },
    [persistSessionRuntime, sessionId]
  );

  const setTechniqueDockMode = useCallback(
    (nextMode: 'sheet' | 'mini') => {
      setTechniqueDockModeState(nextMode);
      if (sessionId) {
        const current = persistedActiveTechniqueBySession.get(sessionId);
        if (current) {
          persistedActiveTechniqueBySession.set(sessionId, {
            ...current,
            mode: nextMode,
          });
        }
        persistSessionRuntime({ technique_dock_mode: nextMode });
      }
    },
    [persistSessionRuntime, sessionId]
  );

  // Sheets e Modais
  const [plateSheetVisible, setPlateSheetVisible] = useState(false);
  const [plateInitialTab, setPlateInitialTab] = useState<CalculatorTab>('plates');
  const [plateExerciseName, setPlateExerciseName] = useState('');
  const [plateInitialWeight, setPlateInitialWeight] = useState(60);
  const [plateContext, setPlateContext] = useState<{
    exerciseId: string;
    setId: string | null;
    activeSetWeightKg: number | null;
    firstWorkSetWeightKg: number | null;
    estimated1RmKg: number | null;
    lastLoadKg: number | null;
    activeSetLabel: string | null;
    incrementKg: number | null;
  } | null>(null);

  const [actionSheetVisible, setActionSheetVisible] = useState(false);
  const [selectedExerciseForAction, setSelectedExerciseForAction] = useState<ActiveExerciseItem | null>(null);

  const [editSheetVisible, setEditSheetVisible] = useState(false);

  const [finishModalVisible, setFinishModalVisible] = useState(false);
  const [discardModalVisible, setDiscardModalVisible] = useState(false);

  // Edição rápida de peso/reps em popup
  const [numberModalVisible, setNumberModalVisible] = useState(false);
  const [numberModalTitle, setNumberModalTitle] = useState('');
  const [numberModalValue, setNumberModalValue] = useState('');
  const [numberModalType, setNumberModalType] = useState<'weight' | 'reps'>('weight');
  const [numberModalCallback, setNumberModalCallback] = useState<(val: number) => void>(() => () => {});

  // Linha de RPE aberta para a série selecionada


  // Sheet de Adicionar Série (SetTypeSheet com 6 opções)
  const [setTypeSheetVisible, setSetTypeSheetVisible] = useState(false);
  const [addSetExerciseId, setAddSetExerciseId] = useState<string | null>(null);

  // Menu de opções da série (toque longo: aquecimento / remover)
  const [setMenuVisible, setSetMenuVisible] = useState(false);
  const [selectedSetForMenu, setSelectedSetForMenu] = useState<{
    exercise: ActiveExerciseItem;
    set: SetItem;
  } | null>(null);

  // Edição rápida de notas do exercício
  const [noteModalVisible, setNoteModalVisible] = useState(false);
  const [selectedExerciseForNote, setSelectedExerciseForNote] = useState<ActiveExerciseItem | null>(null);
  const [noteModalValue, setNoteModalValue] = useState('');

  // Toast para notificações de PR e avisos
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  // 1. CARREGAMENTO COMPLETO DA SESSÃO ATIVA
  const loadSession = useCallback(() => {
    if (__DEV__ && devFixtureMode !== 'live') {
      const fixture = getActiveSessionFixture(devFixtureMode);
      setSessionName(fixture.sessionName);
      setSessionWorkoutId(null);
      setGroupName(fixture.groupName);
      setStartedAt(fixture.startedAt);
      setTotalPausedS(fixture.totalPausedS);
      setIsPaused(false);
      setPausedAt(null);
      useRestTimerStore.getState().clearRest();
      setActiveTechniqueSetIdState(null);
      setTechniqueDockModeState('sheet');
      setRefExerciseNamesMap(fixture.refExerciseNames ?? {});
      if (!hasHydratedProgressRef.current) {
        hasHydratedProgressRef.current = true;
        pendingInitialProgressSnapRef.current = true;
      }
      setExercises(fixture.exercises);
      const nextExpanded: Record<string, boolean> = {};
      fixture.exercises.forEach((item) => {
        nextExpanded[item.id] = true;
      });
      setExpandedMap(nextExpanded);
      const firstIncomplete = fixture.exercises.find((item) =>
        item.sets.some((s) => s.completedAt === null)
      );
      setExpandedExerciseId(firstIncomplete?.id ?? fixture.exercises[0]?.id ?? null);
      return;
    }

    if (!sessionId) return;
    try {
      const rawDb = getExpoDb();
      ensureSessionRecoveryColumns(rawDb);

      // Garantir coluna de notas da sessão
      try {
        rawDb.runSync(`ALTER TABLE sessions ADD COLUMN note TEXT;`);
      } catch {}

      // Sessão
      const sessRows = rawDb.getAllSync<{
        id: string;
        status: string;
        workout_id: string | null;
        name_snapshot: string;
        started_at: number;
        total_paused_s: number;
        is_paused: number | null;
        paused_at: number | null;
        rest_end_at: number | null;
        rest_total_s: number | null;
        rest_label: string | null;
        rest_triggered_set_id: string | null;
        active_technique_set_id: string | null;
        technique_dock_mode: string | null;
        expanded_exercise_id: string | null;
      }>(
        `SELECT
          id,
          status,
          workout_id,
          name_snapshot,
          started_at,
          total_paused_s,
          is_paused,
          paused_at,
          rest_end_at,
          rest_total_s,
          rest_label,
          rest_triggered_set_id,
          active_technique_set_id,
          technique_dock_mode,
          expanded_exercise_id
         FROM sessions
         WHERE id = ?`,
        [sessionId]
      );

      if (sessRows.length === 0) return;

      const s = sessRows[0];
      if (!isSessionOpenableStatus(s.status)) {
        persistedActiveTechniqueBySession.delete(sessionId);
        restController.clearRest();
        if (s.status === 'completed') {
          navigation.replace('WorkoutSummary', { sessionId });
        } else {
          navigation.reset({
            index: 0,
            routes: [{ name: 'MainTabs' }],
          });
        }
        return;
      }

      setSessionName(s.name_snapshot);
      setSessionWorkoutId(s.workout_id ?? null);
      setStartedAt(s.started_at);
      setTotalPausedS(s.total_paused_s || 0);
      const restoredPaused = Boolean(s.is_paused);
      setIsPaused(restoredPaused);
      setPausedAt(restoredPaused ? (s.paused_at ?? Date.now()) : null);

      if (hydratedRestSessionIdRef.current !== sessionId) {
        hydratedRestSessionIdRef.current = sessionId;
        useRestTimerStore.getState().hydrateRest({
          sessionId,
          restEndsAt: s.rest_end_at ?? null,
          totalSeconds: Math.max(1, s.rest_total_s || 90),
          label: s.rest_label || 'Descanso',
          triggeredBySetId: s.rest_triggered_set_id ?? null,
        });
      }

      // Nome do grupo se houver
      if (s.workout_id) {
        const grpRows = rawDb.getAllSync<{ groupName: string }>(
          `SELECT g.name AS groupName
           FROM workouts w
           JOIN groups g ON w.group_id = g.id
           WHERE w.id = ?`,
          [s.workout_id]
        );
        if (grpRows.length > 0) {
          setGroupName(grpRows[0].groupName);
        }
      }

      // Exercícios da sessão
      const exRows = rawDb.getAllSync<{
        id: string;
        exercise_id: string;
        name: string;
        muscle_group: string;
        equipment: string;
        default_increment: number | null;
        target_sets: number;
        rep_min: number;
        rep_max: number;
        rest_s: number;
        note: string | null;
        superset_id: string | null;
        superset_type: string | null;
      }>(
        `SELECT 
          se.id,
          se.exercise_id,
          e.name,
          e.muscle_group,
          e.equipment,
          e.default_increment,
          se.target_sets,
          se.rep_min,
          se.rep_max,
          se.rest_s,
          se.note,
          se.superset_id,
          se.superset_type
         FROM session_exercises se
         JOIN exercises e ON se.exercise_id = e.id
         WHERE se.session_id = ?
         ORDER BY se.position ASC`,
        [sessionId]
      );

      const items: ActiveExerciseItem[] = [];

      if (exRows.length > 0) {
        const sessionExerciseIds = exRows.map((ex) => ex.id);
        const uniqueExerciseIds = Array.from(new Set(exRows.map((ex) => ex.exercise_id)));
        const exPlaceholders = uniqueExerciseIds.map(() => '?').join(',');
        const sePlaceholders = sessionExerciseIds.map(() => '?').join(',');

        const lastSessRows = rawDb.getAllSync<{
          exercise_id: string;
          session_id: string;
          ended_at: number;
        }>(
          `SELECT se.exercise_id, s.id AS session_id, s.ended_at
           FROM sessions s
           JOIN session_exercises se ON se.session_id = s.id
           WHERE se.exercise_id IN (${exPlaceholders})
             AND s.status = 'completed'
             AND EXISTS (
               SELECT 1 FROM sets st
               WHERE st.session_exercise_id = se.id AND st.completed_at IS NOT NULL
             )
           ORDER BY s.ended_at DESC`,
          uniqueExerciseIds
        );

        const lastSessionByExerciseId = new Map<string, string>();
        const lastSessionEndedAtByExerciseId = new Map<string, number>();
        for (const row of lastSessRows) {
          if (!lastSessionByExerciseId.has(row.exercise_id)) {
            lastSessionByExerciseId.set(row.exercise_id, row.session_id);
            lastSessionEndedAtByExerciseId.set(row.exercise_id, row.ended_at);
          }
        }

        const lastSessionIds = Array.from(new Set(lastSessionByExerciseId.values()));
        const previousSetsByExerciseId = new Map<string, { weight: number; reps: number }[]>();
        const previousWarmupSetsByExerciseId = new Map<string, { weight: number; reps: number }[]>();
        const lastSessionSetsByExerciseId = new Map<string, ProgressionSet[]>();
        if (lastSessionIds.length > 0) {
          const lastSessPlaceholders = lastSessionIds.map(() => '?').join(',');
          const prevRows = rawDb.getAllSync<{
            exercise_id: string;
            session_id: string;
            weight: number;
            reps: number;
            is_warmup: number;
            type?: string | null;
            completed_at?: number | null;
            reps_mode?: string | null;
            max_reps?: number | null;
          }>(
            `SELECT se.exercise_id, se.session_id, st.weight, st.reps, st.is_warmup, st.type, st.completed_at, st.reps_mode, st.max_reps
             FROM sets st
             JOIN session_exercises se ON st.session_exercise_id = se.id
             WHERE se.exercise_id IN (${exPlaceholders})
               AND se.session_id IN (${lastSessPlaceholders})
               AND st.completed_at IS NOT NULL
             ORDER BY st."index" ASC`,
            [...uniqueExerciseIds, ...lastSessionIds]
          );
          for (const row of prevRows) {
            if (lastSessionByExerciseId.get(row.exercise_id) !== row.session_id) continue;
            const progressionList = lastSessionSetsByExerciseId.get(row.exercise_id);
            const progSet: ProgressionSet = {
              type: row.type ?? null,
              completedAt: row.completed_at ?? null,
              completed_at: row.completed_at ?? null,
              isWarmup: Boolean(row.is_warmup),
              is_warmup: row.is_warmup,
              weightKg: row.weight,
              reps: row.reps,
              repMode: row.reps_mode ?? null,
              repMax: row.max_reps ?? null,
            };
            if (progressionList) {
              progressionList.push(progSet);
            } else {
              lastSessionSetsByExerciseId.set(row.exercise_id, [progSet]);
            }
            const isWarmupRow = Boolean(row.is_warmup || row.type === 'warmup');
            const targetMap = isWarmupRow ? previousWarmupSetsByExerciseId : previousSetsByExerciseId;
            const list = targetMap.get(row.exercise_id);
            if (list) {
              list.push({ weight: row.weight, reps: row.reps });
            } else {
              targetMap.set(row.exercise_id, [{ weight: row.weight, reps: row.reps }]);
            }
          }
        }

        type DbSetRow = {
          id: string;
          session_exercise_id: string;
          index: number;
          weight: number;
          reps: number;
          rpe: number | null;
          is_warmup: number;
          completed_at: number | null;
          is_pr_weight: number;
          is_pr_volume: number;
          type?: string;
          reps_mode?: string;
          min_reps?: number | null;
          max_reps?: number | null;
          effort_mode?: string;
          effort_value?: number | null;
          effort_value_max?: number | null;
          effort_ref_exercise_id?: string | null;
          rest_s?: number | null;
          is_session_only?: number;
          drop_percent?: number | null;
          technique_config?: string | null;
          sub_reps?: string | null;
        };

        const allSetRows = rawDb.getAllSync<DbSetRow>(
          `SELECT id, session_exercise_id, "index", weight, reps, rpe, is_warmup, completed_at, is_pr_weight, is_pr_volume,
                  type, reps_mode, min_reps, max_reps, effort_mode, effort_value, effort_value_max, effort_ref_exercise_id, rest_s, is_session_only, drop_percent,
                  technique_config, sub_reps
           FROM sets
           WHERE session_exercise_id IN (${sePlaceholders})
           ORDER BY "index" ASC`,
          sessionExerciseIds
        );

        const setsBySessionExerciseId = new Map<string, DbSetRow[]>();
        for (const row of allSetRows) {
          const list = setsBySessionExerciseId.get(row.session_exercise_id);
          if (list) {
            list.push(row);
          } else {
            setsBySessionExerciseId.set(row.session_exercise_id, [row]);
          }
        }

        const prevManualBySetId = new Map<string, boolean>();
        for (const prevEx of exercisesRef.current) {
          for (const prevSet of prevEx.sets) {
            if (prevSet.manual_weight !== undefined) {
              prevManualBySetId.set(prevSet.id, prevSet.manual_weight);
            }
          }
        }

        for (const ex of exRows) {
          const previousSets = previousSetsByExerciseId.get(ex.exercise_id) ?? [];
          const previousWarmupSets = previousWarmupSetsByExerciseId.get(ex.exercise_id) ?? [];
          const previousLog =
            previousSets.length > 0
              ? `${formatWeight(previousSets[0].weight, unit)} ${unit} × ${previousSets[0].reps}`
              : '—';

          let setRows = setsBySessionExerciseId.get(ex.id) ?? [];

          // Se nenhuma série existia ainda, inicializa com target_sets
          if (setRows.length === 0) {
            const setsCount = ex.target_sets || 3;
            const initialWeight = previousSets.length > 0 ? previousSets[0].weight : 0;
            const initialReps = previousSets.length > 0 ? previousSets[0].reps : (ex.rep_min || 10);

            for (let idx = 1; idx <= setsCount; idx++) {
              const newSetId = `set_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`;
              rawDb.runSync(
                `INSERT INTO sets (id, session_exercise_id, "index", weight, reps, is_warmup, is_pr_weight, is_pr_volume, type, reps_mode, min_reps, max_reps, effort_mode, is_session_only, drop_percent)
                 VALUES (?, ?, ?, ?, ?, 0, 0, 0, 'normal', 'reps_range', ?, ?, 'none', 0, NULL)`,
                [newSetId, ex.id, idx, initialWeight, initialReps, ex.rep_min || 8, ex.rep_max || 12]
              );
            }

            setRows = rawDb.getAllSync<DbSetRow>(
              `SELECT id, session_exercise_id, "index", weight, reps, rpe, is_warmup, completed_at, is_pr_weight, is_pr_volume,
                      type, reps_mode, min_reps, max_reps, effort_mode, effort_value, effort_value_max, effort_ref_exercise_id, rest_s, is_session_only, drop_percent,
                      technique_config, sub_reps
               FROM sets
               WHERE session_exercise_id = ?
               ORDER BY "index" ASC`,
              [ex.id]
            );
          }

          const sets: SetItem[] = setRows.map((r) => {
            const prevManual = prevManualBySetId.get(r.id);
            const setType = (r.type as SetType) || (r.is_warmup ? 'warmup' : 'normal');
            const derivedReps = isMicroPauseTechnique(setType)
              ? sumSubReps(parseSubReps(r.sub_reps))
              : r.reps;
            return {
              id: r.id,
              sessionExerciseId: r.session_exercise_id,
              index: r.index,
              weight: r.weight,
              reps: derivedReps,
              rpe: r.rpe,
              isWarmup: Boolean(r.is_warmup || r.type === 'warmup'),
              completedAt: r.completed_at,
              isPrWeight: Boolean(r.is_pr_weight),
              isPrVolume: Boolean(r.is_pr_volume),
              type: setType,
              repsMode: (r.reps_mode as RepsMode) || 'reps_range',
              minReps: r.min_reps,
              maxReps: r.max_reps,
              effortMode: (r.effort_mode as EffortMode) || 'none',
              effortValue: r.effort_value,
              effortValueMax: r.effort_value_max,
              effortRefExerciseId: r.effort_ref_exercise_id,
              restS: r.rest_s,
              is_session_only: Boolean(r.is_session_only),
              drop_percent: r.drop_percent,
              manual_weight: prevManual ?? false,
              technique_config: r.technique_config,
              techniqueConfig: r.technique_config,
              sub_reps: r.sub_reps,
              subReps: r.sub_reps,
            };
          });

          items.push({
            id: ex.id,
            exerciseId: ex.exercise_id,
            name: ex.name,
            muscleGroup: ex.muscle_group,
            equipment: ex.equipment,
            defaultIncrement: ex.default_increment ?? defaultIncrement,
            targetSets: ex.target_sets,
            repMin: ex.rep_min,
            repMax: ex.rep_max,
            restS: ex.rest_s,
            note: ex.note,
            previousLog,
            previousSets,
            previousWarmupSets,
            lastSessionAt: lastSessionEndedAtByExerciseId.get(ex.exercise_id) ?? null,
            lastSessionSets: lastSessionSetsByExerciseId.get(ex.exercise_id) ?? [],
            sets,
            supersetId: ex.superset_id,
            supersetType: (ex.superset_type as SupersetType) || null,
          });
        }
      }

      if (!hasHydratedProgressRef.current) {
        hasHydratedProgressRef.current = true;
        pendingInitialProgressSnapRef.current = true;
      }
      setExercises(items);

      // Mapeia nomes de exercícios referenciados em % de 1RM
      const refMap: Record<string, string> = {};
      items.forEach((ex) => {
        refMap[ex.exerciseId] = ex.name;
      });
      const missingRefIds = Array.from(
        new Set(
          items
            .flatMap((ex) => ex.sets.map((st) => st.effortRefExerciseId))
            .filter((id): id is string => typeof id === 'string' && id.length > 0)
            .filter((id) => !refMap[id])
        )
      );
      if (missingRefIds.length > 0) {
        try {
          const placeholders = missingRefIds.map(() => '?').join(',');
          const refRows = rawDb.getAllSync<{ id: string; name: string }>(
            `SELECT id, name FROM exercises WHERE id IN (${placeholders})`,
            missingRefIds
          );
          refRows.forEach((row) => {
            refMap[row.id] = row.name;
          });
        } catch {}
      }
      setRefExerciseNamesMap(refMap);

      // Restaura técnica ativa salva no SQLite (ou memória) ou série de micro-pausa com andamento não concluído
      if (sessionId) {
        const dbSaved =
          s.active_technique_set_id
            ? {
                setId: s.active_technique_set_id,
                mode: (s.technique_dock_mode === 'mini' ? 'mini' : 'sheet') as 'sheet' | 'mini',
              }
            : null;
        const saved = dbSaved ?? persistedActiveTechniqueBySession.get(sessionId);
        const savedExists =
          saved &&
          items.some((ex) =>
            ex.sets.some((st) => st.id === saved.setId && st.completedAt === null)
          );
        if (savedExists && saved) {
          persistedActiveTechniqueBySession.set(sessionId, saved);
          setActiveTechniqueSetIdState(saved.setId);
          setTechniqueDockModeState(saved.mode);
        } else {
          let fallbackSetId: string | null = null;
          for (const ex of items) {
            const inProgressTech = ex.sets.find(
              (st) =>
                isMicroPauseTechnique(st.type) &&
                st.completedAt === null &&
                parseSubReps(st.sub_reps ?? st.subReps).length > 0
            );
            if (inProgressTech) {
              fallbackSetId = inProgressTech.id;
              break;
            }
          }
          if (fallbackSetId) {
            persistedActiveTechniqueBySession.set(sessionId, {
              setId: fallbackSetId,
              mode: 'mini',
            });
            setActiveTechniqueSetIdState(fallbackSetId);
            setTechniqueDockModeState('mini');
            persistSessionRuntime({
              active_technique_set_id: fallbackSetId,
              technique_dock_mode: 'mini',
            });
          } else {
            persistedActiveTechniqueBySession.delete(sessionId);
            setActiveTechniqueSetIdState(null);
            if (s.active_technique_set_id) {
              persistSessionRuntime({
                active_technique_set_id: null,
                technique_dock_mode: null,
              });
            }
          }
        }
      }

      // Opção B: Inicializa mapa de expansão para cada exercício (iniciam abertos)
      setExpandedMap((prev) => {
        const next = { ...prev };
        items.forEach((item) => {
          if (next[item.id] === undefined) {
            next[item.id] = true;
          }
        });
        return next;
      });

      // Restaura exercício expandido salvo ou expande o primeiro com séries pendentes
      const savedExpandedValid =
        s.expanded_exercise_id && items.some((item) => item.id === s.expanded_exercise_id)
          ? s.expanded_exercise_id
          : null;
      const firstIncomplete = items.find((item) =>
        item.sets.some((st) => st.completedAt === null)
      );
      if (savedExpandedValid) {
        setExpandedExerciseIdState(savedExpandedValid);
      } else if (firstIncomplete) {
        setExpandedExerciseIdState(firstIncomplete.id);
      } else if (items.length > 0) {
        setExpandedExerciseIdState(items[0].id);
      }
    } catch (err) {
      console.warn('Erro ao carregar sessão ativa:', err);
    }
  }, [sessionId, unit, devFixtureMode, persistSessionRuntime, navigation, restController]);

  useEffect(() => {
    hasHydratedProgressRef.current = false;
    pendingInitialProgressSnapRef.current = false;
    hydratedRestSessionIdRef.current = null;
    sessionExitLockRef.current.release();
  }, [sessionId, devFixtureMode]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  // 2. CRONÔMETRO RESILIENTE CALCULADO POR TIMESTAMPS
  // Pausar / Retomar treino
  const handleTogglePause = useCallback(() => {
    triggerHaptic('light');
    const now = Date.now();
    if (!isPaused) {
      setIsPaused(true);
      setPausedAt(now);
      restController.pauseRest(now);
      persistSessionRuntime({
        is_paused: 1,
        paused_at: now,
      });
    } else {
      const pauseDiffS = pausedAt ? Math.max(0, Math.floor((now - pausedAt) / 1000)) : 0;
      const newTotalPaused = totalPausedS + pauseDiffS;
      setTotalPausedS(newTotalPaused);
      setIsPaused(false);
      setPausedAt(null);
      restController.resumeRest(restAlert, now);
      persistSessionRuntime({
        total_paused_s: newTotalPaused,
        is_paused: 0,
        paused_at: null,
      });
    }
  }, [isPaused, pausedAt, totalPausedS, persistSessionRuntime, restController, restAlert]);

  const resolveRestNotificationContext = useCallback(
    (triggeredBySetId: string | null, label: string) => {
      const list = exercisesRef.current;
      if (triggeredBySetId) {
        for (const ex of list) {
          const idx = ex.sets.findIndex((s) => s.id === triggeredBySetId);
          if (idx >= 0) {
            const nextSet =
              ex.sets.slice(idx + 1).find((s) => s.completedAt === null) ?? ex.sets[idx + 1];
            const nextSetNumber = nextSet ? ex.sets.indexOf(nextSet) + 1 : null;
            return {
              exerciseName: ex.name,
              nextSetNumber,
              label,
            };
          }
        }
      }
      const activeEx =
        list.find((ex) => ex.id === expandedExerciseId) ??
        list.find((ex) => ex.sets.some((s) => s.completedAt === null));
      if (activeEx) {
        const nextSet = activeEx.sets.find((s) => s.completedAt === null);
        const nextSetNumber = nextSet ? activeEx.sets.indexOf(nextSet) + 1 : null;
        return {
          exerciseName: activeEx.name,
          nextSetNumber,
          label,
        };
      }
      return { exerciseName: null, nextSetNumber: null, label };
    },
    [expandedExerciseId]
  );

  const clearRestTimer = useCallback(() => {
    restController.clearRest();
  }, [restController]);

  const startRestTimer = useCallback(
    (
      seconds: number,
      label = 'Descanso',
      minFloor = 15,
      triggeredBySetId: string | null = null
    ) => {
      const total = Math.max(minFloor, seconds || defaultRestS || 90);
      const context = resolveRestNotificationContext(triggeredBySetId, label);
      restController.startRest({
        sessionId: isDevFixtureActive ? null : sessionId ?? null,
        durationSeconds: total,
        label,
        exerciseName: context.exerciseName,
        nextSetNumber: context.nextSetNumber,
        triggeredBySetId,
        restAlert,
      });
    },
    [defaultRestS, isDevFixtureActive, resolveRestNotificationContext, restAlert, restController, sessionId]
  );

  const handleAdjustRest = useCallback(
    (deltaSeconds: number) => {
      triggerHaptic('light');
      restController.adjustRest(deltaSeconds, restAlert);
    },
    [restAlert, restController]
  );

  const handleRestFinished = useCallback(() => {
    clearRestTimer();
    triggerHaptic('light');
  }, [clearRestTimer]);

  const handleSkipRest = useCallback(() => {
    triggerHaptic('light');
    clearRestTimer();
  }, [clearRestTimer]);

  const evaluateSetPR = (
    rawDb: ReturnType<typeof getSessionDb>,
    exerciseId: string,
    setItem: SetItem,
    weightKg: number,
    reps: number
  ) => {
    let isPrWeight = false;
    let isPrVolume = false;

    if (canGeneratePR(setItem)) {
      const historyRows = rawDb.getAllSync<{ weight: number; reps: number; is_warmup: number; type?: string }>(
        `SELECT st.weight, st.reps, st.is_warmup, st.type
         FROM sets st
         JOIN session_exercises se ON st.session_exercise_id = se.id
         WHERE se.exercise_id = ? AND st.completed_at IS NOT NULL AND st.id != ? AND st.is_warmup = 0`,
        [exerciseId, setItem.id]
      );

      const pr = detectarPR(
        historyRows.map((h) => ({
          weight: h.weight,
          reps: h.reps,
          isWarmup: Boolean(h.is_warmup),
          type: h.type,
        })),
        {
          weight: weightKg,
          reps,
          type: setItem.type,
          isWarmup: setItem.isWarmup,
        }
      );
      isPrWeight = pr.isPrWeight;
      isPrVolume = pr.isPrVolume;
    }

    return { isPrWeight, isPrVolume };
  };

  // 4. ATUALIZAÇÃO E CONCLUSÃO DE SÉRIES
  const handleToggleSetCheck = (exercise: ActiveExerciseItem, setItem: SetItem) => {
    const seq = nextSetToggleSeq(setItem.id);
    const isAlreadyCompleted = setItem.completedAt !== null;

    if (isAlreadyCompleted) {
      // Desmarca a série (haptic leve disparado no toque em SetTable)
      if (restActive && restTriggeredBySetId === setItem.id) {
        clearRestTimer();
      }

      setExercises((prev) =>
        prev.map((ex) =>
          ex.id === exercise.id
            ? {
                ...ex,
                sets: ex.sets.map((s) =>
                  s.id === setItem.id
                    ? {
                        ...s,
                        completedAt: null,
                        isPrWeight: false,
                        isPrVolume: false,
                      }
                    : s
                ),
              }
            : ex
        )
      );

      // Persistência imediata de desmarcar série para sobreviver a kill de memória
      try {
        getSessionDb().runSync(
          `UPDATE sets SET completed_at = NULL, is_pr_weight = 0, is_pr_volume = 0 WHERE id = ?`,
          [setItem.id]
        );
      } catch (err) {
        console.warn('Erro ao desmarcar série no SQLite:', err);
        setExercises((prev) =>
          prev.map((ex) =>
            ex.id === exercise.id
              ? {
                  ...ex,
                  sets: ex.sets.map((s) => (s.id === setItem.id ? setItem : s)),
                }
              : ex
          )
        );
        setToastMessage('Erro ao salvar alteração da série');
        setToastVisible(true);
      }
    } else {
      if (!canCompleteSetWithWeight(setItem.weight, exercise.equipment)) {
        setWeightErrorSetId(setItem.id);
        triggerHaptic('warning');
        return;
      }
      if (weightErrorSetId === setItem.id) {
        setWeightErrorSetId(null);
      }
      // Conclui a série imediatamente (sem RPE realizado) — commit otimista antes de SQLite/PR
      const completedTime = Date.now();

      // Haptic de confirmação ('success') já disparado sincronamente no toque em SetTable
      setExercises((prev) =>
        prev.map((ex) =>
          ex.id === exercise.id
            ? {
                ...ex,
                sets: ex.sets.map((s) =>
                  s.id === setItem.id
                    ? {
                        ...s,
                        completedAt: completedTime,
                        isPrWeight: false,
                        isPrVolume: false,
                      }
                    : s
                ),
              }
            : ex
        )
      );

      // Dispara o cronômetro de descanso ou aplica descanso inteligente para Drop e Bi-set / SuperSet
      const currentIdx = exercise.sets.findIndex((s) => s.id === setItem.id);
      const nextSet =
        currentIdx >= 0 && currentIdx < exercise.sets.length - 1
          ? exercise.sets[currentIdx + 1]
          : null;
      const isNextDrop = Boolean(nextSet && nextSet.type === 'drop');
      let pairSkip: ReturnType<typeof shouldSkipRestForPair> | null = null;

      if (isNextDrop) {
        // Se a próxima série for drop: NÃO inicia o cronômetro, zera descanso ativo e exibe toast único
        clearRestTimer();
        setToastMessage('Sem descanso! Reduza a carga para o Drop');
        setToastVisible(true);
      } else {
        // Verifica se faz parte de um par Bi-set ou SuperSet e se deve pular o descanso
        const currentExIdx = exercises.findIndex((e) => e.id === exercise.id);
        pairSkip = shouldSkipRestForPair(
          exercises.map((e) => ({
            id: e.id,
            name: e.name,
            supersetId: e.supersetId,
            supersetType: e.supersetType,
            sets: e.sets,
          })),
          currentExIdx,
          currentIdx
        );

        if (pairSkip.skip) {
          // Se for Exercício A com série correspondente em B: NÃO dispara descanso, zera timer ativo e exibe toast único
          clearRestTimer();
          setToastMessage(`Sem descanso! Vá para ${pairSkip.nextExerciseName}`);
          setToastVisible(true);

          // Expande o Exercício B para facilitar a transição imediata do par
          if (currentExIdx >= 0 && currentExIdx < exercises.length - 1) {
            const nextExId = exercises[currentExIdx + 1].id;
            setExpandedExerciseId(nextExId);
            setExpandedMap((prev) => ({
              ...prev,
              [nextExId]: true,
            }));
          }
        } else {
          const restTime = setItem.restS ?? exercise.restS ?? defaultRestFor(setItem.type);
          if (autoRestTimer && restTime > 0) {
            startRestTimer(restTime, 'Descanso', 15, setItem.id);
          }
        }
      }

      // Se todas as séries deste exercício forem concluídas, expande o próximo
      const allOtherCompleted = exercise.sets
        .filter((s) => s.id !== setItem.id)
        .every((s) => s.completedAt !== null);

      if (allOtherCompleted) {
        const currentExIdx = exercises.findIndex((e) => e.id === exercise.id);
        if (currentExIdx >= 0 && currentExIdx < exercises.length - 1) {
          const nextExId = exercises[currentExIdx + 1].id;
          setExpandedExerciseId(nextExId);
          setExpandedMap((prev) => ({
            ...prev,
            [nextExId]: true,
          }));
        }
      }

      // Persistência imediata da conclusão para sobreviver a kill de memória do Android
      try {
        getSessionDb().runSync(
          `UPDATE sets SET completed_at = ? WHERE id = ?`,
          [completedTime, setItem.id]
        );
      } catch (err) {
        console.warn('Erro ao concluir série no SQLite:', err);
        setExercises((prev) =>
          prev.map((ex) =>
            ex.id === exercise.id
              ? {
                  ...ex,
                  sets: ex.sets.map((s) => (s.id === setItem.id ? setItem : s)),
                }
              : ex
          )
        );
        setToastMessage('Erro ao salvar conclusão da série');
        setToastVisible(true);
        return;
      }

      const prSummary = `Novo recorde: ${formatWeight(setItem.weight, unit)} ${unit} × ${setItem.reps}`;

      scheduleDeferredDb(() => {
        if (setToggleSeqRef.current.get(setItem.id) !== seq) return;

        const rawDb = getSessionDb();
        const { isPrWeight: isPrW, isPrVolume: isPrV } = evaluateSetPR(
          rawDb,
          exercise.exerciseId,
          setItem,
          setItem.weight,
          setItem.reps
        );

        rawDb.runSync(
          `UPDATE sets 
           SET completed_at = ?, is_pr_weight = ?, is_pr_volume = ?
           WHERE id = ?`,
          [completedTime, isPrW ? 1 : 0, isPrV ? 1 : 0, setItem.id]
        );

        if ((isPrW || isPrV) && isMountedRef.current) {
          setExercises((prev) =>
            prev.map((ex) =>
              ex.id === exercise.id
                ? {
                    ...ex,
                    sets: ex.sets.map((s) =>
                      s.id === setItem.id && s.completedAt === completedTime
                        ? {
                            ...s,
                            isPrWeight: isPrW,
                            isPrVolume: isPrV,
                          }
                        : s
                    ),
                  }
                : ex
            )
          );

          if (isNextDrop) {
            setToastMessage('Novo recorde! Sem descanso — reduza a carga para o Drop');
          } else if (pairSkip?.skip) {
            setToastMessage(`Novo recorde! Sem descanso — vá para ${pairSkip.nextExerciseName}`);
          } else {
            setToastMessage(prSummary);
          }
          setToastVisible(true);
        }
      });
    }
  };

  // Alternar em lote todas as séries de um exercício (Modo Ativo)
  const handleToggleAllComplete = (exerciseId: string) => {
    const rawDb = getSessionDb();
    const exercise = exercises.find((e) => e.id === exerciseId);
    if (!exercise || exercise.sets.length === 0) return;

    const pendingSets = exercise.sets.filter((s) => s.completedAt === null);
    const allAlreadyCompleted = pendingSets.length === 0;

    if (allAlreadyCompleted) {
      // Desmarcar todas as séries
      triggerHaptic('light');
      for (const s of exercise.sets) {
        rawDb.runSync(
          `UPDATE sets SET completed_at = NULL, is_pr_weight = 0, is_pr_volume = 0 WHERE id = ?`,
          [s.id]
        );
      }

      setExercises((prev) =>
        prev.map((ex) =>
          ex.id === exerciseId
            ? {
                ...ex,
                sets: ex.sets.map((s) => ({
                  ...s,
                  completedAt: null,
                  isPrWeight: false,
                  isPrVolume: false,
                })),
              }
            : ex
        )
      );

      if (activeTechniqueSetId && exercise.sets.some((s) => s.id === activeTechniqueSetId)) {
        setActiveTechniqueSetId(null);
      }
      if (
        restActive &&
        restTriggeredBySetId &&
        exercise.sets.some((s) => s.id === restTriggeredBySetId)
      ) {
        clearRestTimer();
      }

      setToastMessage('Séries desmarcadas');
      setToastVisible(true);
    } else {
      const invalidPending = pendingSets.find(
        (s) => !canCompleteSetWithWeight(s.weight, exercise.equipment)
      );
      if (invalidPending) {
        setWeightErrorSetId(invalidPending.id);
        triggerHaptic('warning');
        return;
      }
      setWeightErrorSetId(null);
      // Marcar todas as séries pendentes
      const completedTime = Date.now();
      const updatedSetsMap = new Map<
        string,
        {
          completedAt: number;
          isPrWeight: boolean;
          isPrVolume: boolean;
          reps: number;
          sub_reps: string | null;
        }
      >();

      // Carrega histórico para detecção de PR ignorando warmup e drop
      const baseHistoryRows = rawDb.getAllSync<{
        weight: number;
        reps: number;
        is_warmup: number;
        type?: string;
      }>(
        `SELECT st.weight, st.reps, st.is_warmup, st.type
         FROM sets st
         JOIN session_exercises se ON st.session_exercise_id = se.id
         WHERE se.exercise_id = ? AND st.completed_at IS NOT NULL AND st.is_warmup = 0`,
        [exercise.exerciseId]
      );

      const dynamicHistory = baseHistoryRows.map((h) => ({
        weight: h.weight,
        reps: h.reps,
        isWarmup: Boolean(h.is_warmup),
        type: h.type,
      }));

      for (const setItem of pendingSets) {
        let isPrW = false;
        let isPrV = false;
        let setReps = setItem.reps;
        let setSubReps = setItem.sub_reps;

        if (isMicroPauseTechnique(setItem.type)) {
          const existingSubs = parseSubReps(setItem.sub_reps ?? setItem.subReps);
          const resolvedSubs =
            existingSubs.length > 0
              ? existingSubs
              : getDefaultSubReps(setItem.type, setItem.technique_config, setItem.reps);
          setSubReps = JSON.stringify(resolvedSubs);
          setReps = sumSubReps(resolvedSubs);
        } else if (canGeneratePR(setItem)) {
          const pr = detectarPR(dynamicHistory, {
            weight: setItem.weight,
            reps: setItem.reps,
            type: setItem.type,
            isWarmup: setItem.isWarmup,
          });
          isPrW = pr.isPrWeight;
          isPrV = pr.isPrVolume;

          if (setItem.weight > 0 && setItem.reps > 0) {
            dynamicHistory.push({
              weight: setItem.weight,
              reps: setItem.reps,
              isWarmup: Boolean(setItem.isWarmup),
              type: setItem.type,
            });
          }
        }

        rawDb.runSync(
          `UPDATE sets 
           SET completed_at = ?, is_pr_weight = ?, is_pr_volume = ?, reps = ?, sub_reps = ?
           WHERE id = ?`,
          [completedTime, isPrW ? 1 : 0, isPrV ? 1 : 0, setReps, setSubReps ?? null, setItem.id]
        );

        updatedSetsMap.set(setItem.id, {
          completedAt: completedTime,
          isPrWeight: isPrW,
          isPrVolume: isPrV,
          reps: setReps,
          sub_reps: setSubReps ?? null,
        });
      }

      if (activeTechniqueSetId && exercise.sets.some((s) => s.id === activeTechniqueSetId)) {
        setActiveTechniqueSetId(null);
      }

      triggerHaptic('light');

      setExercises((prev) =>
        prev.map((ex) =>
          ex.id === exerciseId
            ? {
                ...ex,
                sets: ex.sets.map((s) => {
                  const updated = updatedSetsMap.get(s.id);
                  if (updated) {
                    return {
                      ...s,
                      completedAt: updated.completedAt,
                      isPrWeight: updated.isPrWeight,
                      isPrVolume: updated.isPrVolume,
                      reps: updated.reps,
                      sub_reps: updated.sub_reps,
                      subReps: updated.sub_reps,
                    };
                  }
                  return s;
                }),
              }
            : ex
        )
      );

      const count = pendingSets.length;
      const countLabel = count === 1 ? '1 série concluída' : `${count} séries concluídas`;
      setToastMessage(countLabel);
      setToastVisible(true);

      // Descanso sem spam: apenas após o lote, se autoRestTimer ligado e descanso da última série > 0
      const lastSet = exercise.sets[exercise.sets.length - 1];
      const restTime =
        lastSet?.restS ?? exercise.restS ?? (lastSet ? defaultRestFor(lastSet.type) : 0);
      if (autoRestTimer && restTime > 0) {
        startRestTimer(restTime, 'Descanso', 15, lastSet?.id ?? null);
      }

      // Expande o próximo exercício se houver
      const currentIdx = exercises.findIndex((e) => e.id === exercise.id);
      if (currentIdx >= 0 && currentIdx < exercises.length - 1) {
        const nextExId = exercises[currentIdx + 1].id;
        setExpandedExerciseId(nextExId);
        setExpandedMap((prev) => ({
          ...prev,
          [nextExId]: true,
        }));
      }
    }
  };

  // Atualiza carga de série com suporte a cascata de Drop Sets e trava manual
  const updateExerciseSetWeight = useCallback(
    (exerciseId: string, setId: string, weightKg: number | null, isClear = false) => {
      const pendingUpdates: { id: string; weight: number }[] = [];
      setExercises((prev) => {
        const exIdx = prev.findIndex((e) => e.id === exerciseId);
        if (exIdx === -1) return prev;
        const ex = prev[exIdx];
        const setIdx = ex.sets.findIndex((s) => s.id === setId);
        if (setIdx === -1) return prev;

        const targetSet = ex.sets[setIdx];
        const updatedSets = ex.sets.map((s) => ({ ...s }));

        if (isClear) {
          const isWarmupTarget = Boolean(targetSet.isWarmup || targetSet.type === 'warmup');
          if (targetSet.type === 'drop') {
            updatedSets[setIdx].manual_weight = false;
            const cascaded = recalculateDropCascade(
              updatedSets,
              setIdx - 1,
              ex.defaultIncrement ?? defaultIncrement ?? 2.5
            );
            for (let i = setIdx; i < cascaded.length; i++) {
              pendingUpdates.push({ id: cascaded[i].id, weight: cascaded[i].weight });
            }
            return prev.map((e, idx) => (idx === exIdx ? { ...e, sets: cascaded } : e));
          }
          if (isWarmupTarget) {
            updatedSets[setIdx].manual_weight = false;
            const recalculated = recalculateWarmupLoads(
              updatedSets,
              ex.defaultIncrement ?? defaultIncrement ?? 2.5
            );
            for (const s of recalculated) {
              if (s.isWarmup || s.type === 'warmup') {
                pendingUpdates.push({ id: s.id, weight: s.weight });
              }
            }
            return prev.map((e, idx) => (idx === exIdx ? { ...e, sets: recalculated } : e));
          }
          updatedSets[setIdx].weight = 0;
          pendingUpdates.push({ id: updatedSets[setIdx].id, weight: 0 });
          return prev.map((e, idx) => (idx === exIdx ? { ...e, sets: updatedSets } : e));
        }

        if (weightKg !== null) {
          const finalKg = Math.max(0, Number(weightKg.toFixed(2)));
          const isWarmupTarget = Boolean(targetSet.isWarmup || targetSet.type === 'warmup');
          const inc = ex.defaultIncrement ?? defaultIncrement ?? 2.5;
          updatedSets[setIdx].weight = finalKg;
          if (targetSet.type === 'drop' || isWarmupTarget) {
            updatedSets[setIdx].manual_weight = true;
          }

          let nextSets = recalculateDropCascade(updatedSets, setIdx, inc);
          if (!isWarmupTarget && targetSet.type !== 'drop' && !isMicroPauseTechnique(targetSet.type)) {
            nextSets = recalculateWarmupLoads(nextSets, inc);
          }

          for (let i = 0; i < nextSets.length; i++) {
            if (nextSets[i].weight !== ex.sets[i]?.weight || i === setIdx) {
              pendingUpdates.push({ id: nextSets[i].id, weight: nextSets[i].weight });
            }
          }

          return prev.map((e, idx) => (idx === exIdx ? { ...e, sets: nextSets } : e));
        }

        return prev;
      });

      if (pendingUpdates.length > 0) {
        scheduleDeferredDb(() => {
          const rawDb = getSessionDb();
          for (const item of pendingUpdates) {
            rawDb.runSync(`UPDATE sets SET weight = ? WHERE id = ?`, [item.weight, item.id]);
          }
        });
      }
    },
    [defaultIncrement, getSessionDb, scheduleDeferredDb]
  );

  // Alteração direta de carga ou repetições
  const handleActiveChange = useCallback(
    (exerciseId: string, setId: string, field: string, value: any) => {
      if (field === 'weight') {
        if (weightErrorSetId === setId) {
          setWeightErrorSetId(null);
        }
        if (value === '' || value === null || (typeof value === 'string' && value.trim() === '')) {
          updateExerciseSetWeight(exerciseId, setId, null, true);
        } else {
          const parsed = typeof value === 'number' ? value : parseNumber(String(value));
          if (parsed !== null) {
            const clampedDisplay = Math.min(2000, Math.max(0, parsed));
            const kg = unit === 'kg' ? clampedDisplay : displayToKg(clampedDisplay, unit);
            updateExerciseSetWeight(exerciseId, setId, Math.min(2000, kg), false);
          }
        }
      } else if (field === 'reps') {
        const parsed = typeof value === 'number' ? value : parseInt(String(value), 10);
        if (!isNaN(parsed) && parsed >= 0) {
          const clampedReps = Math.min(9999, Math.max(0, Math.round(parsed)));
          setExercises((prev) =>
            prev.map((ex) =>
              ex.id === exerciseId
                ? {
                    ...ex,
                    sets: ex.sets.map((s) => (s.id === setId ? { ...s, reps: clampedReps } : s)),
                  }
                : ex
            )
          );
          scheduleDeferredDb(() => {
            const rawDb = getSessionDb();
            rawDb.runSync(`UPDATE sets SET reps = ? WHERE id = ?`, [clampedReps, setId]);
          });
        }
      }
    },
    [unit, weightErrorSetId, updateExerciseSetWeight, getSessionDb, scheduleDeferredDb]
  );

  // Confirmação atômica no Modo Rápido: salva peso/reps, conclui (se pendente) e dispara descanso/PR
  const handleQuickConfirmSet = (
    exerciseId: string,
    setId: string,
    weightText: string,
    repsText: string
  ) => {
    const exercise = exercises.find((e) => e.id === exerciseId);
    const setItem = exercise?.sets.find((s) => s.id === setId);
    if (!exercise || !setItem) return;

    const seq = nextSetToggleSeq(setId);

    let finalWeightKg = setItem.weight;
    let shouldUpdateWeight = false;
    if (weightText.trim() !== '') {
      const parsedWeight = parseNumber(weightText);
      if (parsedWeight !== null) {
        const clampedDisplay = Math.min(2000, Math.max(0, parsedWeight));
        finalWeightKg = Math.min(
          2000,
          Math.max(0, Number((unit === 'kg' ? clampedDisplay : displayToKg(clampedDisplay, unit)).toFixed(2)))
        );
        shouldUpdateWeight = true;
      }
    }

    if (!canCompleteSetWithWeight(finalWeightKg, exercise.equipment)) {
      setWeightErrorSetId(setId);
      triggerHaptic('warning');
      return;
    }
    if (weightErrorSetId === setId) {
      setWeightErrorSetId(null);
    }

    let finalReps = setItem.reps;
    let shouldUpdateReps = false;
    if (repsText.trim() !== '') {
      const parsedReps = parseInt(repsText, 10);
      if (!isNaN(parsedReps) && parsedReps >= 0) {
        finalReps = Math.min(9999, Math.max(0, Math.round(parsedReps)));
        shouldUpdateReps = true;
      }
    }

    let cascadedWeightUpdates: { id: string; weight: number }[] = [];
    if (shouldUpdateWeight) {
      const setIdx = exercise.sets.findIndex((s) => s.id === setId);
      if (setIdx !== -1) {
        const inc = exercise.defaultIncrement ?? defaultIncrement ?? 2.5;
        const isWarmupTarget = Boolean(setItem.isWarmup || setItem.type === 'warmup');
        const updatedSets = exercise.sets.map((s) => ({ ...s }));
        updatedSets[setIdx].weight = finalWeightKg;
        if (updatedSets[setIdx].type === 'drop' || isWarmupTarget) {
          updatedSets[setIdx].manual_weight = true;
        }
        let cascaded = recalculateDropCascade(updatedSets, setIdx, inc);
        if (!isWarmupTarget && setItem.type !== 'drop' && !isMicroPauseTechnique(setItem.type)) {
          cascaded = recalculateWarmupLoads(cascaded, inc);
        }
        cascadedWeightUpdates = cascaded
          .filter((s, i) => i === setIdx || s.weight !== exercise.sets[i]?.weight)
          .map((s) => ({ id: s.id, weight: s.weight }));
      }
    }

    const updatedSetItem: SetItem = {
      ...setItem,
      weight: finalWeightKg,
      reps: finalReps,
    };

    const applyOptimisticSetUpdate = (
      prev: ActiveExerciseItem[],
      extraFields?: Partial<SetItem>
    ) =>
      prev.map((ex) => {
        if (ex.id !== exerciseId) return ex;
        const setIdx = ex.sets.findIndex((s) => s.id === setId);
        if (setIdx === -1) return ex;

        let nextSets = ex.sets.map((s) => ({ ...s }));
        if (shouldUpdateWeight) {
          const inc = ex.defaultIncrement ?? defaultIncrement ?? 2.5;
          const isWarmupTarget = Boolean(nextSets[setIdx].isWarmup || nextSets[setIdx].type === 'warmup');
          nextSets[setIdx].weight = finalWeightKg;
          if (nextSets[setIdx].type === 'drop' || isWarmupTarget) {
            nextSets[setIdx].manual_weight = true;
          }
          nextSets = recalculateDropCascade(nextSets, setIdx, inc);
          if (!isWarmupTarget && nextSets[setIdx].type !== 'drop' && !isMicroPauseTechnique(nextSets[setIdx].type)) {
            nextSets = recalculateWarmupLoads(nextSets, inc);
          }
        }

        nextSets[setIdx] = {
          ...nextSets[setIdx],
          reps: finalReps,
          ...(extraFields ?? {}),
        };

        return {
          ...ex,
          sets: nextSets,
        };
      });

    const persistWeightAndReps = (rawDb: ReturnType<typeof getSessionDb>) => {
      for (const item of cascadedWeightUpdates) {
        rawDb.runSync(`UPDATE sets SET weight = ? WHERE id = ?`, [item.weight, item.id]);
      }
      if (shouldUpdateReps) {
        rawDb.runSync(`UPDATE sets SET reps = ? WHERE id = ?`, [finalReps, setId]);
      }
    };

    const wasAlreadyCompleted = setItem.completedAt !== null;
    if (wasAlreadyCompleted) {
      const existingCompletedAt = setItem.completedAt;
      setExercises((prev) => applyOptimisticSetUpdate(prev));

      scheduleDeferredDb(() => {
        const rawDb = getSessionDb();
        persistWeightAndReps(rawDb);
        if (setToggleSeqRef.current.get(setId) !== seq) return;

        const { isPrWeight: isPrW, isPrVolume: isPrV } = evaluateSetPR(
          rawDb,
          exercise.exerciseId,
          updatedSetItem,
          finalWeightKg,
          finalReps
        );
        rawDb.runSync(
          `UPDATE sets SET is_pr_weight = ?, is_pr_volume = ? WHERE id = ?`,
          [isPrW ? 1 : 0, isPrV ? 1 : 0, setId]
        );
        if (!isMountedRef.current) return;
        setExercises((prev) =>
          prev.map((ex) =>
            ex.id === exerciseId
              ? {
                  ...ex,
                  sets: ex.sets.map((s) =>
                    s.id === setId && s.completedAt === existingCompletedAt
                      ? { ...s, isPrWeight: isPrW, isPrVolume: isPrV }
                      : s
                  ),
                }
              : ex
          )
        );
      });
      return;
    }

    // Série pendente: commit otimista imediato, calcula PR e persiste no próximo frame
    const completedTime = Date.now();

    setExercises((prev) =>
      applyOptimisticSetUpdate(prev, {
        weight: finalWeightKg,
        reps: finalReps,
        completedAt: completedTime,
        isPrWeight: false,
        isPrVolume: false,
      })
    );

    const currentIdx = exercise.sets.findIndex((s) => s.id === setId);
    const nextSet =
      currentIdx >= 0 && currentIdx < exercise.sets.length - 1
        ? exercise.sets[currentIdx + 1]
        : null;
    const isNextDrop = Boolean(nextSet && nextSet.type === 'drop');
    let pairSkip: ReturnType<typeof shouldSkipRestForPair> | null = null;

    if (isNextDrop) {
      clearRestTimer();
      setToastMessage('Sem descanso! Reduza a carga para o Drop');
      setToastVisible(true);
    } else {
      const currentExIdx = exercises.findIndex((e) => e.id === exerciseId);
      pairSkip = shouldSkipRestForPair(
        exercises.map((e) => ({
          id: e.id,
          name: e.name,
          supersetId: e.supersetId,
          supersetType: e.supersetType,
          sets: e.sets,
        })),
        currentExIdx,
        currentIdx
      );

      if (pairSkip.skip) {
        clearRestTimer();
        setToastMessage(`Sem descanso! Vá para ${pairSkip.nextExerciseName}`);
        setToastVisible(true);

        if (currentExIdx >= 0 && currentExIdx < exercises.length - 1) {
          const nextExId = exercises[currentExIdx + 1].id;
          setExpandedExerciseId(nextExId);
          setExpandedMap((prev) => ({
            ...prev,
            [nextExId]: true,
          }));
        }
      } else {
        const restTime = setItem.restS ?? exercise.restS ?? defaultRestFor(setItem.type);
        if (autoRestTimer && restTime > 0) {
          startRestTimer(restTime, 'Descanso', 15, setId);
        }
      }
    }

    const allOtherCompleted = exercise.sets
      .filter((s) => s.id !== setId)
      .every((s) => s.completedAt !== null);

    if (allOtherCompleted) {
      const exIdx = exercises.findIndex((e) => e.id === exerciseId);
      if (exIdx >= 0 && exIdx < exercises.length - 1) {
        const nextExId = exercises[exIdx + 1].id;
        setExpandedExerciseId(nextExId);
        setExpandedMap((prev) => ({
          ...prev,
          [nextExId]: true,
        }));
      }
    }

    const prSummary = `Novo recorde: ${formatWeight(finalWeightKg, unit)} ${unit} × ${finalReps}`;

    scheduleDeferredDb(() => {
      const rawDb = getSessionDb();
      persistWeightAndReps(rawDb);
      if (setToggleSeqRef.current.get(setId) !== seq) return;

      const { isPrWeight: isPrW, isPrVolume: isPrV } = evaluateSetPR(
        rawDb,
        exercise.exerciseId,
        updatedSetItem,
        finalWeightKg,
        finalReps
      );

      rawDb.runSync(
        `UPDATE sets SET completed_at = ?, is_pr_weight = ?, is_pr_volume = ? WHERE id = ?`,
        [completedTime, isPrW ? 1 : 0, isPrV ? 1 : 0, setId]
      );

      if ((isPrW || isPrV) && isMountedRef.current) {
        setExercises((prev) =>
          prev.map((ex) =>
            ex.id === exerciseId
              ? {
                  ...ex,
                  sets: ex.sets.map((s) =>
                    s.id === setId && s.completedAt === completedTime
                      ? {
                          ...s,
                          isPrWeight: isPrW,
                          isPrVolume: isPrV,
                        }
                      : s
                  ),
                }
              : ex
          )
        );

        if (isNextDrop) {
          setToastMessage('Novo recorde! Sem descanso — reduza a carga para o Drop');
        } else if (pairSkip?.skip) {
          setToastMessage(`Novo recorde! Sem descanso — vá para ${pairSkip.nextExerciseName}`);
        } else {
          setToastMessage(prSummary);
        }
        setToastVisible(true);
      }
    });
  };

  // Adicionar série via SetTypeSheet (com isolamento: is_session_only = 1)
  const handleAddSetFromOption = (optionKey: SetTypeOptionKey) => {
    if (!addSetExerciseId) return;
    const targetExercise = exercises.find((e) => e.id === addSetExerciseId);
    if (!targetExercise) return;

    const rawDb = getSessionDb();
    const nextIdx = targetExercise.sets.length + 1;
    const newSetId = `set_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

    let setType: SetType = 'normal';
    let repsMode: RepsMode = 'reps_range';
    let minReps: number | null = targetExercise.repMin || 8;
    let maxReps: number | null = targetExercise.repMax || 10;
    let effortMode: EffortMode = 'none';
    let effortValue: number | null = null;
    let initialKg: number | null = null;

    let techniqueConfigStr: string | null = null;

    if (optionKey === 'warmup') {
      setType = 'warmup';
      minReps = 8;
      maxReps = 12;
      initialKg = 0;
    } else if (optionKey === 'rpe') {
      effortMode = 'rpe';
      effortValue = 8;
    } else if (optionKey === 'rir') {
      effortMode = 'rir';
      effortValue = 2;
    } else if (optionKey === 'failure') {
      setType = 'failure';
      repsMode = 'reps_max';
      minReps = null;
      maxReps = null;
    } else if (optionKey === 'drop') {
      setType = 'drop';
      repsMode = 'reps_max';
      minReps = null;
      maxReps = null;
      effortMode = 'none';
      effortValue = null;
      const prevSet = targetExercise.sets[targetExercise.sets.length - 1];
      const prevKg = prevSet?.weight ?? null;
      initialKg = calcDropFromWeightKg(prevKg, 20, targetExercise.defaultIncrement ?? 2.5);
    } else if (optionKey === 'cluster') {
      setType = 'cluster';
      repsMode = 'reps';
      techniqueConfigStr = JSON.stringify(DEFAULT_CLUSTER_CONFIG);
      minReps = DEFAULT_CLUSTER_CONFIG.blocks * DEFAULT_CLUSTER_CONFIG.block_reps;
      maxReps = minReps;
      effortMode = 'none';
    } else if (optionKey === 'muscle_round') {
      setType = 'muscle_round';
      repsMode = 'reps';
      techniqueConfigStr = JSON.stringify(DEFAULT_MUSCLE_ROUND_CONFIG);
      minReps = DEFAULT_MUSCLE_ROUND_CONFIG.blocks * DEFAULT_MUSCLE_ROUND_CONFIG.block_reps;
      maxReps = minReps;
      effortMode = 'none';
    } else if (optionKey === 'myo_reps') {
      setType = 'myo_reps';
      repsMode = 'reps_range';
      techniqueConfigStr = JSON.stringify(DEFAULT_MYO_REPS_CONFIG);
      minReps = DEFAULT_MYO_REPS_CONFIG.activation_min;
      maxReps = DEFAULT_MYO_REPS_CONFIG.activation_max;
      effortMode = 'none';
    } else if (optionKey === 'rest_pause') {
      setType = 'rest_pause';
      repsMode = 'reps_max';
      techniqueConfigStr = JSON.stringify(DEFAULT_REST_PAUSE_CONFIG);
      minReps = null;
      maxReps = null;
      effortMode = 'none';
    }

    if (initialKg === null) {
      const lastNonWarmup = [...targetExercise.sets].reverse().find((s) => !s.isWarmup && s.weight > 0);
      initialKg = lastNonWarmup?.weight ?? (targetExercise.previousSets?.[0]?.weight || 0);
    }

    const initialReps = isMicroPauseTechnique(setType)
      ? 0
      : (repsMode === 'reps_max' ? maxReps : minReps) ??
        minReps ??
        maxReps ??
        (targetExercise.previousSets?.[0]?.reps || 10);

    const dropPercent = setType === 'drop' ? 20 : null;

    rawDb.runSync(
      `INSERT INTO sets (
         id, session_exercise_id, "index", weight, reps, rpe, is_warmup,
         completed_at, is_pr_weight, is_pr_volume, type, reps_mode,
         min_reps, max_reps, effort_mode, effort_value, effort_value_max,
         effort_ref_exercise_id, rest_s, is_session_only, drop_percent,
         technique_config, sub_reps
       ) VALUES (?, ?, ?, ?, ?, NULL, ?, NULL, 0, 0, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, 1, ?, ?, NULL)`,
      [
        newSetId,
        targetExercise.id,
        nextIdx,
        initialKg,
        initialReps,
        setType === 'warmup' ? 1 : 0,
        setType,
        repsMode,
        minReps,
        maxReps,
        effortMode,
        effortValue,
        dropPercent,
        techniqueConfigStr,
      ]
    );

    triggerHaptic('light');
    setToastMessage('Série adicionada à sessão');
    setToastVisible(true);
    setSetTypeSheetVisible(false);
    setAddSetExerciseId(null);
    flushDeferredDb();
    loadSession();
  };

  const handleUpdateSubReps = (
    setId: string,
    nextSubReps: number[],
    isCompleteAll = false
  ) => {
    const rawDb = getSessionDb();
    let exercise: ActiveExerciseItem | undefined;
    let targetSet: SetItem | undefined;
    for (const ex of exercises) {
      const found = ex.sets.find((s) => s.id === setId);
      if (found) {
        exercise = ex;
        targetSet = found;
        break;
      }
    }
    if (!exercise || !targetSet) return;

    const rawCfg = targetSet.technique_config ?? (targetSet as any).techniqueConfig;
    const subRepsJson = JSON.stringify(nextSubReps);

    // Quando todos os blocos forem desfeitos (subReps vazio), zera reps e volta ao estado não iniciado
    if (nextSubReps.length === 0) {
      rawDb.runSync(
        `UPDATE sets
         SET sub_reps = NULL, reps = 0, completed_at = NULL, is_pr_weight = 0, is_pr_volume = 0
         WHERE id = ?`,
        [setId]
      );

      setExercises((prev) =>
        prev.map((ex) =>
          ex.id === exercise!.id
            ? {
                ...ex,
                sets: ex.sets.map((s) =>
                  s.id === setId
                    ? {
                        ...s,
                        sub_reps: null,
                        subReps: null,
                        reps: 0,
                        completedAt: null,
                        isPrWeight: false,
                        isPrVolume: false,
                      }
                    : s
                ),
              }
            : ex
        )
      );

      if (restActive && restTriggeredBySetId === setId) {
        clearRestTimer();
      }

      triggerHaptic('light');
      return;
    }

    const newTotalReps = sumSubReps(nextSubReps);
    const prevSubReps = parseSubReps(targetSet.sub_reps ?? targetSet.subReps);
    const wasAlreadyCompleted = targetSet.completedAt !== null;
    const isTruncatedReset = !isCompleteAll && nextSubReps.length < prevSubReps.length;

    let myoStopped = false;
    if (targetSet.type === 'myo_reps' && !isTruncatedReset) {
      const cfg = parseTechniqueConfig<MyoRepsConfig>('myo_reps', rawCfg) || DEFAULT_MYO_REPS_CONFIG;
      if (shouldStopMyoReps(cfg, nextSubReps)) {
        myoStopped = true;
        isCompleteAll = true;
      }
    }

    const completedTime = isCompleteAll ? (targetSet.completedAt ?? Date.now()) : null;

    if (isCompleteAll) {
      rawDb.runSync(
        `UPDATE sets
         SET sub_reps = ?, reps = ?, completed_at = ?, is_pr_weight = 0, is_pr_volume = 0
         WHERE id = ?`,
        [subRepsJson, newTotalReps, completedTime, setId]
      );
    } else if (isTruncatedReset && wasAlreadyCompleted) {
      rawDb.runSync(
        `UPDATE sets
         SET sub_reps = ?, reps = ?, completed_at = NULL, is_pr_weight = 0, is_pr_volume = 0
         WHERE id = ?`,
        [subRepsJson, newTotalReps, setId]
      );
    } else {
      rawDb.runSync(
        `UPDATE sets
         SET sub_reps = ?, reps = ?
         WHERE id = ?`,
        [subRepsJson, newTotalReps, setId]
      );
    }

    setExercises((prev) =>
      prev.map((ex) =>
        ex.id === exercise!.id
          ? {
              ...ex,
              sets: ex.sets.map((s) =>
                s.id === setId
                  ? {
                      ...s,
                      sub_reps: subRepsJson,
                      subReps: subRepsJson,
                      reps: newTotalReps,
                      completedAt: isCompleteAll
                        ? completedTime
                        : isTruncatedReset && wasAlreadyCompleted
                          ? null
                          : s.completedAt,
                      isPrWeight: false,
                      isPrVolume: false,
                    }
                  : s
              ),
            }
          : ex
      )
    );

    if (isTruncatedReset && wasAlreadyCompleted && restActive && restTriggeredBySetId === setId) {
      clearRestTimer();
    }

    if (isCompleteAll && !wasAlreadyCompleted) {
      setActiveTechniqueSetId((prevId) => (prevId === setId ? null : prevId));
      if (myoStopped) {
        setToastMessage('Abaixo do mínimo — série encerrada');
        setToastVisible(true);
        triggerHaptic('warning');
      } else {
        triggerHaptic('success');
      }
      const restTime = targetSet.restS ?? exercise.restS ?? defaultRestFor(targetSet.type);
      if (autoRestTimer && restTime > 0) {
        startRestTimer(restTime, 'Descanso', 15, setId);
      }
    } else {
      triggerHaptic('light');
    }
  };

  const handleFinishDockSet = (
    exerciseId: string,
    setId: string,
    finalSubReps: number[],
    stoppedByMin: boolean
  ) => {
    const rawDb = getSessionDb();
    const exercise = exercises.find((e) => e.id === exerciseId);
    const targetSet = exercise?.sets.find((s) => s.id === setId);
    if (!exercise || !targetSet) return;

    const totalReps = sumSubReps(finalSubReps);
    const subRepsJson = JSON.stringify(finalSubReps);
    const completedTime = Date.now();

    rawDb.runSync(
      `UPDATE sets
       SET sub_reps = ?, reps = ?, completed_at = ?, is_pr_weight = 0, is_pr_volume = 0
       WHERE id = ?`,
      [subRepsJson, totalReps, completedTime, setId]
    );

    setExercises((prev) =>
      prev.map((ex) =>
        ex.id === exerciseId
          ? {
              ...ex,
              sets: ex.sets.map((s) =>
                s.id === setId
                  ? {
                      ...s,
                      sub_reps: subRepsJson,
                      subReps: subRepsJson,
                      reps: totalReps,
                      completedAt: completedTime,
                      isPrWeight: false,
                      isPrVolume: false,
                    }
                  : s
              ),
            }
          : ex
      )
    );

    setActiveTechniqueSetId(null);
    setTechniqueDockMode('sheet');

    const dockSummary = stoppedByMin
      ? `Myo-Reps encerrado (${totalReps} reps)`
      : `Série salva (${totalReps} reps)`;
    if (stoppedByMin) {
      triggerHaptic('warning');
    } else {
      triggerHaptic('success');
    }

    // Descanso longo normal respeitando Drop e Bi-set/SuperSet
    const setIdx = exercise.sets.findIndex((s) => s.id === setId);
    const nextSet =
      setIdx >= 0 && setIdx < exercise.sets.length - 1
        ? exercise.sets[setIdx + 1]
        : null;

    if (nextSet && nextSet.type === 'drop') {
      clearRestTimer();
      setToastMessage(`${dockSummary} · Sem descanso! Reduza a carga para o Drop`);
      setToastVisible(true);
    } else {
      const currentExIdx = exercises.findIndex((e) => e.id === exercise.id);
      const pairSkip = shouldSkipRestForPair(
        exercises.map((e) => ({
          id: e.id,
          name: e.name,
          supersetId: e.supersetId,
          supersetType: e.supersetType,
          sets: e.sets,
        })),
        currentExIdx,
        setIdx
      );

      if (pairSkip.skip) {
        clearRestTimer();
        setToastMessage(`${dockSummary} · Sem descanso! Vá para ${pairSkip.nextExerciseName}`);
        setToastVisible(true);

        if (currentExIdx >= 0 && currentExIdx < exercises.length - 1) {
          const nextExId = exercises[currentExIdx + 1].id;
          setExpandedExerciseId(nextExId);
          setExpandedMap((prev) => ({
            ...prev,
            [nextExId]: true,
          }));
        }
      } else {
        setToastMessage(dockSummary);
        setToastVisible(true);
        const restTime =
          targetSet.restS ?? exercise.restS ?? defaultRestFor(targetSet.type);
        if (autoRestTimer && restTime > 0) {
          startRestTimer(restTime, 'Descanso', 15, setId);
        }
      }
    }

    const allOtherCompleted = exercise.sets
      .filter((s) => s.id !== setId)
      .every((s) => s.completedAt !== null);

    if (allOtherCompleted) {
      const currentExIdx = exercises.findIndex((e) => e.id === exercise.id);
      if (currentExIdx >= 0 && currentExIdx < exercises.length - 1) {
        const nextExId = exercises[currentExIdx + 1].id;
        setExpandedExerciseId(nextExId);
        setExpandedMap((prev) => ({
          ...prev,
          [nextExId]: true,
        }));
      }
    }
  };

  // Executa o reset completo da série de micro-pausa
  const executeResetTechniqueSet = (targetSetId: string) => {
    const rawDb = getSessionDb();
    let targetExercise: ActiveExerciseItem | undefined;
    for (const ex of exercises) {
      if (ex.sets.some((s) => s.id === targetSetId)) {
        targetExercise = ex;
        break;
      }
    }

    // 1. Limpa subReps = [], zera reps, define completed = false e limpa flags de PR no SQLite
    rawDb.runSync(
      `UPDATE sets
       SET sub_reps = NULL, reps = 0, completed_at = NULL, is_pr_weight = 0, is_pr_volume = 0
       WHERE id = ?`,
      [targetSetId]
    );

    // 2. Cancela o timer de descanso geral caso tenha sido disparado por essa série
    if (restActive && restTriggeredBySetId === targetSetId) {
      clearRestTimer();
    }

    // 3. Atualiza fonte de verdade local e revalida flags de PR das séries restantes do exercício
    if (targetExercise) {
      const priorHistoryRows = rawDb.getAllSync<{
        id: string;
        weight: number;
        reps: number;
        is_warmup: number;
        type?: string;
      }>(
        `SELECT st.id, st.weight, st.reps, st.is_warmup, st.type
         FROM sets st
         JOIN session_exercises se ON st.session_exercise_id = se.id
         WHERE se.exercise_id = ? AND se.session_id != ? AND st.completed_at IS NOT NULL AND st.is_warmup = 0`,
        [targetExercise.exerciseId, sessionId || '']
      );

      const rollingHistory = priorHistoryRows.map((h) => ({
        weight: h.weight,
        reps: h.reps,
        isWarmup: Boolean(h.is_warmup),
        type: h.type,
      }));

      const prUpdates = new Map<string, { isPrWeight: boolean; isPrVolume: boolean }>();
      for (const s of targetExercise.sets) {
        if (s.id === targetSetId) {
          prUpdates.set(s.id, { isPrWeight: false, isPrVolume: false });
          continue;
        }
        if (s.completedAt !== null && canGeneratePR(s)) {
          const pr = detectarPR(rollingHistory, {
            weight: s.weight,
            reps: s.reps,
            type: s.type,
            isWarmup: s.isWarmup,
          });
          prUpdates.set(s.id, pr);
          rawDb.runSync(
            `UPDATE sets SET is_pr_weight = ?, is_pr_volume = ? WHERE id = ?`,
            [pr.isPrWeight ? 1 : 0, pr.isPrVolume ? 1 : 0, s.id]
          );
          if (s.weight > 0 && s.reps > 0) {
            rollingHistory.push({
              weight: s.weight,
              reps: s.reps,
              isWarmup: s.isWarmup,
              type: s.type,
            });
          }
        } else {
          prUpdates.set(s.id, { isPrWeight: false, isPrVolume: false });
        }
      }

      setExercises((prev) =>
        prev.map((ex) =>
          ex.id === targetExercise!.id
            ? {
                ...ex,
                sets: ex.sets.map((s) =>
                  s.id === targetSetId
                    ? {
                        ...s,
                        sub_reps: null,
                        subReps: null,
                        reps: 0,
                        completedAt: null,
                        isPrWeight: false,
                        isPrVolume: false,
                      }
                    : {
                        ...s,
                        ...(prUpdates.get(s.id) ?? {}),
                      }
                ),
              }
            : ex
        )
      );
    }

    // 4. Limpa activeTechniqueSetId e fecha modal
    setActiveTechniqueSetId(null);
    setTechniqueDockMode('sheet');
    setResetTechniqueConfirmSetId(null);
    triggerHaptic('medium');
    setToastMessage('Série resetada');
    setToastVisible(true);
  };

  // Handler explícito para resetar série (abre confirmação se ainda não confirmada)
  const onResetTechniqueSet = (setId: string, alreadyConfirmed = false) => {
    if (alreadyConfirmed) {
      executeResetTechniqueSet(setId);
      return;
    }
    triggerHaptic('light');
    setResetTechniqueConfirmSetId(setId);
  };

  const handleConfirmResetTechniqueSet = () => {
    if (!resetTechniqueConfirmSetId) return;
    executeResetTechniqueSet(resetTechniqueConfirmSetId);
  };

  const handleRemoveExerciseById = (sessionExerciseId: string) => {
    try {
      const targetEx = exercisesRef.current.find((e) => e.id === sessionExerciseId);
      const removedSetIds = targetEx ? targetEx.sets.map((s) => s.id) : [];
      const cleanup = resolveRemovedExerciseCleanup(
        removedSetIds,
        activeTechniqueSetId,
        restTriggeredBySetId
      );

      flushDeferredDb();
      const rawDb = getSessionDb();
      rawDb.runSync(`DELETE FROM session_exercises WHERE id = ?`, [sessionExerciseId]);

      if (cleanup.shouldClearTechnique) {
        setActiveTechniqueSetId(null);
      }
      if (cleanup.shouldClearRest) {
        restController.clearRest();
      }

      triggerHaptic('medium');
      setToastMessage('Exercício removido deste treino');
      setToastVisible(true);
      if (isDevFixtureActive) {
        setExercises((prev) => prev.filter((e) => e.id !== sessionExerciseId));
      } else {
        loadSession();
      }
    } catch (err) {
      console.warn('Erro ao remover exercício:', err);
      setToastMessage('Erro ao remover exercício');
      setToastVisible(true);
    }
  };

  const handleUpdateExerciseNote = useCallback(
    (sessionExerciseId: string, note: string) => {
      const targetEx = exercisesRef.current.find((e) => e.id === sessionExerciseId);
      const noteVal = note.trim() || null;
      setExercises((prev) =>
        prev.map((e) => (e.id === sessionExerciseId ? { ...e, note: noteVal } : e))
      );
      scheduleDeferredDb(() => {
        const rawDb = getSessionDb();
        rawDb.runSync(`UPDATE session_exercises SET note = ? WHERE id = ?`, [noteVal, sessionExerciseId]);
        if (sessionWorkoutId && targetEx?.exerciseId) {
          rawDb.runSync(
            `UPDATE workout_exercises SET note = ? WHERE workout_id = ? AND exercise_id = ?`,
            [noteVal, sessionWorkoutId, targetEx.exerciseId]
          );
        }
      });
    },
    [getSessionDb, scheduleDeferredDb, sessionWorkoutId]
  );

  const handleMoveExercise = (sessionExerciseId: string, direction: 'up' | 'down') => {
    const idx = exercises.findIndex((e) => e.id === sessionExerciseId);
    if (idx === -1) return;
    const rawDb = getSessionDb();
    if (direction === 'up' && idx > 0) {
      flushDeferredDb();
      const cur = exercises[idx];
      const prev = exercises[idx - 1];
      rawDb.runSync(`UPDATE session_exercises SET position = ? WHERE id = ?`, [idx - 1, cur.id]);
      rawDb.runSync(`UPDATE session_exercises SET position = ? WHERE id = ?`, [idx, prev.id]);
      triggerHaptic('light');
      loadSession();
    } else if (direction === 'down' && idx < exercises.length - 1) {
      flushDeferredDb();
      const cur = exercises[idx];
      const next = exercises[idx + 1];
      rawDb.runSync(`UPDATE session_exercises SET position = ? WHERE id = ?`, [idx + 1, cur.id]);
      rawDb.runSync(`UPDATE session_exercises SET position = ? WHERE id = ?`, [idx, next.id]);
      triggerHaptic('light');
      loadSession();
    }
  };

  const handleMenuAction = (exerciseId: string, action: string, setId: string) => {
    const rawDb = getSessionDb();
    const ex = exercises.find((e) => e.id === exerciseId);
    if (!ex) return;
    const idx = ex.sets.findIndex((s) => s.id === setId);
    if (idx === -1) return;

    if (action === 'remove') {
      rawDb.runSync(`DELETE FROM sets WHERE id = ?`, [setId]);
      const remaining = ex.sets.filter((s) => s.id !== setId);
      remaining.forEach((s, i) => {
        rawDb.runSync(`UPDATE sets SET "index" = ? WHERE id = ?`, [i + 1, s.id]);
      });
      if (activeTechniqueSetId === setId) {
        setActiveTechniqueSetId(null);
      }
      if (restActive && restTriggeredBySetId === setId) {
        clearRestTimer();
      }
      triggerHaptic('medium');
      setToastMessage('Série removida');
      setToastVisible(true);
      flushDeferredDb();
      loadSession();
    } else if (action === 'duplicate') {
      const src = ex.sets[idx];
      const newId = `set_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const nextIdx = ex.sets.length + 1;
      const duplicatedReps = isMicroPauseTechnique(src.type) ? 0 : src.reps;
      rawDb.runSync(
        `INSERT INTO sets (
           id, session_exercise_id, "index", weight, reps, rpe, is_warmup,
           completed_at, is_pr_weight, is_pr_volume, type, reps_mode,
           min_reps, max_reps, effort_mode, effort_value, effort_value_max,
           effort_ref_exercise_id, rest_s, is_session_only, drop_percent,
           technique_config, sub_reps
         ) VALUES (?, ?, ?, ?, ?, NULL, ?, NULL, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL)`,
        [
          newId,
          ex.id,
          nextIdx,
          src.weight,
          duplicatedReps,
          src.isWarmup ? 1 : 0,
          src.type,
          src.repsMode,
          src.minReps ?? null,
          src.maxReps ?? null,
          src.effortMode,
          src.effortValue ?? null,
          src.effortValueMax ?? null,
          src.effortRefExerciseId ?? null,
          src.restS ?? null,
          src.drop_percent ?? null,
          src.technique_config ?? null,
        ]
      );
      triggerHaptic('light');
      setToastMessage('Série duplicada');
      setToastVisible(true);
      flushDeferredDb();
      loadSession();
    } else if (action === 'up' && idx > 0) {
      flushDeferredDb();
      const cur = ex.sets[idx];
      const prev = ex.sets[idx - 1];
      rawDb.runSync(`UPDATE sets SET "index" = ? WHERE id = ?`, [idx, cur.id]);
      rawDb.runSync(`UPDATE sets SET "index" = ? WHERE id = ?`, [idx + 1, prev.id]);
      triggerHaptic('light');
      loadSession();
    } else if (action === 'down' && idx < ex.sets.length - 1) {
      flushDeferredDb();
      const cur = ex.sets[idx];
      const next = ex.sets[idx + 1];
      rawDb.runSync(`UPDATE sets SET "index" = ? WHERE id = ?`, [idx + 2, cur.id]);
      rawDb.runSync(`UPDATE sets SET "index" = ? WHERE id = ?`, [idx + 1, next.id]);
      triggerHaptic('light');
      loadSession();
    }
  };

  // Ajustes de carga e reps (steppers)
  const handleUpdateWeight = useCallback(
    (exerciseId: string, setId: string, newWeight: number) => {
      updateExerciseSetWeight(exerciseId, setId, newWeight, false);
    },
    [updateExerciseSetWeight]
  );

  const handleUpdateReps = useCallback(
    (exerciseId: string, setId: string, newReps: number) => {
      const finalReps = Math.max(1, Math.round(newReps));
      setExercises((prev) =>
        prev.map((ex) =>
          ex.id === exerciseId
            ? {
                ...ex,
                sets: ex.sets.map((s) => (s.id === setId ? { ...s, reps: finalReps } : s)),
              }
            : ex
        )
      );
      scheduleDeferredDb(() => {
        const rawDb = getSessionDb();
        rawDb.runSync(`UPDATE sets SET reps = ? WHERE id = ?`, [finalReps, setId]);
      });
    },
    [getSessionDb, scheduleDeferredDb]
  );

  const handleUpdateRpe = useCallback(
    (exerciseId: string, setId: string, rpe: number) => {
      triggerHaptic('selection');
      setExercises((prev) =>
        prev.map((ex) =>
          ex.id === exerciseId
            ? {
                ...ex,
                sets: ex.sets.map((s) => (s.id === setId ? { ...s, rpe } : s)),
              }
            : ex
        )
      );
      scheduleDeferredDb(() => {
        const rawDb = getSessionDb();
        rawDb.runSync(`UPDATE sets SET rpe = ? WHERE id = ?`, [rpe, setId]);
      });
    },
    [getSessionDb, scheduleDeferredDb]
  );

  // Adicionar série ao fim do exercício
  const handleAddSet = (exercise: ActiveExerciseItem) => {
    triggerHaptic('light');
    const rawDb = getSessionDb();
    const nextIdx = exercise.sets.length + 1;
    const lastSet = exercise.sets[exercise.sets.length - 1];
    const weight = lastSet ? lastSet.weight : 20.0;
    const reps = lastSet ? lastSet.reps : 10;
    const newSetId = `set_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

    rawDb.runSync(
      `INSERT INTO sets (id, session_exercise_id, "index", weight, reps, is_warmup, is_pr_weight, is_pr_volume)
       VALUES (?, ?, ?, ?, ?, 0, 0, 0)`,
      [newSetId, exercise.id, nextIdx, weight, reps]
    );

    const newSet: SetItem = {
      id: newSetId,
      sessionExerciseId: exercise.id,
      index: nextIdx,
      weight,
      reps,
      rpe: null,
      isWarmup: false,
      completedAt: null,
      isPrWeight: false,
      isPrVolume: false,
      type: 'normal',
      repsMode: 'reps_range',
      minReps: exercise.repMin || 8,
      maxReps: exercise.repMax || 12,
      effortMode: 'none',
      is_session_only: true,
    };

    setExercises((prev) =>
      prev.map((ex) => (ex.id === exercise.id ? { ...ex, sets: [...ex.sets, newSet] } : ex))
    );
  };

  // Alternar marcação de aquecimento na série
  const handleToggleWarmup = () => {
    if (!selectedSetForMenu) return;
    const { exercise, set } = selectedSetForMenu;
    const newWarmup = !set.isWarmup;
    try {
      const rawDb = getSessionDb();
      rawDb.runSync(
        `UPDATE sets SET is_warmup = ?, is_pr_weight = 0, is_pr_volume = 0 WHERE id = ?`,
        [newWarmup ? 1 : 0, set.id]
      );
      setExercises((prev) =>
        prev.map((ex) =>
          ex.id === exercise.id
            ? {
                ...ex,
                sets: ex.sets.map((s) =>
                  s.id === set.id
                    ? { ...s, isWarmup: newWarmup, isPrWeight: false, isPrVolume: false }
                    : s
                ),
              }
            : ex
        )
      );
      triggerHaptic('selection');
      setToastMessage(newWarmup ? 'Série marcada como aquecimento' : 'Série marcada como normal');
      setToastVisible(true);
    } catch (err) {
      console.warn('Erro ao alternar aquecimento:', err);
    }
    setSetMenuVisible(false);
    setSelectedSetForMenu(null);
  };

  // Remover série individual
  const handleDeleteSet = () => {
    if (!selectedSetForMenu) return;
    const { exercise, set } = selectedSetForMenu;
    try {
      const rawDb = getSessionDb();
      rawDb.runSync(`DELETE FROM sets WHERE id = ?`, [set.id]);
      setExercises((prev) =>
        prev.map((ex) =>
          ex.id === exercise.id
            ? {
                ...ex,
                sets: ex.sets.filter((s) => s.id !== set.id),
              }
            : ex
        )
      );
      if (activeTechniqueSetId === set.id) {
        setActiveTechniqueSetId(null);
      }
      if (restActive && restTriggeredBySetId === set.id) {
        clearRestTimer();
      }
      triggerHaptic('medium');
      setToastMessage('Série removida');
      setToastVisible(true);
    } catch (err) {
      console.warn('Erro ao remover série:', err);
    }
    setSetMenuVisible(false);
    setSelectedSetForMenu(null);
  };

  // Salvar nota fixa do exercício (na sessão atual e no template do treino)
  const handleSaveNote = () => {
    if (!selectedExerciseForNote) return;
    const targetId = selectedExerciseForNote.id;
    const targetExerciseId = selectedExerciseForNote.exerciseId;
    const noteVal = noteModalValue.trim() || null;
    setExercises((prev) =>
      prev.map((ex) => (ex.id === targetId ? { ...ex, note: noteVal } : ex))
    );
    scheduleDeferredDb(() => {
      const rawDb = getSessionDb();
      rawDb.runSync(`UPDATE session_exercises SET note = ? WHERE id = ?`, [noteVal, targetId]);
      if (sessionWorkoutId && targetExerciseId) {
        rawDb.runSync(
          `UPDATE workout_exercises SET note = ? WHERE workout_id = ? AND exercise_id = ?`,
          [noteVal, sessionWorkoutId, targetExerciseId]
        );
      }
    });
    triggerHaptic('success');
    setNoteModalVisible(false);
    setSelectedExerciseForNote(null);
  };

  const handleClearExerciseNote = () => {
    if (!selectedExerciseForNote) return;
    const targetId = selectedExerciseForNote.id;
    const targetExerciseId = selectedExerciseForNote.exerciseId;
    setExercises((prev) =>
      prev.map((ex) => (ex.id === targetId ? { ...ex, note: null } : ex))
    );
    scheduleDeferredDb(() => {
      const rawDb = getSessionDb();
      rawDb.runSync(`UPDATE session_exercises SET note = NULL WHERE id = ?`, [targetId]);
      if (sessionWorkoutId && targetExerciseId) {
        rawDb.runSync(
          `UPDATE workout_exercises SET note = NULL WHERE workout_id = ? AND exercise_id = ?`,
          [sessionWorkoutId, targetExerciseId]
        );
      }
    });
    triggerHaptic('light');
    setNoteModalVisible(false);
    setSelectedExerciseForNote(null);
  };

  // Ciclar descanso pré-definido só deste exercício
  const handleCycleExerciseRest = useCallback(
    (exercise: ActiveExerciseItem) => {
      triggerHaptic('selection');
      const nextRest = cycleRest(exercise.restS);
      setExercises((prev) =>
        prev.map((ex) => (ex.id === exercise.id ? { ...ex, restS: nextRest } : ex))
      );
      scheduleDeferredDb(() => {
        const rawDb = getSessionDb();
        rawDb.runSync(`UPDATE session_exercises SET rest_s = ? WHERE id = ?`, [
          nextRest,
          exercise.id,
        ]);
      });
      const formatted =
        nextRest >= 60
          ? `${Math.floor(nextRest / 60)} min${nextRest % 60 ? ` ${nextRest % 60}s` : ''}`
          : `${nextRest}s`;
      setToastMessage(`Descanso de ${exercise.name}: ${formatted}`);
      setToastVisible(true);
    },
    [getSessionDb, scheduleDeferredDb]
  );

  const findSet = (exercise: ActiveExerciseItem, setId: string) => {
    return exercise.sets.find((s) => s.id === setId)!;
  };

  const openSetMenu = (exercise: ActiveExerciseItem, setId: string) => {
    const set = exercise.sets.find((s) => s.id === setId);
    if (!set) return;
    triggerHaptic('selection');
    setSelectedSetForMenu({ exercise, set });
    setSetMenuVisible(true);
  };

  const openNumberModal = (
    type: 'weight' | 'reps',
    exercise: ActiveExerciseItem,
    setId: string
  ) => {
    const setItem = exercise.sets.find((s) => s.id === setId);
    if (!setItem) return;

    setNumberModalType(type);
    if (type === 'weight') {
      const label = setItem.isWarmup ? 'W' : String(setItem.index);
      setNumberModalTitle(`Carga (${unit}) • Série ${label}`);
      setNumberModalValue(formatWeight(setItem.weight, unit));
      setNumberModalCallback(() => (val: number) => {
        const kg = displayToKg(val, unit);
        handleUpdateWeight(exercise.id, setId, kg);
      });
    } else {
      const label = setItem.isWarmup ? 'W' : String(setItem.index);
      setNumberModalTitle(`Repetições • Série ${label}`);
      setNumberModalValue(String(setItem.reps));
      setNumberModalCallback(() => (val: number) => {
        handleUpdateReps(exercise.id, setId, val);
      });
    }
    setNumberModalVisible(true);
  };

  // 5. AÇÕES DO MENU DO EXERCÍCIO
  const handleOpenActionMenu = (ex: ActiveExerciseItem) => {
    triggerHaptic('light');
    setSelectedExerciseForAction(ex);
    setActionSheetVisible(true);
  };

  const handleSkipExercise = () => {
    if (!selectedExerciseForAction) return;
    triggerHaptic('light');
    const currentIdx = exercises.findIndex((e) => e.id === selectedExerciseForAction.id);
    if (currentIdx >= 0 && currentIdx < exercises.length - 1) {
      const nextExId = exercises[currentIdx + 1].id;
      setExpandedExerciseId(nextExId);
      setExpandedMap((prev) => ({
        ...prev,
        [nextExId]: true,
      }));
    }
  };

  const handleToggleExerciseExpand = useCallback((exerciseId: string) => {
    setExpandedMap((prev) => ({
      ...prev,
      [exerciseId]: prev[exerciseId] === false ? true : false,
    }));
    setExpandedExerciseId(exerciseId);
  }, []);

  const handleRemoveExercise = () => {
    if (!selectedExerciseForAction) return;
    const removedSetIds = selectedExerciseForAction.sets.map((s) => s.id);
    const cleanup = resolveRemovedExerciseCleanup(
      removedSetIds,
      activeTechniqueSetId,
      restTriggeredBySetId
    );
    try {
      flushDeferredDb();
      const rawDb = getSessionDb();
      rawDb.runSync(`DELETE FROM session_exercises WHERE id = ?`, [selectedExerciseForAction.id]);
      if (cleanup.shouldClearTechnique) {
        setActiveTechniqueSetId(null);
      }
      if (cleanup.shouldClearRest) {
        restController.clearRest();
      }
      triggerHaptic('medium');
      setExercises((prev) => prev.filter((e) => e.id !== selectedExerciseForAction.id));
    } catch (err) {
      console.warn('Erro ao remover exercício:', err);
      setToastMessage('Erro ao remover exercício');
      setToastVisible(true);
    }
  };

  const handleReplaceExercise = () => {
    if (!selectedExerciseForAction) return;
    navigation.navigate('AddExercises', {
      sessionId,
      replaceTargetWorkoutExerciseId: selectedExerciseForAction.id,
      existingExerciseIds: exercises
        .map((e) => e.exerciseId)
        .filter((id) => id !== selectedExerciseForAction.exerciseId),
      fromScreen: 'ActiveSession',
    });
  };

  const handleSaveEditedExercise = (data: {
    targetSets: number;
    repMin: number;
    repMax: number;
    restS: number;
    increment: number;
  }) => {
    if (!selectedExerciseForAction) return;
    try {
      const rawDb = getSessionDb();
      // 1. Atualiza apenas session_exercises (nunca workout_exercises)
      rawDb.runSync(
        `UPDATE session_exercises 
         SET target_sets = ?, rep_min = ?, rep_max = ?, rest_s = ?
         WHERE id = ?`,
        [data.targetSets, data.repMin, data.repMax, data.restS, selectedExerciseForAction.id]
      );

      // 2. Se mudou o incremento padrão, persiste no exercício
      if (data.increment) {
        rawDb.runSync(`UPDATE exercises SET default_increment = ? WHERE id = ?`, [
          data.increment,
          selectedExerciseForAction.exerciseId,
        ]);
      }

      // 3. Ajuste de séries na tabela sets da sessão atual:
      // Se aumentou (ex: de 3 para 5 séries), adiciona linhas novas na hora
      const currentSets = selectedExerciseForAction.sets;
      const diff = data.targetSets - currentSets.length;
      if (diff > 0) {
        const lastSet = currentSets[currentSets.length - 1];
        const weight = lastSet ? lastSet.weight : 20.0;
        const reps = lastSet ? lastSet.reps : data.repMin;
        for (let i = 1; i <= diff; i++) {
          const nextIdx = currentSets.length + i;
          const newSetId = `set_${Date.now()}_${nextIdx}_${Math.random().toString(36).substring(2, 6)}`;
          rawDb.runSync(
            `INSERT INTO sets (id, session_exercise_id, "index", weight, reps, is_warmup, is_pr_weight, is_pr_volume)
             VALUES (?, ?, ?, ?, ?, 0, 0, 0)`,
            [newSetId, selectedExerciseForAction.id, nextIdx, weight, reps]
          );
        }
      } else if (diff < 0) {
        // Se diminuiu (sempre respeitando as que já foram concluídas)
        const completedCount = currentSets.filter((s) => s.completedAt !== null).length;
        const targetCount = Math.max(completedCount, data.targetSets);
        rawDb.runSync(
          `DELETE FROM sets 
           WHERE session_exercise_id = ? AND "index" > ? AND completed_at IS NULL`,
          [selectedExerciseForAction.id, targetCount]
        );
      }

      triggerHaptic('success');
      setToastMessage('Exercício atualizado');
      setToastVisible(true);
      flushDeferredDb();
      loadSession();
    } catch (err) {
      console.warn('Erro ao atualizar exercício da sessão:', err);
    }
  };

  // 6. FINALIZAR SESSÃO
  const totalPendingSets = useMemo(() => {
    return exercises.reduce(
      (sum, ex) => sum + ex.sets.filter((s) => s.completedAt === null).length,
      0
    );
  }, [exercises]);

  const completedSetsCount = useMemo(() => {
    return exercises.reduce(
      (sum, ex) => sum + ex.sets.filter((s) => s.completedAt !== null).length,
      0
    );
  }, [exercises]);

  const sessionPrCount = useMemo(() => {
    return exercises.reduce(
      (sum, ex) =>
        sum +
        ex.sets.filter((s) => s.completedAt !== null && (s.isPrWeight || s.isPrVolume)).length,
      0
    );
  }, [exercises]);

  const completedExercisesCount = useMemo(() => {
    return exercises.filter(
      (ex) => ex.sets.length > 0 && ex.sets.every((s) => s.completedAt !== null)
    ).length;
  }, [exercises]);

  const handleConfirmFinish = () => {
    if (isDevFixtureActive) {
      setFinishModalVisible(false);
      if (isSandboxRoute) {
        navigation.goBack();
      } else {
        setToastMessage('Break UI: conclusão simulada (banco intacto)');
        setToastVisible(true);
      }
      return;
    }
    if (!sessionId) return;
    if (!sessionExitLockRef.current.tryAcquire()) return;
    try {
      flushDeferredDb();
      finishSessionTx(sessionId, {
        now: Date.now(),
        isPaused,
        pausedAt,
        totalPausedS,
      });
      persistedActiveTechniqueBySession.delete(sessionId);
      restController.clearRest();
      void tryAutoBackupToGist();
      triggerHaptic('success');
      setFinishModalVisible(false);
      navigation.replace('WorkoutSummary', {
        sessionId,
      });
    } catch (err) {
      sessionExitLockRef.current.release();
      console.warn('Erro ao concluir treino:', err);
      setToastMessage('Erro ao concluir treino');
      setToastVisible(true);
    }
  };

  const handleConfirmDiscard = () => {
    if (isDevFixtureActive) {
      setDiscardModalVisible(false);
      if (isSandboxRoute) {
        navigation.goBack();
      } else {
        setToastMessage('Break UI: descarte simulado (banco intacto)');
        setToastVisible(true);
      }
      return;
    }
    if (!sessionId) return;
    if (!sessionExitLockRef.current.tryAcquire()) return;
    try {
      flushDeferredDb();
      discardSessionTx(sessionId, {
        now: Date.now(),
      });
      persistedActiveTechniqueBySession.delete(sessionId);
      restController.clearRest();
      triggerHaptic('medium');
      setDiscardModalVisible(false);
      navigation.reset({
        index: 0,
        routes: [{ name: 'MainTabs' }],
      });
    } catch (err) {
      sessionExitLockRef.current.release();
      console.warn('Erro ao descartar treino:', err);
      setToastMessage('Erro ao descartar treino');
      setToastVisible(true);
    }
  };

  const activeTechniqueEntry = useMemo(() => {
    if (!activeTechniqueSetId) return null;
    for (const ex of exercises) {
      const found = ex.sets.find((s) => s.id === activeTechniqueSetId);
      if (found) return { exercise: ex, set: found };
    }
    return null;
  }, [exercises, activeTechniqueSetId]);

  const isTechniqueSheetOpen = activeTechniqueEntry !== null && techniqueDockMode === 'sheet';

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
    const setIdx = Math.max(0, exercise.sets.findIndex((s) => s.id === set.id));
    const estimatedRowHeight = exLayout && exLayout.height > 0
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

  // Volume total vivo da sessão (recalculado automaticamente a partir da fonte de verdade)
  const sessionVolumeKg = useMemo(() => {
    return exercises.reduce(
      (sum, ex) => sum + calcularVolume(ex.sets, ex.equipment),
      0
    );
  }, [exercises]);

  const dynamicBottomPadding = useMemo(() => {
    const miniHeight =
      activeTechniqueEntry && techniqueDockMode === 'mini' ? miniDockHeight : 0;
    const restHeight = !activeTechniqueEntry && restActive
      ? (measuredRestHeight > 0 ? measuredRestHeight + 16 : REST_TIMER_HEIGHT)
      : 0;
    const sheetExtra = isTechniqueSheetOpen
      ? measuredSheetHeight > 0
        ? measuredSheetHeight
        : SHEET_DOCK_HEIGHT
      : 0;
    const floatingClearance =
      sheetExtra > 0 ? sheetExtra : Math.max(miniHeight, restHeight);
    const devToggleClearance = __DEV__ ? 40 : 0;
    const bottomArea = floatingClearance + devToggleClearance + insets.bottom;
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
    insets.bottom,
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
      const bottomArea = Math.max(miniHeight, restHeight) + devToggleClearance + insets.bottom;
      const effectiveKeyboard =
        kbdHeight > 0 ? kbdHeight + devToggleClearance : Platform.OS === 'web' ? 0 : 280;
      const bottomObstruction = Math.max(bottomArea, effectiveKeyboard) + 20;
      const safeBottomY = windowHeight - bottomObstruction;
      const safeTopY = insets.top + 68;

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
        } catch {}
      }
    },
    [
      exercises,
      activeTechniqueEntry,
      techniqueDockMode,
      miniDockHeight,
      restActive,
      measuredRestHeight,
      insets.bottom,
      insets.top,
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

  const exerciseKeyExtractor = useCallback((item: ActiveExerciseItem) => item.id, []);

  const getExerciseItemType = useCallback(
    (item: ActiveExerciseItem) => {
      if (expandedMap[item.id] === false) return 'collapsed';
      const count = item.sets.length;
      if (count === 0) return 'empty';
      if (count > 40) return 'expanded_lg';
      if (count <= 4) return 'expanded_xs';
      if (count <= 10) return 'expanded_sm';
      return 'expanded_md';
    },
    [expandedMap]
  );

  const overrideExerciseItemLayout = useCallback((layout: { span?: number }) => {
    layout.span = 1;
  }, []);

  // Valor anterior para comparação no Profiler: Math.max(1200, Math.round(windowHeight * 2))
  const flashDrawDistance = Math.round(windowHeight);

  const flashExtraData = useMemo(
    () => ({
      expandedMap,
      activeTechniqueSetId,
      unit,
      isNarrow,
      refExerciseNamesMap,
      themeId,
      exercisesLength: exercises.length,
    }),
    [expandedMap, activeTechniqueSetId, unit, isNarrow, refExerciseNamesMap, themeId, exercises.length]
  );

  const progressionSuggestionCacheRef = useRef<{
    showHints: boolean;
    increment: number;
    cache: WeakMap<ActiveExerciseItem, DoubleProgressionSuggestion | null>;
  }>({
    showHints: showProgressionHints,
    increment: defaultIncrement,
    cache: new WeakMap<ActiveExerciseItem, DoubleProgressionSuggestion | null>(),
  });

  const getProgressionSuggestion = useCallback(
    (exercise: ActiveExerciseItem): DoubleProgressionSuggestion | null => {
      if (!showProgressionHints) return null;
      const store = progressionSuggestionCacheRef.current;
      if (store.showHints !== showProgressionHints || store.increment !== defaultIncrement) {
        store.showHints = showProgressionHints;
        store.increment = defaultIncrement;
        store.cache = new WeakMap<ActiveExerciseItem, DoubleProgressionSuggestion | null>();
      }
      const cached = store.cache.get(exercise);
      if (cached !== undefined) return cached;

      const plannedSets = exercise.sets
        .filter((s) => !s.is_session_only && !s.isWarmup && !isExcludedFrom1RM(s.type))
        .map((s) => ({
          repMode: s.repsMode,
          repMax: s.maxReps,
        }));
      const suggestion = calcDoubleProgressionSuggestion({
        lastSessionSets: exercise.lastSessionSets ?? [],
        plannedSets,
        incrementKg: defaultIncrement,
        lastSessionAt: exercise.lastSessionAt ?? null,
        now: Date.now(),
        currentSessionSets: exercise.sets.map((s) => ({
          type: s.type,
          completedAt: s.completedAt,
          isWarmup: s.isWarmup,
          weightKg: s.weight,
          reps: s.reps,
          repMode: s.repsMode,
          repMax: s.maxReps,
        })),
      });
      store.cache.set(exercise, suggestion);
      return suggestion;
    },
    [showProgressionHints, defaultIncrement]
  );

  const cardExerciseCacheRef = useRef(
    new WeakMap<ActiveExerciseItem, ExerciseCardProps['exercise']>()
  );

  const getCardExercise = useCallback((exercise: ActiveExerciseItem): ExerciseCardProps['exercise'] => {
    const cache = cardExerciseCacheRef.current;
    const cached = cache.get(exercise);
    if (cached) return cached;

    let prevNormalIdx = 0;
    let prevWarmupIdx = 0;
    const normalized: ExerciseCardProps['exercise'] = {
      id: exercise.id,
      exerciseId: exercise.exerciseId,
      name: exercise.name,
      restS: exercise.restS,
      defaultRest: exercise.restS,
      defaultRestS: exercise.restS,
      note: exercise.note,
      supersetId: exercise.supersetId,
      supersetType: exercise.supersetType,
      sets: exercise.sets.map((s) => {
        const isWarmupSet = Boolean(s.isWarmup || s.type === 'warmup');
        const prevMatch = isWarmupSet
          ? exercise.previousWarmupSets?.[prevWarmupIdx++]
          : exercise.previousSets?.[prevNormalIdx++];
        return {
          id: s.id,
          weightKg: s.weight,
          reps: s.reps,
          rpe: s.rpe,
          isWarmup: s.isWarmup,
          isFailure: s.type === 'failure',
          completedAt: s.completedAt,
          isPr: s.isPrWeight || s.isPrVolume,
          type: s.type,
          repsMode: s.repsMode,
          minReps: s.minReps,
          maxReps: s.maxReps,
          effortMode: s.effortMode,
          effortValue: s.effortValue,
          effortValueMax: s.effortValueMax,
          effortRefExerciseId: s.effortRefExerciseId,
          rest_s: s.restS,
          is_session_only: s.is_session_only,
          completed: s.completedAt !== null,
          manual_weight: s.manual_weight,
          drop_percent: s.drop_percent,
          dropPercent: s.drop_percent,
          technique_config: s.technique_config,
          techniqueConfig: s.techniqueConfig ?? s.technique_config,
          sub_reps: s.sub_reps,
          subReps: s.subReps ?? s.sub_reps,
          previous: prevMatch
            ? { weightKg: prevMatch.weight, reps: prevMatch.reps }
            : null,
        };
      }),
    };
    cache.set(exercise, normalized);
    return normalized;
  }, []);

  const handleToggleSetCheckRef = useRef(handleToggleSetCheck);
  handleToggleSetCheckRef.current = handleToggleSetCheck;
  const handleToggleAllCompleteRef = useRef(handleToggleAllComplete);
  handleToggleAllCompleteRef.current = handleToggleAllComplete;
  const handleQuickConfirmSetRef = useRef(handleQuickConfirmSet);
  handleQuickConfirmSetRef.current = handleQuickConfirmSet;
  const handleUpdateSubRepsRef = useRef(handleUpdateSubReps);
  handleUpdateSubRepsRef.current = handleUpdateSubReps;
  const handleMenuActionRef = useRef(handleMenuAction);
  handleMenuActionRef.current = handleMenuAction;
  const handleRemoveExerciseByIdRef = useRef(handleRemoveExerciseById);
  handleRemoveExerciseByIdRef.current = handleRemoveExerciseById;
  const handleMoveExerciseRef = useRef(handleMoveExercise);
  handleMoveExerciseRef.current = handleMoveExercise;
  const handleCycleExerciseRestRef = useRef(handleCycleExerciseRest);
  handleCycleExerciseRestRef.current = handleCycleExerciseRest;

  const handleCycleExerciseRestCard = useCallback((exerciseId: string) => {
    const ex = exercisesRef.current.find((e) => e.id === exerciseId);
    if (ex) handleCycleExerciseRestRef.current(ex);
  }, []);

  const handleOpenAddSetCard = useCallback((exerciseId: string) => {
    setAddSetExerciseId(exerciseId);
    setSetTypeSheetVisible(true);
  }, []);

  const handleSwapExerciseCard = useCallback(
    (exerciseId: string) => {
      const currentExercises = exercisesRef.current;
      const target = currentExercises.find((e) => e.id === exerciseId);
      navigation.navigate('AddExercises', {
        sessionId,
        replaceTargetWorkoutExerciseId: exerciseId,
        existingExerciseIds: currentExercises
          .map((e) => e.exerciseId)
          .filter((id) => id !== target?.exerciseId),
        fromScreen: 'ActiveSession',
      });
    },
    [navigation, sessionId]
  );

  const handleRemoveExerciseCard = useCallback((exerciseId: string) => {
    handleRemoveExerciseByIdRef.current(exerciseId);
  }, []);

  const handleMoveExerciseUpCard = useCallback((exerciseId: string) => {
    handleMoveExerciseRef.current(exerciseId, 'up');
  }, []);

  const handleMoveExerciseDownCard = useCallback((exerciseId: string) => {
    handleMoveExerciseRef.current(exerciseId, 'down');
  }, []);

  const openCalculatorForExercise = useCallback(
    (ex: ActiveExerciseItem, targetSet?: SetItem | null, tab: CalculatorTab = 'plates') => {
      const currentSet =
        targetSet || ex.sets.find((s) => s.completedAt === null) || ex.sets[0] || null;
      const firstWorkSet = ex.sets.find((s) => !s.isWarmup) || null;
      const lastLoadKg =
        ex.previousSets && ex.previousSets.length > 0 && ex.previousSets[0].weight > 0
          ? ex.previousSets[0].weight
          : null;

      let best1Rm = 0;
      for (const prev of ex.previousSets ?? []) {
        if (prev.weight > 0 && prev.reps >= 1 && prev.reps <= oneRmMaxReps) {
          const e1rm = calcEstimated1RM(prev.weight, prev.reps, oneRmFormula, 'normal', oneRmMaxReps);
          if (e1rm > best1Rm) best1Rm = e1rm;
        }
      }
      for (const s of ex.sets) {
        if (s.completedAt !== null && isSetEligibleForE1RM(s, oneRmMaxReps)) {
          const e1rm = calcEstimated1RM(s.weight, s.reps, oneRmFormula, s.type, oneRmMaxReps);
          if (e1rm > best1Rm) best1Rm = e1rm;
        }
      }

      const activeSetLabel = currentSet
        ? currentSet.isWarmup
          ? 'A'
          : String(currentSet.index)
        : null;

      setPlateExerciseName(ex.name || 'Exercício');
      setPlateInitialWeight(currentSet && currentSet.weight > 0 ? currentSet.weight : 60);
      setPlateInitialTab(tab);
      setPlateContext({
        exerciseId: ex.id,
        setId: currentSet?.id ?? null,
        activeSetWeightKg: currentSet && currentSet.weight > 0 ? currentSet.weight : null,
        firstWorkSetWeightKg:
          firstWorkSet && firstWorkSet.weight > 0 ? firstWorkSet.weight : null,
        estimated1RmKg: best1Rm > 0 ? best1Rm : null,
        lastLoadKg,
        activeSetLabel,
        incrementKg: ex.defaultIncrement ?? defaultIncrement ?? 2.5,
      });
      setPlateSheetVisible(true);
    },
    [defaultIncrement, oneRmFormula, oneRmMaxReps]
  );

  const handleOpenPlateCalculatorCard = useCallback(
    (exId: string) => {
      const ex = exercisesRef.current.find((e) => e.id === exId);
      if (ex) {
        openCalculatorForExercise(ex, null, 'plates');
        return;
      }
      setPlateExerciseName('Exercício com barra');
      setPlateInitialWeight(60);
      setPlateInitialTab('plates');
      setPlateContext(null);
      setPlateSheetVisible(true);
    },
    [openCalculatorForExercise]
  );

  const handleToggleCompleteCard = useCallback((exId: string, setVm: SetVM) => {
    const ex = exercisesRef.current.find((e) => e.id === exId);
    const found = ex?.sets.find((s) => s.id === setVm.id);
    if (ex && found) handleToggleSetCheckRef.current(ex, found);
  }, []);

  const handleToggleAllCompleteCard = useCallback((exId: string) => {
    handleToggleAllCompleteRef.current(exId);
  }, []);

  const handleQuickConfirmSetCard = useCallback(
    (exId: string, setId: string, weightText: string, repsText: string) => {
      handleQuickConfirmSetRef.current(exId, setId, weightText, repsText);
    },
    []
  );

  const handleUpdateSubRepsCard = useCallback(
    (_exId: string, setId: string, newSub: number[], isComplete: boolean) => {
      handleUpdateSubRepsRef.current(setId, newSub, isComplete);
    },
    []
  );

  const handleOpenTechniqueDockCard = useCallback(
    (exId: string, setId: string) => {
      setExpandedMap((prev) =>
        prev[exId] === false ? { ...prev, [exId]: true } : prev
      );
      setActiveTechniqueSetId(setId);
      setTechniqueDockMode('sheet');
    },
    [setActiveTechniqueSetId, setTechniqueDockMode]
  );

  const handleHeaderPressCard = useCallback((exerciseId: string) => {
    const ex = exercisesRef.current.find((e) => e.id === exerciseId);
    if (!ex) return;
    setSelectedExerciseForAction(ex);
    setActionSheetVisible(true);
  }, []);

  const handleOpenExerciseNoteCard = useCallback((exerciseId: string) => {
    const ex = exercisesRef.current.find((e) => e.id === exerciseId);
    if (!ex) return;
    setSelectedExerciseForNote(ex);
    setNoteModalValue(ex.note || '');
    setNoteModalVisible(true);
  }, []);

  const handleMenuActionCard = useCallback(
    (exId: string, action: SetMenuAction, setId: string) => {
      handleMenuActionRef.current(exId, action, setId);
    },
    []
  );

  const listContentContainerStyle = useMemo(
    () => ({
      paddingHorizontal: isNarrow ? 10 : 16,
      paddingTop: 12,
      paddingBottom: dynamicBottomPadding,
    }),
    [isNarrow, dynamicBottomPadding]
  );

  const editSheetCompletedSetsCount = useMemo(() => {
    if (!editSheetVisible || !selectedExerciseForAction) return 0;
    return selectedExerciseForAction.sets.filter((s) => s.completedAt !== null).length;
  }, [editSheetVisible, selectedExerciseForAction]);

  const setTypeSheetTargetExercise = useMemo(() => {
    if (!setTypeSheetVisible || !addSetExerciseId) return null;
    return exercises.find((e) => e.id === addSetExerciseId) ?? null;
  }, [setTypeSheetVisible, addSetExerciseId, exercises]);

  const setTypeSheetSets = useMemo<SetItem[]>(() => {
    if (!setTypeSheetVisible || !setTypeSheetTargetExercise) return [];
    return setTypeSheetTargetExercise.sets;
  }, [setTypeSheetVisible, setTypeSheetTargetExercise]);

  const setTypeSheetSuggestedDropKg = useMemo(() => {
    if (!setTypeSheetVisible || !setTypeSheetTargetExercise) return null;
    return suggestDropWeightKg(
      setTypeSheetTargetExercise.sets,
      setTypeSheetTargetExercise.defaultIncrement ?? 2.5
    );
  }, [setTypeSheetVisible, setTypeSheetTargetExercise]);

  const displaySessionName = sessionName.trim() || 'Treino sem nome';
  const getRefExerciseName = useCallback(
    (refExId: string) => refExerciseNamesMap[refExId],
    [refExerciseNamesMap]
  );

  // Progressão fina coral (animada via scaleX na UI thread)
  const progressRatio = exercises.length > 0 ? completedExercisesCount / exercises.length : 0;
  const progressSV = useSharedValue(progressRatio);

  useEffect(() => {
    cancelAnimation(progressSV);
    if (pendingInitialProgressSnapRef.current) {
      pendingInitialProgressSnapRef.current = false;
      progressSV.set(progressRatio);
      return;
    }
    progressSV.set(
      withTiming(progressRatio, {
        duration: 220,
        easing: EASE_OUT,
        reduceMotion: ReduceMotion.System,
      })
    );
  }, [progressRatio, progressSV]);

  const progressBarAnimatedStyle = useAnimatedStyle(() => {
    const p = Math.min(1, Math.max(0, progressSV.get()));
    return {
      opacity: 1,
      transform: [{ scaleX: p }],
    };
  });

  const listHeaderElement = useMemo(
    () => (
      <>
        {/* 2. TÍTULO E NOTAS (ESTILO STITCH) */}
        <View
          style={styles.workoutMetaSection}
          accessibilityLabel={`${displaySessionName}, volume atual ${formatWeightDisplay(sessionVolumeKg, unit)} ${unit}`}
        >
          <Text style={styles.workoutMetaTitle} numberOfLines={2}>
            {displaySessionName}
          </Text>

          {exercises.length > 0 ? (
            <>
              <Text style={styles.workoutMetaSubtitle}>
                {groupName
                  ? `${groupName} · ${completedExercisesCount} de ${exercises.length} ${exercises.length === 1 ? 'exercício' : 'exercícios'}`
                  : `${completedExercisesCount} de ${exercises.length} ${exercises.length === 1 ? 'exercício' : 'exercícios'}`}
              </Text>

              {/* Barra de progresso fina coral */}
              <View style={styles.progressBarTrack}>
                <Animated.View style={[styles.progressBarFill, progressBarAnimatedStyle]} />
              </View>
            </>
          ) : groupName ? (
            <Text style={styles.workoutMetaSubtitle}>{groupName}</Text>
          ) : null}
        </View>

        <View style={styles.stitchDivider} />
      </>
    ),
    [
      displaySessionName,
      sessionVolumeKg,
      unit,
      groupName,
      completedExercisesCount,
      exercises.length,
      progressBarAnimatedStyle,
      styles,
    ]
  );

  const listEmptyElement = useMemo(
    () => (
      <Card variant="surface" style={styles.emptySessionCard}>
        <Dumbbell size={36} color={colors.primaryText} strokeWidth={1.75} style={{ marginBottom: 8 }} />
        <Text variant="headline" style={styles.emptySessionTitle}>
          Nenhum exercício adicionado
        </Text>
        <Text variant="bodySmall" color="secondary" style={styles.emptySessionSubtitle}>
          Monte sua sessão livre adicionando os exercícios que deseja registrar hoje.
        </Text>
        <Button
          title="Adicionar exercício"
          variant="primary"
          icon={<Plus size={20} color={colors.onPrimary} strokeWidth={2.4} />}
          onPress={() =>
            navigation.navigate('AddExercises', {
              sessionId,
              existingExerciseIds: [],
              fromScreen: 'ActiveSession',
            })
          }
          style={{ marginTop: 12, height: 48, borderRadius: radii.pill, backgroundColor: colors.primary }}
        />
      </Card>
    ),
    [styles, colors.primaryText, colors.onPrimary, colors.primary, navigation, sessionId]
  );

  const hasExercises = exercises.length > 0;
  const exercisesLength = exercises.length;

  const listFooterElement = useMemo(
    () =>
      hasExercises ? (
        <View style={styles.footerActions}>
          <Pressable
            onPress={() =>
              navigation.navigate('AddExercises', {
                sessionId,
                existingExerciseIds: exercisesRef.current.map((e) => e.exerciseId),
                fromScreen: 'ActiveSession',
              })
            }
            pressRetentionOffset={16}
            accessibilityRole="button"
            accessibilityLabel="Adicionar exercício a este treino"
          >
            {({ pressed }) => (
              <View
                style={[
                  styles.addExerciseFooterButton,
                  pressed && { opacity: 0.78 },
                ]}
              >
                <Plus size={18} color={colors.primaryText} strokeWidth={2.4} />
                <Text variant="bodyMedium" style={styles.addExerciseFooterText}>
                  Adicionar exercício
                </Text>
              </View>
            )}
          </Pressable>

          <Pressable
            onPress={() => {
              triggerHaptic('light');
              navigation.navigate('CardioTracker', {
                workoutSessionId: sessionId,
              });
            }}
            pressRetentionOffset={16}
            accessibilityRole="button"
            accessibilityLabel="Registrar cardio neste treino"
          >
            {({ pressed }) => (
              <View
                style={[
                  styles.cardioFooterButton,
                  pressed && { opacity: 0.78 },
                ]}
              >
                <Footprints size={17} color={colors.onSurfaceVariant} strokeWidth={2} />
                <Text variant="bodyMedium" style={styles.cardioFooterText}>
                  Registrar cardio
                </Text>
              </View>
            )}
          </Pressable>
        </View>
      ) : null,
    [
      hasExercises,
      navigation,
      sessionId,
      styles.footerActions,
      styles.addExerciseFooterButton,
      styles.addExerciseFooterText,
      styles.cardioFooterButton,
      styles.cardioFooterText,
      colors.primaryText,
      colors.onSurfaceVariant,
    ]
  );

  const renderExerciseItem = useCallback(
    ({ item: exercise, index: exIndex }: { item: ActiveExerciseItem; index: number }) => {
      const currentExercises = exercisesRef.current;
      const nextEx = exIndex < currentExercises.length - 1 ? currentExercises[exIndex + 1] : null;
      const prevEx = exIndex > 0 ? currentExercises[exIndex - 1] : null;
      const isPaired = Boolean(exercise.supersetId);
      const isFirstOfPair = isPaired && nextEx?.supersetId === exercise.supersetId;
      const isSecondOfPair = isPaired && prevEx?.supersetId === exercise.supersetId;
      const pairPosition = isFirstOfPair ? 'first' : isSecondOfPair ? 'second' : 'none';
      const pairType = exercise.supersetType || null;
      const cardExercise = getCardExercise(exercise);

      return (
        <View
          onLayout={(e) => {
            const { y, height } = e.nativeEvent.layout;
            const prev = exerciseLayoutsRef.current[exercise.id];
            if (!prev || Math.abs(prev.y - y) > 1 || Math.abs(prev.height - height) > 1) {
              exerciseLayoutsRef.current[exercise.id] = { y, height };
            }
          }}
          style={styles.exerciseBlockContainer}
        >
          <ExerciseCard
            index={exIndex}
            exercise={cardExercise}
            mode="active"
            logMode={workoutLogMode}
            unit={unit}
            isExpanded={expandedMap[exercise.id] !== false}
            onToggleExpand={handleToggleExerciseExpand}
            canMoveUp={exIndex > 0}
            canMoveDown={exIndex < exercisesLength - 1}
            onCycleRest={handleCycleExerciseRestCard}
            onUpdateNote={handleUpdateExerciseNote}
            onEditNote={handleOpenExerciseNoteCard}
            onOpenAddSet={handleOpenAddSetCard}
            onSwapExercise={handleSwapExerciseCard}
            onRemoveExercise={handleRemoveExerciseCard}
            onMoveUp={handleMoveExerciseUpCard}
            onMoveDown={handleMoveExerciseDownCard}
            onOpenPlateCalculator={handleOpenPlateCalculatorCard}
            onToggleComplete={handleToggleCompleteCard}
            onToggleAllComplete={handleToggleAllCompleteCard}
            onActiveChange={handleActiveChange}
            onQuickConfirmSet={handleQuickConfirmSetCard}
            onUpdateSubReps={handleUpdateSubRepsCard}
            activeDockSetId={activeTechniqueSetId}
            onOpenTechniqueDock={handleOpenTechniqueDockCard}
            onFocusSetInput={handleFocusSetInput}
            refExerciseName={getRefExerciseName}
            onHeaderPress={handleHeaderPressCard}
            onMenuAction={handleMenuActionCard}
            isPaired={isPaired}
            pairPosition={pairPosition}
            pairType={pairType}
            progressionSuggestion={getProgressionSuggestion(exercise)}
            weightErrorSetId={weightErrorSetId}
          />
        </View>
      );
    },
    [
      getCardExercise,
      styles.exerciseBlockContainer,
      workoutLogMode,
      unit,
      expandedMap,
      handleToggleExerciseExpand,
      exercisesLength,
      handleCycleExerciseRestCard,
      handleUpdateExerciseNote,
      handleOpenExerciseNoteCard,
      handleOpenAddSetCard,
      handleSwapExerciseCard,
      handleRemoveExerciseCard,
      handleMoveExerciseUpCard,
      handleMoveExerciseDownCard,
      handleOpenPlateCalculatorCard,
      handleToggleCompleteCard,
      handleToggleAllCompleteCard,
      handleActiveChange,
      handleQuickConfirmSetCard,
      handleUpdateSubRepsCard,
      activeTechniqueSetId,
      handleOpenTechniqueDockCard,
      getProgressionSuggestion,
      weightErrorSetId,
      handleFocusSetInput,
      getRefExerciseName,
      handleHeaderPressCard,
      handleMenuActionCard,
    ]
  );

  return (
    <View style={styles.screenRoot}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      {/* 1. BARRA SUPERIOR (ESTILO STITCH) */}
      <View style={[styles.topBar, isNarrow && styles.topBarNarrow]}>
        {/* Esquerda: Botão de Descanso manual com touch target >= 48dp */}
        <Pressable
          onPress={() => {
            triggerHaptic('light');
            startRestTimer(defaultRestS || 90);
          }}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          pressRetentionOffset={16}
          accessibilityRole="button"
          accessibilityLabel="Iniciar descanso manual"
        >
          {({ pressed }) => (
            <View
              style={[
                styles.topToolButton,
                isNarrow && styles.topToolButtonNarrow,
                pressed && { opacity: 0.78 },
              ]}
            >
              <Timer size={18} color={colors.onSurfaceVariant} strokeWidth={2} />
              <Text numberOfLines={1} style={styles.topToolLabel}>Descanso</Text>
            </View>
          )}
        </Pressable>

        {/* Direita: Pílula de Tempo + Botão Finalizar Coral com separação segura */}
        <View style={[styles.topBarRightControls, isNarrow && styles.topBarRightControlsNarrow]}>
          <SessionTimerPill
            startedAt={startedAt}
            totalPausedS={totalPausedS}
            isPaused={isPaused}
            pausedAt={pausedAt}
            isNarrow={isNarrow}
            reducedMotion={reducedMotion}
            onTogglePause={handleTogglePause}
          />

          <Pressable
            onPress={() => setFinishModalVisible(true)}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            pressRetentionOffset={16}
            accessibilityRole="button"
            accessibilityLabel="Finalizar treino"
          >
            {({ pressed }) => (
              <View
                style={[
                  styles.finishCoralButton,
                  isNarrow && styles.finishCoralButtonNarrow,
                  pressed && { opacity: 0.82 },
                ]}
              >
                <Text numberOfLines={1} style={styles.finishCoralText}>Finalizar</Text>
              </View>
            )}
          </Pressable>
        </View>
      </View>

      <FlashList
        ref={flashListRef}
        data={exercises}
        keyExtractor={exerciseKeyExtractor}
        getItemType={getExerciseItemType}
        overrideItemLayout={overrideExerciseItemLayout}
        drawDistance={flashDrawDistance}
        overrideProps={EXERCISE_LIST_OVERRIDE_PROPS}
        keyboardShouldPersistTaps="handled"
        extraData={flashExtraData}
        onLayout={(e) => {
          const h = Math.round(e.nativeEvent.layout.height);
          if (h > 0) setScrollViewportHeight(h);
        }}
        onScroll={(e) => {
          currentScrollYRef.current = e.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
        importantForAccessibility={isTechniqueSheetOpen ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={isTechniqueSheetOpen}
        contentContainerStyle={listContentContainerStyle}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={listHeaderElement}
        ListEmptyComponent={listEmptyElement}
        renderItem={renderExerciseItem}
        ListFooterComponent={listFooterElement}
      />
      </SafeAreaView>

      {/* 4. DOCK HÍBRIDO DA TÉCNICA OU RODAPÉ FIXO DE DESCANSO */}
      <RestFooter
        visible={restActive && !activeTechniqueEntry}
        restEndsAt={restEndsAt}
        totalS={restTotalSeconds}
        onAdjust={handleAdjustRest}
        onSkip={handleSkipRest}
        onRestFinished={handleRestFinished}
        bottomOffset={Math.max(insets.bottom, 12) + (__DEV__ ? 44 : 8)}
        label={restLabel}
        onHeightChange={setMeasuredRestHeight}
      />

      {activeTechniqueEntry ? (
        <TechniqueDock
          set={{
            id: activeTechniqueEntry.set.id,
            type: activeTechniqueEntry.set.type,
            weight: activeTechniqueEntry.set.weight,
            reps: activeTechniqueEntry.set.reps,
            technique_config: activeTechniqueEntry.set.technique_config,
            techniqueConfig: activeTechniqueEntry.set.technique_config,
            sub_reps: activeTechniqueEntry.set.sub_reps,
            subReps: activeTechniqueEntry.set.sub_reps,
          }}
          exerciseName={activeTechniqueEntry.exercise.name}
          unit={unit}
          mode={techniqueDockMode}
          onChangeMode={setTechniqueDockMode}
          onMiniHeightChange={setMiniDockHeight}
          onSheetHeightChange={setMeasuredSheetHeight}
          maxHeightOverride={sheetMaxHeightOverride}
          onResetSet={() => onResetTechniqueSet(activeTechniqueEntry.set.id, true)}
          onClose={() => {
            setActiveTechniqueSetId(null);
            setTechniqueDockMode('sheet');
          }}
          onUpdateSubReps={(newSubReps) => {
            handleUpdateSubReps(activeTechniqueEntry.set.id, newSubReps, false);
          }}
          onFinishSet={(finalSubReps, stoppedByMin) => {
            handleFinishDockSet(
              activeTechniqueEntry.exercise.id,
              activeTechniqueEntry.set.id,
              finalSubReps,
              stoppedByMin
            );
          }}
        />
      ) : null}

      {/* 5. SHEETS E MODAIS */}
      <PlateCalculatorSheet
        visible={plateSheetVisible}
        onClose={() => setPlateSheetVisible(false)}
        exerciseName={plateExerciseName}
        initialWeight={plateInitialWeight}
        initialTab={plateInitialTab}
        unit={unit}
        activeSetWeightKg={plateContext?.activeSetWeightKg}
        firstWorkSetWeightKg={plateContext?.firstWorkSetWeightKg}
        estimated1RmKg={plateContext?.estimated1RmKg}
        lastLoadKg={plateContext?.lastLoadKg}
        activeSetLabel={plateContext?.activeSetLabel}
        incrementKg={plateContext?.incrementKg}
        onApplyWeight={
          plateContext?.setId
            ? (weightKg) => {
                if (plateContext.setId) {
                  handleUpdateWeight(plateContext.exerciseId, plateContext.setId, weightKg);
                }
              }
            : undefined
        }
      />

      <ActiveExerciseActionSheet
        visible={actionSheetVisible}
        onClose={() => setActionSheetVisible(false)}
        exerciseName={selectedExerciseForAction?.name}
        hasNote={Boolean(selectedExerciseForAction?.note?.trim())}
        onEditNote={() => {
          if (selectedExerciseForAction) {
            handleOpenExerciseNoteCard(selectedExerciseForAction.id);
          }
        }}
        onEditThisSession={() => setEditSheetVisible(true)}
        onSkipExercise={handleSkipExercise}
        onReplaceExercise={handleReplaceExercise}
        onRemoveExercise={handleRemoveExercise}
        onOpenPlateCalculator={() => {
          if (selectedExerciseForAction) {
            openCalculatorForExercise(selectedExerciseForAction, null, 'plates');
          }
        }}
      />

      <EditSessionExerciseSheet
        visible={editSheetVisible}
        onClose={() => setEditSheetVisible(false)}
        exerciseName={selectedExerciseForAction?.name}
        initialTargetSets={selectedExerciseForAction?.targetSets}
        initialRepMin={selectedExerciseForAction?.repMin}
        initialRepMax={selectedExerciseForAction?.repMax}
        initialRestS={selectedExerciseForAction?.restS}
        initialIncrement={selectedExerciseForAction?.defaultIncrement}
        completedSetsCount={editSheetCompletedSetsCount}
        onSave={handleSaveEditedExercise}
        onRemove={() => {
          handleRemoveExercise();
          setToastMessage('Exercício removido deste treino');
          setToastVisible(true);
        }}
      />

      {/* 6. MODAL SELETOR DE TIPO DE SÉRIE (+ Adicionar Série com isolamento) */}
      <SetTypeSheet
        visible={setTypeSheetVisible}
        mode="active"
        unit={unit}
        sets={setTypeSheetSets}
        suggestedDropKg={setTypeSheetSuggestedDropKg}
        onClose={() => {
          setSetTypeSheetVisible(false);
          setAddSetExerciseId(null);
        }}
        onSelect={(optKey) => handleAddSetFromOption(optKey)}
      />

      {/* MODAL DE CONFIRMAÇÃO DE CONCLUSÃO */}
      <ConfirmModal
        visible={finishModalVisible}
        title="Finalizar este treino?"
        description={
          exercises.length === 0
            ? 'Nenhum exercício foi adicionado a esta sessão. Deseja concluir mesmo assim?'
            : totalPendingSets > 0
              ? completedSetsCount > 0
                ? `Você concluiu ${completedSetsCount} ${completedSetsCount === 1 ? 'série' : 'séries'} (${formatWeightDisplay(sessionVolumeKg, unit)} ${unit}). Ainda ${totalPendingSets === 1 ? 'resta 1 série não marcada' : `restam ${totalPendingSets} séries não marcadas`} — deseja salvar este treino agora?`
                : `Nenhuma série foi concluída ainda (${totalPendingSets} ${totalPendingSets === 1 ? 'série pendente' : 'séries pendentes'}). Deseja salvar este treino mesmo assim?`
              : 'Todas as séries planejadas foram concluídas!'
        }
        confirmLabel="Concluir treino"
        cancelLabel="Continuar treinando"
        discardLabel="Descartar treino"
        isDanger={false}
        onConfirm={handleConfirmFinish}
        onCancel={() => setFinishModalVisible(false)}
        onDiscard={() => {
          setFinishModalVisible(false);
          setDiscardModalVisible(true);
        }}
      />

      {/* MODAL DE CONFIRMAÇÃO DE RESET DA SÉRIE DE TÉCNICA */}
      <ConfirmModal
        visible={resetTechniqueConfirmSetId !== null}
        title="Resetar série?"
        description="Os blocos registrados serão apagados e a série voltará para o estado inicial."
        confirmLabel="Resetar"
        cancelLabel="Cancelar"
        isDanger={true}
        onConfirm={handleConfirmResetTechniqueSet}
        onCancel={() => setResetTechniqueConfirmSetId(null)}
      />

      {/* MODAL DE CONFIRMAÇÃO DE DESCARTE */}
      <ConfirmModal
        visible={discardModalVisible}
        title="Descartar treino em andamento?"
        description={
          completedSetsCount > 0
            ? `Você vai perder ${completedSetsCount} ${completedSetsCount === 1 ? 'série concluída' : 'séries concluídas'}, ${formatWeightDisplay(sessionVolumeKg, unit)} ${unit} de volume${sessionPrCount > 0 ? `, ${sessionPrCount} ${sessionPrCount === 1 ? 'recorde pessoal' : 'recordes pessoais'}` : ''}.`
            : 'O progresso desta sessão não será salvo no histórico.'
        }
        confirmLabel="Descartar"
        cancelLabel="Continuar treinando"
        isDanger={true}
        onConfirm={handleConfirmDiscard}
        onCancel={() => setDiscardModalVisible(false)}
      />

      {/* BOTTOM SHEET ERGONÔMICO PARA ENTRADA NUMÉRICA RÁPIDA (STITCH) */}
      <QuickNumberPadSheet
        visible={numberModalVisible}
        onClose={() => setNumberModalVisible(false)}
        title={numberModalTitle}
        initialValue={numberModalValue}
        type={numberModalType}
        unit={unit}
        onConfirm={(val) => {
          numberModalCallback(val);
        }}
      />

      {/* MODAL DE OPÇÕES DA SÉRIE (TOQUE LONGO NO NÚMERO) */}
      <SetMenuSheet
        visible={setMenuVisible}
        selectedSet={selectedSetForMenu?.set ?? null}
        bottomInset={insets.bottom}
        reducedMotion={reducedMotion}
        onClose={() => setSetMenuVisible(false)}
        onOpenPercentageCalculator={() => {
          if (selectedSetForMenu) {
            setSetMenuVisible(false);
            openCalculatorForExercise(
              selectedSetForMenu.exercise,
              selectedSetForMenu.set,
              'percentage'
            );
          }
        }}
        onToggleWarmup={handleToggleWarmup}
        onDeleteSet={handleDeleteSet}
      />

      {/* MODAL PARA ADICIONAR / EDITAR NOTAS DO EXERCÍCIO */}
      <NoteEditorModal
        visible={noteModalVisible}
        title="Nota do exercício"
        value={noteModalValue}
        onChangeText={setNoteModalValue}
        placeholder="Ex: Banco a 30°, pegada pronada..."
        closeAccessibilityLabel="Fechar notas"
        onClose={() => setNoteModalVisible(false)}
        onSave={handleSaveNote}
        onClear={
          selectedExerciseForNote?.note?.trim()
            ? handleClearExerciseNote
            : undefined
        }
      />

      {/* TOAST DE RECORDE */}
      <Toast
        visible={toastVisible}
        message={toastMessage}
        onDismiss={() => setToastVisible(false)}
      />

      {__DEV__ && (
        <BreakUIToggle
          value={devFixtureMode}
          onChange={handleChangeDevFixture}
          includeLive={!isSandboxRoute}
          bottomOffset={Math.max(insets.bottom, 6) + 4}
        />
      )}
    </View>
  );
};

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

interface NoteEditorModalProps {
  visible: boolean;
  title: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  closeAccessibilityLabel: string;
  onClose: () => void;
  onSave: () => void;
  onClear?: () => void;
}

const NoteEditorModal: React.FC<NoteEditorModalProps> = ({
  visible,
  title,
  value,
  onChangeText,
  placeholder,
  closeAccessibilityLabel,
  onClose,
  onSave,
  onClear,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [mounted, setMounted] = useState(visible);
  const wasVisibleRef = useRef(false);

  const backdropOpacity = useSharedValue(visible ? 1 : 0);
  const cardOpacity = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    if (visible) {
      if (!mounted) {
        setMounted(true);
        return;
      }
      if (wasVisibleRef.current) return;
      wasVisibleRef.current = true;

      cancelAnimation(backdropOpacity);
      cancelAnimation(cardOpacity);

      backdropOpacity.set(0);
      cardOpacity.set(0);
      backdropOpacity.set(
        withTiming(1, { duration: 200, easing: EASE_OUT })
      );
      cardOpacity.set(
        withTiming(1, { duration: 200, easing: EASE_OUT })
      );
    } else {
      wasVisibleRef.current = false;
      if (mounted) {
        cancelAnimation(backdropOpacity);
        cancelAnimation(cardOpacity);

        backdropOpacity.set(
          withTiming(0, { duration: 150, easing: EASE_OUT })
        );
        cardOpacity.set(
          withTiming(
            0,
            { duration: 150, easing: EASE_OUT },
            (finished) => {
              if (finished) {
                scheduleOnRN(setMounted, false);
              }
            }
          )
        );
      }
    }
  }, [visible, mounted, backdropOpacity, cardOpacity]);

  const backdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const cardAnimatedStyle = useAnimatedStyle(() => ({
    opacity: cardOpacity.get(),
  }));

  if (!mounted) return null;

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.noteModalKeyboardWrap}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Animated.View style={[styles.modalBackdropOverlay, backdropAnimatedStyle]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={closeAccessibilityLabel}
          />
        </Animated.View>
        <Animated.View style={[styles.noteModalContent, cardAnimatedStyle]}>
          <Text variant="headline" style={styles.noteModalTitle}>
            {title}
          </Text>
          <TextInput
            style={styles.noteModalInput}
            value={value}
            onChangeText={onChangeText}
            placeholder={placeholder}
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={500}
            autoFocus
          />
          <View style={styles.noteModalActions}>
            {onClear && (
              <Button
                title="Apagar"
                variant="secondary"
                onPress={onClear}
                style={{ flex: 1, height: 44, borderRadius: radii.pill, paddingHorizontal: 10 }}
              />
            )}
            <Button
              title="Cancelar"
              variant="secondary"
              onPress={onClose}
              style={{ flex: 1, height: 44, borderRadius: radii.pill, paddingHorizontal: 10 }}
            />
            <Button
              title="Salvar"
              variant="primary"
              onPress={onSave}
              style={{ flex: 1, height: 44, borderRadius: radii.pill, paddingHorizontal: 10 }}
            />
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

interface SetMenuSheetProps {
  visible: boolean;
  selectedSet: SetItem | null;
  bottomInset: number;
  reducedMotion: boolean;
  onClose: () => void;
  onOpenPercentageCalculator: () => void;
  onToggleWarmup: () => void;
  onDeleteSet: () => void;
}

const SetMenuSheet: React.FC<SetMenuSheetProps> = ({
  visible,
  selectedSet,
  bottomInset,
  reducedMotion,
  onClose,
  onOpenPercentageCalculator,
  onToggleWarmup,
  onDeleteSet,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [mounted, setMounted] = useState(visible);
  const wasVisibleRef = useRef(false);
  const lastSetSnapshotRef = useRef<{ index: number; isWarmup: boolean }>({
    index: 1,
    isWarmup: false,
  });

  if (selectedSet) {
    lastSetSnapshotRef.current = {
      index: selectedSet.index,
      isWarmup: selectedSet.isWarmup,
    };
  }

  const sheetHeightSV = useSharedValue(280);
  const backdropOpacity = useSharedValue(visible ? 1 : 0);
  const sheetOpacity = useSharedValue(visible ? 1 : 0);
  const sheetTranslateY = useSharedValue(visible || reducedMotion ? 0 : 280);

  useEffect(() => {
    if (visible) {
      if (!mounted) {
        setMounted(true);
        return;
      }
      if (wasVisibleRef.current) return;
      wasVisibleRef.current = true;

      cancelAnimation(backdropOpacity);
      cancelAnimation(sheetOpacity);
      cancelAnimation(sheetTranslateY);

      backdropOpacity.set(0);
      backdropOpacity.set(
        withTiming(1, { duration: 240, easing: EASE_OUT })
      );

      if (reducedMotion) {
        sheetTranslateY.set(0);
        sheetOpacity.set(0);
        sheetOpacity.set(
          withTiming(1, { duration: 240, easing: EASE_OUT })
        );
      } else {
        const offscreenY = Math.max(sheetHeightSV.get(), 280);
        sheetOpacity.set(1);
        sheetTranslateY.set(offscreenY);
        sheetTranslateY.set(
          withTiming(0, { duration: 240, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
        );
      }
    } else {
      wasVisibleRef.current = false;
      if (mounted) {
        cancelAnimation(backdropOpacity);
        cancelAnimation(sheetOpacity);
        cancelAnimation(sheetTranslateY);

        backdropOpacity.set(
          withTiming(0, { duration: 180, easing: EASE_OUT })
        );

        if (reducedMotion) {
          sheetTranslateY.set(0);
          sheetOpacity.set(
            withTiming(
              0,
              { duration: 180, easing: EASE_OUT },
              (finished) => {
                if (finished) {
                  scheduleOnRN(setMounted, false);
                }
              }
            )
          );
        } else {
          const offscreenY = Math.max(sheetHeightSV.get(), 280);
          sheetTranslateY.set(
            withTiming(
              offscreenY,
              { duration: 180, easing: EASE_OUT, reduceMotion: ReduceMotion.System },
              (finished) => {
                if (finished) {
                  scheduleOnRN(setMounted, false);
                }
              }
            )
          );
        }
      }
    }
  }, [visible, mounted, reducedMotion, backdropOpacity, sheetOpacity, sheetTranslateY, sheetHeightSV]);

  const backdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    opacity: sheetOpacity.get(),
    transform: [{ translateY: sheetTranslateY.get() }],
  }));

  if (!mounted) return null;

  const displaySnapshot = lastSetSnapshotRef.current;

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.menuOverlay}>
        <Animated.View style={[styles.modalBackdropOverlay, backdropAnimatedStyle]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Fechar opções"
          />
        </Animated.View>
        <Animated.View
          onLayout={(e) => {
            const h = Math.ceil(e.nativeEvent.layout.height);
            if (h > 0) sheetHeightSV.set(h);
          }}
          style={[
            styles.menuSheet,
            { paddingBottom: Math.max(bottomInset, 20) + 16 },
            sheetAnimatedStyle,
          ]}
        >
          <Text variant="headline" style={styles.menuTitle}>
            {displaySnapshot.isWarmup
              ? 'Série de aquecimento'
              : `Série ${displaySnapshot.index}`}
          </Text>

          <Pressable
            onPress={onOpenPercentageCalculator}
            pressRetentionOffset={16}
            accessibilityRole="button"
            accessibilityLabel="Calcular porcentagem de carga"
          >
            {({ pressed }) => (
              <View
                style={[
                  styles.menuOption,
                  pressed && styles.rowPressedHighlightBg,
                ]}
              >
                <Percent size={20} color={colors.primaryText} strokeWidth={2} />
                <Text variant="bodyLarge" style={styles.menuOptionText}>
                  Calcular % de carga
                </Text>
              </View>
            )}
          </Pressable>

          <Pressable
            onPress={onToggleWarmup}
            pressRetentionOffset={16}
            accessibilityRole="button"
            accessibilityLabel="Alternar série de aquecimento"
          >
            {({ pressed }) => (
              <View
                style={[
                  styles.menuOption,
                  pressed && styles.rowPressedHighlightBg,
                ]}
              >
                <Flame size={20} color={colors.primaryText} strokeWidth={2} />
                <Text variant="bodyLarge" style={styles.menuOptionText}>
                  {displaySnapshot.isWarmup
                    ? 'Desmarcar aquecimento'
                    : 'Marcar como aquecimento'}
                </Text>
              </View>
            )}
          </Pressable>

          <Pressable
            onPress={onDeleteSet}
            pressRetentionOffset={16}
            accessibilityRole="button"
            accessibilityLabel="Remover série"
          >
            {({ pressed }) => (
              <View
                style={[
                  styles.menuOption,
                  pressed && styles.rowPressedHighlightBg,
                ]}
              >
                <Trash2 size={20} color={colors.error} strokeWidth={2} />
                <Text
                  variant="bodyLarge"
                  style={[styles.menuOptionText, { color: colors.error }]}
                >
                  Remover série
                </Text>
              </View>
            )}
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
};

const makeStyles = (colors: ThemeColors) => {
  const T = getSessionTokens(colors);
  return {
  rowPressedHighlightBg: {
    backgroundColor: withAlpha(colors.onSurface, 0.06),
  },
  screenRoot: {
    flex: 1,
    backgroundColor: T.bg,
  },
  safeArea: {
    flex: 1,
    backgroundColor: T.bg,
  },
  stitchTopBar: {
    height: 52,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: 16,
    backgroundColor: T.bg,
  },
  topBarLeftButtons: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 18,
  },
  topToolButton: {
    minHeight: 48,
    minWidth: 48,
    flexShrink: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 6,
    paddingHorizontal: 8,
  },
  topToolButtonNarrow: {
    paddingHorizontal: 4,
    gap: 4,
  },
  topToolLabel: {
    fontSize: 12,
    fontFamily: fontFamilies.outfitSemiBold,
    fontWeight: '600' as const,
    color: T.subtext,
    flexShrink: 1,
  },
  topBarRightControls: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 16,
    flexShrink: 1,
  },
  topBarRightControlsNarrow: {
    gap: 8,
  },
  finishCoralButton: {
    minHeight: 44,
    minWidth: 80,
    flexShrink: 0,
    backgroundColor: T.primary,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 22,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  finishCoralButtonNarrow: {
    paddingHorizontal: 12,
    minWidth: 72,
  },
  finishCoralText: {
    fontSize: 13,
    fontFamily: fontFamilies.outfitBold,
    fontWeight: '700' as const,
    color: T.onPrimary,
  },

  // 2. Título e Notas
  workoutMetaSection: {
    paddingHorizontal: 4,
    paddingTop: 8,
    gap: 4,
  },
  workoutMetaTitle: {
    fontSize: 24,
    fontFamily: fontFamilies.outfitBold,
    fontWeight: '700' as const,
    color: T.text,
    letterSpacing: -0.3,
  },
  workoutMetaSubtitle: {
    fontSize: 13,
    fontFamily: fontFamilies.outfitSemiBold,
    color: T.subtext,
    marginTop: 2,
  },
  progressBarTrack: {
    position: 'relative' as const,
    height: 3,
    backgroundColor: T.card2,
    borderRadius: 2,
    overflow: 'hidden' as const,
    marginTop: 6,
    marginBottom: 4,
    width: '100%' as const,
  },
  progressBarFill: {
    position: 'absolute' as const,
    left: 0,
    top: 0,
    bottom: 0,
    width: '100%' as const,
    backgroundColor: T.primary,
    borderRadius: 2,
    transformOrigin: 'left',
  },
  stitchDivider: {
    height: 1,
    backgroundColor: T.border,
    marginVertical: 12,
  },

  // 3. Blocos de Exercício
  exerciseBlockContainer: {
    width: '100%' as const,
  },
  expandedBlock: {
    gap: 10,
  },
  stitchExerciseHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  stitchExerciseTitleRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    flex: 1,
  },
  stitchExerciseIndex: {
    fontSize: 16,
    fontFamily: fontFamilies.outfitBold,
    fontWeight: '700' as const,
    color: T.text,
  },
  stitchExerciseNameBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    flex: 1,
  },
  stitchExerciseNameText: {
    fontSize: 16,
    fontFamily: fontFamilies.outfitBold,
    fontWeight: '700' as const,
    color: colors.primaryText,
  },
  exerciseTimerBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: T.card,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  stitchCollapsedBlock: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingVertical: 6,
    paddingHorizontal: 2,
    opacity: 0.95,
  },

  topBar: {
    minHeight: 56,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: 16,
    paddingVertical: 6,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: withAlpha(colors.onSurface, 0.06),
    backgroundColor: T.bg,
  },
  topBarNarrow: {
    paddingHorizontal: 10,
    gap: 6,
  },
  topBarLeft: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
  },
  timerChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    backgroundColor: T.card,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
  },
  timerText: {
    fontSize: 16,
    fontFamily: fontFamilies.outfitBold,
    color: T.text,
    fontWeight: '700' as const,
  },
  pauseButton: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  finishHeaderButton: {
    height: 38,
    paddingHorizontal: 18,
    borderRadius: radii.pill,
    backgroundColor: T.primary,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    shadowColor: colors.onPrimary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  finishHeaderText: {
    color: T.onPrimary,
    fontWeight: '700' as const,
    fontSize: 14,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 16,
  },
  emptySessionCard: {
    padding: 24,
    borderRadius: 20,
    alignItems: 'center' as const,
  },
  emptySessionTitle: {
    fontSize: 18,
    fontWeight: '700' as const,
    textAlign: 'center' as const,
    marginBottom: 4,
  },
  emptySessionSubtitle: {
    textAlign: 'center' as const,
    marginBottom: 8,
  },
  exercisesList: {
    gap: 12,
  },

  /* EXPANDED CARD */
  expandedCard: {
    borderRadius: 20,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.card,
  },
  expandedHeader: {
    flexDirection: 'row' as const,
    alignItems: 'flex-start' as const,
    justifyContent: 'space-between' as const,
  },
  expandedHeaderLeft: {
    flex: 1,
    gap: 3,
    paddingRight: 8,
  },
  expandedHeaderRight: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
  },
  exerciseNameRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    flexWrap: 'wrap' as const,
  },
  exerciseTitleCoral: {
    fontSize: 20,
    fontFamily: fontFamilies.outfitBold,
    fontWeight: '700' as const,
    color: colors.primaryText,
  },
  exerciseSubtitleText: {
    fontSize: 13,
    color: T.subtext,
  },
  notePressable: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    marginTop: 2,
  },
  noteContentText: {
    fontSize: 13,
    color: T.subtext,
  },
  notePlaceholderText: {
    color: T.muted,
    fontStyle: 'italic' as const,
  },
  restLinePressable: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    marginTop: 2,
  },
  restLineText: {
    fontSize: 13,
    color: T.subtext,
  },
  calcIconButton: {
    width: 32,
    height: 32,
    borderRadius: radii.pill,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: T.card2,
  },
  menuButton: {
    width: 44,
    height: 44,
    borderRadius: radii.pill,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },

  /* TABELA DE SÉRIES: Série 44, Anterior flex, kg 64, Reps 64, Check 48 */
  tableHeaderRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  colHeaderSerie: {
    width: 44,
    fontSize: 12,
    color: T.headerText,
    textAlign: 'left' as const,
  },
  colHeaderAnterior: {
    flex: 1,
    fontSize: 12,
    color: T.headerText,
    textAlign: 'left' as const,
  },
  colHeaderKg: {
    width: 64,
    fontSize: 12,
    color: T.headerText,
    textAlign: 'center' as const,
  },
  colHeaderReps: {
    width: 64,
    fontSize: 12,
    color: T.headerText,
    textAlign: 'center' as const,
  },
  colHeaderCheck: {
    width: 48,
    fontSize: 12,
    color: T.headerText,
    textAlign: 'center' as const,
  },

  setsTable: {
    gap: 2,
  },
  setRowWrapper: {
    marginVertical: 2,
  },
  setRow: {
    height: 52,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    borderRadius: 10,
    paddingHorizontal: 4,
    borderWidth: 1,
    borderColor: colors.transparent,
  },
  setRowDone: {
    backgroundColor: withAlpha(colors.success, 0.14),
  },
  setRowCurrent: {
    borderWidth: 1,
    borderColor: T.primary,
  },
  colSerie: {
    width: 44,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'flex-start' as const,
    height: 52,
  },
  serieIndexText: {
    fontSize: 16,
    fontFamily: fontFamilies.outfitBold,
    color: T.text,
  },
  warmupText: {
    color: T.subtext,
  },
  doneSerieText: {
    color: colors.successText,
  },
  prTrophyIcon: {
    marginLeft: 3,
  },
  colAnterior: {
    flex: 1,
    height: 52,
    justifyContent: 'center' as const,
    paddingRight: 4,
  },
  previousLogText: {
    fontSize: 13,
    color: T.muted,
  },
  colKg: {
    width: 64,
    height: 52,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  colReps: {
    width: 64,
    height: 52,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  pureNumberText: {
    fontSize: 20,
    fontFamily: fontFamilies.outfitBold,
    color: T.text,
    textAlign: 'center' as const,
  },
  currentNumberText: {
    color: colors.primaryText,
  },
  colCheck: {
    width: 48,
    height: 52,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  checkTouchArea: {
    width: 48,
    height: 48,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  checkCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  checkCircleDone: {
    backgroundColor: T.success,
  },
  checkCircleCurrent: {
    borderWidth: 2,
    borderColor: T.primary,
    backgroundColor: colors.transparent,
  },
  checkCirclePending: {
    borderWidth: 2,
    borderColor: T.border,
    backgroundColor: colors.transparent,
  },

  /* RPE STRIP */
  rpeStripContainer: {
    marginTop: 4,
    marginBottom: 4,
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: 10,
    padding: 8,
    gap: 6,
  },
  rpeStripLabel: {
    fontSize: 11,
    color: T.subtext,
    fontWeight: '600' as const,
  },
  rpeStripScroll: {
    flexDirection: 'row' as const,
    gap: 8,
    alignItems: 'center' as const,
  },
  rpeChipButton: {
    height: 36,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    backgroundColor: T.card2,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  rpeChipButtonSelected: {
    backgroundColor: T.primary,
  },
  rpeChipBtnText: {
    fontSize: 13,
    fontFamily: fontFamilies.outfitBold,
    color: T.text,
  },
  rpeChipBtnTextSelected: {
    color: T.onPrimary,
  },

  /* ADICIONAR SÉRIE BUTTON */
  addSetButton: {
    width: '100%' as const,
    height: 48,
    borderRadius: 16,
    backgroundColor: T.card2,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 8,
    marginTop: 8,
  },
  addSetText: {
    fontSize: 14,
    fontFamily: fontFamilies.outfitSemiBold,
    color: T.text,
  },

  /* COLLAPSED CARD */
  collapsedCard: {
    backgroundColor: T.card,
    borderRadius: 18,
    padding: 16,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    borderWidth: 1,
    borderColor: T.border,
  },
  collapsedCardComplete: {
    borderColor: withAlpha(colors.primary, 0.3),
  },
  collapsedLeft: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    flex: 1,
    paddingRight: 8,
  },
  collapsedIndexCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: T.card2,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  collapsedIndexCircleComplete: {
    backgroundColor: T.primary,
  },
  collapsedIndexText: {
    fontSize: 13,
    fontWeight: '700' as const,
    color: T.subtext,
  },
  collapsedInfo: {
    flex: 1,
    gap: 2,
  },
  collapsedNameText: {
    fontSize: 16,
    fontFamily: fontFamilies.outfitBold,
    fontWeight: '700' as const,
    color: T.text,
  },
  collapsedRight: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
  },
  completeCheckBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: T.primary,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  footerActions: {
    marginTop: 12,
    gap: 10,
  },
  addExerciseFooterButton: {
    height: 48,
    borderRadius: radii.pill,
    backgroundColor: T.card,
    borderWidth: 1,
    borderColor: T.border,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 8,
  },
  addExerciseFooterText: {
    fontSize: 14,
    fontFamily: fontFamilies.outfitBold,
    fontWeight: '700' as const,
    color: colors.primaryText,
  },
  cardioFooterButton: {
    height: 44,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: T.border,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 8,
  },
  cardioFooterText: {
    fontSize: 14,
    fontFamily: fontFamilies.dmSansMedium,
    color: colors.onSurfaceVariant,
  },

  /* FIXED REST BOTTOM BAR */
  restFloatingFooter: {
    position: 'absolute' as const,
    bottom: 16,
    left: 16,
    right: 16,
    zIndex: 50,
  },
  restCard: {
    backgroundColor: colors.primaryContainer,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: withAlpha(colors.primary, 0.45),
    padding: 14,
    gap: 10,
  },
  restTopRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
  },
  restAdjustButton: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 100,
    borderWidth: 1,
    borderColor: withAlpha(colors.primary, 0.5),
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  restAdjustText: {
    fontSize: 13,
    fontFamily: fontFamilies.outfitSemiBold,
    color: colors.primaryText,
  },
  restCountdownTextOutfit: {
    fontSize: 28,
    fontFamily: fontFamilies.outfitBold,
    color: T.text,
  },
  restRightActions: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
  },
  restSkipPill: {
    height: 38,
    paddingHorizontal: 18,
    borderRadius: 100,
    backgroundColor: T.primary,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  restSkipPillText: {
    fontSize: 13,
    fontFamily: fontFamilies.outfitBold,
    color: T.onPrimary,
  },
  restProgressBarTrack: {
    height: 4,
    width: '100%' as const,
    backgroundColor: T.card,
    borderRadius: 2,
    overflow: 'hidden' as const,
  },
  restProgressBarFill: {
    height: '100%' as const,
    backgroundColor: T.primary,
    borderRadius: 2,
  },

  /* SET ACTION MODAL */
  modalBackdropOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
  },
  menuOverlay: {
    flex: 1,
    justifyContent: 'flex-end' as const,
  },
  menuSheet: {
    backgroundColor: T.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 12,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: T.border,
  },
  menuTitle: {
    fontSize: 18,
    fontFamily: fontFamilies.outfitBold,
    color: T.text,
    marginBottom: 6,
  },
  menuOption: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 10,
    marginHorizontal: -10,
    borderRadius: 12,
    borderBottomWidth: 1,
    borderBottomColor: withAlpha(colors.onSurface, 0.05),
  },
  menuOptionText: {
    fontSize: 16,
    fontFamily: fontFamilies.outfitSemiBold,
    color: T.text,
  },

  /* NOTE MODAL */
  noteModalKeyboardWrap: {
    flex: 1,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    padding: 24,
  },
  noteModalContent: {
    width: '100%' as const,
    maxWidth: 360,
    backgroundColor: T.card,
    borderRadius: 20,
    padding: 20,
    gap: 16,
    borderWidth: 1,
    borderColor: T.border,
  },
  noteModalTitle: {
    fontSize: 18,
    fontFamily: fontFamilies.outfitBold,
    color: T.text,
  },
  noteModalInput: {
    minHeight: 80,
    backgroundColor: T.bg,
    borderRadius: 12,
    padding: 12,
    color: T.text,
    fontSize: 14,
    textAlignVertical: 'top' as const,
    borderWidth: 1,
    borderColor: T.border,
  },
  noteModalActions: {
    flexDirection: 'row' as const,
    gap: 8,
  },

  /* MODAL NUMÉRICO POPUP */
  numberModalOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    padding: 24,
  },
  numberModalContent: {
    width: '100%' as const,
    maxWidth: 320,
    backgroundColor: T.card,
    borderRadius: 20,
    padding: 20,
    gap: 16,
    borderWidth: 1,
    borderColor: T.border,
  },
  numberModalTitle: {
    fontSize: 18,
    fontWeight: '700' as const,
    color: T.text,
    textAlign: 'center' as const,
  },
  numberModalInput: {
    height: 52,
    backgroundColor: T.bg,
    borderRadius: radii.input,
    paddingHorizontal: 16,
    fontSize: 22,
    fontFamily: fontFamilies.outfitBold,
    fontWeight: '700' as const,
    color: T.text,
    textAlign: 'center' as const,
    borderWidth: 1,
    borderColor: T.primary,
  },
  numberModalActions: {
    flexDirection: 'row' as const,
    gap: 10,
  },
  };
};
