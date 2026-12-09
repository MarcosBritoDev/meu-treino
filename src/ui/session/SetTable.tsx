import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { FlashList, FlashListRef } from '@shopify/flash-list';
import Animated, {
  cancelAnimation,
  css,
  cubicBezier,
  Easing,
  FadeIn,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  Check,
  CheckCheck,
  MoreVertical,
  Trophy,
  Copy,
  ArrowUp,
  ArrowDown,
  Trash2,
  Play,
  Timer,
  RotateCcw,
  X,
} from 'lucide-react-native';
import { withAlpha, type ThemeColors, type ThemeDefinition } from '../../theme/colors';
import { useTheme, useThemedStyles } from '../../theme/ThemeContext';
import { F } from './tokens';
import {
  Unit,
  SetType,
  RepsMode,
  EffortMode,
  formatWeight,
  rowStates,
  RowState,
  formatRepsTarget,
  formatEffort,
  formatTarget,
  computeSetDisplayLabels,
  formatNumberBR,
  formatWeightDisplay,
  canPerformSetAction,
  isSetCompletedLike,
  resolveQuickActiveSetIndex,
  resolveQuickBarInitialValues,
  formatQuickBarIndicator,
} from '../../domain/sessionMath';
import {
  isMicroPauseTechnique,
  parseTechniqueConfig,
  parseSubReps,
  sumSubReps,
  formatSubRepsCompact,
  ClusterConfig,
  MuscleRoundConfig,
  DEFAULT_CLUSTER_CONFIG,
  DEFAULT_MUSCLE_ROUND_CONFIG,
} from '../../domain/techniqueMath';
import { triggerHaptic } from '../haptics';

const PRESS_DURATION = '120ms';
const CHECK_STATE_DURATION = '150ms';
const CHECK_UNCHECK_DURATION = '120ms';
const ROW_STATE_DURATION = '150ms';
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_OUT_CSS = cubicBezier(0.23, 1, 0.32, 1);

const ROW_ENTER = FadeIn.duration(150)
  .easing(EASE_OUT)
  .reduceMotion(ReduceMotion.System);
const ROW_ENTER_REDUCED = FadeIn.duration(150)
  .easing(EASE_OUT)
  .reduceMotion(ReduceMotion.Never);

type PreviousSetLike =
  | PreviousVM
  | { weightKg?: number; weight?: number; reps: number; rpe?: number | null }
  | null
  | undefined;

function formatPreviousSetLabel(previous: PreviousSetLike, unit: Unit): string | null {
  if (!previous) return null;
  const prevWeight = (previous as any).weightKg ?? (previous as any).weight;
  const prevRepsRaw = previous.reps;
  if (
    prevWeight === null ||
    prevWeight === undefined ||
    !Number.isFinite(Number(prevWeight)) ||
    prevRepsRaw === null ||
    prevRepsRaw === undefined ||
    !Number.isFinite(Number(prevRepsRaw))
  ) {
    return null;
  }
  const prevRepsSafe = Math.max(0, Math.round(Number(prevRepsRaw)));
  return `Última vez: ${formatWeightDisplay(Number(prevWeight), unit)} ${unit} × ${formatNumberBR(prevRepsSafe)}`;
}

const MICRO_PAUSE_INFO: Record<string, { title: string; body: string }> = {
  cluster: {
    title: 'Cluster Set (CL)',
    body: 'Blocos curtos com pausas intra-série fixas (ex.: 15s) entre si, mantendo qualidade técnica e carga alta.',
  },
  muscle_round: {
    title: 'Muscle-Round (MR)',
    body: 'Quantidade fixa de blocos curtos (ex.: 6 × 4 reps) com pausas breves de 10s entre blocos.',
  },
  myo_reps: {
    title: 'Myo-Reps (MYO)',
    body: 'Série de ativação seguida por mini-séries abertas com pausas curtas até atingir o mínimo de repetições.',
  },
  rest_pause: {
    title: 'Rest-Pause (RP)',
    body: 'Série base até a falha seguida por blocos abertos adicionais após pausas breves de recuperação.',
  },
};

export interface SetVM {
  id: string;
  weightKg?: number; // active mode: sempre kg; conversão na exibição
  weight?: number;
  reps?: number;
  rpe?: number | null;
  isWarmup?: boolean;
  isFailure?: boolean;
  completedAt?: number | null;
  isPr?: boolean;

  // Propriedades de séries planejadas (preview/ativo)
  type?: SetType | string;
  repsMode?: RepsMode | string;
  reps_mode?: RepsMode | string;
  minReps?: number | null;
  min_reps?: number | null;
  maxReps?: number | null;
  max_reps?: number | null;
  effortMode?: EffortMode | string;
  effort_mode?: EffortMode | string;
  effortValue?: number | null;
  effort_value?: number | null;
  effortValueMax?: number | null;
  effort_value_max?: number | null;
  effortRefExerciseId?: string | null;
  effort_ref_exercise_id?: string | null;
  rest?: number | null;
  rest_s?: number | null;
  position?: number;
  is_session_only?: boolean | number;
  completed?: boolean;
  previous?: PreviousVM | { weightKg?: number; weight?: number; reps: number; rpe?: number | null } | null;
  drop_percent?: number | null;
  dropPercent?: number | null;
  manual_weight?: boolean;
  manualWeight?: boolean;
  technique_config?: string | null;
  techniqueConfig?: string | null;
  sub_reps?: string | null;
  subReps?: string | null;
}

export interface PreviousVM {
  weightKg: number;
  reps: number;
  rpe?: number | null;
}

export interface TargetVM {
  weightKg?: number;
  reps?: number;
  repsMin?: number;
  repsMax?: number;
  note?: string;
}

export type SetMenuAction = 'duplicate' | 'up' | 'down' | 'remove';

export interface SetTableProps {
  mode?: 'preview' | 'active';
  logMode?: 'table' | 'quick';
  sets: SetVM[];
  unit: Unit;

  // Props exclusivas do modo preview
  onRowClick?: (set: SetVM, badgeLabel: string) => void;
  onMenuAction?: (action: SetMenuAction, setId: string) => void;
  refExerciseName?: (refExId: string) => string | undefined;

  // Props do modo ativo / compartilhadas
  previous?: (PreviousVM | null)[];
  targets?: (TargetVM | null)[];
  onToggle?: (setId: string) => void;
  onToggleAllComplete?: () => void;
  onEditWeight?: (setId: string) => void;
  onEditReps?: (setId: string) => void;
  onFocusInput?: (setId: string, node: any) => void;
  onActiveChange?: (setId: string, field: 'weight' | 'reps', value: any) => void;
  onQuickConfirmSet?: (setId: string, weightText: string, repsText: string) => void;
  onOpenMenu?: (setId: string) => void;
  onAddSet?: () => void;
  onSwapExercise?: () => void;
  onOpenExerciseOptions?: () => void;
  onUpdateSubReps?: (setId: string, subReps: number[], isCompleteAll: boolean) => void;
  activeTechniqueSetId?: string | null;
  activeDockSetId?: string | null;
  onOpenTechniqueDock?: (setId: string) => void;
  weightErrorSetId?: string | null;
}

const PreviewRowSeparator = () => <View style={{ height: 4 }} />;
const ActiveRowSeparator = () => <View style={{ height: 6 }} />;
const LIST_OVERRIDE_PROPS = { initialDrawBatchSize: 16 };

export function SetTable(p: SetTableProps) {
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);
  const mode = p.mode ?? 'active';
  const logMode = p.logMode ?? 'table';
  const [activeMenuSetId, setActiveMenuSetId] = useState<string | null>(null);
  const [quickSelectedSetId, setQuickSelectedSetId] = useState<string | null>(null);
  const activeTechniqueSetId = p.activeTechniqueSetId ?? p.activeDockSetId ?? null;
  const reducedMotion = useReducedMotion();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isNarrow = windowWidth <= 360;
  const innerFlashListRef = useRef<FlashListRef<SetVM>>(null);

  // Rastreia IDs já montados para animar apenas novas séries inseridas após o mount inicial
  const hasMountedRef = useRef(false);
  const knownSetIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    hasMountedRef.current = true;
    knownSetIdsRef.current = new Set(p.sets.map((item) => item.id));
  }, [p.sets]);

  useEffect(() => {
    if (activeMenuSetId !== null && !p.sets.some((item) => item.id === activeMenuSetId)) {
      setActiveMenuSetId(null);
    }
  }, [activeMenuSetId, p.sets]);

  useEffect(() => {
    if (quickSelectedSetId !== null && !p.sets.some((item) => item.id === quickSelectedSetId)) {
      setQuickSelectedSetId(null);
    }
  }, [quickSelectedSetId, p.sets]);

  const isLargeList = p.sets.length > 25;
  const shouldVirtualize = p.sets.length > 40;
  const displayLabels = useMemo(() => computeSetDisplayLabels(p.sets), [p.sets]);
  const listDrawDistance = Math.max(900, Math.round(windowHeight * 1.5));

  const getSetItemType = useCallback((item: SetVM) => {
    const t = item.type || (item.isWarmup ? 'warmup' : item.isFailure ? 'failure' : 'normal');
    if (isMicroPauseTechnique(t)) {
      const done = Boolean(item.completed || (item.completedAt !== null && item.completedAt !== undefined));
      return done ? 'micro_done' : 'micro_active';
    }
    const hasEffort = Boolean(item.effortMode && item.effortMode !== 'none');
    return hasEffort ? 'normal_effort' : 'normal';
  }, []);

  const overrideSetItemLayout = useCallback((layout: { span?: number }) => {
    layout.span = 1;
  }, []);

  const handleSetInputFocus = useCallback(
    (setId: string, node: any) => {
      if (shouldVirtualize) {
        const idx = p.sets.findIndex((s) => s.id === setId);
        if (idx >= 0) {
          try {
            innerFlashListRef.current?.scrollToIndex({
              index: idx,
              animated: true,
              viewPosition: 0.3,
            });
          } catch {}
        }
      }
      p.onFocusInput?.(setId, node);
    },
    [shouldVirtualize, p.sets, p.onFocusInput]
  );

  const activeExtraData = useMemo(
    () => ({ activeTechniqueSetId, unit: p.unit, isNarrow }),
    [activeTechniqueSetId, p.unit, isNarrow]
  );

  const setKeyExtractor = useCallback((item: SetVM) => item.id, []);

  const rowEntering = isLargeList ? undefined : reducedMotion ? ROW_ENTER_REDUCED : ROW_ENTER;
  const isNewRow = (setId: string) =>
    !isLargeList && hasMountedRef.current && !knownSetIdsRef.current.has(setId);

  const truncateRefName = (name?: string) => {
    if (!name) return undefined;
    return name.length > 28 ? `${name.slice(0, 27)}…` : name;
  };

  // ==========================================================================
  // 1. MODO PRÉVIA (3 COLUNAS LIMPAS: Série | Meta | ⋮ — SEM PESO, SEM DUPLICATA)
  // ==========================================================================
  if (mode === 'preview') {
    if (p.sets.length === 0) {
      return (
        <View style={s.emptyTableBox}>
          <Text allowFontScaling={true} style={s.emptyTableText}>
            Nenhuma série adicionada
          </Text>
        </View>
      );
    }

    const activeMenuIndex = activeMenuSetId
      ? p.sets.findIndex((s) => s.id === activeMenuSetId)
      : -1;
    const canMoveUp =
      activeMenuIndex > 0 && canPerformSetAction(p.sets, 'up', activeMenuIndex);
    const canMoveDown =
      activeMenuIndex >= 0 &&
      activeMenuIndex < p.sets.length - 1 &&
      canPerformSetAction(p.sets, 'down', activeMenuIndex);
    const canRemove =
      activeMenuIndex >= 0 && canPerformSetAction(p.sets, 'remove', activeMenuIndex);

    const renderPreviewRow = (set: SetVM, i: number) => {
      const badgeLabel = displayLabels[i] ?? '';
      const setType = (set.type ||
        (set.isWarmup ? 'warmup' : set.isFailure ? 'failure' : 'normal')) as string;
      const repsTarget = formatRepsTarget(set);
      const refExerciseId = set.effortRefExerciseId ?? set.effort_ref_exercise_id;
      const rawRefName = refExerciseId
        ? p.refExerciseName?.(refExerciseId)
        : undefined;
      const refName = truncateRefName(rawRefName);
      const isAdvanced = isMicroPauseTechnique(setType);
      const rawEffort =
        setType === 'normal' || setType === 'warmup' || setType === 'drop' || isAdvanced || (!setType && !set.isWarmup && !set.isFailure)
          ? formatTarget(set, p.unit, refName)
          : '';
      const effort = rawEffort.replace(/\s*da anterior$/i, '');
      const isNew = isNewRow(set.id);
      const isThreeLetters = badgeLabel.length >= 3;

      return (
        <Animated.View
          key={set.id}
          entering={isNew ? rowEntering : undefined}
          style={s.previewRowWrap}
        >
          <Pressable
            style={({ pressed }) => [
              s.previewRow,
              pressed && s.previewRowPressed,
            ]}
            onPress={() => p.onRowClick?.(set, badgeLabel)}
            accessibilityRole="button"
            accessibilityLabel={`Série ${badgeLabel}, meta ${repsTarget}${
              effort ? ', ' + effort : ''
            }`}
          >
            {/* 1. SÉRIE BADGE */}
            <View style={s.previewColSerie}>
              <View
                style={[
                  s.previewBadgeBase,
                  isThreeLetters && s.badgeThreeLetters,
                  setType === 'warmup' && s.badgeWarmup,
                  setType === 'failure' && s.badgeFailure,
                  setType === 'drop' && s.badgeDrop,
                  setType === 'cluster' && s.badgeCluster,
                  setType === 'muscle_round' && s.badgeMuscleRound,
                  setType === 'myo_reps' && s.badgeMyoReps,
                  setType === 'rest_pause' && s.badgeRestPause,
                  (setType === 'normal' || (!setType && !set.isWarmup)) &&
                    s.badgeNormal,
                ]}
              >
                <Text
                  allowFontScaling={true}
                  numberOfLines={1}
                  style={[
                    s.previewBadgeText,
                    isThreeLetters && s.badgeTextThreeLetters,
                    setType === 'warmup' && s.badgeTextWarmup,
                    setType === 'failure' && s.badgeTextFailure,
                    setType === 'drop' && s.badgeTextDrop,
                    setType === 'cluster' && s.badgeTextCluster,
                    setType === 'muscle_round' && s.badgeTextMuscleRound,
                    setType === 'myo_reps' && s.badgeTextMyoReps,
                    setType === 'rest_pause' && s.badgeTextRestPause,
                    (setType === 'normal' || (!setType && !set.isWarmup)) &&
                      s.badgeTextNormal,
                  ]}
                >
                  {badgeLabel}
                </Text>
              </View>
            </View>

            {/* 2. META (Reps em destaque Outfit tabular + Esforço em subtexto) */}
            <View style={s.previewColMeta}>
              <Text allowFontScaling={true} style={s.previewMetaPrimary}>
                {repsTarget}
              </Text>
              {Boolean(effort) && (
                <Text
                  allowFontScaling={true}
                  numberOfLines={2}
                  ellipsizeMode="tail"
                  style={s.previewMetaSub}
                >
                  {effort}
                </Text>
              )}
            </View>

            {/* 3. AÇÃO (⋮) */}
            <View style={s.previewColAction}>
              <Pressable
                style={({ pressed }) => [
                  s.previewMenuBtn,
                  pressed && { opacity: 0.6 },
                ]}
                onPress={(e) => {
                  e.stopPropagation();
                  setActiveMenuSetId(set.id);
                }}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel={`Opções da série ${badgeLabel}`}
              >
                <MoreVertical size={18} color={colors.onSurfaceVariant} />
              </Pressable>
            </View>
          </Pressable>
        </Animated.View>
      );
    };

    return (
      <View style={s.tableContainer}>
        {/* Cabeçalho de 3 colunas limpas: Série | Meta | (ação ⋮) */}
        <View
          style={s.previewHeader}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Text allowFontScaling={true} style={[s.headText, s.previewColSerie]}>
            Série
          </Text>
          <Text allowFontScaling={true} style={[s.headText, s.previewColMeta]}>
            Meta
          </Text>
          <View style={s.previewColAction} />
        </View>

        {/* Linhas da prévia */}
        {shouldVirtualize ? (
          <View style={{ height: Math.min(540, Math.round(windowHeight * 0.6)) }}>
            <FlashList
              data={p.sets}
              keyExtractor={setKeyExtractor}
              getItemType={getSetItemType}
              overrideItemLayout={overrideSetItemLayout}
              drawDistance={listDrawDistance}
              overrideProps={LIST_OVERRIDE_PROPS}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              ItemSeparatorComponent={PreviewRowSeparator}
              renderItem={({ item, index }) => renderPreviewRow(item, index)}
            />
          </View>
        ) : (
          <View style={s.previewRowsContainer}>
            {p.sets.map((set, i) => renderPreviewRow(set, i))}
          </View>
        )}

        {/* Menu Contextual Modal para Ações da Série (Duplicar, Mover, Remover) */}
        {activeMenuSetId !== null && activeMenuIndex >= 0 && (
          <Modal
            transparent
            visible={activeMenuSetId !== null}
            animationType="fade"
            onRequestClose={() => setActiveMenuSetId(null)}
          >
            <Pressable
              style={s.menuModalOverlay}
              onPress={() => setActiveMenuSetId(null)}
            >
              <ScrollView
                style={s.menuModalScroll}
                contentContainerStyle={s.menuModalContent}
                bounces={false}
              >
                <Pressable
                  style={({ pressed }) => [
                    s.menuItem,
                    pressed && s.menuItemPressed,
                  ]}
                  onPress={() => {
                    triggerHaptic('light');
                    p.onMenuAction?.('duplicate', activeMenuSetId);
                    setActiveMenuSetId(null);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Duplicar série"
                >
                  <Copy size={16} color={colors.onSurface} />
                  <Text style={s.menuItemText}>Duplicar</Text>
                </Pressable>

                <Pressable
                  disabled={!canMoveUp}
                  style={({ pressed }) => [
                    s.menuItem,
                    !canMoveUp && s.menuItemDisabled,
                    pressed && canMoveUp && s.menuItemPressed,
                  ]}
                  onPress={() => {
                    if (!canMoveUp) return;
                    triggerHaptic('light');
                    p.onMenuAction?.('up', activeMenuSetId);
                    setActiveMenuSetId(null);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !canMoveUp }}
                  accessibilityLabel="Mover série para cima"
                >
                  <ArrowUp
                    size={16}
                    color={!canMoveUp ? colors.onSurfaceDisabled : colors.onSurface}
                  />
                  <Text
                    style={[
                      s.menuItemText,
                      !canMoveUp && s.menuItemTextDisabled,
                    ]}
                  >
                    Mover acima
                  </Text>
                </Pressable>

                <Pressable
                  disabled={!canMoveDown}
                  style={({ pressed }) => [
                    s.menuItem,
                    !canMoveDown && s.menuItemDisabled,
                    pressed && canMoveDown && s.menuItemPressed,
                  ]}
                  onPress={() => {
                    if (!canMoveDown) return;
                    triggerHaptic('light');
                    p.onMenuAction?.('down', activeMenuSetId);
                    setActiveMenuSetId(null);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !canMoveDown }}
                  accessibilityLabel="Mover série para baixo"
                >
                  <ArrowDown
                    size={16}
                    color={!canMoveDown ? colors.onSurfaceDisabled : colors.onSurface}
                  />
                  <Text
                    style={[
                      s.menuItemText,
                      !canMoveDown && s.menuItemTextDisabled,
                    ]}
                  >
                    Mover abaixo
                  </Text>
                </Pressable>

                <View style={s.menuDivider} />

                <Pressable
                  disabled={!canRemove}
                  style={({ pressed }) => [
                    s.menuItem,
                    !canRemove && s.menuItemDisabled,
                    pressed && canRemove && s.menuItemDangerPressed,
                  ]}
                  onPress={() => {
                    if (!canRemove) return;
                    triggerHaptic('medium');
                    p.onMenuAction?.('remove', activeMenuSetId);
                    setActiveMenuSetId(null);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !canRemove }}
                  accessibilityLabel="Remover série"
                >
                  <Trash2
                    size={16}
                    color={!canRemove ? colors.onSurfaceDisabled : colors.error}
                  />
                  <Text
                    style={[
                      s.menuItemDangerText,
                      !canRemove && s.menuItemTextDisabled,
                    ]}
                  >
                    Remover
                  </Text>
                </Pressable>
              </ScrollView>
            </Pressable>
          </Modal>
        )}
      </View>
    );
  }

  // ==========================================================================
  // 2. MODO ATIVO (5 COLUNAS FOLGADAS: Série | Meta e anterior | kg/lb | Reps | ✓)
  // ==========================================================================
  if (p.sets.length === 0) {
    return (
      <View style={s.emptyTableBox}>
        <Text allowFontScaling={true} style={s.emptyTableText}>
          Nenhuma série adicionada
        </Text>
      </View>
    );
  }

  const states = rowStates(
    p.sets.map((s) => ({ completedAt: s.completedAt ?? null }))
  );
  const previousList = p.previous ?? [];
  const allCompleted =
    p.sets.length > 0 &&
    p.sets.every(
      (s) => Boolean(s.completed || (s.completedAt !== null && s.completedAt !== undefined))
    );

  // ==========================================================================
  // 2A. MODO ATIVO — MODO RÁPIDO (Linhas compactas somente leitura + Barra Rápida)
  // ==========================================================================
  if (logMode === 'quick') {
    const quickActiveIndex = resolveQuickActiveSetIndex(p.sets, quickSelectedSetId);
    const quickActiveSet = quickActiveIndex >= 0 ? p.sets[quickActiveIndex] : null;
    const quickInitialValues = resolveQuickBarInitialValues(
      p.sets,
      quickActiveIndex,
      previousList,
      p.unit
    );

    const renderQuickRow = (set: SetVM, i: number) => {
      const badgeLabel = displayLabels[i] ?? '';
      const prevItem = previousList[i] ?? (set as any).previous ?? null;
      const isNew = isNewRow(set.id);
      const isActiveInBar = quickActiveSet?.id === set.id;

      const rowNode = (
        <QuickSetRow
          set={set}
          label={badgeLabel}
          state={states[i]}
          previous={prevItem}
          unit={p.unit}
          isNarrow={isNarrow}
          isActiveInBar={isActiveInBar}
          activeTechniqueSetId={activeTechniqueSetId}
          refExerciseName={p.refExerciseName}
          onPress={() => {
            triggerHaptic('light');
            const done = isSetCompletedLike(set);
            if (done) {
              setQuickSelectedSetId((prev) => (prev === set.id ? null : set.id));
            } else if (states[i] === 'current') {
              setQuickSelectedSetId(null);
            } else {
              setQuickSelectedSetId((prev) => (prev === set.id ? null : set.id));
            }
          }}
        />
      );

      if (isLargeList) {
        return <View key={set.id}>{rowNode}</View>;
      }

      return (
        <Animated.View key={set.id} entering={isNew ? rowEntering : undefined}>
          {rowNode}
        </Animated.View>
      );
    };

    return (
      <View style={s.tableContainer}>
        {/* Cabeçalho compacto do Modo Rápido */}
        <View style={[s.quickHeader, isNarrow && s.activeHeaderNarrow]}>
          <Text
            allowFontScaling={true}
            style={[s.headText, s.activeColSerie]}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            Série
          </Text>
          <Text
            allowFontScaling={true}
            style={[s.headText, s.quickColMeta, { textAlign: 'left' }]}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            Meta e anterior
          </Text>
          <View style={s.quickHeaderRight}>
            <Text
              allowFontScaling={true}
              style={[s.headText, s.quickHeaderResultText]}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              Registro
            </Text>
            <Pressable
              disabled={p.sets.length === 0}
              onPress={() => {
                triggerHaptic('light');
                setQuickSelectedSetId(null);
                p.onToggleAllComplete?.();
              }}
              hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Marcar ou desmarcar todas as séries"
              accessibilityState={{ disabled: p.sets.length === 0 }}
              style={({ pressed }) => [
                s.quickCheckAllBtn,
                pressed && p.sets.length > 0 && { opacity: 0.7 },
                p.sets.length === 0 && { opacity: 0.4 },
              ]}
            >
              <CheckCheck
                size={15}
                color={allCompleted && p.sets.length > 0 ? colors.primaryText : colors.onSurfaceVariant}
                strokeWidth={2.4}
              />
            </Pressable>
          </View>
        </View>

        {/* Linhas compactas somente leitura */}
        {shouldVirtualize ? (
          <View style={{ height: Math.min(540, Math.round(windowHeight * 0.6)) }}>
            <FlashList
              ref={innerFlashListRef}
              data={p.sets}
              keyExtractor={setKeyExtractor}
              getItemType={getSetItemType}
              overrideItemLayout={overrideSetItemLayout}
              drawDistance={listDrawDistance}
              overrideProps={LIST_OVERRIDE_PROPS}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              extraData={{
                activeTechniqueSetId,
                unit: p.unit,
                isNarrow,
                quickActiveSetId: quickActiveSet?.id ?? null,
              }}
              ItemSeparatorComponent={ActiveRowSeparator}
              renderItem={({ item, index }) => renderQuickRow(item, index)}
            />
          </View>
        ) : (
          <View style={s.activeRowsContainer}>
            {p.sets.map((set, i) => renderQuickRow(set, i))}
          </View>
        )}

        {/* Barra de Registro Rápido (oculta quando todas concluídas e nenhuma selecionada) */}
        {quickActiveSet !== null && (
          <QuickSetBar
            set={quickActiveSet}
            setIndex={quickActiveIndex}
            badgeLabel={displayLabels[quickActiveIndex] ?? ''}
            previous={previousList[quickActiveIndex] ?? (quickActiveSet as any).previous ?? null}
            unit={p.unit}
            initialWeightText={quickInitialValues.weightText}
            initialRepsText={quickInitialValues.repsText}
            isManuallySelected={quickSelectedSetId === quickActiveSet.id}
            activeTechniqueSetId={activeTechniqueSetId}
            isNarrow={isNarrow}
            reducedMotion={reducedMotion}
            onFocusInput={handleSetInputFocus}
            onClearSelection={() => setQuickSelectedSetId(null)}
            onUncheckSet={(setId) => {
              p.onToggle?.(setId);
              setQuickSelectedSetId(null);
            }}
            onConfirmStandard={(setId, weightText, repsText) => {
              if (p.onQuickConfirmSet) {
                p.onQuickConfirmSet(setId, weightText, repsText);
              } else {
                p.onActiveChange?.(setId, 'weight', weightText);
                p.onActiveChange?.(setId, 'reps', repsText);
                if (!isSetCompletedLike(quickActiveSet)) {
                  p.onToggle?.(setId);
                }
              }
              setQuickSelectedSetId(null);
            }}
            onStartTechnique={(setId, weightText) => {
              if (weightText.trim() !== '') {
                p.onActiveChange?.(setId, 'weight', weightText);
              }
              p.onOpenTechniqueDock?.(setId);
              setQuickSelectedSetId(null);
            }}
          />
        )}
      </View>
    );
  }

  const colWeightStyle = isNarrow ? s.activeColWeightNarrow : s.activeColWeight;
  const colRepsStyle = isNarrow ? s.activeColRepsNarrow : s.activeColReps;
  const colCheckStyle = isNarrow ? s.activeColCheckNarrow : s.activeColCheck;

  const renderActiveRow = (set: SetVM, i: number) => {
    const badgeLabel = displayLabels[i] ?? '';
    const prevItem = previousList[i] ?? (set as any).previous ?? null;
    const isNew = isNewRow(set.id);

    const rowNode = (
      <SetRow
        set={set}
        label={badgeLabel}
        state={states[i]}
        previous={prevItem}
        target={null}
        unit={p.unit}
        reducedMotion={reducedMotion}
        isNarrow={isNarrow}
        disableHeavyMotion={isLargeList}
        onToggle={p.onToggle}
        onEditWeight={p.onEditWeight}
        onEditReps={p.onEditReps}
        onFocusInput={handleSetInputFocus}
        onActiveChange={p.onActiveChange}
        onOpenMenu={p.onOpenMenu}
        refExerciseName={p.refExerciseName}
        onUpdateSubReps={p.onUpdateSubReps}
        activeTechniqueSetId={activeTechniqueSetId}
        hasWeightError={p.weightErrorSetId === set.id}
        onOpenTechniqueDock={p.onOpenTechniqueDock}
      />
    );

    if (isLargeList) {
      return <View key={set.id}>{rowNode}</View>;
    }

    return (
      <Animated.View
        key={set.id}
        entering={isNew ? rowEntering : undefined}
      >
        {rowNode}
      </Animated.View>
    );
  };

  return (
    <View style={s.tableContainer}>
      {/* CABEÇALHO DE 5 COLUNAS FOLGADAS */}
      <View style={[s.activeHeader, isNarrow && s.activeHeaderNarrow]}>
        <Text
          allowFontScaling={true}
          style={[s.headText, s.activeColSerie]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          Série
        </Text>
        <Text
          allowFontScaling={true}
          style={[s.headText, s.activeColMeta, isNarrow && s.activeColMetaNarrow, { textAlign: 'left' }]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          Meta e anterior
        </Text>
        <Text
          allowFontScaling={true}
          style={[s.headText, colWeightStyle]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {p.unit}
        </Text>
        <Text
          allowFontScaling={true}
          style={[s.headText, colRepsStyle]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          Reps
        </Text>
        <View style={colCheckStyle}>
          <Pressable
            disabled={p.sets.length === 0}
            onPress={() => {
              triggerHaptic('light');
              p.onToggleAllComplete?.();
            }}
            hitSlop={{ top: 12, bottom: 12, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Marcar ou desmarcar todas as séries"
            accessibilityState={{ disabled: p.sets.length === 0 }}
            style={({ pressed }) => [
              s.checkAllHeaderBtn,
              pressed && p.sets.length > 0 && { opacity: 0.7 },
              p.sets.length === 0 && { opacity: 0.4 },
            ]}
          >
            <CheckCheck
              size={14}
              color={allCompleted && p.sets.length > 0 ? colors.primaryText : colors.onSurfaceVariant}
              strokeWidth={2.4}
            />
            <Text
              allowFontScaling={true}
              numberOfLines={1}
              style={[
                s.checkAllHeaderText,
                allCompleted && p.sets.length > 0 && s.checkAllHeaderTextDone,
              ]}
            >
              Feito
            </Text>
          </Pressable>
        </View>
      </View>

      {/* LINHAS DA TABELA */}
      {shouldVirtualize ? (
        <View style={{ height: Math.min(540, Math.round(windowHeight * 0.6)) }}>
          <FlashList
            ref={innerFlashListRef}
            data={p.sets}
            keyExtractor={setKeyExtractor}
            getItemType={getSetItemType}
            overrideItemLayout={overrideSetItemLayout}
            drawDistance={listDrawDistance}
            overrideProps={LIST_OVERRIDE_PROPS}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            extraData={activeExtraData}
            ItemSeparatorComponent={ActiveRowSeparator}
            renderItem={({ item, index }) => renderActiveRow(item, index)}
          />
        </View>
      ) : (
        <View style={s.activeRowsContainer}>
          {p.sets.map((set, i) => renderActiveRow(set, i))}
        </View>
      )}
    </View>
  );
}

// ============================================================================
// COMPONENTES DO MODO RÁPIDO (QuickSetRow & QuickSetBar)
// ============================================================================

interface QuickSetRowProps {
  set: SetVM;
  label: string;
  state: RowState;
  previous: PreviousVM | { weightKg?: number; weight?: number; reps: number; rpe?: number | null } | null;
  unit: Unit;
  isNarrow: boolean;
  isActiveInBar: boolean;
  activeTechniqueSetId?: string | null;
  refExerciseName?: (refExId: string) => string | undefined;
  onPress: () => void;
}

const QuickSetRow = memo(function QuickSetRow({
  set,
  label,
  state,
  previous,
  unit,
  isNarrow,
  isActiveInBar,
  activeTechniqueSetId,
  refExerciseName,
  onPress,
}: QuickSetRowProps) {
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);
  const done = state === 'done' || Boolean(set.completed);
  const isThreeLetters = label.length >= 3;
  const setType = (set.type ||
    (set.isWarmup ? 'warmup' : set.isFailure ? 'failure' : 'normal')) as string;
  const isMicroPause = isMicroPauseTechnique(setType);
  const isTechniqueActive = activeTechniqueSetId === set.id;

  const prevLabel = formatPreviousSetLabel(previous, unit);

  const repsTarget = formatRepsTarget(set);
  const refExerciseId = set.effortRefExerciseId ?? set.effort_ref_exercise_id;
  const rawRefName = refExerciseId ? refExerciseName?.(refExerciseId) : undefined;
  const refName =
    rawRefName && rawRefName.length > (isNarrow ? 16 : 24)
      ? `${rawRefName.slice(0, isNarrow ? 15 : 23)}…`
      : rawRefName;
  const rawEffort =
    setType === 'normal' ||
    setType === 'warmup' ||
    setType === 'drop' ||
    isMicroPause ||
    (!setType && !set.isWarmup && !set.isFailure)
      ? setType === 'drop'
        ? formatTarget(set, unit, refName)
        : formatEffort(set, unit, refName)
      : '';
  const effort = rawEffort.replace(/\s*da anterior$/i, '');

  const subReps = parseSubReps(set.sub_reps ?? set.subReps);
  const totalSubReps = sumSubReps(subReps);

  const rawWeight = set.weightKg ?? (set as any).weight;
  const hasWeight =
    rawWeight !== null && rawWeight !== undefined && Number.isFinite(Number(rawWeight));
  const weightFormatted = hasWeight ? formatWeightDisplay(Math.max(0, Number(rawWeight)), unit) : '0';

  const completedRepsRaw = isMicroPause
    ? subReps.length > 0
      ? totalSubReps
      : (set.reps ?? 0)
    : (set.reps ?? 0);
  const completedReps = Number.isFinite(Number(completedRepsRaw))
    ? Math.max(0, Math.round(Number(completedRepsRaw)))
    : 0;
  const resultText = `${weightFormatted} ${unit} × ${formatNumberBR(completedReps)}`;

  const rawCfg = set.technique_config ?? set.techniqueConfig;
  const fixedTotalBlocks =
    setType === 'cluster'
      ? (parseTechniqueConfig<ClusterConfig>('cluster', rawCfg) || DEFAULT_CLUSTER_CONFIG).blocks
      : setType === 'muscle_round'
        ? (parseTechniqueConfig<MuscleRoundConfig>('muscle_round', rawCfg) || DEFAULT_MUSCLE_ROUND_CONFIG).blocks
        : null;
  const currentBlockNumber =
    fixedTotalBlocks !== null
      ? Math.min(subReps.length + 1, fixedTotalBlocks)
      : subReps.length + 1;
  const inProgressLabel =
    subReps.length === 0
      ? 'Em andamento'
      : fixedTotalBlocks !== null
        ? `Bloco ${currentBlockNumber}/${fixedTotalBlocks}`
        : `Bloco ${currentBlockNumber}`;

  const isPrActive = Boolean(set.isPr);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Série ${label}, ${
        done ? `concluída ${resultText}. Tocar para editar ou desmarcar` : 'pendente. Tocar para selecionar'
      }`}
      style={({ pressed }) => [
        s.quickRow,
        isNarrow && s.activeRowNarrow,
        done && !isActiveInBar && s.activeRowDone,
        isActiveInBar && s.activeRowCurrent,
        pressed && { opacity: 0.85 },
      ]}
    >
      {/* 1. Badge */}
      <View style={s.activeColSerie}>
        <View
          style={[
            s.previewBadgeBase,
            isThreeLetters && s.badgeThreeLetters,
            setType === 'warmup' && s.badgeWarmup,
            setType === 'failure' && s.badgeFailure,
            setType === 'drop' && s.badgeDrop,
            setType === 'cluster' && s.badgeCluster,
            setType === 'muscle_round' && s.badgeMuscleRound,
            setType === 'myo_reps' && s.badgeMyoReps,
            setType === 'rest_pause' && s.badgeRestPause,
            (setType === 'normal' || (!setType && !set.isWarmup)) && s.badgeNormal,
          ]}
        >
          <Text
            allowFontScaling={true}
            numberOfLines={1}
            style={[
              s.previewBadgeText,
              isThreeLetters && s.badgeTextThreeLetters,
              setType === 'warmup' && s.badgeTextWarmup,
              setType === 'failure' && s.badgeTextFailure,
              setType === 'drop' && s.badgeTextDrop,
              setType === 'cluster' && s.badgeTextCluster,
              setType === 'muscle_round' && s.badgeTextMuscleRound,
              setType === 'myo_reps' && s.badgeTextMyoReps,
              setType === 'rest_pause' && s.badgeTextRestPause,
              (setType === 'normal' || (!setType && !set.isWarmup)) && s.badgeTextNormal,
            ]}
          >
            {label}
          </Text>
        </View>
        {(Boolean(set.is_session_only) || isPrActive) && (
          <View style={s.badgeSubRow}>
            {Boolean(set.is_session_only) && (
              <Text
                allowFontScaling={true}
                maxFontSizeMultiplier={1.2}
                numberOfLines={1}
                style={s.sessionOnlyTag}
              >
                Extra
              </Text>
            )}
            {isPrActive && (
              <View style={s.prDot} accessibilityLabel="Novo recorde">
                <Trophy size={9} color={colors.onPr} strokeWidth={2.6} />
                <Text allowFontScaling={false} style={s.prBadgeText}>
                  PR
                </Text>
              </View>
            )}
          </View>
        )}
      </View>

      {/* 2. Meta / Técnica + Histórico anterior */}
      <View style={s.quickColMeta}>
        <Text allowFontScaling={true} numberOfLines={2} ellipsizeMode="tail" style={s.activeStatPrimary}>
          {isMicroPause ? (effort || repsTarget) : repsTarget}
          {!isMicroPause && Boolean(effort) && (
            <Text allowFontScaling={true} style={s.metaEffortInline}>{` • ${effort}`}</Text>
          )}
        </Text>
        {isMicroPause && done && subReps.length > 0 ? (
          <Text allowFontScaling={true} numberOfLines={1} ellipsizeMode="tail" style={s.activeStatBlocks}>
            {`Feito: ${formatSubRepsCompact(subReps)}`}
          </Text>
        ) : prevLabel !== null ? (
          <Text allowFontScaling={true} numberOfLines={2} ellipsizeMode="tail" style={s.activeStatPrev}>
            {prevLabel}
          </Text>
        ) : null}
      </View>

      {/* 3. Resultado registrado à direita */}
      <View style={s.quickColResult}>
        {done ? (
          <View style={s.quickResultDonePill}>
            <Text allowFontScaling={true} numberOfLines={1} style={s.quickResultDoneText}>
              {resultText}
            </Text>
            <View style={s.quickDoneCheckBadge}>
              <Check size={12} color={colors.onSuccess} strokeWidth={3} />
            </View>
          </View>
        ) : isTechniqueActive ? (
          <View style={s.quickResultTechActive}>
            <Timer size={12} color={colors.onPrimaryContainer} strokeWidth={2.2} />
            <Text allowFontScaling={true} numberOfLines={1} style={s.quickResultTechActiveText}>
              {inProgressLabel}
            </Text>
          </View>
        ) : (
          <Text allowFontScaling={true} style={s.quickResultPendingText}>
            —
          </Text>
        )}
      </View>
    </Pressable>
  );
});

interface QuickSetBarProps {
  set: SetVM;
  setIndex: number;
  badgeLabel: string;
  previous?: PreviousSetLike;
  unit: Unit;
  initialWeightText: string;
  initialRepsText: string;
  isManuallySelected: boolean;
  activeTechniqueSetId?: string | null;
  isNarrow: boolean;
  reducedMotion: boolean;
  onFocusInput?: (setId: string, node: any) => void;
  onClearSelection: () => void;
  onUncheckSet: (setId: string) => void;
  onConfirmStandard: (setId: string, weightText: string, repsText: string) => void;
  onStartTechnique: (setId: string, weightText: string) => void;
}

const QuickSetBar: React.FC<QuickSetBarProps> = ({
  set,
  setIndex,
  badgeLabel,
  previous,
  unit,
  initialWeightText,
  initialRepsText,
  isManuallySelected,
  activeTechniqueSetId,
  isNarrow,
  reducedMotion,
  onFocusInput,
  onClearSelection,
  onUncheckSet,
  onConfirmStandard,
  onStartTechnique,
}) => {
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);
  const [weightText, setWeightText] = useState(initialWeightText);
  const [repsText, setRepsText] = useState(initialRepsText);
  const [weightFocused, setWeightFocused] = useState(false);
  const [repsFocused, setRepsFocused] = useState(false);
  const weightInputRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const repsInputRef = useRef<React.ElementRef<typeof TextInput>>(null);

  const lastSetIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (lastSetIdRef.current !== set.id) {
      lastSetIdRef.current = set.id;
      setWeightText(initialWeightText);
      setRepsText(initialRepsText);
    }
  }, [set.id, initialWeightText, initialRepsText]);

  const setType = (set.type ||
    (set.isWarmup ? 'warmup' : set.isFailure ? 'failure' : 'normal')) as string;
  const isMicroPause = isMicroPauseTechnique(setType);
  const isDone = isSetCompletedLike(set);
  const isTechniqueActive = activeTechniqueSetId === set.id;
  const indicatorLabel = formatQuickBarIndicator(setIndex, badgeLabel, setType);
  const prevLabel = formatPreviousSetLabel(previous, unit);

  const handleConfirm = () => {
    triggerHaptic(isDone ? 'light' : 'success');
    onConfirmStandard(set.id, weightText, repsText);
  };

  const handleStartTech = () => {
    triggerHaptic('medium');
    onStartTechnique(set.id, weightText);
  };

  return (
    <View style={[s.quickBarContainer, isNarrow && s.quickBarContainerNarrow]}>
      {/* Linha superior discreta: indicador da série + ações de edição/desmarcar */}
      <View style={s.quickBarTopRow}>
        <View style={s.quickBarIndicatorRow}>
          <View style={s.quickBarDot} />
          <Text allowFontScaling={true} numberOfLines={1} style={s.quickBarIndicatorText}>
            {indicatorLabel}
          </Text>
          {isDone && (
            <View style={s.quickBarEditingBadge}>
              <Text allowFontScaling={true} style={s.quickBarEditingBadgeText}>
                Editando
              </Text>
            </View>
          )}
        </View>

        <View style={s.quickBarTopActions}>
          {isDone && (
            <Pressable
              onPress={() => {
                triggerHaptic('light');
                onUncheckSet(set.id);
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={`Desmarcar ${indicatorLabel}`}
              style={({ pressed }) => [s.quickBarUncheckBtn, pressed && { opacity: 0.7 }]}
            >
              <RotateCcw size={12} color={colors.onErrorContainer} strokeWidth={2.2} />
              <Text allowFontScaling={true} style={s.quickBarUncheckText}>
                Desmarcar
              </Text>
            </Pressable>
          )}
          {isManuallySelected && (
            <Pressable
              onPress={() => {
                triggerHaptic('light');
                onClearSelection();
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Fechar edição da série"
              style={({ pressed }) => [s.quickBarCloseBtn, pressed && { opacity: 0.7 }]}
            >
              <X size={14} color={colors.onSurfaceVariant} strokeWidth={2.2} />
            </Pressable>
          )}
        </View>
      </View>

      {prevLabel !== null && (
        <Text allowFontScaling={true} numberOfLines={1} ellipsizeMode="tail" style={s.quickBarPrevText}>
          {prevLabel}
        </Text>
      )}

      {/* Linha principal: inputs lado a lado + botão de ação */}
      <View style={s.quickBarControlsRow}>
        <View style={s.quickBarFieldCol}>
          <Text allowFontScaling={true} style={s.quickBarFieldLabel}>
            {`Peso (${unit})`}
          </Text>
          <TextInput
            ref={weightInputRef}
            allowFontScaling={true}
            value={weightText}
            onChangeText={setWeightText}
            onFocus={() => {
              setWeightFocused(true);
              onFocusInput?.(set.id, weightInputRef.current);
            }}
            onBlur={() => setWeightFocused(false)}
            placeholder="0"
            placeholderTextColor={colors.textMuted}
            keyboardType="decimal-pad"
            returnKeyType={isMicroPause ? 'done' : 'next'}
            maxLength={7}
            selectTextOnFocus
            onSubmitEditing={() => {
              if (isMicroPause) {
                handleStartTech();
              } else {
                repsInputRef.current?.focus();
              }
            }}
            style={[s.quickBarInput, weightFocused && s.activeBoxInputFocused]}
            accessibilityLabel={`Peso em ${unit} para ${indicatorLabel}`}
          />
        </View>

        {!isMicroPause && (
          <View style={s.quickBarFieldCol}>
            <Text allowFontScaling={true} style={s.quickBarFieldLabel}>
              Reps
            </Text>
            <TextInput
              ref={repsInputRef}
              allowFontScaling={true}
              value={repsText}
              onChangeText={setRepsText}
              onFocus={() => {
                setRepsFocused(true);
                onFocusInput?.(set.id, repsInputRef.current);
              }}
              onBlur={() => setRepsFocused(false)}
              placeholder="0"
              placeholderTextColor={colors.textMuted}
              keyboardType="number-pad"
              returnKeyType="done"
              maxLength={4}
              selectTextOnFocus
              onSubmitEditing={handleConfirm}
              style={[s.quickBarInput, repsFocused && s.activeBoxInputFocused]}
              accessibilityLabel={`Repetições para ${indicatorLabel}`}
            />
          </View>
        )}

        <View style={s.quickBarActionCol}>
          {isMicroPause ? (
            <Pressable
              onPress={handleStartTech}
              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={
                isTechniqueActive
                  ? `Abrir técnica ${indicatorLabel}`
                  : isDone
                    ? `Editar blocos de ${indicatorLabel}`
                    : `Iniciar ${indicatorLabel}`
              }
              style={({ pressed }) => [
                s.quickStartTechBtn,
                pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] },
              ]}
            >
              <Play size={14} color={colors.onPrimary} fill={colors.onPrimary} />
              <Text allowFontScaling={true} numberOfLines={1} style={s.quickStartTechBtnText}>
                {isTechniqueActive ? 'Abrir' : isDone ? 'Blocos' : 'Iniciar'}
              </Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={handleConfirm}
              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
              pressRetentionOffset={16}
              accessibilityRole="button"
              accessibilityLabel={
                isDone ? `Salvar alterações da ${indicatorLabel}` : `Concluir ${indicatorLabel}`
              }
            >
              {({ pressed }) => (
                <Animated.View
                  style={[
                    s.quickConfirmBtn,
                    reducedMotion
                      ? pressStyles.transitionOpacity
                      : pressStyles.transitionPress,
                    pressed
                      ? reducedMotion
                        ? pressStyles.pressedOpacityOnly
                        : pressStyles.pressed
                      : pressStyles.idle,
                  ]}
                >
                  <Check size={20} color={colors.onPrimary} strokeWidth={2.8} />
                </Animated.View>
              )}
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
};

interface AnimatedCheckButtonProps {
  setId: string;
  done: boolean;
  reducedMotion: boolean;
  disableHeavyMotion?: boolean;
  onPress: () => void;
  accessibilityRole: 'checkbox' | 'button';
  accessibilityState?: { checked: boolean };
  accessibilityLabel: string;
}

const AnimatedCheckButton = memo(function AnimatedCheckButton({
  setId,
  done,
  reducedMotion,
  disableHeavyMotion = false,
  onPress,
  accessibilityRole,
  accessibilityState,
  accessibilityLabel,
}: AnimatedCheckButtonProps) {
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);
  const prevStateRef = useRef<{ id: string; done: boolean }>({ id: setId, done });
  const circleScaleSV = useSharedValue(1);
  const iconScaleSV = useSharedValue(1);

  useLayoutEffect(() => {
    const prev = prevStateRef.current;
    if (prev.id !== setId) {
      // Célula reciclada pela FlashList: sincroniza silenciosamente sem re-animar
      prevStateRef.current = { id: setId, done };
      cancelAnimation(circleScaleSV);
      cancelAnimation(iconScaleSV);
      circleScaleSV.set(1);
      iconScaleSV.set(1);
      return;
    }

    if (!prev.done && done && !reducedMotion && !disableHeavyMotion) {
      cancelAnimation(circleScaleSV);
      cancelAnimation(iconScaleSV);
      circleScaleSV.set(0.9);
      circleScaleSV.set(
        withSpring(1, {
          duration: 240,
          dampingRatio: 0.72,
          reduceMotion: ReduceMotion.System,
        })
      );
      iconScaleSV.set(0.82);
      iconScaleSV.set(withTiming(1, { duration: 150, easing: EASE_OUT }));
    } else if ((prev.done && !done) || reducedMotion || disableHeavyMotion) {
      cancelAnimation(circleScaleSV);
      cancelAnimation(iconScaleSV);
      circleScaleSV.set(1);
      iconScaleSV.set(1);
    }

    prevStateRef.current = { id: setId, done };
  }, [setId, done, reducedMotion, disableHeavyMotion, circleScaleSV, iconScaleSV]);

  const circleConfirmStyle = useAnimatedStyle(() => ({
    transform: [{ scale: circleScaleSV.get() }],
  }));
  const iconConfirmStyle = useAnimatedStyle(() => ({
    transform: [{ scale: iconScaleSV.get() }],
  }));

  return (
    <Pressable
      hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
      pressRetentionOffset={16}
      onPress={onPress}
      accessibilityRole={accessibilityRole}
      accessibilityState={accessibilityState}
      accessibilityLabel={accessibilityLabel}
    >
      {({ pressed }) =>
        disableHeavyMotion ? (
          <View style={[s.checkPressable, pressed && { opacity: 0.78 }]}>
            <View style={[s.checkCircle, done ? s.checkCircleDone : s.checkCirclePending]}>
              <Check
                size={17}
                color={done ? colors.onSuccess : colors.onSurfaceVariant}
                strokeWidth={done ? 3 : 2.2}
              />
            </View>
          </View>
        ) : (
          <Animated.View
            style={[
              s.checkPressable,
              reducedMotion ? pressStyles.transitionOpacity : pressStyles.transitionPress,
              pressed
                ? reducedMotion
                  ? pressStyles.pressedOpacityOnly
                  : pressStyles.pressed
                : pressStyles.idle,
            ]}
          >
            <Animated.View
              style={[
                s.checkCircle,
                done ? pressStyles.transitionCheckState : pressStyles.transitionCheckUncheck,
                done ? s.checkCircleDone : s.checkCirclePending,
                circleConfirmStyle,
              ]}
            >
              <Animated.View style={iconConfirmStyle}>
                <Check
                  size={17}
                  color={done ? colors.onSuccess : colors.onSurfaceVariant}
                  strokeWidth={done ? 3 : 2.2}
                />
              </Animated.View>
            </Animated.View>
          </Animated.View>
        )
      }
    </Pressable>
  );
});

interface SetRowProps {
  set: SetVM;
  label: string;
  state: RowState;
  previous: PreviousVM | { weightKg?: number; weight?: number; reps: number; rpe?: number | null } | null;
  target?: TargetVM | null;
  unit: Unit;
  reducedMotion: boolean;
  isNarrow?: boolean;
  disableHeavyMotion?: boolean;
  onToggle?: (id: string) => void;
  onEditWeight?: (id: string) => void;
  onEditReps?: (id: string) => void;
  onFocusInput?: (setId: string, node: any) => void;
  onActiveChange?: (setId: string, field: 'weight' | 'reps', value: any) => void;
  onOpenMenu?: (id: string) => void;
  refExerciseName?: (refExId: string) => string | undefined;
  onUpdateSubReps?: (setId: string, subReps: number[], isCompleteAll: boolean) => void;
  activeTechniqueSetId?: string | null;
  activeDockSetId?: string | null;
  onOpenTechniqueDock?: (setId: string) => void;
  hasWeightError?: boolean;
}

const SetRow = memo(function SetRow({
  set,
  label,
  state,
  previous,
  unit,
  reducedMotion,
  isNarrow = false,
  disableHeavyMotion = false,
  onToggle,
  onEditWeight,
  onEditReps,
  onFocusInput,
  onActiveChange,
  refExerciseName,
  activeTechniqueSetId,
  activeDockSetId,
  onOpenTechniqueDock,
  hasWeightError = false,
}: SetRowProps) {
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);
  const [isWeightFocused, setIsWeightFocused] = useState(false);
  const [isRepsFocused, setIsRepsFocused] = useState(false);
  const weightInputRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const repsInputRef = useRef<React.ElementRef<typeof TextInput>>(null);

  const isPrActive = Boolean(set.isPr);
  const prevPrRef = useRef<{ id: string; isPr: boolean }>({ id: set.id, isPr: isPrActive });
  const prScaleSV = useSharedValue(1);
  const prOpacitySV = useSharedValue(isPrActive ? 1 : 0);

  useLayoutEffect(() => {
    const prev = prevPrRef.current;
    if (prev.id !== set.id) {
      // Célula reciclada pela FlashList: sincroniza silenciosamente sem re-animar
      prevPrRef.current = { id: set.id, isPr: isPrActive };
      cancelAnimation(prScaleSV);
      cancelAnimation(prOpacitySV);
      prScaleSV.set(1);
      prOpacitySV.set(isPrActive ? 1 : 0);
      return;
    }

    if (!prev.isPr && isPrActive) {
      cancelAnimation(prScaleSV);
      cancelAnimation(prOpacitySV);
      prOpacitySV.set(0);
      prOpacitySV.set(withTiming(1, { duration: 150, easing: EASE_OUT }));
      if (reducedMotion) {
        prScaleSV.set(1);
      } else {
        prScaleSV.set(0.85);
        prScaleSV.set(
          withSpring(1, {
            duration: 260,
            dampingRatio: 0.75,
            reduceMotion: ReduceMotion.System,
          })
        );
      }
    } else if (prev.isPr && !isPrActive) {
      cancelAnimation(prScaleSV);
      cancelAnimation(prOpacitySV);
      prScaleSV.set(1);
      prOpacitySV.set(0);
    }

    prevPrRef.current = { id: set.id, isPr: isPrActive };
  }, [set.id, isPrActive, reducedMotion, prScaleSV, prOpacitySV]);

  const prBadgeAnimatedStyle = useAnimatedStyle(() => ({
    opacity: prOpacitySV.get(),
    transform: [{ scale: prScaleSV.get() }],
  }));

  const resolvedActiveTechniqueSetId = activeTechniqueSetId ?? activeDockSetId ?? null;
  const hasActiveTechnique = resolvedActiveTechniqueSetId !== null;
  const isTechniqueActive = resolvedActiveTechniqueSetId === set.id;

  const done = state === 'done';
  // Sempre que activeTechniqueSetId !== null, nenhuma série normal recebe destaque de série ativa
  const current = !hasActiveTechnique && state === 'current';
  const isThreeLetters = label.length >= 3;

  const setType = (set.type ||
    (set.isWarmup ? 'warmup' : set.isFailure ? 'failure' : 'normal')) as string;

  // 1. Anterior: "Última vez: 80 kg × 8"
  const prevLabel = formatPreviousSetLabel(previous, unit);

  // 2. Meta: formatRepsTarget e esforço (trunca refExerciseName com segurança)
  const isAdvanced = isMicroPauseTechnique(setType);
  const repsTarget = formatRepsTarget(set);
  const refExerciseId = set.effortRefExerciseId ?? set.effort_ref_exercise_id;
  const rawRefName = refExerciseId ? refExerciseName?.(refExerciseId) : undefined;
  const refName =
    rawRefName && rawRefName.length > (isNarrow ? 18 : 26)
      ? `${rawRefName.slice(0, isNarrow ? 17 : 25)}…`
      : rawRefName;
  const rawEffort =
    setType === 'normal' || setType === 'warmup' || setType === 'drop' || isAdvanced || (!setType && !set.isWarmup && !set.isFailure)
      ? (setType === 'drop' ? formatTarget(set, unit, refName) : formatEffort(set, unit, refName))
      : '';
  const effort = rawEffort.replace(/\s*da anterior$/i, '');

  const isManualDrop = setType === 'drop' && Boolean(set.manual_weight || (set as any).manualWeight);
  const rawWeight = set.weightKg ?? (set as any).weight;
  const displayWeight =
    rawWeight !== null && rawWeight !== undefined && Number.isFinite(Number(rawWeight))
      ? formatWeight(Math.max(0, Number(rawWeight)), unit)
      : '';

  const subReps = parseSubReps(set.sub_reps ?? set.subReps);
  const totalSubReps = sumSubReps(subReps);

  const isMicroPause = isAdvanced; // cluster, muscle_round, myo_reps, rest_pause
  const isCompleted = done || Boolean(set.completed);

  // Estado dos 3 modos de micro-pausa
  const rawCfg = set.technique_config ?? set.techniqueConfig;
  const fixedTotalBlocks =
    setType === 'cluster'
      ? (parseTechniqueConfig<ClusterConfig>('cluster', rawCfg) || DEFAULT_CLUSTER_CONFIG).blocks
      : setType === 'muscle_round'
        ? (parseTechniqueConfig<MuscleRoundConfig>('muscle_round', rawCfg) || DEFAULT_MUSCLE_ROUND_CONFIG).blocks
        : null;
  const currentBlockNumber =
    fixedTotalBlocks !== null
      ? Math.min(subReps.length + 1, fixedTotalBlocks)
      : subReps.length + 1;
  const inProgressLabel =
    subReps.length === 0
      ? 'Em andamento'
      : fixedTotalBlocks !== null
        ? `Bloco ${currentBlockNumber}/${fixedTotalBlocks}`
        : `Bloco ${currentBlockNumber}`;

  const rawCompletedTotal = subReps.length > 0 ? totalSubReps : (set.reps ?? 0);
  const completedTotalReps = Number.isFinite(Number(rawCompletedTotal))
    ? Math.max(0, Math.round(Number(rawCompletedTotal)))
    : 0;
  const completedTotalLabel = formatNumberBR(completedTotalReps);

  // Non-micro-pause display reps (sanitizado)
  const displayReps =
    !isMicroPause
      ? set.reps !== null && set.reps !== undefined && Number.isFinite(Number(set.reps))
        ? String(Math.max(0, Math.round(Number(set.reps))))
        : ''
      : '';
  const numericWeight = rawWeight !== null && rawWeight !== undefined ? Number(rawWeight) : NaN;
  const normalizedDisplayWeight =
    !Number.isFinite(numericWeight) || numericWeight <= 0 || displayWeight === '—'
      ? ''
      : displayWeight;

  const [localWeightText, setLocalWeightText] = useState(normalizedDisplayWeight);
  const [localRepsText, setLocalRepsText] = useState(displayReps);

  useEffect(() => {
    if (!isWeightFocused) {
      setLocalWeightText(normalizedDisplayWeight);
    }
  }, [set.id, normalizedDisplayWeight, isWeightFocused]);

  useEffect(() => {
    if (!isRepsFocused) {
      setLocalRepsText(displayReps);
    }
  }, [set.id, displayReps, isRepsFocused]);

  const colWeightStyle = isNarrow ? s.activeColWeightNarrow : s.activeColWeight;
  const colRepsStyle = isNarrow ? s.activeColRepsNarrow : s.activeColReps;
  const colCheckStyle = isNarrow ? s.activeColCheckNarrow : s.activeColCheck;
  const colTechStyle = isNarrow ? s.activeColTechniqueNarrow : s.activeColTechnique;

  const highlightLayers = [
    { key: 'done', active: done && !current && !isTechniqueActive, layerStyle: s.activeRowDone },
    { key: 'current', active: current, layerStyle: s.activeRowCurrent },
    { key: 'dock', active: isTechniqueActive, layerStyle: s.activeRowDockActive },
  ];

  return (
    <View
      style={[
        s.activeRow,
        isNarrow && s.activeRowNarrow,
        disableHeavyMotion && done && !current && !isTechniqueActive && s.activeRowDone,
        disableHeavyMotion && current && s.activeRowCurrent,
        disableHeavyMotion && isTechniqueActive && s.activeRowDockActive,
      ]}
    >
      {/* Camadas absolutas de destaque para animar apenas opacity e scale sem causar reflow */}
      {!disableHeavyMotion && highlightLayers.map((layer) => (
        <Animated.View
          key={layer.key}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            s.layerFill,
            layer.layerStyle,
            pressStyles.transitionStateOpacity,
            layer.active
              ? pressStyles.stateVisible
              : pressStyles.stateHiddenOpacityOnly,
          ]}
        />
      ))}
      {/* 1. SÉRIE BADGE */}
      <View style={s.activeColSerie}>
        {isMicroPause ? (
          <Pressable
            onPress={() => {
              const info = MICRO_PAUSE_INFO[setType];
              if (!info) return;
              triggerHaptic('light');
              Alert.alert(info.title, info.body);
            }}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel={`Explicação da técnica ${MICRO_PAUSE_INFO[setType]?.title ?? label}`}
            style={({ pressed }) => [
              s.previewBadgeBase,
              isThreeLetters && s.badgeThreeLetters,
              setType === 'cluster' && s.badgeCluster,
              setType === 'muscle_round' && s.badgeMuscleRound,
              setType === 'myo_reps' && s.badgeMyoReps,
              setType === 'rest_pause' && s.badgeRestPause,
              pressed && { opacity: 0.8 },
            ]}
          >
            <Text
              allowFontScaling={true}
              numberOfLines={1}
              style={[
                s.previewBadgeText,
                isThreeLetters && s.badgeTextThreeLetters,
                setType === 'cluster' && s.badgeTextCluster,
                setType === 'muscle_round' && s.badgeTextMuscleRound,
                setType === 'myo_reps' && s.badgeTextMyoReps,
                setType === 'rest_pause' && s.badgeTextRestPause,
              ]}
            >
              {label}
            </Text>
          </Pressable>
        ) : (
          <View
            style={[
              s.previewBadgeBase,
              isThreeLetters && s.badgeThreeLetters,
              setType === 'warmup' && s.badgeWarmup,
              setType === 'failure' && s.badgeFailure,
              setType === 'drop' && s.badgeDrop,
              (setType === 'normal' || (!setType && !set.isWarmup)) && s.badgeNormal,
            ]}
          >
            <Text
              allowFontScaling={true}
              numberOfLines={1}
              style={[
                s.previewBadgeText,
                isThreeLetters && s.badgeTextThreeLetters,
                setType === 'warmup' && s.badgeTextWarmup,
                setType === 'failure' && s.badgeTextFailure,
                setType === 'drop' && s.badgeTextDrop,
                (setType === 'normal' || (!setType && !set.isWarmup)) && s.badgeTextNormal,
              ]}
            >
              {label}
            </Text>
          </View>
        )}
        {(Boolean(set.is_session_only) || isPrActive) && (
          <View style={s.badgeSubRow}>
            {Boolean(set.is_session_only) && (
              <Text
                allowFontScaling={true}
                maxFontSizeMultiplier={1.2}
                numberOfLines={1}
                style={s.sessionOnlyTag}
              >
                Extra
              </Text>
            )}
            {isPrActive && (
              <Animated.View
                style={[s.prDot, prBadgeAnimatedStyle]}
                accessibilityLabel="Novo recorde"
              >
                <Trophy size={9} color={colors.onPr} strokeWidth={2.6} />
                <Text allowFontScaling={false} style={s.prBadgeText}>
                  PR
                </Text>
              </Animated.View>
            )}
          </View>
        )}
      </View>

      {/* 2. META E ANTERIOR */}
      {isMicroPause && isCompleted ? (
        <Pressable
          onPress={() => {
            triggerHaptic('light');
            onOpenTechniqueDock?.(set.id);
          }}
          hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
          style={({ pressed }) => [
            s.activeColMeta,
            isNarrow && s.activeColMetaNarrow,
            pressed && { opacity: 0.78 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={`${effort || repsTarget}, ${repsTarget}${
            subReps.length > 0 ? `, Feito: ${formatSubRepsCompact(subReps)}` : ''
          }. Tocar para revisar ou editar blocos da série ${label}`}
        >
          <Text allowFontScaling={true} numberOfLines={2} ellipsizeMode="tail" style={s.activeStatPrimary}>
            {effort || repsTarget}
          </Text>
          <Text allowFontScaling={true} numberOfLines={2} style={s.activeStatMetaLine}>
            {repsTarget}
          </Text>
          {subReps.length > 0 ? (
            <Text
              allowFontScaling={true}
              numberOfLines={2}
              ellipsizeMode="tail"
              style={s.activeStatBlocks}
            >
              {`Feito: ${formatSubRepsCompact(subReps)}`}
            </Text>
          ) : prevLabel !== null ? (
            <Text allowFontScaling={true} numberOfLines={2} style={s.activeStatPrev}>
              {prevLabel}
            </Text>
          ) : null}
        </Pressable>
      ) : (
        <View style={[s.activeColMeta, isNarrow && s.activeColMetaNarrow]}>
          {isMicroPause ? (
            <>
              <Text allowFontScaling={true} numberOfLines={2} ellipsizeMode="tail" style={s.activeStatPrimary}>
                {effort || repsTarget}
              </Text>
              <Text allowFontScaling={true} numberOfLines={2} style={s.activeStatMetaLine}>
                {repsTarget}
              </Text>
              {prevLabel !== null && (
                <Text allowFontScaling={true} numberOfLines={2} style={s.activeStatPrev}>
                  {prevLabel}
                </Text>
              )}
              {hasWeightError && (
                <Text allowFontScaling={true} numberOfLines={1} style={s.weightErrorText}>
                  Informe a carga
                </Text>
              )}
            </>
          ) : (
            <>
              <Text allowFontScaling={true} numberOfLines={2} ellipsizeMode="tail" style={s.activeStatPrimary}>
                {repsTarget}
                {Boolean(effort) && (
                  <Text allowFontScaling={true} style={s.metaEffortInline}>{` • ${effort}`}</Text>
                )}
              </Text>
              {prevLabel !== null && (
                <Text allowFontScaling={true} numberOfLines={2} style={s.activeStatPrev}>
                  {prevLabel}
                </Text>
              )}
              {hasWeightError && (
                <Text allowFontScaling={true} numberOfLines={1} style={s.weightErrorText}>
                  Informe a carga
                </Text>
              )}
            </>
          )}
        </View>
      )}

      {/* 3. CARGA (kg ou lb) */}
      <View style={colWeightStyle}>
        <TextInput
          ref={weightInputRef}
          allowFontScaling={true}
          value={isWeightFocused ? localWeightText : normalizedDisplayWeight}
          onChangeText={(val) => {
            setLocalWeightText(val);
            onActiveChange?.(set.id, 'weight', val);
          }}
          onFocus={() => {
            setLocalWeightText(normalizedDisplayWeight);
            setIsWeightFocused(true);
            onEditWeight?.(set.id);
            onFocusInput?.(set.id, weightInputRef.current);
          }}
          onBlur={() => setIsWeightFocused(false)}
          placeholder="0"
          placeholderTextColor={colors.onSurfaceVariant}
          keyboardType="decimal-pad"
          returnKeyType="next"
          maxLength={7}
          onSubmitEditing={() => repsInputRef.current?.focus()}
          selectTextOnFocus
          style={[
            s.activeBoxInput,
            isWeightFocused && s.activeBoxInputFocused,
            done && s.activeBoxInputDone,
            isManualDrop && s.activeBoxInputManualDrop,
            hasWeightError && s.activeBoxInputError,
          ]}
          accessibilityLabel={`Carga ${displayWeight} ${unit}`}
        />
      </View>

      {/* 4 & 5. REPS + AÇÃO */}
      {isMicroPause ? (
        <View style={colTechStyle}>
          {isCompleted ? (
            <View style={s.techniqueCompletedRow}>
              <View style={colRepsStyle}>
                <Pressable
                  onPress={() => {
                    triggerHaptic('light');
                    onOpenTechniqueDock?.(set.id);
                  }}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  style={({ pressed }) => [
                    s.microPauseTotalBtn,
                    pressed && { opacity: 0.8 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`${
                    completedTotalReps === 1
                      ? '1 repetição concluída'
                      : `${completedTotalLabel} repetições concluídas`
                  }, tocar para editar blocos da série ${label}`}
                >
                  <Text allowFontScaling={true} numberOfLines={1} style={s.microPauseTotalText}>
                    {completedTotalLabel}
                  </Text>
                </Pressable>
              </View>
              <View style={colCheckStyle}>
                <AnimatedCheckButton
                  setId={set.id}
                  done={true}
                  reducedMotion={reducedMotion}
                  disableHeavyMotion={disableHeavyMotion}
                  onPress={() => {
                    triggerHaptic('light');
                    onOpenTechniqueDock?.(set.id);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Série ${label} concluída com ${
                    completedTotalReps === 1 ? '1 repetição' : `${completedTotalLabel} repetições`
                  }, tocar para editar`}
                />
              </View>
            </View>
          ) : (
            <View style={s.techniqueSlot}>
              {!isTechniqueActive ? (
                <Pressable
                  onPress={() => {
                    triggerHaptic('medium');
                    onOpenTechniqueDock?.(set.id);
                  }}
                  hitSlop={4}
                  pressRetentionOffset={16}
                  style={s.techniqueFillBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`Iniciar ${effort || 'técnica'} na série ${label}`}
                >
                  {({ pressed }) => (
                    <Animated.View
                      style={[
                        s.techniqueStartBtn,
                        reducedMotion
                          ? pressStyles.transitionOpacity
                          : pressStyles.transitionPress,
                        pressed
                          ? reducedMotion
                            ? pressStyles.pressedOpacityOnly
                            : pressStyles.pressed
                          : pressStyles.idle,
                      ]}
                    >
                      <Play size={12} color={colors.onSurface} fill={colors.onSurface} />
                      <Text allowFontScaling={true} numberOfLines={1} style={s.techniqueStartBtnText}>
                        Iniciar
                      </Text>
                    </Animated.View>
                  )}
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => {
                    triggerHaptic('light');
                    onOpenTechniqueDock?.(set.id);
                  }}
                  hitSlop={4}
                  pressRetentionOffset={16}
                  style={s.techniqueFillBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`${inProgressLabel}, abrir controles da técnica para série ${label}`}
                >
                  {({ pressed }) => (
                    <Animated.View
                      style={[
                        s.techniqueProgressBtn,
                        reducedMotion
                          ? pressStyles.transitionOpacity
                          : pressStyles.transitionPress,
                        pressed
                          ? reducedMotion
                            ? pressStyles.pressedOpacityOnly
                            : pressStyles.pressed
                          : pressStyles.idle,
                      ]}
                    >
                      <Timer size={13} color={colors.onPrimaryContainer} strokeWidth={2.2} />
                      <Text
                        allowFontScaling={true}
                        numberOfLines={2}
                        style={s.techniqueProgressBtnText}
                      >
                        {inProgressLabel}
                      </Text>
                    </Animated.View>
                  )}
                </Pressable>
              )}
            </View>
          )}
        </View>
      ) : (
        <>
          {/* 4. REPS normal */}
          <View style={colRepsStyle}>
            <TextInput
              ref={repsInputRef}
              allowFontScaling={true}
              value={isRepsFocused ? localRepsText : displayReps}
              onChangeText={(val) => {
                const digits = val.replace(/[^0-9]/g, '');
                setLocalRepsText(digits);
                onActiveChange?.(set.id, 'reps', digits);
              }}
              onFocus={() => {
                setLocalRepsText(displayReps);
                setIsRepsFocused(true);
                onEditReps?.(set.id);
                onFocusInput?.(set.id, repsInputRef.current);
              }}
              onBlur={() => setIsRepsFocused(false)}
              placeholder="0"
              placeholderTextColor={colors.onSurfaceVariant}
              keyboardType="numeric"
              returnKeyType="done"
              maxLength={4}
              selectTextOnFocus
              style={[
                s.activeBoxInput,
                isRepsFocused && s.activeBoxInputFocused,
                done && s.activeBoxInputDone,
              ]}
              accessibilityLabel={
                displayReps === '1'
                  ? '1 repetição'
                  : `${displayReps || '0'} repetições`
              }
            />
          </View>

          {/* 5. AÇÃO (Checkmark ✓) */}
          <View style={colCheckStyle}>
            <AnimatedCheckButton
              setId={set.id}
              done={done}
              reducedMotion={reducedMotion}
              disableHeavyMotion={disableHeavyMotion}
              onPress={() => {
                triggerHaptic(done ? 'light' : 'success');
                onToggle?.(set.id);
              }}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: done }}
              accessibilityLabel={done ? `Desmarcar série ${label}` : `Concluir série ${label}`}
            />
          </View>
        </>
      )}
    </View>
  );
});

const pressStyles = css.create({
  transitionPress: {
    transitionProperty: ['transform', 'opacity'],
    transitionDuration: PRESS_DURATION,
    transitionTimingFunction: EASE_OUT_CSS,
  },
  transitionOpacity: {
    transitionProperty: 'opacity',
    transitionDuration: PRESS_DURATION,
    transitionTimingFunction: EASE_OUT_CSS,
  },
  transitionCheckState: {
    transitionProperty: ['backgroundColor', 'opacity'],
    transitionDuration: CHECK_STATE_DURATION,
    transitionTimingFunction: EASE_OUT_CSS,
  },
  transitionCheckUncheck: {
    transitionProperty: ['backgroundColor', 'opacity'],
    transitionDuration: CHECK_UNCHECK_DURATION,
    transitionTimingFunction: EASE_OUT_CSS,
  },
  transitionStateOpacity: {
    transitionProperty: 'opacity',
    transitionDuration: ROW_STATE_DURATION,
    transitionTimingFunction: EASE_OUT_CSS,
  },
  idle: {
    opacity: 1,
    transform: [{ scale: 1 }],
  },
  stateVisible: {
    opacity: 1,
  },
  stateHiddenOpacityOnly: {
    opacity: 0,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.96 }],
  },
  pressedOpacityOnly: {
    opacity: 0.82,
    transform: [{ scale: 1 }],
  },
});

const makeStyles = (colors: ThemeColors, theme: ThemeDefinition) =>
  StyleSheet.create({
  tableContainer: {
    width: '100%',
  },

  // --------------------------------------------------------------------------
  // Prévia (3 Colunas: Série | Meta | Ação)
  // --------------------------------------------------------------------------
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 24,
    paddingHorizontal: 4,
    marginBottom: 4,
  },
  previewColSerie: {
    width: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewColMeta: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  previewColAction: {
    width: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewRowsContainer: {
    gap: 4,
  },
  previewRowWrap: {
    borderRadius: 8,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 8,
    minHeight: 48,
  },
  previewRowPressed: {
    backgroundColor: withAlpha(colors.onSurface, 0.05),
  },
  previewBadgeBase: {
    minWidth: 28,
    height: 26,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeThreeLetters: {
    minWidth: 38,
    paddingHorizontal: 4,
  },
  previewBadgeText: {
    fontSize: 12,
    fontFamily: F.numberBold,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
  },
  badgeTextThreeLetters: {
    fontSize: 12,
  },
  badgeWarmup: {
    backgroundColor: withAlpha(colors.primary, 0.15),
  },
  badgeTextWarmup: {
    color: colors.primaryText,
  },
  badgeFailure: {
    backgroundColor: withAlpha(colors.error, 0.15),
  },
  badgeTextFailure: {
    color: colors.error,
  },
  badgeDrop: {
    backgroundColor: colors.techniquePlumContainer,
  },
  badgeTextDrop: {
    color: colors.techniquePlum,
  },
  badgeCluster: {
    backgroundColor: colors.primaryContainer,
  },
  badgeTextCluster: {
    color: colors.onPrimaryContainer,
  },
  badgeMuscleRound: {
    backgroundColor: colors.techniquePlumContainer,
  },
  badgeTextMuscleRound: {
    color: colors.techniquePlum,
  },
  badgeMyoReps: {
    backgroundColor: colors.successContainer,
  },
  badgeTextMyoReps: {
    color: colors.successText,
  },
  badgeRestPause: {
    backgroundColor: colors.errorContainer,
  },
  badgeTextRestPause: {
    color: colors.onErrorContainer,
  },
  badgeNormal: {
    backgroundColor: colors.surfaceContainerHigh,
  },
  badgeTextNormal: {
    color: colors.onSurface,
  },
  previewMetaPrimary: {
    fontFamily: F.numberBold,
    fontSize: 13.5,
    color: colors.onSurface,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  previewMetaSub: {
    fontFamily: F.body,
    fontSize: 12,
    color: colors.onSurfaceVariant,
    lineHeight: 16,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  previewMenuBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // --------------------------------------------------------------------------
  // Menu Contextual Modal
  // --------------------------------------------------------------------------
  menuModalOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  menuModalScroll: {
    maxHeight: '80%',
    flexGrow: 0,
  },
  menuModalContent: {
    minWidth: 220,
    maxWidth: '85%',
    backgroundColor: colors.surfaceContainer,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.outline,
    paddingVertical: 6,
    shadowColor: colors.onPrimary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 12,
  },
  emptyTableBox: {
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTableText: {
    fontFamily: F.body,
    fontSize: 12.5,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    minHeight: 48,
  },
  menuItemPressed: {
    backgroundColor: withAlpha(colors.onSurface, 0.08),
  },
  menuItemDisabled: {
    opacity: 0.4,
  },
  menuItemText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurface,
  },
  menuItemTextDisabled: {
    color: colors.onSurfaceVariant,
  },
  menuDivider: {
    height: 1,
    backgroundColor: colors.surfaceContainerHigh,
    marginVertical: 4,
  },
  menuItemDangerPressed: {
    backgroundColor: withAlpha(colors.error, 0.15),
  },
  menuItemDangerText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.error,
  },

  // --------------------------------------------------------------------------
  // Ativo (5 Colunas Folgadas: Série | Meta e anterior | kg/lb | Reps | ✓)
  // --------------------------------------------------------------------------
  activeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 28,
    paddingHorizontal: 4,
    marginBottom: 4,
  },
  activeHeaderNarrow: {
    paddingHorizontal: 2,
  },
  activeRowsContainer: {
    gap: 6,
  },
  activeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: 10,
    minHeight: 54,
  },
  activeRowNarrow: {
    paddingHorizontal: 2,
  },
  activeRowDone: {
    backgroundColor: withAlpha(colors.primary, 0.06),
  },
  activeRowCurrent: {
    backgroundColor: colors.primaryContainer,
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
    borderRadius: 10,
  },
  activeRowDockActive: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderColor: withAlpha(colors.primary, 0.45),
    borderLeftColor: colors.primary,
    backgroundColor: withAlpha(colors.primary, 0.08),
  },
  activeColSerie: {
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeColMeta: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 6,
    justifyContent: 'center',
  },
  activeColMetaNarrow: {
    paddingHorizontal: 4,
  },
  activeColWeight: {
    width: 58,
    paddingHorizontal: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeColWeightNarrow: {
    width: 56,
    paddingHorizontal: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeColReps: {
    width: 50,
    paddingHorizontal: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeColRepsNarrow: {
    width: 48,
    paddingHorizontal: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeColCheck: {
    width: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeColCheckNarrow: {
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeColTechnique: {
    width: 98,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeColTechniqueNarrow: {
    width: 92,
    alignItems: 'center',
    justifyContent: 'center',
  },
  techniqueSlot: {
    width: '100%',
    minHeight: 46,
    justifyContent: 'center',
  },
  techniqueFillBtn: {
    width: '100%',
    minHeight: 46,
    justifyContent: 'center',
  },
  layerFill: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  techniqueCompletedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
  },
  checkAllHeaderBtn: {
    minWidth: 44,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  checkAllHeaderText: {
    fontFamily: F.bodyMedium,
    fontSize: 12,
    color: colors.onSurfaceVariant,
    lineHeight: 14,
  },
  checkAllHeaderTextDone: {
    color: colors.primaryText,
    fontWeight: '700',
  },
  activeStatPrimary: {
    fontFamily: F.numberBold,
    fontSize: 12.5,
    color: colors.onSurface,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  activeStatMetaLine: {
    fontFamily: F.bodyMedium,
    fontSize: 12,
    color: colors.onSurfaceVariant,
    lineHeight: 16,
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  metaEffortInline: {
    fontFamily: F.body,
    fontSize: 12,
    color: colors.onSurfaceVariant,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  activeStatBlocks: {
    fontFamily: F.numberBold,
    fontSize: 12,
    color: colors.successText,
    fontVariant: ['tabular-nums'],
    lineHeight: 16,
    marginTop: 2,
  },
  activeStatPrev: {
    fontFamily: F.body,
    fontSize: 12,
    color: colors.onSurfaceVariant,
    lineHeight: 16,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  badgeSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    marginTop: 3,
  },
  sessionOnlyTag: {
    fontSize: 10,
    fontFamily: F.bodyMedium,
    color: colors.onPrimaryContainer,
    fontWeight: '700',
    textAlign: 'center',
  },
  activeBoxInput: {
    width: '100%',
    minHeight: 46,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: theme.isDark ? colors.transparent : colors.outlineVariant,
    borderRadius: 8,
    textAlign: 'center',
    fontSize: 14,
    fontFamily: F.numberBold,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  activeBoxInputFocused: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceContainerHighest,
  },
  activeBoxInputDone: {
    opacity: 0.9,
  },
  activeBoxInputManualDrop: {
    borderColor: colors.techniquePlum,
    borderWidth: 1.5,
    backgroundColor: withAlpha(colors.techniquePlum, 0.12),
  },
  activeBoxInputError: {
    borderColor: colors.error,
    borderWidth: 1.5,
    backgroundColor: colors.errorContainer,
  },
  weightErrorText: {
    fontFamily: F.bodyMedium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.error,
    marginTop: 2,
  },
  techniqueStartBtn: {
    width: '100%',
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outline,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  techniqueStartBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurface,
  },
  techniqueProgressBtn: {
    width: '100%',
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: colors.primaryContainer,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  techniqueProgressBtnText: {
    flexShrink: 1,
    textAlign: 'center',
    fontFamily: F.numberBold,
    fontSize: 12,
    color: colors.onPrimaryContainer,
    fontVariant: ['tabular-nums'],
  },
  microPauseTotalBtn: {
    width: '100%',
    minHeight: 46,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outline,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    paddingVertical: 4,
  },
  microPauseTotalText: {
    fontSize: 13,
    fontFamily: F.numberBold,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  checkPressable: {
    width: 44,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCirclePending: {
    backgroundColor: colors.surfaceContainerHigh,
  },
  checkCircleDone: {
    backgroundColor: colors.success,
  },
  headText: {
    fontFamily: F.bodyMedium,
    fontSize: 12,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
  prDot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 5,
    minHeight: 15,
    borderRadius: 8,
    backgroundColor: colors.pr,
  },
  prBadgeText: {
    fontFamily: F.bodyMedium,
    fontWeight: '700',
    fontSize: 9,
    lineHeight: 11,
    color: colors.onPr,
    letterSpacing: 0.3,
  },

  // --------------------------------------------------------------------------
  // Modo Rápido (Linhas compactas somente leitura + Barra de Registro Rápido)
  // --------------------------------------------------------------------------
  quickHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 26,
    paddingHorizontal: 4,
    marginBottom: 4,
  },
  quickHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
    minWidth: 96,
  },
  quickHeaderResultText: {
    textAlign: 'right',
  },
  quickCheckAllBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  quickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 10,
    minHeight: 48,
    gap: 6,
  },
  quickColMeta: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 4,
    justifyContent: 'center',
  },
  quickColResult: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    minWidth: 82,
    maxWidth: 132,
  },
  quickResultDonePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quickResultDoneText: {
    fontFamily: F.numberBold,
    fontSize: 13.5,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
  },
  quickDoneCheckBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickResultTechActive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryContainer,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  quickResultTechActiveText: {
    fontFamily: F.numberBold,
    fontSize: 11.5,
    color: colors.onPrimaryContainer,
    fontVariant: ['tabular-nums'],
  },
  quickResultPendingText: {
    fontFamily: F.number,
    fontSize: 14,
    color: colors.textMuted,
    paddingRight: 4,
  },
  quickBarContainer: {
    marginTop: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    gap: 8,
  },
  quickBarContainerNarrow: {
    padding: 8,
    gap: 6,
  },
  quickBarTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  quickBarIndicatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  quickBarDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary,
  },
  quickBarIndicatorText: {
    fontFamily: F.bodyMedium,
    fontSize: 12.5,
    color: colors.onSurfaceVariant,
    flexShrink: 1,
  },
  quickBarPrevText: {
    fontFamily: F.body,
    fontSize: 12,
    lineHeight: 15,
    color: colors.onSurfaceVariant,
    fontVariant: ['tabular-nums'],
  },
  quickBarEditingBadge: {
    backgroundColor: colors.primaryContainer,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  quickBarEditingBadgeText: {
    fontFamily: F.bodyMedium,
    fontSize: 10.5,
    color: colors.onPrimaryContainer,
  },
  quickBarTopActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quickBarUncheckBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: colors.errorContainer,
  },
  quickBarUncheckText: {
    fontFamily: F.bodyMedium,
    fontSize: 11.5,
    color: colors.onErrorContainer,
  },
  quickBarCloseBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceContainerHigh,
  },
  quickBarControlsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  quickBarFieldCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  quickBarFieldLabel: {
    fontFamily: F.bodyMedium,
    fontSize: 11,
    color: colors.onSurfaceVariant,
    paddingLeft: 2,
  },
  quickBarInput: {
    width: '100%',
    height: 44,
    backgroundColor: colors.surfaceContainerHighest,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: 10,
    textAlign: 'center',
    fontSize: 15,
    fontFamily: F.numberBold,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  quickBarActionCol: {
    justifyContent: 'flex-end',
  },
  quickConfirmBtn: {
    width: 52,
    height: 44,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickStartTechBtn: {
    minWidth: 108,
    height: 44,
    borderRadius: 10,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
  },
  quickStartTechBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.onPrimary,
  },
});
