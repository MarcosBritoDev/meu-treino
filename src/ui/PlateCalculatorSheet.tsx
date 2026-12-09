import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
} from 'react-native';
import { X, Dumbbell, Minus, Plus, Check } from 'lucide-react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { radii, fontFamilies, withAlpha, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { Text } from './Text';
import { BottomSheet } from './BottomSheet';
import { SegmentedControl } from './SegmentedControl';
import { calculatePlates } from '../domain/plates';
import {
  calculatePercentageWeight,
  clampCustomPercentage,
  CUSTOM_PERCENT_STEP,
  MAX_CUSTOM_PERCENT,
  MIN_CUSTOM_PERCENT,
  PERCENTAGE_PRESETS,
} from '../domain/percentageCalculator';
import {
  displayToKg,
  formatNumberBR,
  kgToDisplay,
  parseNumber,
} from '../domain/sessionMath';
import { useSettingsStore } from '../store/useSettingsStore';
import { triggerHaptic } from './haptics';

export type CalculatorTab = 'plates' | 'percentage';

export interface PlateCalculatorSheetProps {
  visible: boolean;
  onClose: () => void;
  initialWeight?: number;
  unit?: 'kg' | 'lb';
  exerciseName?: string;
  initialTab?: CalculatorTab;
  activeSetWeightKg?: number | null;
  firstWorkSetWeightKg?: number | null;
  estimated1RmKg?: number | null;
  lastLoadKg?: number | null;
  activeSetLabel?: string | null;
  incrementKg?: number | null;
  onApplyWeight?: (weightKg: number) => void;
}

const BAR_OPTIONS = [
  { label: '20 kg (Olímpica)', weight: 20 },
  { label: '15 kg (Feminina)', weight: 15 },
  { label: '10 kg (Barra W)', weight: 10 },
  { label: 'Sem barra (0 kg)', weight: 0 },
];

const TAB_OPTIONS: { label: string; value: CalculatorTab }[] = [
  { label: 'Anilhas', value: 'plates' },
  { label: '% de carga', value: 'percentage' },
];

const PRESET_ROWS: readonly (readonly [number, number])[] = [
  [PERCENTAGE_PRESETS[0], PERCENTAGE_PRESETS[1]],
  [PERCENTAGE_PRESETS[2], PERCENTAGE_PRESETS[3]],
  [PERCENTAGE_PRESETS[4], PERCENTAGE_PRESETS[5]],
  [PERCENTAGE_PRESETS[6], PERCENTAGE_PRESETS[7]],
];

function formatDisplayInput(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '';
  const rounded = Math.round(val * 10) / 10;
  return String(rounded).replace('.', ',');
}

export const PlateCalculatorSheet: React.FC<PlateCalculatorSheetProps> = ({
  visible,
  onClose,
  initialWeight = 60,
  unit = 'kg',
  exerciseName,
  initialTab = 'plates',
  activeSetWeightKg,
  firstWorkSetWeightKg,
  estimated1RmKg,
  lastLoadKg,
  activeSetLabel,
  incrementKg,
  onApplyWeight,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const reducedMotion = useReducedMotion();
  const settingsIncrement = useSettingsStore((s) => s.defaultIncrement);

  const [activeTab, setActiveTab] = useState<CalculatorTab>(initialTab);
  const [targetWeight, setTargetWeight] = useState(initialWeight || 60);
  const [selectedBarWeight, setSelectedBarWeight] = useState(20);

  // Estado da aba "% de carga"
  const [baseWeightText, setBaseWeightText] = useState('');
  const [customPercent, setCustomPercent] = useState<number>(75);
  const [useExact, setUseExact] = useState<boolean>(false);

  const resolvedStepKg = useMemo(() => {
    const raw = incrementKg ?? settingsIncrement ?? 2.5;
    return Number.isFinite(raw) && raw > 0 ? raw : 2.5;
  }, [incrementKg, settingsIncrement]);

  const displayStep = useMemo(() => {
    if (unit === 'kg') return resolvedStepKg;
    return Math.max(0.5, Math.round(kgToDisplay(resolvedStepKg, 'lb') * 10) / 10);
  }, [resolvedStepKg, unit]);

  const resolveInitialBaseKg = useCallback(() => {
    if (activeSetWeightKg && activeSetWeightKg > 0) return activeSetWeightKg;
    if (firstWorkSetWeightKg && firstWorkSetWeightKg > 0) return firstWorkSetWeightKg;
    if (initialWeight && initialWeight > 0) return initialWeight;
    return 60;
  }, [activeSetWeightKg, firstWorkSetWeightKg, initialWeight]);

  // Sincroniza ao abrir ou quando initialWeight / initialTab mudar
  useEffect(() => {
    if (visible) {
      setActiveTab(initialTab);
      const baseKg = resolveInitialBaseKg();
      const baseDisplay = unit === 'kg' ? baseKg : kgToDisplay(baseKg, 'lb');
      setBaseWeightText(formatDisplayInput(baseDisplay));
    }
  }, [visible, initialTab, resolveInitialBaseKg, unit]);

  useEffect(() => {
    if (initialWeight && initialWeight > 0) {
      setTargetWeight(initialWeight);
    }
  }, [initialWeight]);

  // --- Lógica da Calculadora de Anilhas ---
  const calculation = useMemo(() => {
    return calculatePlates(targetWeight, selectedBarWeight);
  }, [targetWeight, selectedBarWeight]);

  const adjustWeight = (delta: number) => {
    triggerHaptic('selection');
    setTargetWeight((prev) => Math.max(0, Number((prev + delta).toFixed(1))));
  };

  // --- Lógica da Calculadora de % ---
  const baseWeightDisplay = useMemo(() => {
    const parsed = parseNumber(baseWeightText);
    return parsed !== null && parsed > 0 ? parsed : 0;
  }, [baseWeightText]);

  const activeStep = useExact ? null : displayStep;

  const customCalculatedDisplay = useMemo(
    () => calculatePercentageWeight(baseWeightDisplay, customPercent, activeStep),
    [baseWeightDisplay, customPercent, activeStep]
  );

  const shortcuts = useMemo(() => {
    const items: { key: string; label: string; kg: number; display: number }[] = [];
    if (firstWorkSetWeightKg && firstWorkSetWeightKg > 0) {
      const display =
        unit === 'kg'
          ? Math.round(firstWorkSetWeightKg * 100) / 100
          : Math.round(kgToDisplay(firstWorkSetWeightKg, 'lb') * 10) / 10;
      items.push({ key: 'set1', label: 'Série 1', kg: firstWorkSetWeightKg, display });
    }
    if (estimated1RmKg && estimated1RmKg > 0) {
      const display =
        unit === 'kg'
          ? Math.round(estimated1RmKg * 100) / 100
          : Math.round(kgToDisplay(estimated1RmKg, 'lb') * 10) / 10;
      items.push({ key: '1rm', label: '1RM estimado', kg: estimated1RmKg, display });
    }
    if (lastLoadKg && lastLoadKg > 0) {
      const display =
        unit === 'kg'
          ? Math.round(lastLoadKg * 100) / 100
          : Math.round(kgToDisplay(lastLoadKg, 'lb') * 10) / 10;
      items.push({ key: 'last', label: 'Última carga', kg: lastLoadKg, display });
    }
    return items;
  }, [firstWorkSetWeightKg, estimated1RmKg, lastLoadKg, unit]);

  const adjustBaseWeight = (delta: number) => {
    triggerHaptic('selection');
    const next = Math.max(0, Math.round((baseWeightDisplay + delta) * 10) / 10);
    setBaseWeightText(next > 0 ? formatDisplayInput(next) : '0');
  };

  const adjustCustomPercent = (delta: number) => {
    triggerHaptic('selection');
    setCustomPercent((prev) => clampCustomPercentage(prev + delta));
  };

  const handleSelectShortcut = (displayVal: number) => {
    triggerHaptic('selection');
    setBaseWeightText(formatDisplayInput(displayVal));
  };

  const handleApplyDisplayWeight = (displayVal: number) => {
    if (displayVal <= 0) return;
    if (onApplyWeight) {
      triggerHaptic('light');
      const kg = displayToKg(displayVal, unit);
      onApplyWeight(kg);
      onClose();
    }
  };

  const handlePressGridItem = (percent: number, displayVal: number) => {
    if (onApplyWeight && displayVal > 0) {
      handleApplyDisplayWeight(displayVal);
      return;
    }
    triggerHaptic('selection');
    setCustomPercent(percent);
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} heightPercent={80}>
      <View style={styles.container}>
        {/* CABEÇALHO DA SHEET */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text variant="headline" style={styles.title}>
              {activeTab === 'plates' ? 'Calculadora de anilhas' : 'Calculadora de %'}
            </Text>
            {exerciseName ? (
              <Text variant="bodySmall" color="secondary" numberOfLines={1}>
                {activeTab === 'percentage' && activeSetLabel
                  ? `${exerciseName} • Série ${activeSetLabel}`
                  : exerciseName}
              </Text>
            ) : null}
          </View>
          <Pressable
            onPress={onClose}
            style={({ pressed }) => [
              styles.closeButton,
              pressed && !reducedMotion && styles.pressedScale,
            ]}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Fechar calculadora"
          >
            <X size={20} color={colors.onSurfaceVariant} strokeWidth={2.2} />
          </Pressable>
        </View>

        {/* ABAS: ANILHAS | % DE CARGA */}
        <View style={styles.tabsWrapper}>
          <SegmentedControl
            options={TAB_OPTIONS}
            value={activeTab}
            onChange={setActiveTab}
          />
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
        >
          {activeTab === 'plates' ? (
            <>
              {/* CARGA TOTAL ALVO COM STEPPERS */}
              <View style={styles.cardSection}>
                <Text variant="labelSmall" color="secondary" style={styles.sectionLabel}>
                  Carga total desejada
                </Text>
                <View style={styles.weightSelectorRow}>
                  <Pressable
                    onPress={() => adjustWeight(-5)}
                    style={({ pressed }) => [
                      styles.stepButton,
                      pressed && !reducedMotion && styles.pressedScale,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Diminuir 5 kg"
                  >
                    <Minus size={20} color={colors.onSurface} strokeWidth={2.4} />
                  </Pressable>

                  <View style={styles.weightDisplay}>
                    <Text variant="headline" style={styles.targetNumber}>
                      {targetWeight}
                    </Text>
                    <Text variant="bodySmall" color="secondary" style={styles.targetUnit}>
                      {unit}
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => adjustWeight(5)}
                    style={({ pressed }) => [
                      styles.stepButton,
                      pressed && !reducedMotion && styles.pressedScale,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Aumentar 5 kg"
                  >
                    <Plus size={20} color={colors.onSurface} strokeWidth={2.4} />
                  </Pressable>
                </View>

                {/* ATALHOS RÁPIDOS DE AJUSTE FINO */}
                <View style={styles.quickStepsRow}>
                  {[-10, -2.5, +2.5, +10].map((step) => (
                    <Pressable
                      key={step}
                      onPress={() => adjustWeight(step)}
                      style={({ pressed }) => [
                        styles.quickStepChip,
                        pressed && !reducedMotion && styles.pressedScale,
                      ]}
                    >
                      <Text variant="labelSmall" style={styles.quickStepText}>
                        {step > 0 ? `+${step}` : step} {unit}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              {/* SELEÇÃO DO TIPO DE BARRA */}
              <View style={styles.cardSection}>
                <Text variant="labelSmall" color="secondary" style={styles.sectionLabel}>
                  Peso da barra
                </Text>
                <View style={styles.barOptionsRow}>
                  {BAR_OPTIONS.map((bar) => {
                    const isSelected = selectedBarWeight === bar.weight;
                    return (
                      <Pressable
                        key={bar.weight}
                        onPress={() => {
                          triggerHaptic('selection');
                          setSelectedBarWeight(bar.weight);
                        }}
                        style={({ pressed }) => [
                          styles.barChip,
                          isSelected && styles.barChipSelected,
                          pressed && !reducedMotion && styles.pressedScale,
                        ]}
                      >
                        <Text
                          variant="labelSmall"
                          style={[
                            styles.barChipText,
                            isSelected && styles.barChipTextSelected,
                          ]}
                        >
                          {bar.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* RESULTADO: ANILHAS POR LADO */}
              <View style={styles.resultCard}>
                <View style={styles.resultHeader}>
                  <View style={styles.dumbbellIconCircle}>
                    <Dumbbell size={20} color={colors.primaryText} strokeWidth={2.2} />
                  </View>
                  <View>
                    <Text variant="headline" style={styles.resultTitle}>
                      {calculation.weightPerSide} {unit} por lado
                    </Text>
                    <Text variant="bodySmall" color="secondary">
                      Coloque em cada ponta da barra:
                    </Text>
                  </View>
                </View>

                {calculation.platesPerSide.length > 0 ? (
                  <View style={styles.platesList}>
                    {calculation.platesPerSide.map((item, idx) => (
                      <View key={idx} style={styles.plateRow}>
                        <View style={styles.plateBadge}>
                          <Text variant="headline" style={styles.plateCountText}>
                            {item.count}×
                          </Text>
                        </View>
                        <Text variant="bodyLarge" style={styles.plateWeightText}>
                          Anilha de {item.plate} {unit}
                        </Text>
                        <Text variant="labelSmall" color="secondary" style={styles.subtotalText}>
                          = {item.count * item.plate} {unit}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : (
                  <View style={styles.emptyPlatesBox}>
                    <Text variant="bodyMedium" color="secondary" style={{ textAlign: 'center' }}>
                      {targetWeight <= selectedBarWeight
                        ? 'Apenas o peso da própria barra já atinge ou supera a carga.'
                        : 'Nenhuma anilha necessária.'}
                    </Text>
                  </View>
                )}

                {calculation.remainder > 0 ? (
                  <View style={styles.remainderNotice}>
                    <Text variant="labelSmall" style={styles.remainderText}>
                      Restam {calculation.remainder} {unit} sem combinação exata de anilhas.
                    </Text>
                  </View>
                ) : null}
              </View>
            </>
          ) : (
            <>
              {/* 1. CARGA BASE (100%) + ATALHOS RÁPIDOS */}
              <View style={styles.cardSection}>
                <Text variant="labelSmall" color="secondary" style={styles.sectionLabel}>
                  Carga base (100%)
                </Text>

                <View style={styles.baseInputRow}>
                  <Pressable
                    onPress={() => adjustBaseWeight(-displayStep)}
                    style={({ pressed }) => [
                      styles.stepButton,
                      pressed && !reducedMotion && styles.pressedScale,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Diminuir ${displayStep} ${unit}`}
                  >
                    <Minus size={20} color={colors.onSurface} strokeWidth={2.4} />
                  </Pressable>

                  <View style={styles.baseInputBox}>
                    <TextInput
                      value={baseWeightText}
                      onChangeText={setBaseWeightText}
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                      placeholder="0"
                      placeholderTextColor={colors.textMuted}
                      maxFontSizeMultiplier={1.3}
                      style={styles.baseWeightInput}
                      accessibilityLabel={`Carga base em ${unit}`}
                    />
                    <Text variant="bodySmall" color="secondary" style={styles.baseUnitLabel}>
                      {unit}
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => adjustBaseWeight(displayStep)}
                    style={({ pressed }) => [
                      styles.stepButton,
                      pressed && !reducedMotion && styles.pressedScale,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Aumentar ${displayStep} ${unit}`}
                  >
                    <Plus size={20} color={colors.onSurface} strokeWidth={2.4} />
                  </Pressable>
                </View>

                {shortcuts.length > 0 ? (
                  <View style={styles.shortcutsRow}>
                    {shortcuts.map((sc) => {
                      const isActive = Math.abs(baseWeightDisplay - sc.display) < 0.05;
                      return (
                        <Pressable
                          key={sc.key}
                          onPress={() => handleSelectShortcut(sc.display)}
                          style={({ pressed }) => [
                            styles.shortcutChip,
                            isActive && styles.shortcutChipActive,
                            pressed && !reducedMotion && styles.pressedScale,
                          ]}
                          accessibilityRole="button"
                          accessibilityLabel={`${sc.label}: ${formatNumberBR(sc.display, 1)} ${unit}`}
                        >
                          <Text
                            variant="labelSmall"
                            style={[
                              styles.shortcutText,
                              isActive && styles.shortcutTextActive,
                            ]}
                          >
                            {sc.label} · {formatNumberBR(sc.display, 1)} {unit}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>

              {/* 2. TOGGLE COMPACTO DE ARREDONDAMENTO */}
              <View style={styles.roundingRow}>
                <Text variant="labelSmall" color="secondary" style={styles.roundingLabel}>
                  Arredondamento
                </Text>
                <View style={styles.roundingToggle}>
                  <Pressable
                    onPress={() => {
                      if (useExact) {
                        triggerHaptic('selection');
                        setUseExact(false);
                      }
                    }}
                    style={[
                      styles.roundingPill,
                      !useExact && styles.roundingPillActive,
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: !useExact }}
                  >
                    <Text
                      variant="labelSmall"
                      style={[
                        styles.roundingPillText,
                        !useExact && styles.roundingPillTextActive,
                      ]}
                    >
                      {formatNumberBR(displayStep, 1)} {unit}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      if (!useExact) {
                        triggerHaptic('selection');
                        setUseExact(true);
                      }
                    }}
                    style={[
                      styles.roundingPill,
                      useExact && styles.roundingPillActive,
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: useExact }}
                  >
                    <Text
                      variant="labelSmall"
                      style={[
                        styles.roundingPillText,
                        useExact && styles.roundingPillTextActive,
                      ]}
                    >
                      Exato
                    </Text>
                  </Pressable>
                </View>
              </View>

              {/* 3. PERCENTUAL CUSTOMIZADO COM RESULTADO EM DESTAQUE */}
              <View style={styles.customCard}>
                <View style={styles.customTopRow}>
                  <View style={styles.customLeft}>
                    <Text variant="labelSmall" color="secondary" style={styles.sectionLabel}>
                      Percentual customizado
                    </Text>
                    <View style={styles.percentStepperRow}>
                      <Pressable
                        onPress={() => adjustCustomPercent(-CUSTOM_PERCENT_STEP)}
                        disabled={customPercent <= MIN_CUSTOM_PERCENT}
                        style={({ pressed }) => [
                          styles.smallStepButton,
                          customPercent <= MIN_CUSTOM_PERCENT && styles.stepDisabled,
                          pressed && !reducedMotion && styles.pressedScale,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel="Diminuir 5 por cento"
                      >
                        <Minus size={16} color={colors.onSurface} strokeWidth={2.4} />
                      </Pressable>

                      <Text style={styles.percentValueText}>
                        {customPercent}%
                      </Text>

                      <Pressable
                        onPress={() => adjustCustomPercent(CUSTOM_PERCENT_STEP)}
                        disabled={customPercent >= MAX_CUSTOM_PERCENT}
                        style={({ pressed }) => [
                          styles.smallStepButton,
                          customPercent >= MAX_CUSTOM_PERCENT && styles.stepDisabled,
                          pressed && !reducedMotion && styles.pressedScale,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel="Aumentar 5 por cento"
                      >
                        <Plus size={16} color={colors.onSurface} strokeWidth={2.4} />
                      </Pressable>
                    </View>
                  </View>

                  <View style={styles.customResultBox}>
                    <Text variant="labelSmall" color="secondary">
                      Carga
                    </Text>
                    <Text style={styles.customResultValue}>
                      {formatNumberBR(customCalculatedDisplay, 1)}{' '}
                      <Text style={styles.customResultUnit}>{unit}</Text>
                    </Text>
                  </View>
                </View>

                {onApplyWeight ? (
                  <Pressable
                    onPress={() => handleApplyDisplayWeight(customCalculatedDisplay)}
                    disabled={customCalculatedDisplay <= 0}
                    style={({ pressed }) => [
                      styles.applyButton,
                      customCalculatedDisplay <= 0 && styles.applyButtonDisabled,
                      pressed && customCalculatedDisplay > 0 && !reducedMotion && styles.pressedScale,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Aplicar ${formatNumberBR(customCalculatedDisplay, 1)} ${unit}`}
                  >
                    <Check size={16} color={colors.onPrimary} strokeWidth={2.5} />
                    <Text style={styles.applyButtonText}>
                      Aplicar {formatNumberBR(customCalculatedDisplay, 1)} {unit}
                      {activeSetLabel ? ` na Série ${activeSetLabel}` : ''}
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              {/* 4. GRADE PRONTA EM 2 COLUNAS */}
              <View style={styles.gridSection}>
                <Text variant="labelSmall" color="secondary" style={styles.sectionLabel}>
                  {onApplyWeight ? 'Toque para aplicar' : 'Percentuais comuns'}
                </Text>
                <View style={styles.presetGrid}>
                  {PRESET_ROWS.map((row, rowIdx) => (
                    <View key={rowIdx} style={styles.presetRow}>
                      {row.map((pct) => {
                        const weightVal = calculatePercentageWeight(
                          baseWeightDisplay,
                          pct,
                          activeStep
                        );
                        const isSelected = customPercent === pct;
                        return (
                          <Pressable
                            key={pct}
                            onPress={() => handlePressGridItem(pct, weightVal)}
                            style={({ pressed }) => [
                              styles.presetCard,
                              isSelected && styles.presetCardSelected,
                              pressed && !reducedMotion && styles.pressedScale,
                            ]}
                            accessibilityRole="button"
                            accessibilityLabel={`${pct} por cento: ${formatNumberBR(weightVal, 1)} ${unit}`}
                          >
                            <Text
                              style={[
                                styles.presetPercent,
                                isSelected && styles.presetPercentSelected,
                              ]}
                            >
                              {pct}%
                            </Text>
                            <Text style={styles.presetWeight}>
                              {formatNumberBR(weightVal, 1)} {unit}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                </View>
              </View>
            </>
          )}
        </ScrollView>
      </View>
    </BottomSheet>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      paddingHorizontal: 20,
      paddingTop: 8,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingBottom: 12,
    },
    headerLeft: {
      flex: 1,
      gap: 2,
    },
    title: {
      fontSize: 20,
      fontWeight: '700',
      color: colors.onSurface,
    },
    closeButton: {
      width: 36,
      height: 36,
      borderRadius: radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceContainer,
    },
    tabsWrapper: {
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.outlineVariant,
    },
    content: {
      paddingVertical: 16,
      gap: 14,
      paddingBottom: 32,
    },
    pressedScale: {
      transform: [{ scale: 0.97 }],
    },
    cardSection: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: 18,
      padding: 16,
      gap: 12,
    },
    sectionLabel: {
      fontSize: 12,
      fontWeight: '600',
    },
    weightSelectorRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    stepButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.surfaceContainerHigh,
      alignItems: 'center',
      justifyContent: 'center',
    },
    weightDisplay: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 4,
    },
    targetNumber: {
      fontSize: 36,
      fontFamily: fontFamilies.outfitBold,
      fontWeight: '700',
      color: colors.onSurface,
      fontVariant: ['tabular-nums'],
    },
    targetUnit: {
      fontSize: 16,
      fontWeight: '600',
    },
    quickStepsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    quickStepChip: {
      flex: 1,
      backgroundColor: colors.surfaceContainer,
      paddingVertical: 8,
      borderRadius: radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    quickStepText: {
      fontSize: 12,
      color: colors.onSurfaceVariant,
      fontWeight: '600',
      fontVariant: ['tabular-nums'],
    },
    barOptionsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    barChip: {
      backgroundColor: colors.surfaceContainer,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    barChipSelected: {
      backgroundColor: withAlpha(colors.primary, 0.14),
      borderColor: colors.primary,
    },
    barChipText: {
      fontSize: 12,
      color: colors.onSurfaceVariant,
      fontWeight: '500',
    },
    barChipTextSelected: {
      color: colors.primaryText,
      fontWeight: '700',
    },
    resultCard: {
      backgroundColor: colors.surfaceContainer,
      borderRadius: 20,
      padding: 18,
      gap: 14,
      borderWidth: 1,
      borderColor: withAlpha(colors.primary, 0.25),
    },
    resultHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    dumbbellIconCircle: {
      width: 42,
      height: 42,
      borderRadius: radii.pill,
      backgroundColor: withAlpha(colors.primary, 0.15),
      alignItems: 'center',
      justifyContent: 'center',
    },
    resultTitle: {
      fontSize: 18,
      fontWeight: '700',
      color: colors.primaryText,
      fontVariant: ['tabular-nums'],
    },
    platesList: {
      gap: 8,
      marginTop: 4,
    },
    plateRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: colors.surfaceContainerLow,
      padding: 10,
      borderRadius: 14,
    },
    plateBadge: {
      backgroundColor: withAlpha(colors.primary, 0.15),
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radii.pill,
    },
    plateCountText: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.primaryText,
      fontVariant: ['tabular-nums'],
    },
    plateWeightText: {
      flex: 1,
      fontSize: 15,
      fontWeight: '600',
      color: colors.onSurface,
    },
    subtotalText: {
      fontSize: 12,
      fontVariant: ['tabular-nums'],
    },
    emptyPlatesBox: {
      padding: 16,
      borderRadius: 12,
      backgroundColor: colors.surfaceContainerLow,
    },
    remainderNotice: {
      backgroundColor: colors.prContainer,
      padding: 10,
      borderRadius: 10,
    },
    remainderText: {
      color: colors.prText,
      fontSize: 12,
      textAlign: 'center',
    },

    // --- Estilos da aba % de carga ---
    baseInputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    baseInputBox: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'center',
      backgroundColor: colors.surfaceContainer,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      gap: 6,
    },
    baseWeightInput: {
      fontSize: 28,
      fontFamily: fontFamilies.outfitBold,
      fontWeight: '700',
      color: colors.onSurface,
      textAlign: 'center',
      minWidth: 64,
      padding: 0,
      fontVariant: ['tabular-nums'],
    },
    baseUnitLabel: {
      fontSize: 15,
      fontWeight: '600',
    },
    shortcutsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    shortcutChip: {
      backgroundColor: colors.surfaceContainer,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
    },
    shortcutChipActive: {
      backgroundColor: withAlpha(colors.primary, 0.14),
      borderColor: colors.primary,
    },
    shortcutText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.onSurfaceVariant,
      fontVariant: ['tabular-nums'],
    },
    shortcutTextActive: {
      color: colors.primaryText,
      fontWeight: '700',
    },
    roundingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 4,
    },
    roundingLabel: {
      fontSize: 12,
      fontWeight: '600',
    },
    roundingToggle: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceContainer,
      borderRadius: radii.pill,
      padding: 3,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      gap: 2,
    },
    roundingPill: {
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: radii.pill,
    },
    roundingPillActive: {
      backgroundColor: colors.primary,
    },
    roundingPillText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.onSurfaceVariant,
      fontVariant: ['tabular-nums'],
    },
    roundingPillTextActive: {
      color: colors.onPrimary,
      fontWeight: '700',
    },
    customCard: {
      backgroundColor: colors.surfaceContainer,
      borderRadius: 18,
      padding: 16,
      gap: 14,
      borderWidth: 1,
      borderColor: withAlpha(colors.primary, 0.25),
    },
    customTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    customLeft: {
      gap: 8,
    },
    percentStepperRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    smallStepButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.surfaceContainerHigh,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepDisabled: {
      opacity: 0.35,
    },
    percentValueText: {
      fontSize: 22,
      fontFamily: fontFamilies.outfitBold,
      fontWeight: '700',
      color: colors.onSurface,
      minWidth: 52,
      textAlign: 'center',
      fontVariant: ['tabular-nums'],
    },
    customResultBox: {
      alignItems: 'flex-end',
      gap: 2,
    },
    customResultValue: {
      fontSize: 30,
      fontFamily: fontFamilies.outfitBold,
      fontWeight: '700',
      color: colors.primaryText,
      fontVariant: ['tabular-nums'],
    },
    customResultUnit: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.primaryText,
    },
    applyButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.primary,
      borderRadius: radii.pill,
      paddingVertical: 12,
      paddingHorizontal: 16,
    },
    applyButtonDisabled: {
      opacity: 0.45,
    },
    applyButtonText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.onPrimary,
      fontVariant: ['tabular-nums'],
    },
    gridSection: {
      gap: 10,
    },
    presetGrid: {
      gap: 10,
    },
    presetRow: {
      flexDirection: 'row',
      gap: 10,
    },
    presetCard: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 13,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
    },
    presetCardSelected: {
      backgroundColor: withAlpha(colors.primary, 0.12),
      borderColor: colors.primary,
    },
    presetPercent: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.onSurfaceVariant,
      fontVariant: ['tabular-nums'],
    },
    presetPercentSelected: {
      color: colors.primaryText,
    },
    presetWeight: {
      fontSize: 16,
      fontFamily: fontFamilies.outfitBold,
      fontWeight: '700',
      color: colors.onSurface,
      fontVariant: ['tabular-nums'],
    },
  });
