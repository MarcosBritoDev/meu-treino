import React, { memo, useState, useRef } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Check,
  CheckCheck,
  MoreVertical,
  Trophy,
  Copy,
  ArrowUp,
  ArrowDown,
  Trash2,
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
import { triggerHaptic } from '../haptics';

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
}

export function SetTable(p: SetTableProps) {
  const mode = p.mode ?? 'active';
  const [activeMenuSetId, setActiveMenuSetId] = useState<string | null>(null);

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
          <Text style={[s.headText, s.previewColSerie]}>Série</Text>
          <Text style={[s.headText, s.previewColMeta]}>Meta</Text>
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

            return (
              <View key={set.id} style={s.previewRowWrap}>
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
                        style={[
                          s.previewBadgeText,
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
                    <Text style={s.previewMetaPrimary} numberOfLines={1}>
                      {repsTarget}
                    </Text>
                    {Boolean(effort) && (
                      <Text style={s.previewMetaSub} numberOfLines={1}>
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
                      <MoreVertical size={18} color="#8E8E93" />
                    </Pressable>
                  </View>
                </Pressable>
              </View>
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
          style={[s.headText, s.activeColSerie]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          Série
        </Text>
        <Text
          style={[s.headText, s.activeColMeta, { textAlign: 'left' }]}
          numberOfLines={1}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          Meta e anterior
        </Text>
        <Text
          style={[s.headText, s.activeColWeight]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {p.unit}
        </Text>
        <Text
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
            accessibilityLabel={
              allCompleted ? 'Desmarcar todas as séries' : 'Concluir todas as séries'
            }
            accessibilityState={{ disabled: p.sets.length === 0 }}
            style={({ pressed }) => [
              s.checkAllHeaderBtn,
              pressed && p.sets.length > 0 && { opacity: 0.7 },
              p.sets.length === 0 && { opacity: 0.4 },
            ]}
          >
            <CheckCheck
              size={16}
              color={allCompleted && p.sets.length > 0 ? colors.primary : colors.onSurfaceVariant}
              strokeWidth={2.4}
            />
          </Pressable>
        </View>
      </View>

      {/* LINHAS DA TABELA */}
      <View style={s.activeRowsContainer}>
        {p.sets.map((set, i) => {
          const badgeLabel = getSetDisplayLabel(p.sets, i);
          const prevItem = previousList[i] ?? (set as any).previous ?? null;

          return (
            <SetRow
              key={set.id}
              set={set}
              label={badgeLabel}
              state={states[i]}
              previous={prevItem}
              target={null}
              unit={p.unit}
              onToggle={p.onToggle}
              onEditWeight={p.onEditWeight}
              onEditReps={p.onEditReps}
              onActiveChange={p.onActiveChange}
              onOpenMenu={p.onOpenMenu}
              refExerciseName={p.refExerciseName}
              onUpdateSubReps={p.onUpdateSubReps}
            />
          );
        })}
      </View>
    </View>
  );
}

interface SetRowProps {
  set: SetVM;
  label: string;
  state: RowState;
  previous: PreviousVM | { weightKg?: number; weight?: number; reps: number; rpe?: number | null } | null;
  target?: TargetVM | null;
  unit: Unit;
  onToggle?: (id: string) => void;
  onEditWeight?: (id: string) => void;
  onEditReps?: (id: string) => void;
  onActiveChange?: (setId: string, field: 'weight' | 'reps', value: any) => void;
  onOpenMenu?: (id: string) => void;
  refExerciseName?: (refExId: string) => string | undefined;
  onUpdateSubReps?: (setId: string, subReps: number[], isCompleteAll: boolean) => void;
}

interface MicroPillsStripProps {
  set: SetVM;
  setType: string;
  subReps: number[];
  onUpdateSubReps?: (setId: string, subReps: number[], isCompleteAll: boolean) => void;
  onToggle?: (id: string) => void;
  onOpenAdjustModal: (blockIndex: number, currentVal: number) => void;
}

const MicroPillsStrip: React.FC<MicroPillsStripProps> = ({
  set,
  setType,
  subReps,
  onUpdateSubReps,
  onOpenAdjustModal,
}) => {
  const rawCfg = set.technique_config ?? set.techniqueConfig;

  if (setType === 'cluster') {
    const cfg = parseTechniqueConfig<ClusterConfig>('cluster', rawCfg) || DEFAULT_CLUSTER_CONFIG;
    const blocks = cfg.blocks || 4;
    const targetReps = cfg.block_reps || 2;
    const pillIndices = Array.from({ length: blocks }, (_, i) => i);

    return (
      <View style={s.pillsStrip}>
        {pillIndices.map((idx) => {
          const isDone = idx < subReps.length;
          const isNext = idx === subReps.length;
          const repsVal = isDone ? subReps[idx] : targetReps;

          return (
            <Pressable
              key={idx}
              onPress={() => {
                triggerHaptic('light');
                if (isDone) {
                  onOpenAdjustModal(idx, subReps[idx]);
                } else if (isNext) {
                  const newSub = [...subReps, targetReps];
                  const isComplete = newSub.length >= blocks;
                  onUpdateSubReps?.(set.id, newSub, isComplete);
                }
              }}
              style={[
                s.pillBase,
                isDone && s.pillDone,
                isNext && s.pillNext,
                !isDone && !isNext && s.pillUpcoming,
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Bloco ${idx + 1}: ${repsVal} reps ${isDone ? 'concluído' : isNext ? 'próximo' : 'pendente'}`}
            >
              <Text
                style={[
                  s.pillText,
                  isDone && s.pillTextDone,
                  isNext && s.pillTextNext,
                  !isDone && !isNext && s.pillTextUpcoming,
                ]}
              >
                {repsVal}
              </Text>
            </Pressable>
          );
        })}
      </View>
    );
  }

  if (setType === 'muscle_round') {
    const cfg = parseTechniqueConfig<MuscleRoundConfig>('muscle_round', rawCfg) || DEFAULT_MUSCLE_ROUND_CONFIG;
    const blocks = cfg.blocks || 6;
    const targetReps = cfg.block_reps || 4;
    const pillIndices = Array.from({ length: blocks }, (_, i) => i);

    return (
      <View style={s.pillsStrip}>
        {pillIndices.map((idx) => {
          const isDone = idx < subReps.length;
          const isNext = idx === subReps.length;
          const repsVal = isDone ? subReps[idx] : targetReps;

          return (
            <Pressable
              key={idx}
              onPress={() => {
                triggerHaptic('light');
                if (isDone) {
                  onOpenAdjustModal(idx, subReps[idx]);
                } else if (isNext) {
                  const newSub = [...subReps, targetReps];
                  const isComplete = newSub.length >= blocks;
                  onUpdateSubReps?.(set.id, newSub, isComplete);
                }
              }}
              style={[
                s.pillBase,
                isDone && s.pillDone,
                isNext && s.pillNext,
                !isDone && !isNext && s.pillUpcoming,
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Bloco ${idx + 1}: ${repsVal} reps ${isDone ? 'concluído' : isNext ? 'próximo' : 'pendente'}`}
            >
              <Text
                style={[
                  s.pillText,
                  isDone && s.pillTextDone,
                  isNext && s.pillTextNext,
                  !isDone && !isNext && s.pillTextUpcoming,
                ]}
              >
                {repsVal}
              </Text>
            </Pressable>
          );
        })}
      </View>
    );
  }

  if (setType === 'myo_reps') {
    const cfg = parseTechniqueConfig<MyoRepsConfig>('myo_reps', rawCfg) || DEFAULT_MYO_REPS_CONFIG;
    const hasActivation = subReps.length > 0;
    const isStopped = shouldStopMyoReps(cfg, subReps);
    const canAddMini = hasActivation && !isStopped && subReps.length < cfg.max_mini_sets + 1;

    return (
      <View style={s.pillsStrip}>
        {/* Pílula de ativação */}
        <Pressable
          onPress={() => {
            triggerHaptic('light');
            if (hasActivation) {
              onOpenAdjustModal(0, subReps[0]);
            } else {
              const defaultAtiv = Math.round((cfg.activation_min + cfg.activation_max) / 2) || 15;
              onUpdateSubReps?.(set.id, [defaultAtiv], false);
            }
          }}
          style={[
            s.pillBase,
            s.pillWide,
            hasActivation ? s.pillDone : s.pillNext,
          ]}
          accessibilityRole="button"
          accessibilityLabel={hasActivation ? `Ativação: ${subReps[0]} reps` : `Ativação ${cfg.activation_min} a ${cfg.activation_max} reps`}
        >
          <Text style={[s.pillText, hasActivation ? s.pillTextDone : s.pillTextNext]}>
            {hasActivation ? `Ativ: ${subReps[0]}` : `Ativ: ${cfg.activation_min}–${cfg.activation_max}`}
          </Text>
        </Pressable>

        {/* Mini-séries concluídas */}
        {subReps.slice(1).map((reps, miniIdx) => (
          <Pressable
            key={miniIdx + 1}
            onPress={() => {
              triggerHaptic('light');
              onOpenAdjustModal(miniIdx + 1, reps);
            }}
            style={[s.pillBase, s.pillDone]}
            accessibilityRole="button"
            accessibilityLabel={`Mini-série ${miniIdx + 1}: ${reps} reps`}
          >
            <Text style={[s.pillText, s.pillTextDone]}>{reps}</Text>
          </Pressable>
        ))}

        {/* Próxima mini-série se ativa */}
        {canAddMini && (
          <Pressable
            onPress={() => {
              triggerHaptic('light');
              const newSub = [...subReps, cfg.mini_target_reps];
              const stopped = shouldStopMyoReps(cfg, newSub);
              const isComplete = stopped || newSub.length >= cfg.max_mini_sets + 1;
              onUpdateSubReps?.(set.id, newSub, isComplete);
            }}
            style={[s.pillBase, s.pillNext]}
            accessibilityRole="button"
            accessibilityLabel={`Nova mini-série meta ${cfg.mini_target_reps} reps`}
          >
            <Text style={[s.pillText, s.pillTextNext]}>+{cfg.mini_target_reps}</Text>
          </Pressable>
        )}

        {/* Tag indicativa se parou pelo critério de parada */}
        {isStopped && (
          <View style={s.stoppedNotice}>
            <Text style={s.stoppedNoticeText}>Fim: mínimo não atingido</Text>
          </View>
        )}
      </View>
    );
  }

  if (setType === 'rest_pause') {
    const cfg = parseTechniqueConfig<RestPauseConfig>('rest_pause', rawCfg) || DEFAULT_REST_PAUSE_CONFIG;
    const pauses = cfg.pauses || 2;
    const totalBlocks = 1 + pauses;
    const hasBase = subReps.length > 0;

    return (
      <View style={s.pillsStrip}>
        {/* Pílula Base */}
        <Pressable
          onPress={() => {
            triggerHaptic('light');
            if (hasBase) {
              onOpenAdjustModal(0, subReps[0]);
            } else {
              const baseReps = set.reps && set.reps > 0 ? set.reps : 8;
              onUpdateSubReps?.(set.id, [baseReps], false);
            }
          }}
          style={[
            s.pillBase,
            s.pillWide,
            hasBase ? s.pillDone : s.pillNext,
          ]}
          accessibilityRole="button"
          accessibilityLabel={hasBase ? `Série base: ${subReps[0]} reps` : `Série base até a falha`}
        >
          <Text style={[s.pillText, hasBase ? s.pillTextDone : s.pillTextNext]}>
            {hasBase ? `Base: ${subReps[0]}` : `Base: Falha`}
          </Text>
        </Pressable>

        {/* Blocos RP */}
        {Array.from({ length: pauses }, (_, pIdx) => {
          const blockIdx = pIdx + 1;
          const isDone = blockIdx < subReps.length;
          const isNext = blockIdx === subReps.length;
          const repsVal = isDone ? subReps[blockIdx] : 3;

          return (
            <Pressable
              key={blockIdx}
              onPress={() => {
                triggerHaptic('light');
                if (isDone) {
                  onOpenAdjustModal(blockIdx, subReps[blockIdx]);
                } else if (isNext) {
                  const newSub = [...subReps, 3];
                  const isComplete = newSub.length >= totalBlocks;
                  onUpdateSubReps?.(set.id, newSub, isComplete);
                }
              }}
              style={[
                s.pillBase,
                isDone && s.pillDone,
                isNext && s.pillNext,
                !isDone && !isNext && s.pillUpcoming,
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Rest-Pause ${pIdx + 1}: ${repsVal} reps`}
            >
              <Text
                style={[
                  s.pillText,
                  isDone && s.pillTextDone,
                  isNext && s.pillTextNext,
                  !isDone && !isNext && s.pillTextUpcoming,
                ]}
              >
                {isDone ? repsVal : `RP ${pIdx + 1}`}
              </Text>
            </Pressable>
          );
        })}
      </View>
    );
  }

  return null;
};

const SetRow = memo(function SetRow({
  set,
  label,
  state,
  previous,
  unit,
  onToggle,
  onEditWeight,
  onEditReps,
  onActiveChange,
  refExerciseName,
  onUpdateSubReps,
}: SetRowProps) {
  const [isWeightFocused, setIsWeightFocused] = useState(false);
  const [isRepsFocused, setIsRepsFocused] = useState(false);
  const [adjustPillModal, setAdjustPillModal] = useState<{ index: number; val: number } | null>(null);
  const [adjustPillVal, setAdjustPillVal] = useState<number>(4);
  const repsInputRef = useRef<React.ElementRef<typeof TextInput>>(null);

  const done = state === 'done';
  const current = state === 'current';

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
  const displayReps =
    isAdvanced && subReps.length > 0
      ? String(totalSubReps)
      : set.reps !== null && set.reps !== undefined
      ? String(set.reps)
      : '';

  return (
    <View style={[s.activeSetBlock, done && s.activeSetBlockDone, current && s.activeSetBlockCurrent]}>
      <View style={[s.activeRow, done && s.activeRowDone, current && s.activeRowCurrent]}>
        {/* 1. SÉRIE BADGE */}
        <View style={s.activeColSerie}>
          <View
            style={[
              s.previewBadgeBase,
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
              style={[
                s.previewBadgeText,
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
          {Boolean(set.is_session_only) && (
            <Text style={s.sessionOnlyTag}>sessão</Text>
          )}
          {Boolean(set.isPr) && (
            <View style={s.prDot} accessibilityLabel="Novo recorde">
              <Trophy size={9} color="#000000" strokeWidth={2.6} />
            </View>
          )}
        </View>

        {/* 2. META E ANTERIOR */}
        <View style={s.activeColMeta}>
          <Text style={s.activeStatPrimary} numberOfLines={1} ellipsizeMode="tail">
            {repsTarget}
            {Boolean(effort) && (
              <Text style={s.metaEffortInline}>{` • ${effort}`}</Text>
            )}
          </Text>
          <Text
            style={[s.activeStatPrev, prevText === '—' && s.statEmptyText]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {prevText === '—' ? 'Ant: —' : `Ant: ${prevText}`}
          </Text>
        </View>

        {/* 3. CARGA (kg ou lb) */}
        <View style={s.activeColWeight}>
          <TextInput
            value={displayWeight === '—' ? '' : displayWeight}
            onChangeText={(val) => onActiveChange?.(set.id, 'weight', val)}
            onFocus={() => {
              setIsWeightFocused(true);
              onEditWeight?.(set.id);
            }}
            onBlur={() => setIsWeightFocused(false)}
            placeholder="0"
            placeholderTextColor="#7D746B"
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

        {/* 4. REPS */}
        <View style={s.activeColReps}>
          <TextInput
            ref={repsInputRef}
            value={displayReps}
            onChangeText={(val) => onActiveChange?.(set.id, 'reps', val)}
            onFocus={() => {
              setIsRepsFocused(true);
              onEditReps?.(set.id);
            }}
            onBlur={() => setIsRepsFocused(false)}
            placeholder="0"
            placeholderTextColor="#7D746B"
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

        {/* 5. CHECKMARK (Touch target >= 48dp) */}
        <View style={s.activeColCheck}>
          <Pressable
            style={({ pressed }) => [
              s.checkPressable,
              pressed && { opacity: 0.75 },
            ]}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
            onPress={() => {
              triggerHaptic('medium');
              onToggle?.(set.id);
            }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: done }}
            accessibilityLabel={done ? `Desmarcar série ${label}` : `Concluir série ${label}`}
          >
            <View style={[s.checkCircle, done ? s.checkCircleDone : s.checkCirclePending]}>
              <Check
                size={17}
                color={done ? '#1A1715' : '#7D746B'}
                strokeWidth={done ? 3 : 2.2}
              />
            </View>
          </Pressable>
        </View>
      </View>

      {/* Faixa compacta de micro-blocos */}
      {isAdvanced && (
        <MicroPillsStrip
          set={set}
          setType={setType}
          subReps={subReps}
          onUpdateSubReps={onUpdateSubReps}
          onToggle={onToggle}
          onOpenAdjustModal={(blockIdx, val) => {
            setAdjustPillModal({ index: blockIdx, val });
            setAdjustPillVal(val);
          }}
        />
      )}

      {/* Modal de ajuste rápido de reps do micro-bloco */}
      {adjustPillModal !== null && (
        <Modal
          transparent
          visible={adjustPillModal !== null}
          animationType="fade"
          onRequestClose={() => setAdjustPillModal(null)}
        >
          <Pressable
            style={s.menuModalOverlay}
            onPress={() => setAdjustPillModal(null)}
          >
            <Pressable style={s.adjustModalContent} onPress={(e) => e.stopPropagation()}>
              <Text style={s.adjustModalTitle}>
                Ajustar reps do bloco {adjustPillModal.index + 1}
              </Text>
              <View style={s.adjustControlsRow}>
                <Pressable
                  onPress={() => {
                    triggerHaptic('selection');
                    setAdjustPillVal((v) => Math.max(1, v - 1));
                  }}
                  style={s.adjustStepperBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Diminuir repetições"
                >
                  <Text style={s.adjustStepperBtnText}>−</Text>
                </Pressable>
                <Text style={s.adjustValText}>{adjustPillVal}</Text>
                <Pressable
                  onPress={() => {
                    triggerHaptic('selection');
                    setAdjustPillVal((v) => v + 1);
                  }}
                  style={s.adjustStepperBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Aumentar repetições"
                >
                  <Text style={s.adjustStepperBtnText}>+</Text>
                </Pressable>
              </View>
              <View style={s.adjustActionsRow}>
                <Pressable
                  onPress={() => setAdjustPillModal(null)}
                  style={s.adjustCancelBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Cancelar"
                >
                  <Text style={s.adjustCancelText}>Cancelar</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    triggerHaptic('light');
                    if (adjustPillModal) {
                      const updated = [...subReps];
                      updated[adjustPillModal.index] = adjustPillVal;
                      onUpdateSubReps?.(set.id, updated, false);
                    }
                    setAdjustPillModal(null);
                  }}
                  style={s.adjustConfirmBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Salvar repetições"
                >
                  <Text style={s.adjustConfirmText}>Salvar</Text>
                </Pressable>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      )}
    </View>
  );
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
    width: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewColMeta: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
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
    width: 26,
    height: 26,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewBadgeText: {
    fontSize: 12,
    fontFamily: F.numberBold,
    fontWeight: '700',
    color: '#F5EFE8',
  },
  badgeWarmup: {
    backgroundColor: 'rgba(255, 122, 89, 0.15)',
  },
  badgeTextWarmup: {
    color: '#FF7A59',
  },
  badgeFailure: {
    backgroundColor: 'rgba(255, 107, 107, 0.15)',
  },
  badgeTextFailure: {
    color: '#FF6B6B',
  },
  badgeDrop: {
    backgroundColor: 'rgba(192, 132, 252, 0.15)',
  },
  badgeTextDrop: {
    color: '#C084FC',
  },
  badgeCluster: {
    backgroundColor: 'rgba(255, 122, 89, 0.15)',
  },
  badgeTextCluster: {
    color: '#FF7A59',
  },
  badgeMuscleRound: {
    backgroundColor: 'rgba(255, 122, 89, 0.15)',
  },
  badgeTextMuscleRound: {
    color: '#FF7A59',
  },
  badgeMyoReps: {
    backgroundColor: 'rgba(123, 201, 143, 0.15)',
  },
  badgeTextMyoReps: {
    color: '#7BC98F',
  },
  badgeRestPause: {
    backgroundColor: 'rgba(255, 107, 107, 0.15)',
  },
  badgeTextRestPause: {
    color: '#FF6B6B',
  },
  badgeNormal: {
    backgroundColor: '#2D2925',
  },
  badgeTextNormal: {
    color: '#F5EFE8',
  },
  previewMetaPrimary: {
    fontFamily: F.numberBold,
    fontSize: 13.5,
    fontWeight: '700',
    color: '#F5EFE8',
    lineHeight: 18,
  },
  previewMetaSub: {
    fontFamily: F.body,
    fontSize: 11.5,
    color: '#B7ADA3',
    lineHeight: 15,
    marginTop: 1,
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
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  menuModalContent: {
    width: 220,
    backgroundColor: '#23201D',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#38332F',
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
    color: '#F5EFE8',
  },
  menuItemTextDisabled: {
    color: '#7D746B',
  },
  menuDivider: {
    height: 1,
    backgroundColor: '#2D2925',
    marginVertical: 4,
  },
  menuItemDangerPressed: {
    backgroundColor: 'rgba(255, 107, 107, 0.15)',
  },
  menuItemDangerText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FF6B6B',
  },

  // --------------------------------------------------------------------------
  // Ativo (5 Colunas Folgadas: Série | Meta e anterior | kg/lb | Reps | ✓)
  // --------------------------------------------------------------------------
  activeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 24,
    paddingHorizontal: 4,
    marginBottom: 4,
  },
  activeRowsContainer: {
    gap: 4,
  },
  activeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 3,
    paddingHorizontal: 4,
    borderRadius: 10,
    minHeight: 52,
  },
  activeRowDone: {
    backgroundColor: 'rgba(255, 122, 89, 0.05)',
  },
  activeRowCurrent: {
    backgroundColor: '#3A251F',
    borderLeftWidth: 3,
    borderLeftColor: '#FF7A59',
    borderRadius: 10,
  },
  activeColSerie: {
    width: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeColMeta: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    paddingHorizontal: 6,
    justifyContent: 'center',
  },
  activeColWeight: {
    width: 56,
    paddingHorizontal: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeColReps: {
    width: 48,
    paddingHorizontal: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeColCheck: {
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkAllHeaderBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeStatPrimary: {
    fontFamily: F.numberBold,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#F5EFE8',
    lineHeight: 16,
  },
  metaEffortInline: {
    fontFamily: F.body,
    fontSize: 11,
    color: '#B7ADA3',
    lineHeight: 15,
  },
  activeStatPrev: {
    fontFamily: F.body,
    fontSize: 11,
    color: '#B7ADA3',
    lineHeight: 14,
    marginTop: 2,
  },
  statEmptyText: {
    color: '#7D746B',
  },
  sessionOnlyTag: {
    fontSize: 8,
    fontFamily: F.bodyMedium,
    color: '#38BDF8',
    fontWeight: '700',
    marginTop: 1,
    textAlign: 'center',
  },
  activeBoxInput: {
    width: '100%',
    height: 46,
    backgroundColor: '#2D2925',
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: 8,
    textAlign: 'center',
    fontSize: 14,
    fontFamily: F.numberBold,
    fontWeight: '700',
    color: '#F5EFE8',
    fontVariant: ['tabular-nums'],
    paddingVertical: 0,
    paddingHorizontal: 1,
  },
  activeBoxInputFocused: {
    borderColor: '#FF7A59',
    backgroundColor: '#38332F',
  },
  activeBoxInputDone: {
    opacity: 0.85,
  },
  activeBoxInputManualDrop: {
    borderColor: '#C084FC',
    borderWidth: 1.5,
    backgroundColor: 'rgba(192, 132, 252, 0.08)',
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
    backgroundColor: '#2D2925',
  },
  checkCircleDone: {
    backgroundColor: '#FF7A59',
  },
  headText: {
    fontFamily: F.bodyMedium,
    fontSize: 11,
    color: '#B7ADA3',
    textAlign: 'center',
  },
  prDot: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#FFC46B',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // --------------------------------------------------------------------------
  // Bloco de Série com Faixa de Micro-Blocos
  // --------------------------------------------------------------------------
  activeSetBlock: {
    borderRadius: 10,
    overflow: 'hidden',
  },
  activeSetBlockDone: {
    opacity: 0.9,
  },
  activeSetBlockCurrent: {
    borderLeftWidth: 3,
    borderLeftColor: '#FF7A59',
    backgroundColor: 'rgba(255, 122, 89, 0.04)',
  },
  pillsStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingTop: 4,
    paddingBottom: 8,
  },
  pillBase: {
    minWidth: 40,
    height: 34,
    borderRadius: 8,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillWide: {
    minWidth: 72,
    paddingHorizontal: 10,
  },
  pillText: {
    fontFamily: F.numberBold,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  pillDone: {
    backgroundColor: '#7BC98F',
  },
  pillTextDone: {
    color: '#1A1715',
    fontFamily: F.numberBold,
    fontWeight: '700',
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  pillNext: {
    backgroundColor: '#2D2925',
    borderWidth: 1.5,
    borderColor: '#FF7A59',
  },
  pillTextNext: {
    color: '#FF7A59',
    fontFamily: F.numberBold,
    fontWeight: '700',
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  pillUpcoming: {
    backgroundColor: '#23201D',
    borderWidth: 1,
    borderColor: '#38332F',
  },
  pillTextUpcoming: {
    color: '#7D746B',
    fontFamily: F.number,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  stoppedNotice: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 107, 107, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.3)',
  },
  stoppedNoticeText: {
    fontSize: 11,
    fontFamily: F.body,
    color: '#FF6B6B',
  },

  // Modal de ajuste de reps do micro-bloco
  adjustModalContent: {
    width: 260,
    backgroundColor: '#23201D',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#38332F',
    padding: 16,
    alignItems: 'center',
  },
  adjustModalTitle: {
    fontSize: 14,
    fontFamily: F.bodyMedium,
    color: '#F5EFE8',
    marginBottom: 16,
    textAlign: 'center',
  },
  adjustControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginBottom: 20,
  },
  adjustStepperBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#2D2925',
    borderWidth: 1,
    borderColor: '#38332F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  adjustStepperBtnText: {
    fontSize: 22,
    fontFamily: F.numberBold,
    color: '#F5EFE8',
    lineHeight: 24,
  },
  adjustValText: {
    minWidth: 48,
    textAlign: 'center',
    fontSize: 24,
    fontFamily: F.numberBold,
    color: '#FF7A59',
    fontVariant: ['tabular-nums'],
  },
  adjustActionsRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  adjustCancelBtn: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#2D2925',
    alignItems: 'center',
    justifyContent: 'center',
  },
  adjustCancelText: {
    fontSize: 13,
    fontFamily: F.bodyMedium,
    color: '#B7ADA3',
  },
  adjustConfirmBtn: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FF7A59',
    alignItems: 'center',
    justifyContent: 'center',
  },
  adjustConfirmText: {
    fontSize: 13,
    fontFamily: F.bodyMedium,
    color: '#1A1715',
    fontWeight: '700',
  },
});
