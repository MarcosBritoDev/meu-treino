import React, { memo, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  css,
  cubicBezier,
  Easing,
  FadeIn,
  FadeInDown,
  LinearTransition,
  ReduceMotion,
  useReducedMotion,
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
} from 'lucide-react-native';
import { colors } from '../../theme/colors';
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
  getSetDisplayLabel,
  canPerformSetAction,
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
const ROW_STATE_DURATION = '180ms';
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_OUT_CSS = cubicBezier(0.23, 1, 0.32, 1);

const ROW_ENTER = FadeInDown.duration(220)
  .easing(EASE_OUT)
  .withInitialValues({ opacity: 0, transform: [{ translateY: 8 }] })
  .reduceMotion(ReduceMotion.System);
const ROW_ENTER_REDUCED = FadeIn.duration(160)
  .easing(EASE_OUT)
  .reduceMotion(ReduceMotion.Never);
const ROW_LAYOUT = LinearTransition.duration(200)
  .easing(EASE_OUT)
  .reduceMotion(ReduceMotion.System);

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
  onActiveChange?: (setId: string, field: 'weight' | 'reps', value: any) => void;
  onOpenMenu?: (setId: string) => void;
  onAddSet?: () => void;
  onSwapExercise?: () => void;
  onOpenExerciseOptions?: () => void;
  onUpdateSubReps?: (setId: string, subReps: number[], isCompleteAll: boolean) => void;
  activeTechniqueSetId?: string | null;
  activeDockSetId?: string | null;
  onOpenTechniqueDock?: (setId: string) => void;
}

export function SetTable(p: SetTableProps) {
  const mode = p.mode ?? 'active';
  const [activeMenuSetId, setActiveMenuSetId] = useState<string | null>(null);
  const activeTechniqueSetId = p.activeTechniqueSetId ?? p.activeDockSetId ?? null;
  const reducedMotion = useReducedMotion();

  // Rastreia IDs já montados para animar apenas novas séries inseridas após o mount inicial
  const hasMountedRef = useRef(false);
  const knownSetIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    hasMountedRef.current = true;
    knownSetIdsRef.current = new Set(p.sets.map((item) => item.id));
  }, [p.sets]);

  const rowEntering = reducedMotion ? ROW_ENTER_REDUCED : ROW_ENTER;
  const rowLayout = reducedMotion ? undefined : ROW_LAYOUT;
  const isNewRow = (setId: string) =>
    hasMountedRef.current && !knownSetIdsRef.current.has(setId);

  // ==========================================================================
  // 1. MODO PRÉVIA (3 COLUNAS LIMPAS: Série | Meta | ⋮ — SEM PESO, SEM DUPLICATA)
  // ==========================================================================
  if (mode === 'preview') {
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
        <View style={s.previewRowsContainer}>
          {p.sets.map((set, i) => {
            const badgeLabel = getSetDisplayLabel(p.sets, i);
            const setType = (set.type ||
              (set.isWarmup ? 'warmup' : set.isFailure ? 'failure' : 'normal')) as string;
            const repsTarget = formatRepsTarget(set);
            const refExerciseId = set.effortRefExerciseId ?? set.effort_ref_exercise_id;
            const refName = refExerciseId
              ? p.refExerciseName?.(refExerciseId)
              : undefined;
            const isAdvanced = isMicroPauseTechnique(setType);
            const rawEffort =
              setType === 'normal' || setType === 'drop' || isAdvanced || (!setType && !set.isWarmup && !set.isFailure)
                ? formatTarget(set, p.unit, refName)
                : '';
            const effort = rawEffort.replace(/\s*da anterior$/i, '');

            const isNew = isNewRow(set.id);

            return (
              <Animated.View
                key={set.id}
                entering={isNew ? rowEntering : undefined}
                layout={rowLayout}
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
                    {(() => {
                      const isThreeLetters = badgeLabel.length >= 3;
                      return (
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
                      );
                    })()}
                  </View>

                  {/* 2. META (Reps em destaque Outfit tabular + Esforço em subtexto) */}
                  <View style={s.previewColMeta}>
                    <Text allowFontScaling={true} style={s.previewMetaPrimary}>
                      {repsTarget}
                    </Text>
                    {Boolean(effort) && (
                      <Text allowFontScaling={true} style={s.previewMetaSub}>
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
          })}
        </View>

        {/* Menu Contextual Modal para Ações da Série (Duplicar, Mover, Remover) */}
        {activeMenuSetId !== null && (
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
              <View style={s.menuModalContent}>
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
                  <Copy size={16} color="#E5E5EA" />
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
                    color={!canMoveUp ? '#525257' : '#E5E5EA'}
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
                    color={!canMoveDown ? '#525257' : '#E5E5EA'}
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
                    color={!canRemove ? '#525257' : '#FF6B6B'}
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
              </View>
            </Pressable>
          </Modal>
        )}
      </View>
    );
  }

  // ==========================================================================
  // 2. MODO ATIVO (5 COLUNAS FOLGADAS: Série | Meta e anterior | kg/lb | Reps | ✓)
  // ==========================================================================
  const states = rowStates(
    p.sets.map((s) => ({ completedAt: s.completedAt ?? null }))
  );
  const previousList = p.previous ?? [];
  const allCompleted =
    p.sets.length > 0 &&
    p.sets.every(
      (s) => Boolean(s.completed || (s.completedAt !== null && s.completedAt !== undefined))
    );

  return (
    <View style={s.tableContainer}>
      {/* CABEÇALHO DE 5 COLUNAS FOLGADAS */}
      <View style={s.activeHeader}>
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
          style={[s.headText, s.activeColMeta, { textAlign: 'left' }]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          Meta e anterior
        </Text>
        <Text
          allowFontScaling={true}
          style={[s.headText, s.activeColWeight]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {p.unit}
        </Text>
        <Text
          allowFontScaling={true}
          style={[s.headText, s.activeColReps]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          Reps
        </Text>
        <View style={s.activeColCheck}>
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
              color={allCompleted && p.sets.length > 0 ? colors.primary : colors.onSurfaceVariant}
              strokeWidth={2.4}
            />
            <Text
              allowFontScaling={true}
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
      <View style={s.activeRowsContainer}>
        {p.sets.map((set, i) => {
          const badgeLabel = getSetDisplayLabel(p.sets, i);
          const prevItem = previousList[i] ?? (set as any).previous ?? null;
          const isNew = isNewRow(set.id);

          return (
            <Animated.View
              key={set.id}
              entering={isNew ? rowEntering : undefined}
              layout={rowLayout}
            >
              <SetRow
                set={set}
                label={badgeLabel}
                state={states[i]}
                previous={prevItem}
                target={null}
                unit={p.unit}
                reducedMotion={reducedMotion}
                onToggle={p.onToggle}
                onEditWeight={p.onEditWeight}
                onEditReps={p.onEditReps}
                onActiveChange={p.onActiveChange}
                onOpenMenu={p.onOpenMenu}
                refExerciseName={p.refExerciseName}
                onUpdateSubReps={p.onUpdateSubReps}
                activeTechniqueSetId={activeTechniqueSetId}
                onOpenTechniqueDock={p.onOpenTechniqueDock}
              />
            </Animated.View>
          );
        })}
      </View>
    </View>
  );
}

interface AnimatedCheckButtonProps {
  done: boolean;
  reducedMotion: boolean;
  onPress: () => void;
  accessibilityRole: 'checkbox' | 'button';
  accessibilityState?: { checked: boolean };
  accessibilityLabel: string;
}

const AnimatedCheckButton = memo(function AnimatedCheckButton({
  done,
  reducedMotion,
  onPress,
  accessibilityRole,
  accessibilityState,
  accessibilityLabel,
}: AnimatedCheckButtonProps) {
  return (
    <Pressable
      hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
      pressRetentionOffset={16}
      onPress={onPress}
      accessibilityRole={accessibilityRole}
      accessibilityState={accessibilityState}
      accessibilityLabel={accessibilityLabel}
    >
      {({ pressed }) => (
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
              pressStyles.transitionCheckState,
              done ? s.checkCircleDone : s.checkCirclePending,
            ]}
          >
            <Check
              size={17}
              color={done ? colors.onSuccess : colors.onSurfaceVariant}
              strokeWidth={done ? 3 : 2.2}
            />
          </Animated.View>
        </Animated.View>
      )}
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
  onToggle?: (id: string) => void;
  onEditWeight?: (id: string) => void;
  onEditReps?: (id: string) => void;
  onActiveChange?: (setId: string, field: 'weight' | 'reps', value: any) => void;
  onOpenMenu?: (id: string) => void;
  refExerciseName?: (refExId: string) => string | undefined;
  onUpdateSubReps?: (setId: string, subReps: number[], isCompleteAll: boolean) => void;
  activeTechniqueSetId?: string | null;
  activeDockSetId?: string | null;
  onOpenTechniqueDock?: (setId: string) => void;
}

const SetRow = memo(function SetRow({
  set,
  label,
  state,
  previous,
  unit,
  reducedMotion,
  onToggle,
  onEditWeight,
  onEditReps,
  onActiveChange,
  refExerciseName,
  activeTechniqueSetId,
  activeDockSetId,
  onOpenTechniqueDock,
}: SetRowProps) {
  const [isWeightFocused, setIsWeightFocused] = useState(false);
  const [isRepsFocused, setIsRepsFocused] = useState(false);
  const repsInputRef = useRef<React.ElementRef<typeof TextInput>>(null);

  const resolvedActiveTechniqueSetId = activeTechniqueSetId ?? activeDockSetId ?? null;
  const hasActiveTechnique = resolvedActiveTechniqueSetId !== null;
  const isTechniqueActive = resolvedActiveTechniqueSetId === set.id;

  const done = state === 'done';
  // Sempre que activeTechniqueSetId !== null, nenhuma série normal recebe destaque de série ativa
  const current = !hasActiveTechnique && state === 'current';
  const isThreeLetters = label.length >= 3;

  const setType = (set.type ||
    (set.isWarmup ? 'warmup' : set.isFailure ? 'failure' : 'normal')) as string;

  // 1. Anterior: apenas carga × reps
  const prevWeight = previous
    ? (previous as any).weightKg ?? (previous as any).weight
    : null;
  const prevText =
    previous && prevWeight !== null && prevWeight !== undefined
      ? `${formatWeight(prevWeight, unit)} ${unit} × ${previous.reps}`
      : '—';

  // 2. Meta: formatRepsTarget e esforço
  const isAdvanced = isMicroPauseTechnique(setType);
  const repsTarget = formatRepsTarget(set);
  const refExerciseId = set.effortRefExerciseId ?? set.effort_ref_exercise_id;
  const refName = refExerciseId ? refExerciseName?.(refExerciseId) : undefined;
  const rawEffort =
    setType === 'normal' || setType === 'drop' || isAdvanced || (!setType && !set.isWarmup && !set.isFailure)
      ? (setType === 'drop' ? formatTarget(set, unit, refName) : formatEffort(set, unit, refName))
      : '';
  const effort = rawEffort.replace(/\s*da anterior$/i, '');

  const isManualDrop = setType === 'drop' && Boolean(set.manual_weight || (set as any).manualWeight);
  const rawWeight = set.weightKg ?? (set as any).weight;
  const displayWeight = rawWeight !== null && rawWeight !== undefined ? formatWeight(rawWeight, unit) : '';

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
  const completedTotalReps = subReps.length > 0 ? totalSubReps : (set.reps ?? 0);

  // Non-micro-pause display reps (unchanged)
  const displayReps =
    !isMicroPause
      ? (set.reps !== null && set.reps !== undefined ? String(set.reps) : '')
      : '';

  const highlightLayers = [
    { key: 'done', active: done && !current && !isTechniqueActive, layerStyle: s.activeRowDone },
    { key: 'current', active: current, layerStyle: s.activeRowCurrent },
    { key: 'dock', active: isTechniqueActive, layerStyle: s.activeRowDockActive },
  ];

  return (
    <View style={s.activeRow}>
      {/* Camadas absolutas de destaque para animar apenas opacity e scale sem causar reflow */}
      {highlightLayers.map((layer) => (
        <Animated.View
          key={layer.key}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            s.layerFill,
            layer.layerStyle,
            reducedMotion ? pressStyles.transitionStateOpacity : pressStyles.transitionState,
            layer.active
              ? pressStyles.stateVisible
              : reducedMotion
                ? pressStyles.stateHiddenOpacityOnly
                : pressStyles.rowHighlightHidden,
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
        {Boolean(set.is_session_only) && (
          <Text allowFontScaling={true} style={s.sessionOnlyTag}>
            sessão
          </Text>
        )}
        {Boolean(set.isPr) && (
          <View style={s.prDot} accessibilityLabel="Novo recorde">
            <Trophy size={9} color={colors.onPr} strokeWidth={2.6} />
          </View>
        )}
      </View>

      {/* 2. META E ANTERIOR (Zero truncamento para técnicas de micro-pausa) */}
      {isMicroPause && isCompleted ? (
        <Pressable
          onPress={() => {
            triggerHaptic('light');
            onOpenTechniqueDock?.(set.id);
          }}
          hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
          style={({ pressed }) => [s.activeColMeta, pressed && { opacity: 0.78 }]}
          accessibilityRole="button"
          accessibilityLabel={`${effort || repsTarget}, ${repsTarget}${
            subReps.length > 0 ? `, Feito: ${formatSubRepsCompact(subReps)}` : ''
          }. Tocar para revisar ou editar blocos da série ${label}`}
        >
          <Text allowFontScaling={true} style={s.activeStatPrimary}>
            {effort || repsTarget}
          </Text>
          <Text allowFontScaling={true} style={s.activeStatMetaLine}>
            {repsTarget}
          </Text>
          {subReps.length > 0 ? (
            <Text
              allowFontScaling={true}
              numberOfLines={1}
              ellipsizeMode="tail"
              style={s.activeStatBlocks}
            >
              {`Feito: ${formatSubRepsCompact(subReps)}`}
            </Text>
          ) : (
            <Text allowFontScaling={true} style={s.activeStatPrev}>
              {prevText === '—' ? 'Ant: —' : `Ant: ${prevText}`}
            </Text>
          )}
        </Pressable>
      ) : (
        <View style={s.activeColMeta}>
          {isMicroPause ? (
            <>
              <Text allowFontScaling={true} style={s.activeStatPrimary}>
                {effort || repsTarget}
              </Text>
              <Text allowFontScaling={true} style={s.activeStatMetaLine}>
                {repsTarget}
              </Text>
              <Text allowFontScaling={true} style={s.activeStatPrev}>
                {prevText === '—' ? 'Ant: —' : `Ant: ${prevText}`}
              </Text>
            </>
          ) : (
            <>
              <Text allowFontScaling={true} style={s.activeStatPrimary}>
                {repsTarget}
                {Boolean(effort) && (
                  <Text allowFontScaling={true} style={s.metaEffortInline}>{` • ${effort}`}</Text>
                )}
              </Text>
              <Text allowFontScaling={true} style={s.activeStatPrev}>
                {prevText === '—' ? 'Ant: —' : `Ant: ${prevText}`}
              </Text>
            </>
          )}
        </View>
      )}

      {/* 3. CARGA (kg ou lb) */}
      <View style={s.activeColWeight}>
        <TextInput
          allowFontScaling={true}
          value={displayWeight === '—' ? '' : displayWeight}
          onChangeText={(val) => onActiveChange?.(set.id, 'weight', val)}
          onFocus={() => {
            setIsWeightFocused(true);
            onEditWeight?.(set.id);
          }}
          onBlur={() => setIsWeightFocused(false)}
          placeholder="0"
          placeholderTextColor={colors.onSurfaceVariant}
          keyboardType="decimal-pad"
          returnKeyType="next"
          onSubmitEditing={() => repsInputRef.current?.focus()}
          selectTextOnFocus
          style={[
            s.activeBoxInput,
            isWeightFocused && s.activeBoxInputFocused,
            done && s.activeBoxInputDone,
            isManualDrop && s.activeBoxInputManualDrop,
          ]}
          accessibilityLabel={`Carga ${displayWeight} ${unit}`}
        />
      </View>

      {/* 4 & 5. REPS + AÇÃO */}
      {isMicroPause ? (
        <View style={s.activeColTechnique}>
          {isCompleted ? (
            <View style={s.techniqueCompletedRow}>
              <View style={s.activeColReps}>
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
                  accessibilityLabel={`${completedTotalReps} repetições concluídas, tocar para editar blocos da série ${label}`}
                >
                  <Text allowFontScaling={true} style={s.microPauseTotalText}>
                    {completedTotalReps}
                  </Text>
                </Pressable>
              </View>
              <View style={s.activeColCheck}>
                <AnimatedCheckButton
                  done={true}
                  reducedMotion={reducedMotion}
                  onPress={() => {
                    triggerHaptic('light');
                    onOpenTechniqueDock?.(set.id);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Série ${label} concluída com ${completedTotalReps} repetições, tocar para editar`}
                />
              </View>
            </View>
          ) : (
            <View style={s.techniqueSlot}>
              <View
                style={s.layerFill}
                pointerEvents={!isTechniqueActive ? 'auto' : 'none'}
                accessibilityElementsHidden={isTechniqueActive}
                importantForAccessibility={!isTechniqueActive ? 'yes' : 'no-hide-descendants'}
              >
                <Pressable
                  disabled={isTechniqueActive}
                  onPress={() => {
                    if (isTechniqueActive) return;
                    triggerHaptic('medium');
                    onOpenTechniqueDock?.(set.id);
                  }}
                  hitSlop={4}
                  pressRetentionOffset={16}
                  style={s.layerFill}
                  accessible={!isTechniqueActive}
                  accessibilityRole="button"
                  accessibilityLabel={`Iniciar ${effort || 'técnica'} na série ${label}`}
                >
                  {({ pressed }) => (
                    <Animated.View
                      style={[
                        s.layerFill,
                        s.techniqueStartBtn,
                        reducedMotion
                          ? pressStyles.transitionStateOpacity
                          : pressed && !isTechniqueActive
                            ? pressStyles.transitionPress
                            : pressStyles.transitionState,
                        !isTechniqueActive
                          ? pressed
                            ? reducedMotion
                              ? pressStyles.pressedOpacityOnly
                              : pressStyles.pressed
                            : pressStyles.stateVisible
                          : reducedMotion
                            ? pressStyles.stateHiddenOpacityOnly
                            : pressStyles.techniqueHidden,
                      ]}
                    >
                      <Play size={12} color={colors.onSurface} fill={colors.onSurface} />
                      <Text allowFontScaling={true} style={s.techniqueStartBtnText}>
                        Iniciar
                      </Text>
                    </Animated.View>
                  )}
                </Pressable>
              </View>

              <View
                style={s.layerFill}
                pointerEvents={isTechniqueActive ? 'auto' : 'none'}
                accessibilityElementsHidden={!isTechniqueActive}
                importantForAccessibility={isTechniqueActive ? 'yes' : 'no-hide-descendants'}
              >
                <Pressable
                  disabled={!isTechniqueActive}
                  onPress={() => {
                    if (!isTechniqueActive) return;
                    triggerHaptic('light');
                    onOpenTechniqueDock?.(set.id);
                  }}
                  hitSlop={4}
                  pressRetentionOffset={16}
                  style={s.layerFill}
                  accessible={isTechniqueActive}
                  accessibilityRole="button"
                  accessibilityLabel={`${inProgressLabel}, abrir controles da técnica para série ${label}`}
                >
                  {({ pressed }) => (
                    <Animated.View
                      style={[
                        s.layerFill,
                        s.techniqueProgressBtn,
                        reducedMotion
                          ? pressStyles.transitionStateOpacity
                          : pressed && isTechniqueActive
                            ? pressStyles.transitionPress
                            : pressStyles.transitionState,
                        isTechniqueActive
                          ? pressed
                            ? reducedMotion
                              ? pressStyles.pressedOpacityOnly
                              : pressStyles.pressed
                            : pressStyles.stateVisible
                          : reducedMotion
                            ? pressStyles.stateHiddenOpacityOnly
                            : pressStyles.techniqueHidden,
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
              </View>
            </View>
          )}
        </View>
      ) : (
        <>
          {/* 4. REPS normal */}
          <View style={s.activeColReps}>
            <TextInput
              ref={repsInputRef}
              allowFontScaling={true}
              value={displayReps}
              onChangeText={(val) => onActiveChange?.(set.id, 'reps', val)}
              onFocus={() => {
                setIsRepsFocused(true);
                onEditReps?.(set.id);
              }}
              onBlur={() => setIsRepsFocused(false)}
              placeholder="0"
              placeholderTextColor={colors.onSurfaceVariant}
              keyboardType="numeric"
              returnKeyType="done"
              selectTextOnFocus
              style={[
                s.activeBoxInput,
                isRepsFocused && s.activeBoxInputFocused,
                done && s.activeBoxInputDone,
              ]}
              accessibilityLabel={`${displayReps} repetições`}
            />
          </View>

          {/* 5. AÇÃO (Checkmark ✓) */}
          <View style={s.activeColCheck}>
            <AnimatedCheckButton
              done={done}
              reducedMotion={reducedMotion}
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
  transitionState: {
    transitionProperty: ['opacity', 'transform'],
    transitionDuration: ROW_STATE_DURATION,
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
    transform: [{ scale: 1 }],
  },
  stateHiddenOpacityOnly: {
    opacity: 0,
    transform: [{ scale: 1 }],
  },
  rowHighlightHidden: {
    opacity: 0,
    transform: [{ scale: 0.985 }],
  },
  techniqueHidden: {
    opacity: 0,
    transform: [{ scale: 0.95 }],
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

const s = StyleSheet.create({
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
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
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
    backgroundColor: 'rgba(255, 122, 89, 0.15)',
  },
  badgeTextWarmup: {
    color: colors.primary,
  },
  badgeFailure: {
    backgroundColor: 'rgba(255, 107, 107, 0.15)',
  },
  badgeTextFailure: {
    color: colors.error,
  },
  badgeDrop: {
    backgroundColor: 'rgba(192, 132, 252, 0.15)',
  },
  badgeTextDrop: {
    color: '#C084FC',
  },
  badgeCluster: {
    backgroundColor: '#3D241E',
  },
  badgeTextCluster: {
    color: colors.primary,
  },
  badgeMuscleRound: {
    backgroundColor: '#352D20',
  },
  badgeTextMuscleRound: {
    color: '#D8B480',
  },
  badgeMyoReps: {
    backgroundColor: '#1C3024',
  },
  badgeTextMyoReps: {
    color: colors.success,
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
  menuModalContent: {
    width: 220,
    backgroundColor: colors.surfaceContainer,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.outline,
    paddingVertical: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 12,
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
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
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
    backgroundColor: 'rgba(255, 107, 107, 0.15)',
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
  activeRowDone: {
    backgroundColor: 'rgba(255, 122, 89, 0.05)',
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
    borderColor: 'rgba(255, 122, 89, 0.45)',
    borderLeftColor: colors.primary,
    backgroundColor: 'rgba(255, 122, 89, 0.08)',
  },
  activeColSerie: {
    width: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeColMeta: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 6,
    justifyContent: 'center',
  },
  activeColWeight: {
    width: 52,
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
  activeColCheck: {
    width: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeColTechnique: {
    width: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  techniqueSlot: {
    position: 'relative',
    width: '100%',
    height: 46,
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
    color: colors.primary,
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
    color: colors.success,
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
  sessionOnlyTag: {
    fontSize: 12,
    fontFamily: F.bodyMedium,
    color: colors.onPrimaryContainer,
    fontWeight: '700',
    marginTop: 2,
    textAlign: 'center',
  },
  activeBoxInput: {
    width: '100%',
    height: 46,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.transparent,
    borderRadius: 8,
    textAlign: 'center',
    fontSize: 14,
    fontFamily: F.numberBold,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
    paddingVertical: 0,
    paddingHorizontal: 1,
  },
  activeBoxInputFocused: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceContainerHighest,
  },
  activeBoxInputDone: {
    opacity: 0.9,
  },
  activeBoxInputManualDrop: {
    borderColor: '#C084FC',
    borderWidth: 1.5,
    backgroundColor: 'rgba(192, 132, 252, 0.08)',
  },
  techniqueStartBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outline,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  techniqueStartBtnText: {
    fontFamily: F.bodyMedium,
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurface,
  },
  techniqueProgressBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: colors.primaryContainer,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 4,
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
    minHeight: 44,
    height: 46,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outline,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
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
    height: 46,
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
    position: 'absolute',
    top: 2,
    right: 2,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.pr,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
