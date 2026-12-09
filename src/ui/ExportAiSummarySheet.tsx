import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
  useWindowDimensions,
  type AccessibilityRole,
  type AccessibilityState,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  FileText,
  Share2,
} from 'lucide-react-native';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { Chip } from './Chip';
import { Text } from './Text';
import { triggerHaptic } from './haptics';
import { radii, spacing, withAlpha, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { useSettingsStore } from '../store/useSettingsStore';
import {
  getAiWorkoutExportData,
  getExportScopeOptions,
  isCustomDateRange,
  type AiWorkoutExportData,
  type PeriodFilter,
  type QuickPeriod,
} from '../db/progress';
import {
  copyAiMarkdownToClipboard,
  formatExportPreviewSummary,
  generateAiWorkoutMarkdown,
  shareAiMarkdownFile,
} from '../utils/aiWorkoutExport';
import {
  BreakUIToggle,
  getInitialDevFixtureMode,
  persistDevFixtureMode,
} from '../dev/BreakUIToggle';
import { getExportAiSummaryFixture } from '../dev/exportAiSummaryFixtures';
import type { DevFixtureMode } from '../dev/activeSessionFixtures';

export interface ExportAiSummarySheetProps {
  visible: boolean;
  onClose: () => void;
  initialPeriod: PeriodFilter;
  groupId?: string | null;
  workoutId?: string | null;
  onNotify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type PickerMode = 'group' | 'workout' | null;

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

const PERIOD_PRESETS: { value: QuickPeriod; label: string }[] = [
  { value: '7d', label: '7 dias' },
  { value: '30d', label: '30 dias' },
  { value: '90d', label: '90 dias' },
  { value: 'tudo', label: 'Tudo' },
];

interface ScalePressableProps {
  onPress: () => void;
  disabled?: boolean;
  scaleTo?: number;
  style?: StyleProp<ViewStyle>;
  pressedStyle?: StyleProp<ViewStyle>;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
  accessibilityState?: AccessibilityState;
  children: React.ReactNode;
}

const ScalePressable: React.FC<ScalePressableProps> = ({
  onPress,
  disabled = false,
  scaleTo = 0.97,
  style,
  pressedStyle,
  accessibilityRole = 'button',
  accessibilityLabel,
  accessibilityState,
  children,
}) => {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    if (disabled || reducedMotion) return;
    scale.value = withTiming(scaleTo, { duration: 120, easing: EASE_OUT });
  };

  const handlePressOut = () => {
    if (reducedMotion) return;
    scale.value = withTiming(1, { duration: 160, easing: EASE_OUT });
  };

  return (
    <Animated.View style={animatedStyle}>
      <Pressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={disabled}
        accessible={true}
        accessibilityRole={accessibilityRole}
        accessibilityLabel={accessibilityLabel}
        accessibilityState={accessibilityState}
        style={({ pressed }) => [style, pressed && !disabled && pressedStyle]}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
};

interface ToggleOptionRowProps {
  title: string;
  description: string;
  value: boolean;
  onToggle: (next: boolean) => void;
  colors: ThemeColors;
  styles: ReturnType<typeof createStyles>;
}

const ToggleOptionRow: React.FC<ToggleOptionRowProps> = ({
  title,
  description,
  value,
  onToggle,
  colors,
  styles,
}) => (
  <ScalePressable
    scaleTo={0.985}
    onPress={() => {
      triggerHaptic('selection');
      onToggle(!value);
    }}
    accessibilityRole="switch"
    accessibilityLabel={`${title}. ${description}`}
    accessibilityState={{ checked: value }}
    style={styles.toggleRow}
    pressedStyle={styles.rowPressed}
  >
    <View style={[styles.toggleTextWrap, !value && styles.toggleTextDimmed]}>
      <Text variant="bodyMedium" style={styles.toggleTitle}>
        {title}
      </Text>
      <Text variant="bodySmall" color="secondary">
        {description}
      </Text>
    </View>
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
      <Switch
        value={value}
        onValueChange={onToggle}
        trackColor={{
          false: colors.surfaceContainerHighest,
          true: withAlpha(colors.primary, 0.55),
        }}
        thumbColor={value ? colors.primary : colors.onSurfaceVariant}
      />
    </View>
  </ScalePressable>
);

export const ExportAiSummarySheet: React.FC<ExportAiSummarySheetProps> = ({
  visible,
  onClose,
  initialPeriod,
  groupId = null,
  workoutId = null,
  onNotify,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const storeOneRmFormula = useSettingsStore((s) => s.oneRmFormula);
  const { height: windowHeight } = useWindowDimensions();
  const reducedMotion = useReducedMotion();

  const [selectedPeriod, setSelectedPeriod] = useState<PeriodFilter>(initialPeriod);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(groupId ?? null);
  const [selectedWorkoutId, setSelectedWorkoutId] = useState<string | null>(workoutId ?? null);
  const [pickerMode, setPickerMode] = useState<PickerMode>(null);
  const [animateViewSwitch, setAnimateViewSwitch] = useState(false);

  const [includeAiPrompt, setIncludeAiPrompt] = useState(true);
  const [includeProgressionTable, setIncludeProgressionTable] = useState(true);
  const [includeSessionLogs, setIncludeSessionLogs] = useState(true);
  const [copiedFeedback, setCopiedFeedback] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [devMode, setDevMode] = useState<DevFixtureMode>(() => getInitialDevFixtureMode('live'));

  const activeFixture = useMemo(() => {
    if (!__DEV__ || devMode === 'live') return null;
    return getExportAiSummaryFixture(devMode);
  }, [devMode]);

  const effectiveInitialPeriod = activeFixture?.overrideInitialPeriod ?? initialPeriod;

  const handleDevModeChange = useCallback(
    (next: DevFixtureMode) => {
      setDevMode(next);
      persistDevFixtureMode(next);
      setSelectedGroupId(null);
      setSelectedWorkoutId(null);
      setPickerMode(null);
      const nextFixture = next === 'live' ? null : getExportAiSummaryFixture(next);
      setSelectedPeriod(nextFixture?.overrideInitialPeriod ?? initialPeriod);
    },
    [initialPeriod]
  );

  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Herda período, grupo e treino ativos ao abrir a sheet
  useEffect(() => {
    if (visible) {
      setSelectedPeriod(initialPeriod);
      setSelectedGroupId(groupId ?? null);
      setSelectedWorkoutId(groupId ? (workoutId ?? null) : null);
      setPickerMode(null);
      setAnimateViewSwitch(false);
      setCopiedFeedback(false);
    }
  }, [visible, initialPeriod, groupId, workoutId]);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const switchPickerMode = useCallback((next: PickerMode) => {
    setAnimateViewSwitch(true);
    setPickerMode(next);
  }, []);

  // Intercepta BackHandler do Android para voltar da lista de seleção para a sheet
  useEffect(() => {
    if (!visible || pickerMode === null) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      switchPickerMode(null);
      return true;
    });
    return () => sub.remove();
  }, [visible, pickerMode, switchPickerMode]);

  const handleSheetClose = useCallback(() => {
    if (pickerMode !== null) {
      switchPickerMode(null);
      return;
    }
    onClose();
  }, [pickerMode, onClose, switchPickerMode]);

  const scopeOptions = useMemo(() => {
    if (!visible) return { groups: [], workouts: [] };
    if (activeFixture) return activeFixture.scopeOptions;
    return getExportScopeOptions();
  }, [visible, activeFixture]);

  const filteredWorkouts = useMemo(() => {
    if (!selectedGroupId) return [];
    return scopeOptions.workouts.filter((w) => w.groupId === selectedGroupId);
  }, [scopeOptions.workouts, selectedGroupId]);

  const selectedGroupName = useMemo(() => {
    if (!selectedGroupId) return 'Todos';
    return scopeOptions.groups.find((g) => g.id === selectedGroupId)?.name ?? 'Todos';
  }, [scopeOptions.groups, selectedGroupId]);

  const selectedWorkoutName = useMemo(() => {
    if (!selectedWorkoutId) return 'Todos';
    return filteredWorkouts.find((w) => w.id === selectedWorkoutId)?.name ?? 'Todos';
  }, [filteredWorkouts, selectedWorkoutId]);

  const exportData: AiWorkoutExportData | null = useMemo(() => {
    if (!visible) return null;
    if (activeFixture) {
      return activeFixture.getExportData(selectedPeriod, {
        groupId: selectedGroupId,
        workoutId: selectedWorkoutId,
      });
    }
    try {
      return getAiWorkoutExportData(selectedPeriod, {
        groupId: selectedGroupId,
        workoutId: selectedWorkoutId,
      });
    } catch (error) {
      console.error('Erro ao carregar dados para exportação IA:', error);
      return null;
    }
  }, [visible, activeFixture, selectedPeriod, selectedGroupId, selectedWorkoutId]);

  const markdown = useMemo(() => {
    if (!exportData) return '';
    return generateAiWorkoutMarkdown(exportData, {
      includeAiPrompt,
      includeProgressionTable,
      includeSessionLogs,
    });
  }, [exportData, includeAiPrompt, includeProgressionTable, includeSessionLogs]);

  const sessionCount = exportData?.sessionCount ?? 0;
  const hasSessions = sessionCount > 0;
  const previewSummary = formatExportPreviewSummary(sessionCount, markdown.length);
  const scrollMaxHeight = Math.max(240, Math.round(windowHeight * 0.54));

  const viewEntering =
    animateViewSwitch && !reducedMotion ? FadeIn.duration(180).easing(EASE_OUT) : undefined;
  const rowEntering = !reducedMotion ? FadeIn.duration(160).easing(EASE_OUT) : undefined;
  const rowExiting = !reducedMotion ? FadeOut.duration(120).easing(EASE_OUT) : undefined;

  const handleCopy = async () => {
    if (!hasSessions || !markdown) return;
    try {
      await copyAiMarkdownToClipboard(markdown);
      triggerHaptic('success');
      setCopiedFeedback(true);
      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = setTimeout(() => {
        setCopiedFeedback(false);
      }, 2500);
      onNotify?.('Copiado para análise por IA', 'success');
    } catch (err) {
      triggerHaptic('error');
      onNotify?.(
        err instanceof Error ? err.message : 'Não foi possível copiar o resumo.',
        'error'
      );
    }
  };

  const handleShare = async () => {
    if (!hasSessions || !markdown || isSharing) return;
    setIsSharing(true);
    try {
      triggerHaptic('light');
      await shareAiMarkdownFile(markdown);
    } catch (err) {
      triggerHaptic('error');
      onNotify?.(
        err instanceof Error ? err.message : 'Não foi possível compartilhar o arquivo .md.',
        'error'
      );
    } finally {
      setIsSharing(false);
    }
  };

  const renderInlinePicker = () => {
    const isGroupPicker = pickerMode === 'group';
    const items = isGroupPicker ? scopeOptions.groups : filteredWorkouts;
    const activeId = isGroupPicker ? selectedGroupId : selectedWorkoutId;

    return (
      <Animated.View
        key={`picker-${pickerMode}`}
        entering={viewEntering}
        style={styles.pickerRoot}
      >
        <View style={styles.pickerHeader}>
          <ScalePressable
            onPress={() => {
              triggerHaptic('light');
              switchPickerMode(null);
            }}
            accessibilityLabel="Voltar para opções de exportação"
            style={styles.pickerBackBtn}
            pressedStyle={styles.pickerBackBtnPressed}
          >
            <ArrowLeft size={18} color={colors.onSurface} strokeWidth={2} />
            <Text variant="bodyMedium" style={styles.pickerBackText}>
              Voltar
            </Text>
          </ScalePressable>
          <Text variant="bodyLarge" style={styles.pickerTitle}>
            {isGroupPicker ? 'Selecionar Grupo' : 'Selecionar Treino'}
          </Text>
        </View>

        <ScrollView
          style={{ maxHeight: scrollMaxHeight }}
          contentContainerStyle={styles.pickerListContent}
          showsVerticalScrollIndicator={true}
          nestedScrollEnabled={true}
        >
          <ScalePressable
            scaleTo={0.98}
            onPress={() => {
              triggerHaptic('selection');
              if (isGroupPicker) {
                setSelectedGroupId(null);
                setSelectedWorkoutId(null);
              } else {
                setSelectedWorkoutId(null);
              }
              switchPickerMode(null);
            }}
            accessibilityState={{ selected: activeId === null }}
            style={[styles.pickerItem, activeId === null && styles.pickerItemActive]}
            pressedStyle={styles.rowPressed}
          >
            <Text
              variant="bodyMedium"
              style={[
                styles.pickerItemLabel,
                activeId === null && styles.pickerItemLabelActive,
              ]}
            >
              Todos
            </Text>
            {activeId === null ? (
              <Check size={18} color={colors.primaryText} strokeWidth={2.2} />
            ) : null}
          </ScalePressable>

          {items.map((item) => {
            const isSelected = activeId === item.id;
            return (
              <ScalePressable
                key={item.id}
                scaleTo={0.98}
                onPress={() => {
                  triggerHaptic('selection');
                  if (isGroupPicker) {
                    setSelectedGroupId(item.id);
                    setSelectedWorkoutId(null);
                  } else {
                    setSelectedWorkoutId(item.id);
                  }
                  switchPickerMode(null);
                }}
                accessibilityState={{ selected: isSelected }}
                style={[styles.pickerItem, isSelected && styles.pickerItemActive]}
                pressedStyle={styles.rowPressed}
              >
                <Text
                  variant="bodyMedium"
                  numberOfLines={1}
                  style={[
                    styles.pickerItemLabel,
                    isSelected && styles.pickerItemLabelActive,
                  ]}
                >
                  {item.name}
                </Text>
                {isSelected ? (
                  <Check size={18} color={colors.primaryText} strokeWidth={2.2} />
                ) : null}
              </ScalePressable>
            );
          })}
        </ScrollView>
      </Animated.View>
    );
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={handleSheetClose}
      title="Exportar para IA"
    >
      <View style={__DEV__ ? styles.devPadding : undefined}>
        {pickerMode !== null ? (
        renderInlinePicker()
      ) : (
        <Animated.View key="main-form" entering={viewEntering} style={styles.root}>
          <ScrollView
            style={{ maxHeight: scrollMaxHeight }}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={true}
            nestedScrollEnabled={true}
          >
            {/* Período */}
            <View style={styles.section}>
              <Text variant="labelSmall" color="secondary" style={styles.sectionLabel}>
                PERÍODO
              </Text>
              <View style={styles.chipsRow}>
                {isCustomDateRange(effectiveInitialPeriod) && (
                  <Chip
                    label={effectiveInitialPeriod.label}
                    selected={
                      isCustomDateRange(selectedPeriod) &&
                      selectedPeriod.startTs === effectiveInitialPeriod.startTs &&
                      selectedPeriod.endTs === effectiveInitialPeriod.endTs
                    }
                    onPress={() => setSelectedPeriod(effectiveInitialPeriod)}
                  />
                )}
                {PERIOD_PRESETS.map((preset) => (
                  <Chip
                    key={preset.value}
                    label={preset.label}
                    selected={
                      !isCustomDateRange(selectedPeriod) && selectedPeriod === preset.value
                    }
                    onPress={() => setSelectedPeriod(preset.value)}
                  />
                ))}
              </View>
            </View>

            {/* Escopo (Grupo e Treino) */}
            <View style={styles.section}>
              <Text variant="labelSmall" color="secondary" style={styles.sectionLabel}>
                ESCOPO
              </Text>
              <View style={styles.groupedCard}>
                <ScalePressable
                  scaleTo={0.985}
                  onPress={() => {
                    triggerHaptic('selection');
                    switchPickerMode('group');
                  }}
                  accessibilityLabel={`Grupo: ${selectedGroupName}`}
                  style={styles.scopeRowItem}
                  pressedStyle={styles.rowPressed}
                >
                  <Text variant="bodyMedium" style={styles.scopeRowLabel}>
                    Grupo
                  </Text>
                  <View style={styles.scopeRowValueWrap}>
                    <Text
                      variant="bodyMedium"
                      numberOfLines={1}
                      style={[
                        styles.scopeRowValue,
                        selectedGroupId !== null && styles.scopeRowValueActive,
                      ]}
                    >
                      {selectedGroupName}
                    </Text>
                    <ChevronRight
                      size={16}
                      color={
                        selectedGroupId !== null
                          ? colors.primaryText
                          : colors.onSurfaceVariant
                      }
                      strokeWidth={2}
                    />
                  </View>
                </ScalePressable>

                {selectedGroupId !== null ? (
                  <Animated.View entering={rowEntering} exiting={rowExiting}>
                    <View style={styles.divider} />
                    <ScalePressable
                      scaleTo={0.985}
                      onPress={() => {
                        triggerHaptic('selection');
                        switchPickerMode('workout');
                      }}
                      accessibilityLabel={`Treino: ${selectedWorkoutName}`}
                      style={styles.scopeRowItem}
                      pressedStyle={styles.rowPressed}
                    >
                      <Text variant="bodyMedium" style={styles.scopeRowLabel}>
                        Treino
                      </Text>
                      <View style={styles.scopeRowValueWrap}>
                        <Text
                          variant="bodyMedium"
                          numberOfLines={1}
                          style={[
                            styles.scopeRowValue,
                            selectedWorkoutId !== null && styles.scopeRowValueActive,
                          ]}
                        >
                          {selectedWorkoutName}
                        </Text>
                        <ChevronRight
                          size={16}
                          color={
                            selectedWorkoutId !== null
                              ? colors.primaryText
                              : colors.onSurfaceVariant
                          }
                          strokeWidth={2}
                        />
                      </View>
                    </ScalePressable>
                  </Animated.View>
                ) : null}
              </View>
            </View>

            {/* Toggles de conteúdo */}
            <View style={styles.section}>
              <Text variant="labelSmall" color="secondary" style={styles.sectionLabel}>
                CONTEÚDO DO RELATÓRIO
              </Text>
              <View style={styles.groupedCard}>
                <ToggleOptionRow
                  title="Incluir prompt para IA"
                  description="Instruções de personal trainer no topo"
                  value={includeAiPrompt}
                  onToggle={setIncludeAiPrompt}
                  colors={colors}
                  styles={styles}
                />
                <View style={styles.divider} />
                <ToggleOptionRow
                  title="Incluir tabela de progressão"
                  description={`Carga, e1RM (${(exportData?.oneRmFormula ?? storeOneRmFormula) === 'brzycki' ? 'Brzycki' : 'Epley'}) e status por exercício`}
                  value={includeProgressionTable}
                  onToggle={setIncludeProgressionTable}
                  colors={colors}
                  styles={styles}
                />
                <View style={styles.divider} />
                <ToggleOptionRow
                  title="Incluir log completo de séries"
                  description="Sessões detalhadas com cargas, reps e notas"
                  value={includeSessionLogs}
                  onToggle={setIncludeSessionLogs}
                  colors={colors}
                  styles={styles}
                />
              </View>
            </View>

            {/* Resumo ou aviso de período vazio */}
            {!hasSessions ? (
              <Animated.View
                key="empty-warning"
                entering={rowEntering}
                style={styles.warningBox}
              >
                <AlertCircle size={18} color={colors.error} strokeWidth={2} />
                <Text variant="bodySmall" style={styles.warningText}>
                  Nenhuma sessão concluída neste período. Escolha outro intervalo ou escopo para exportar.
                </Text>
              </Animated.View>
            ) : (
              <Animated.View
                key="ready-preview"
                entering={rowEntering}
                style={styles.previewBox}
              >
                <View style={styles.previewIconBadge}>
                  <FileText size={15} color={colors.primaryText} strokeWidth={2} />
                </View>
                <Text variant="bodySmall" style={styles.previewText}>
                  {previewSummary}
                </Text>
                <View style={styles.formatBadge}>
                  <Text variant="labelSmall" color="secondary" style={styles.formatBadgeText}>
                    .md
                  </Text>
                </View>
              </Animated.View>
            )}
          </ScrollView>

          {/* Rodapé fixo com ações lado a lado */}
          <View style={styles.footer}>
            <Button
              title={copiedFeedback ? 'Copiado!' : 'Copiar para IA'}
              variant="primary"
              onPress={() => void handleCopy()}
              disabled={!hasSessions}
              style={[styles.primaryActionBtn, copiedFeedback && styles.copiedBtn]}
              textStyle={copiedFeedback ? styles.copiedBtnText : undefined}
              icon={
                copiedFeedback ? (
                  <Check size={18} color={colors.onSuccess} strokeWidth={2.4} />
                ) : (
                  <Copy size={18} color={colors.onPrimary} strokeWidth={2} />
                )
              }
              accessibilityLabel="Copiar resumo em Markdown para IA"
            />
            <Button
              title="Arquivo .md"
              variant="secondary"
              onPress={() => void handleShare()}
              disabled={!hasSessions || isSharing}
              loading={isSharing}
              style={styles.secondaryActionBtn}
              icon={<Share2 size={17} color={colors.onSurface} strokeWidth={2} />}
              accessibilityLabel="Compartilhar arquivo Markdown"
            />
          </View>
        </Animated.View>
        )}
      </View>
      {__DEV__ ? (
        <BreakUIToggle
          value={devMode}
          onChange={handleDevModeChange}
          includeLive={true}
          bottomOffset={2}
        />
      ) : null}
    </BottomSheet>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    devPadding: {
      paddingBottom: 42,
    },
    root: {
      gap: spacing.sm,
    },
    scrollContent: {
      gap: spacing.md,
      paddingBottom: spacing.xs,
    },
    section: {
      gap: spacing.xs,
    },
    sectionLabel: {
      letterSpacing: 0.6,
    },
    chipsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.xs,
    },
    groupedCard: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: radii.card,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      overflow: 'hidden',
    },
    rowPressed: {
      backgroundColor: colors.surfaceContainerHigh,
    },
    scopeRowItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      minHeight: spacing.touchTargetMin,
    },
    scopeRowLabel: {
      color: colors.onSurface,
      fontWeight: '600',
    },
    scopeRowValueWrap: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 4,
    },
    scopeRowValue: {
      color: colors.onSurfaceVariant,
      flexShrink: 1,
      textAlign: 'right',
    },
    scopeRowValueActive: {
      color: colors.primaryText,
      fontWeight: '600',
    },
    toggleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      minHeight: 56,
    },
    toggleTextWrap: {
      flex: 1,
      gap: 2,
    },
    toggleTextDimmed: {
      opacity: 0.65,
    },
    toggleTitle: {
      color: colors.onSurface,
      fontWeight: '600',
    },
    divider: {
      height: 1,
      backgroundColor: colors.outlineVariant,
      marginHorizontal: spacing.md,
    },
    previewBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: radii.input,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
    },
    previewIconBadge: {
      width: 28,
      height: 28,
      borderRadius: radii.sm,
      backgroundColor: colors.primaryContainer,
      alignItems: 'center',
      justifyContent: 'center',
    },
    previewText: {
      flex: 1,
      color: colors.onSurface,
      fontWeight: '500',
      fontVariant: ['tabular-nums'],
    },
    formatBadge: {
      paddingHorizontal: spacing.sm,
      paddingVertical: 3,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceContainerHigh,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
    },
    formatBadgeText: {
      fontWeight: '600',
    },
    warningBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: withAlpha(colors.error, 0.1),
      borderRadius: radii.input,
      borderWidth: 1,
      borderColor: withAlpha(colors.error, 0.3),
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
    },
    warningText: {
      flex: 1,
      color: colors.onSurface,
    },
    footer: {
      flexShrink: 0,
      flexDirection: 'row',
      gap: spacing.sm,
      paddingTop: spacing.sm,
      borderTopWidth: 1,
      borderTopColor: colors.outlineVariant,
    },
    primaryActionBtn: {
      flex: 1.35,
      paddingHorizontal: spacing.md,
    },
    secondaryActionBtn: {
      flex: 1,
      paddingHorizontal: spacing.md,
    },
    copiedBtn: {
      backgroundColor: colors.success,
    },
    copiedBtnText: {
      color: colors.onSuccess,
    },
    pickerRoot: {
      gap: spacing.sm,
    },
    pickerHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingBottom: spacing.xs,
      borderBottomWidth: 1,
      borderBottomColor: colors.outlineVariant,
    },
    pickerBackBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: spacing.touchTargetMin,
      paddingHorizontal: spacing.sm,
      borderRadius: radii.sm,
    },
    pickerBackBtnPressed: {
      backgroundColor: colors.surfaceContainerHigh,
    },
    pickerBackText: {
      color: colors.onSurface,
      fontWeight: '600',
    },
    pickerTitle: {
      flex: 1,
      color: colors.onSurface,
      fontWeight: '700',
    },
    pickerListContent: {
      gap: spacing.xs,
      paddingBottom: spacing.sm,
    },
    pickerItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
      minHeight: spacing.touchTargetMin,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
      borderRadius: radii.input,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
    },
    pickerItemActive: {
      backgroundColor: colors.primaryContainer,
      borderColor: withAlpha(colors.primary, 0.45),
    },
    pickerItemLabel: {
      flex: 1,
      color: colors.onSurface,
    },
    pickerItemLabelActive: {
      color: colors.primaryText,
      fontWeight: '600',
    },
  });
