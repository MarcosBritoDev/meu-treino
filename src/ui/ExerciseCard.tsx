import React, { useState } from 'react';
import {
  View,
  Text,
  Pressable,
  TextInput,
  StyleSheet,
  Modal,
  Alert,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  css,
  cubicBezier,
  useReducedMotion,
} from 'react-native-reanimated';
import {
  Clock,
  Plus,
  RefreshCw,
  MoreHorizontal,
  ChevronRight,
  ChevronDown,
  Trash2,
  ArrowUp,
  ArrowDown,
  X,
  Calculator,
  Layers,
  Unlink,
  StickyNote,
} from 'lucide-react-native';
import { SetTable, SetVM, SetMenuAction } from './session/SetTable';
import {
  Unit,
  formatRestShort,
  formatarPeso,
  SupersetType,
  type DoubleProgressionSuggestion,
} from '../domain';
import { fontFamilies, withAlpha, type ThemeColors, type ThemeDefinition } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { getSessionTokens } from './session/tokens';
import { triggerHaptic } from './haptics';

const PRESS_DURATION = '120ms';
const EASE_OUT_CSS = cubicBezier(0.23, 1, 0.32, 1);

export interface ExerciseCardProps {
  index: number;
  exercise: {
    id: string;
    exerciseId?: string;
    name: string;
    restS?: number | null;
    defaultRest?: number | null;
    defaultRestS?: number | null;
    note?: string | null;
    sets?: SetVM[] | any[];
    supersetId?: string | null;
    supersetType?: SupersetType | null;
  };
  mode?: 'preview' | 'active';
  logMode?: 'table' | 'quick';
  unit?: Unit;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  isExpanded?: boolean;
  defaultExpanded?: boolean;
  onToggleExpand?: (exerciseId: string) => void;
  onCycleRest?: (exerciseId: string) => void;
  onUpdateNote?: (exerciseId: string, note: string) => void;
  onEditNote?: (exerciseId: string) => void;
  onOpenAddSet?: (exerciseId: string) => void;
  onSwapExercise?: (exerciseId: string) => void;
  onRemoveExercise?: (exerciseId: string) => void;
  onMoveUp?: (exerciseId: string) => void;
  onMoveDown?: (exerciseId: string) => void;
  onRowClick?: (exercise: any, set: any, badgeLabel: string) => void;
  onMenuAction?: (exerciseId: string, action: SetMenuAction, setId: string) => void;
  onHeaderPress?: (exerciseId: string) => void;
  onOpenExerciseOptions?: (exerciseId: string) => void;
  onOpenPlateCalculator?: (exerciseId: string) => void;
  // Callbacks para modo ativo (Etapa 5)
  onToggleComplete?: (exerciseId: string, set: SetVM) => void;
  onToggleAllComplete?: (exerciseId: string) => void;
  onActiveChange?: (exerciseId: string, setId: string, field: string, value: any) => void;
  onQuickConfirmSet?: (exerciseId: string, setId: string, weightText: string, repsText: string) => void;
  onUpdateSubReps?: (exerciseId: string, setId: string, subReps: number[], isCompleteAll: boolean) => void;
  activeDockSetId?: string | null;
  onOpenTechniqueDock?: (exerciseId: string, setId: string) => void;
  onFocusSetInput?: (exerciseId: string, setId: string, node: any) => void;
  refExerciseName?: (refExId: string) => string | undefined;
  // Bi-set / SuperSet props
  isPaired?: boolean;
  pairPosition?: 'first' | 'second' | 'none';
  pairType?: SupersetType | null;
  canCombineWithNext?: boolean;
  onCombineWithNext?: (exerciseId: string) => void;
  onSwitchPairType?: (exerciseId: string) => void;
  onUnlinkPair?: (exerciseId: string) => void;
  onPairBadgePress?: (exerciseId: string) => void;
  progressionSuggestion?: DoubleProgressionSuggestion | null;
  weightErrorSetId?: string | null;
}

export const ExerciseCard: React.FC<ExerciseCardProps> = React.memo(({
  index,
  exercise,
  mode = 'preview',
  logMode = 'table',
  unit = 'kg',
  canMoveUp = false,
  canMoveDown = false,
  isExpanded: isExpandedProp,
  defaultExpanded = true,
  onToggleExpand,
  onCycleRest,
  onUpdateNote,
  onEditNote,
  onOpenAddSet,
  onSwapExercise,
  onRemoveExercise,
  onMoveUp,
  onMoveDown,
  onRowClick,
  onMenuAction,
  onHeaderPress,
  onOpenExerciseOptions,
  onOpenPlateCalculator,
  onToggleComplete,
  onToggleAllComplete,
  onActiveChange,
  onQuickConfirmSet,
  onUpdateSubReps,
  activeDockSetId,
  onOpenTechniqueDock,
  onFocusSetInput,
  refExerciseName,
  isPaired = false,
  pairPosition = 'none',
  pairType = null,
  canCombineWithNext = false,
  onCombineWithNext,
  onSwitchPairType,
  onUnlinkPair,
  onPairBadgePress,
  progressionSuggestion = null,
  weightErrorSetId = null,
}) => {
  const [exerciseMenuVisible, setExerciseMenuVisible] = useState(false);
  const [internalExpanded, setInternalExpanded] = useState(defaultExpanded);
  const [localNoteModalVisible, setLocalNoteModalVisible] = useState(false);
  const [localNoteValue, setLocalNoteValue] = useState('');
  const reducedMotion = useReducedMotion();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { width: windowWidth } = useWindowDimensions();
  const isNarrow = windowWidth <= 360;
  const isVeryNarrow = windowWidth < 340;
  const showProgressionPill = mode === 'active' && progressionSuggestion !== null;
  const progressionPillNode = showProgressionPill ? (
    <View
      accessible={true}
      accessibilityLabel={`Sugestão: subir a carga de ${formatarPeso(progressionSuggestion.currentLoadKg, unit)} para ${formatarPeso(progressionSuggestion.suggestedLoadKg, unit)}. Na última sessão você atingiu o máximo de repetições em todas as séries.`}
      style={styles.progressionPill}
    >
      <Text style={styles.progressionPillText} numberOfLines={1}>
        {isNarrow
          ? `↑ +${formatarPeso(progressionSuggestion.incrementKg, unit)}`
          : `↑ Subir carga (+${formatarPeso(progressionSuggestion.incrementKg, unit)})`}
      </Text>
    </View>
  ) : null;

  const isExpanded = isExpandedProp !== undefined ? isExpandedProp : internalExpanded;
  const trimmedNote = exercise.note?.trim() || '';

  const handleOpenNoteEditor = () => {
    triggerHaptic('light');
    if (onEditNote) {
      onEditNote(exercise.id);
      return;
    }
    setLocalNoteValue(exercise.note || '');
    setLocalNoteModalVisible(true);
  };

  const handleToggle = () => {
    triggerHaptic('light');
    if (onToggleExpand) {
      onToggleExpand(exercise.id);
    } else {
      setInternalExpanded((prev) => !prev);
    }
  };

  const handleOpenOptions = () => {
    triggerHaptic('light');
    if (onHeaderPress) {
      onHeaderPress(exercise.id);
    } else if (onOpenExerciseOptions) {
      onOpenExerciseOptions(exercise.id);
    } else {
      setExerciseMenuVisible(true);
    }
  };

  const restSeconds =
    exercise.restS ??
    exercise.defaultRest ??
    exercise.defaultRestS ??
    90;

  const setsList = exercise.sets || [];
  const completedCount = setsList.filter(
    (s: any) => Boolean(s.completed || (s.completedAt !== null && s.completedAt !== undefined))
  ).length;
  const totalSets = setsList.length;
  const isAllCompleted = mode === 'active' && totalSets > 0 && completedCount === totalSets;

  let collapsedSubtitle = '';
  if (mode === 'active') {
    if (completedCount === totalSets && totalSets > 0) {
      collapsedSubtitle = `${totalSets}/${totalSets} séries concluídas ✓`;
    } else if (completedCount > 0) {
      collapsedSubtitle = `${completedCount}/${totalSets} séries concluídas`;
    } else {
      collapsedSubtitle = `${totalSets} ${totalSets === 1 ? 'série' : 'séries'}`;
    }
  } else {
    collapsedSubtitle = `${totalSets} ${totalSets === 1 ? 'série' : 'séries'}`;
  }

  return (
    <View
      style={[
        styles.cardContainer,
        isNarrow && styles.cardContainerNarrow,
        !isExpanded && styles.cardContainerCollapsed,
        !isExpanded && isAllCompleted && styles.cardContainerComplete,
        isPaired && [
          styles.cardContainerPaired,
          pairType === 'superset' ? styles.cardContainerSuper : styles.cardContainerBi,
          pairPosition === 'first' && styles.cardContainerPairFirst,
          pairPosition === 'second' && styles.cardContainerPairSecond,
        ],
      ]}
    >
      {/* SELO / CABEÇALHO COMPACTO NO TOPO DO PAR (EXERCÍCIO A) */}
      {isPaired && pairPosition === 'first' && (
        <View style={styles.pairHeaderBanner}>
          <View style={styles.pairHeaderLeft}>
            <View
              style={[
                styles.pairBadgePill,
                pairType === 'superset' ? styles.pairBadgePillSuper : styles.pairBadgePillBi,
              ]}
            >
              <Text
                style={[
                  styles.pairBadgePillText,
                  pairType === 'superset' ? styles.pairBadgePillTextSuper : styles.pairBadgePillTextBi,
                ]}
              >
                {pairType === 'superset' ? 'SuperSet' : 'Bi-set'}
              </Text>
            </View>
            <Text style={styles.pairBadgeSubtitle}>
              {pairType === 'superset' ? 'músculos opostos' : 'mesmo músculo'}
            </Text>
          </View>

          {mode === 'preview' && (
            <Pressable
              onPress={() => {
                triggerHaptic('light');
                if (onPairBadgePress) {
                  onPairBadgePress(exercise.id);
                } else if (onSwitchPairType) {
                  onSwitchPairType(exercise.id);
                }
              }}
              style={({ pressed }) => [styles.pairQuickActionBtn, pressed && { opacity: 0.7 }]}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityRole="button"
              accessibilityLabel={`Gerenciar ${pairType === 'superset' ? 'SuperSet' : 'Bi-set'}`}
            >
              <Text style={styles.pairQuickActionText}>Trocar / Desvincular</Text>
            </Pressable>
          )}
        </View>
      )}

      {/* 1. CABEÇALHO DO CARD */}
      <View style={styles.headerRow}>
        <Pressable
          style={styles.headerLeft}
          onPress={handleToggle}
          accessibilityRole="button"
          accessibilityLabel={`Exercício ${index + 1}: ${exercise.name}. ${isExpanded ? 'Toque para minimizar' : 'Toque para expandir'}`}
        >
          <Text style={styles.indexText}>{index + 1}</Text>
          <View style={styles.headerTitleWrap}>
            <View style={styles.nameAndChevronRow}>
              <Text style={styles.exerciseNameText} numberOfLines={2}>
                {exercise.name?.trim() ? exercise.name : 'Exercício sem nome'}
              </Text>
              {isExpanded ? (
                <ChevronDown size={15} color={colors.textMuted} strokeWidth={2} style={styles.chevron} />
              ) : (
                <ChevronRight size={15} color={colors.textMuted} strokeWidth={2} style={styles.chevron} />
              )}
            </View>
            {!isExpanded && (
              <Text
                style={[
                  styles.collapsedSubtitleText,
                  isAllCompleted && styles.collapsedSubtitleTextComplete,
                ]}
                numberOfLines={1}
              >
                {collapsedSubtitle}
              </Text>
            )}
          </View>
        </Pressable>

        <View style={styles.headerRightControls}>
          {!isVeryNarrow && progressionPillNode}
          {/* Botão compacto de descanso */}
          <Pressable
            onPress={() => {
              triggerHaptic('light');
              onCycleRest?.(exercise.id);
            }}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            pressRetentionOffset={16}
            accessibilityRole="button"
            accessibilityLabel={`Descanso ${formatRestShort(restSeconds)}. Tocar para alternar.`}
          >
            {({ pressed }) => (
              <Animated.View
                style={[
                  styles.restBadgeBtn,
                  reducedMotion ? pressStyles.transitionOpacity : pressStyles.transitionPress,
                  pressed
                    ? reducedMotion
                      ? pressStyles.pressedOpacityOnly
                      : pressStyles.pressed
                    : pressStyles.idle,
                ]}
              >
                <Clock size={13} color={colors.primaryText} strokeWidth={2.2} />
                <Text style={styles.restBadgeText}>{formatRestShort(restSeconds)}</Text>
              </Animated.View>
            )}
          </Pressable>

          {/* Botão ••• no cabeçalho (para acessar opções mesmo minimizado) */}
          <Pressable
            onPress={handleOpenOptions}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            pressRetentionOffset={16}
            accessibilityRole="button"
            accessibilityLabel={`Mais opções para ${exercise.name}`}
          >
            {({ pressed }) => (
              <Animated.View
                style={[
                  styles.headerMoreBtn,
                  reducedMotion ? pressStyles.transitionOpacity : pressStyles.transitionPress,
                  pressed
                    ? reducedMotion
                      ? pressStyles.pressedOpacityOnly
                      : pressStyles.pressed
                    : pressStyles.idle,
                ]}
              >
                <MoreHorizontal size={18} color={colors.onSurfaceVariant} />
              </Animated.View>
            )}
          </Pressable>
        </View>
      </View>

      {isVeryNarrow && progressionPillNode && (
        <View style={styles.progressionBelowRow}>{progressionPillNode}</View>
      )}

      {/* 2. CORPO EXPANDIDO */}
      {isExpanded && (
        <>
          {/* NOTA DISCRETA (EXIBIDA APENAS QUANDO PREENCHIDA) */}
          {Boolean(trimmedNote) && (
            <Pressable
              onPress={handleOpenNoteEditor}
              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
              pressRetentionOffset={12}
              accessibilityRole="button"
              accessibilityLabel={`Nota do exercício: ${trimmedNote}. Tocar para editar.`}
              style={({ pressed }) => [
                styles.noteDisplayRow,
                pressed && styles.noteDisplayRowPressed,
              ]}
            >
              <StickyNote
                size={12}
                color={colors.textMuted}
                strokeWidth={2}
                style={styles.noteDisplayIcon}
              />
              <Text style={styles.noteDisplayText} numberOfLines={3}>
                {trimmedNote}
              </Text>
            </Pressable>
          )}

          {/* CORPO: SetTable */}
          <SetTable
            mode={mode}
            logMode={logMode}
            sets={exercise.sets || []}
            unit={unit}
            previous={(exercise.sets || []).map((s: any) => s.previous ?? null)}
            refExerciseName={refExerciseName}
            onRowClick={(set, badgeLabel) => onRowClick?.(exercise, set, badgeLabel)}
            onMenuAction={(action, setId) => onMenuAction?.(exercise.id, action, setId)}
            onToggle={(setId) => {
              const targetSet = (exercise.sets || []).find((s) => s.id === setId);
              if (targetSet) onToggleComplete?.(exercise.id, targetSet);
            }}
            onToggleAllComplete={() => onToggleAllComplete?.(exercise.id)}
            onFocusInput={(setId, node) => onFocusSetInput?.(exercise.id, setId, node)}
            onActiveChange={(setId, field, val) => onActiveChange?.(exercise.id, setId, field, val)}
            weightErrorSetId={weightErrorSetId}
            onQuickConfirmSet={
              onQuickConfirmSet
                ? (setId, weightText, repsText) =>
                    onQuickConfirmSet(exercise.id, setId, weightText, repsText)
                : undefined
            }
            onUpdateSubReps={(setId, subReps, isCompleteAll) =>
              onUpdateSubReps?.(exercise.id, setId, subReps, isCompleteAll)
            }
            activeDockSetId={activeDockSetId}
            onOpenTechniqueDock={(setId) => onOpenTechniqueDock?.(exercise.id, setId)}
          />

          {/* RODAPÉ DO CARD: + Adicionar série, Substituir, Anilhas */}
          <View style={styles.footerRow}>
            <View style={[styles.footerActionsLeft, isNarrow && styles.footerActionsLeftNarrow]}>
              <Pressable
                onPress={() => {
                  triggerHaptic('light');
                  onOpenAddSet?.(exercise.id);
                }}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                pressRetentionOffset={16}
                accessibilityRole="button"
                accessibilityLabel="Adicionar série"
              >
                {({ pressed }) => (
                  <Animated.View
                    style={[
                      styles.footerActionBtn,
                      reducedMotion ? pressStyles.transitionOpacity : pressStyles.transitionPress,
                      pressed
                        ? reducedMotion
                          ? pressStyles.pressedOpacityOnly
                          : pressStyles.pressed
                        : pressStyles.idle,
                    ]}
                  >
                    <Plus size={15} color={colors.primaryText} strokeWidth={2.4} />
                    <Text style={styles.addSetText}>Adicionar série</Text>
                  </Animated.View>
                )}
              </Pressable>

              <Pressable
                onPress={() => {
                  triggerHaptic('light');
                  onSwapExercise?.(exercise.id);
                }}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                pressRetentionOffset={16}
                accessibilityRole="button"
                accessibilityLabel="Substituir exercício"
              >
                {({ pressed }) => (
                  <Animated.View
                    style={[
                      styles.footerActionBtn,
                      reducedMotion ? pressStyles.transitionOpacity : pressStyles.transitionPress,
                      pressed
                        ? reducedMotion
                          ? pressStyles.pressedOpacityOnly
                          : pressStyles.pressed
                        : pressStyles.idle,
                    ]}
                  >
                    <RefreshCw size={13} color={colors.onSurfaceVariant} strokeWidth={2} />
                    <Text style={styles.swapText}>Substituir</Text>
                  </Animated.View>
                )}
              </Pressable>

              {Boolean(onOpenPlateCalculator) && (
                <Pressable
                  onPress={() => {
                    triggerHaptic('light');
                    onOpenPlateCalculator?.(exercise.id);
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                  pressRetentionOffset={16}
                  accessibilityRole="button"
                  accessibilityLabel="Calculadora de anilhas"
                >
                  {({ pressed }) => (
                    <Animated.View
                      style={[
                        styles.footerActionBtn,
                        reducedMotion ? pressStyles.transitionOpacity : pressStyles.transitionPress,
                        pressed
                          ? reducedMotion
                            ? pressStyles.pressedOpacityOnly
                            : pressStyles.pressed
                          : pressStyles.idle,
                      ]}
                    >
                      <Calculator size={13} color={colors.onSurfaceVariant} strokeWidth={2} />
                      <Text style={styles.swapText}>Anilhas</Text>
                    </Animated.View>
                  )}
                </Pressable>
              )}
            </View>
          </View>
        </>
      )}

      {/* MODAL DE OPÇÕES DO EXERCÍCIO (Remover, Reordenar) */}
      {exerciseMenuVisible && (
        <Modal
          transparent
          visible={exerciseMenuVisible}
          animationType="fade"
          onRequestClose={() => setExerciseMenuVisible(false)}
        >
          <Pressable
            style={styles.menuOverlay}
            onPress={() => setExerciseMenuVisible(false)}
          >
            <Pressable
              style={styles.menuContent}
              onPress={(e) => e.stopPropagation()}
            >
              <View style={styles.menuHeader}>
                <Text style={styles.menuTitle} numberOfLines={1}>
                  {exercise.name}
                </Text>
                <Pressable
                  onPress={() => setExerciseMenuVisible(false)}
                  hitSlop={8}
                >
                  <X size={18} color={colors.onSurfaceVariant} />
                </Pressable>
              </View>

              <Pressable
                style={({ pressed }) => [
                  styles.menuItem,
                  pressed && styles.menuItemPressed,
                ]}
                onPress={() => {
                  setExerciseMenuVisible(false);
                  handleOpenNoteEditor();
                }}
              >
                <StickyNote size={16} color={colors.onSurface} />
                <Text style={styles.menuItemText}>
                  {trimmedNote ? 'Editar nota' : 'Adicionar nota'}
                </Text>
              </Pressable>

              {mode === 'preview' && !isPaired && canCombineWithNext && (
                <Pressable
                  style={({ pressed }) => [
                    styles.menuItem,
                    pressed && styles.menuItemPressed,
                  ]}
                  onPress={() => {
                    setExerciseMenuVisible(false);
                    onCombineWithNext?.(exercise.id);
                  }}
                >
                  <Layers size={16} color={colors.onSurface} />
                  <Text style={styles.menuItemText}>Combinar com próximo</Text>
                </Pressable>
              )}

              {mode === 'preview' && isPaired && (
                <>
                  <Pressable
                    style={({ pressed }) => [
                      styles.menuItem,
                      pressed && styles.menuItemPressed,
                    ]}
                    onPress={() => {
                      setExerciseMenuVisible(false);
                      onSwitchPairType?.(exercise.id);
                    }}
                  >
                    <RefreshCw size={16} color={colors.onSurface} />
                    <Text style={styles.menuItemText}>
                      {pairType === 'biset' ? 'Trocar para SuperSet' : 'Trocar para Bi-set'}
                    </Text>
                  </Pressable>

                  <Pressable
                    style={({ pressed }) => [
                      styles.menuItem,
                      pressed && styles.menuItemPressed,
                    ]}
                    onPress={() => {
                      setExerciseMenuVisible(false);
                      onUnlinkPair?.(exercise.id);
                    }}
                  >
                    <Unlink size={16} color={colors.error} />
                    <Text style={[styles.menuItemText, styles.menuItemTextDanger]}>
                      Desvincular par
                    </Text>
                  </Pressable>
                </>
              )}

              {canMoveUp && (
                <Pressable
                  style={({ pressed }) => [
                    styles.menuItem,
                    pressed && styles.menuItemPressed,
                  ]}
                  onPress={() => {
                    setExerciseMenuVisible(false);
                    onMoveUp?.(exercise.id);
                  }}
                >
                  <ArrowUp size={16} color={colors.onSurface} />
                  <Text style={styles.menuItemText}>Mover para cima</Text>
                </Pressable>
              )}

              {canMoveDown && (
                <Pressable
                  style={({ pressed }) => [
                    styles.menuItem,
                    pressed && styles.menuItemPressed,
                  ]}
                  onPress={() => {
                    setExerciseMenuVisible(false);
                    onMoveDown?.(exercise.id);
                  }}
                >
                  <ArrowDown size={16} color={colors.onSurface} />
                  <Text style={styles.menuItemText}>Mover para baixo</Text>
                </Pressable>
              )}

              <Pressable
                style={({ pressed }) => [
                  styles.menuItem,
                  pressed && styles.menuItemPressed,
                ]}
                onPress={() => {
                  setExerciseMenuVisible(false);
                  Alert.alert(
                    'Remover exercício',
                    `Deseja realmente remover "${exercise.name}" do treino?`,
                    [
                      { text: 'Cancelar', style: 'cancel' },
                      {
                        text: 'Remover',
                        style: 'destructive',
                        onPress: () => onRemoveExercise?.(exercise.id),
                      },
                    ]
                  );
                }}
              >
                <Trash2 size={16} color={colors.error} />
                <Text style={[styles.menuItemText, styles.menuItemTextDanger]}>
                  Remover exercício
                </Text>
              </Pressable>
            </Pressable>
          </Pressable>
        </Modal>
      )}

      {/* MODAL LOCAL DE NOTA (QUANDO O PAI NÃO FORNECE onEditNote, EX.: EDITWORKOUT) */}
      {localNoteModalVisible && (
        <Modal
          transparent
          visible={localNoteModalVisible}
          animationType="fade"
          onRequestClose={() => setLocalNoteModalVisible(false)}
        >
          <Pressable
            style={styles.menuOverlay}
            onPress={() => setLocalNoteModalVisible(false)}
          >
            <Pressable
              style={styles.localNoteModalContent}
              onPress={(e) => e.stopPropagation()}
            >
              <View style={styles.menuHeader}>
                <Text style={styles.menuTitle} numberOfLines={1}>
                  Nota do exercício
                </Text>
                <Pressable
                  onPress={() => setLocalNoteModalVisible(false)}
                  hitSlop={8}
                >
                  <X size={18} color={colors.onSurfaceVariant} />
                </Pressable>
              </View>

              <TextInput
                value={localNoteValue}
                onChangeText={setLocalNoteValue}
                placeholder="Ex: Banco a 30°, pegada pronada..."
                placeholderTextColor={colors.textMuted}
                multiline
                maxLength={500}
                autoFocus
                style={styles.localNoteInput}
                accessibilityLabel="Nota do exercício"
              />

              <View style={styles.localNoteActions}>
                {Boolean(localNoteValue.trim()) && (
                  <Pressable
                    onPress={() => {
                      onUpdateNote?.(exercise.id, '');
                      setLocalNoteModalVisible(false);
                    }}
                    style={({ pressed }) => [
                      styles.localNoteClearBtn,
                      pressed && styles.menuItemPressed,
                    ]}
                  >
                    <Text style={styles.localNoteClearText}>Apagar</Text>
                  </Pressable>
                )}
                <Pressable
                  onPress={() => {
                    onUpdateNote?.(exercise.id, localNoteValue.trim());
                    setLocalNoteModalVisible(false);
                  }}
                  style={({ pressed }) => [
                    styles.localNoteSaveBtn,
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <Text style={styles.localNoteSaveText}>Salvar</Text>
                </Pressable>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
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
  idle: {
    opacity: 1,
    transform: [{ scale: 1 }],
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.97 }],
  },
  pressedOpacityOnly: {
    opacity: 0.82,
    transform: [{ scale: 1 }],
  },
});

const makeStyles = (colors: ThemeColors, theme: ThemeDefinition) => {
  const T = getSessionTokens(colors);
  // No escuro, mantém o divisor original (card2); no claro, card2 quase some
  // sobre o card, então usa a borda sutil do tema.
  const divider = theme.isDark ? T.card2 : T.border;
  // Bi-set: tom neutro-quente, distinto do coral (SuperSet) e do âmbar (PR).
  const biAccent = colors.onSurfaceVariant;

  return StyleSheet.create({
  cardContainer: {
    backgroundColor: T.card,
    borderWidth: 1,
    borderColor: divider,
    borderRadius: 24,
    padding: 14,
    marginBottom: 12,
  },
  cardContainerNarrow: {
    paddingHorizontal: 10,
  },
  cardContainerCollapsed: {
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  cardContainerComplete: {
    borderColor: withAlpha(colors.primary, 0.4),
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 2,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
    minHeight: 40,
  },
  headerTitleWrap: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  nameAndChevronRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
  },
  collapsedSubtitleText: {
    fontSize: 11.5,
    color: T.text2,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  collapsedSubtitleTextComplete: {
    color: colors.primaryText,
  },
  indexText: {
    fontFamily: fontFamilies.outfitBold,
    fontSize: 12,
    color: T.text2,
    marginRight: 6,
    fontVariant: ['tabular-nums'],
  },
  exerciseNameText: {
    fontSize: 14,
    fontWeight: '700',
    color: T.text,
    flexShrink: 1,
  },
  chevron: {
    marginLeft: 3,
  },
  headerRightControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerMoreBtn: {
    minWidth: 32,
    minHeight: 32,
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restBadgeBtn: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: T.card2,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
  },
  restBadgeText: {
    fontFamily: fontFamilies.outfitSemiBold,
    fontSize: 11,
    color: T.text,
    fontVariant: ['tabular-nums'],
  },
  progressionPill: {
    flexShrink: 0,
    backgroundColor: colors.successContainer,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressionPillText: {
    fontFamily: fontFamilies.dmSansMedium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.onSuccessContainer,
  },
  progressionBelowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 4,
  },
  noteDisplayRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 2,
    marginTop: 2,
    marginBottom: 8,
    borderRadius: 6,
  },
  noteDisplayRowPressed: {
    opacity: 0.7,
    backgroundColor: withAlpha(T.text2, 0.08),
  },
  noteDisplayIcon: {
    marginTop: 2,
  },
  noteDisplayText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    color: T.text2,
  },
  localNoteModalContent: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: T.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: divider,
    padding: 16,
    gap: 12,
  },
  localNoteInput: {
    minHeight: 88,
    maxHeight: 160,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: divider,
    backgroundColor: T.card2,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: T.text,
    textAlignVertical: 'top',
  },
  localNoteActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 10,
  },
  localNoteClearBtn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  localNoteClearText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.error,
  },
  localNoteSaveBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: colors.primary,
  },
  localNoteSaveText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onPrimary,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: divider,
  },
  footerActionsLeft: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 16,
    rowGap: 4,
  },
  footerActionsLeftNarrow: {
    columnGap: 12,
  },
  footerActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    minHeight: 40,
  },
  addSetText: {
    fontSize: 12,
    fontWeight: '600',
    color: T.text,
  },
  swapText: {
    fontSize: 12,
    fontWeight: '500',
    color: T.text2,
  },
  moreBtn: {
    padding: 4,
  },
  menuOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  menuContent: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: T.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: divider,
    padding: 14,
  },
  menuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
    marginBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: divider,
  },
  menuTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: T.text,
    flex: 1,
    marginRight: 8,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  menuItemPressed: {
    backgroundColor: T.card2,
  },
  menuItemText: {
    fontSize: 14,
    fontWeight: '500',
    color: T.text,
  },
  menuItemTextDanger: {
    color: colors.error,
  },
  cardContainerPaired: {
    borderLeftWidth: 3,
  },
  cardContainerSuper: {
    borderLeftColor: T.primary,
  },
  cardContainerBi: {
    borderLeftColor: biAccent,
  },
  cardContainerPairFirst: {
    marginBottom: 4,
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
  },
  cardContainerPairSecond: {
    marginTop: 0,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
  },
  pairHeaderBanner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: divider,
  },
  pairHeaderLeft: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
    minWidth: 0,
  },
  pairBadgePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  pairBadgePillSuper: {
    backgroundColor: withAlpha(colors.primary, 0.18),
  },
  pairBadgePillBi: {
    backgroundColor: withAlpha(biAccent, 0.18),
  },
  pairBadgePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  pairBadgePillTextSuper: {
    color: colors.primaryText,
  },
  pairBadgePillTextBi: {
    color: biAccent,
  },
  pairBadgeSubtitle: {
    fontSize: 11,
    color: T.text2,
  },
  pairQuickActionBtn: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  pairQuickActionText: {
    fontSize: 11,
    color: T.text2,
    textDecorationLine: 'underline',
  },
  });
};
