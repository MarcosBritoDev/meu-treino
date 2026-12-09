import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
} from 'react-native';
import { X, Minus, Plus, Check } from 'lucide-react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { radii, fontFamilies, withAlpha, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { Text } from './Text';
import { BottomSheet } from './BottomSheet';
import { SegmentedControl } from './SegmentedControl';
import { BarbellVisualizer } from './BarbellVisualizer';
import {
  BAR_OPTIONS_KG,
  BAR_OPTIONS_LB,
  calculatePlates,
  DEFAULT_PLATES_KG,
  DEFAULT_PLATES_LB,
} from '../domain/plates';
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

const TAB_OPTIONS: { label: string; value: CalculatorTab }[] = [
  { label: 'Anilhas', value: 'plates' },
  { label: '% de carga', value: 'percentage' },
];

const BAR_WEIGHT_MAP_KG_TO_LB: Record<number, number> = {
  20: 45,
  15: 35,
  10: 25,
  0: 0,
};

const BAR_WEIGHT_MAP_LB_TO_KG: Record<number, number> = {
  45: 20,
  35: 15,
  25: 10,
  0: 0,
};

function parseTargetWeightInput(text: string): number {
  const normalized = text.trim().replace(',', '.');
  if (!normalized) return 0;
  const num = Number(normalized);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

function formatPlateChipLabel(val: number): string {
  return String(Number(val.toFixed(2))).replace('.', ',');
}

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
  const [calcUnit, setCalcUnit] = useState<'kg' | 'lb'>(unit);
  const [targetWeightText, setTargetWeightText] = useState(
    formatDisplayInput(initialWeight || 60)
  );
  const [selectedBarWeight, setSelectedBarWeight] = useState<number>(
    unit === 'lb' ? 45 : 20
  );
  const [enabledPlatesKg, setEnabledPlatesKg] = useState<number[]>(() => [
    ...DEFAULT_PLATES_KG,
  ]);
  const [enabledPlatesLb, setEnabledPlatesLb] = useState<number[]>(() => [
    ...DEFAULT_PLATES_LB,
  ]);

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
      setCalcUnit(unit);
      setSelectedBarWeight(unit === 'lb' ? 45 : 20);
      const baseKg = resolveInitialBaseKg();
      const baseDisplay = unit === 'kg' ? baseKg : kgToDisplay(baseKg, 'lb');
      setBaseWeightText(formatDisplayInput(baseDisplay));
      if (initialWeight && initialWeight > 0) {
        setTargetWeightText(formatDisplayInput(initialWeight));
      }
    }
  }, [visible, initialTab, resolveInitialBaseKg, unit, initialWeight]);

  useEffect(() => {
    if (initialWeight && initialWeight > 0) {
      setTargetWeightText(formatDisplayInput(initialWeight));
    }
  }, [initialWeight]);

  // --- Lógica da Calculadora de Anilhas ---
  const targetWeight = useMemo(
    () => parseTargetWeightInput(targetWeightText),
    [targetWeightText]
  );

  const availablePlatesList = calcUnit === 'kg' ? DEFAULT_PLATES_KG : DEFAULT_PLATES_LB;
  const activePlates = calcUnit === 'kg' ? enabledPlatesKg : enabledPlatesLb;
  const barOptions = calcUnit === 'kg' ? BAR_OPTIONS_KG : BAR_OPTIONS_LB;
  const plateQuickSteps = calcUnit === 'kg' ? [-5, -2.5, 2.5, 5] : [-10, -5, 5, 10];

  const calculation = useMemo(() => {
    return calculatePlates(targetWeight, selectedBarWeight, activePlates);
  }, [targetWeight, selectedBarWeight, activePlates]);

  const handleTargetWeightChange = (text: string) => {
    // Aceita dígitos, vírgula e ponto, normalizando múltiplos separadores
    const cleaned = text.replace(/[^0-9.,]/g, '');
    const normalized = cleaned.replace(',', '.');
    const parts = normalized.split('.');
    const safeText =
      parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
    setTargetWeightText(safeText);
  };

  const adjustWeight = (delta: number) => {
    triggerHaptic('selection');
    const next = Math.max(0, Math.round((targetWeight + delta) * 10) / 10);
    setTargetWeightText(next > 0 ? formatDisplayInput(next) : '0');
  };

  const handleSwitchCalcUnit = (nextUnit: 'kg' | 'lb') => {
    if (nextUnit === calcUnit) return;
    triggerHaptic('selection');
    if (targetWeight > 0) {
      const converted =
        nextUnit === 'lb'
          ? kgToDisplay(targetWeight, 'lb')
          : displayToKg(targetWeight, 'lb');
      setTargetWeightText(formatDisplayInput(Math.round(converted * 10) / 10));
    }
    const mappedBar =
      nextUnit === 'lb'
        ? (BAR_WEIGHT_MAP_KG_TO_LB[selectedBarWeight] ?? 45)
        : (BAR_WEIGHT_MAP_LB_TO_KG[selectedBarWeight] ?? 20);
    setSelectedBarWeight(mappedBar);
    setCalcUnit(nextUnit);
  };

  const handleTogglePlate = (plate: number) => {
    triggerHaptic('selection');
    const setter = calcUnit === 'kg' ? setEnabledPlatesKg : setEnabledPlatesLb;
    setter((prev) =>
      prev.includes(plate) ? prev.filter((p) => p !== plate) : [...prev, plate]
    );
  };

  const handleApplyPlatesWeight = () => {
    if (!onApplyWeight || calculation.totalActualWeight <= 0 || targetWeight <= 0) {
      return;
    }
    triggerHaptic('light');
    const kg = displayToKg(calculation.totalActualWeight, calcUnit);
    onApplyWeight(kg);
    onClose();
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
          style={styles.scrollView}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
        >
          {activeTab === 'plates' ? (
            <>
              {/* 1. CARGA ALVO + INPUT DIRETO + TOGGLE LOCAL LB/KG */}
              <View style={styles.cardSection}>
                <View style={styles.targetHeaderRow}>
                  <Text variant="bodyMedium" style={styles.targetRowLabel}>
                    Carga alvo
                  </Text>

                  <View style={styles.targetInputBox}>
                    <TextInput
                      value={targetWeightText}
                      onChangeText={handleTargetWeightChange}
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                      placeholder="0"
                      placeholderTextColor={colors.textMuted}
                      maxFontSizeMultiplier={1.3}
                      style={styles.targetWeightInput}
                      accessibilityLabel={`Carga alvo em ${calcUnit}`}
                    />
                  </View>

                  <View style={styles.unitToggle}>
                    {(['lb', 'kg'] as const).map((u) => {
                      const isActive = calcUnit === u;
                      return (
                        <Pressable
                          key={u}
                          onPress={() => handleSwitchCalcUnit(u)}
                          style={({ pressed }) => [
                            styles.unitPill,
                            isActive && styles.unitPillActive,
                            pressed && !reducedMotion && styles.pressedScale,
                          ]}
                          accessibilityRole="button"
                          accessibilityState={{ selected: isActive }}
                          accessibilityLabel={`Usar ${u}`}
                        >
                          <Text
                            variant="labelSmall"
                            style={[
                              styles.unitPillText,
                              isActive && styles.unitPillTextActive,
                            ]}
                          >
                            {u}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                {/* ATALHOS RÁPIDOS DE AJUSTE */}
                <View style={styles.quickStepsRow}>
                  {plateQuickSteps.map((step) => (
                    <Pressable
                      key={step}
                      onPress={() => adjustWeight(step)}
                      style={({ pressed }) => [
                        styles.quickStepChip,
                        pressed && !reducedMotion && styles.pressedScale,
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`${step > 0 ? 'Aumentar' : 'Diminuir'} ${Math.abs(step)} ${calcUnit}`}
                    >
                      <Text variant="labelSmall" style={styles.quickStepText}>
                        {step > 0 ? `+${formatPlateChipLabel(step)}` : formatPlateChipLabel(step)} {calcUnit}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              {/* 2. DIAGRAMA VISUAL PROPORCIONAL DA BARRA */}
              <BarbellVisualizer
                targetWeight={targetWeight}
                barWeight={selectedBarWeight}
                weightPerSide={calculation.weightPerSide}
                platesPerSide={calculation.platesPerSide}
                remainder={calculation.remainder}
                unit={calcUnit}
              />

              {/* 3. EQUIPAMENTOS DISPONÍVEIS (ANILHAS + BARRA) */}
              <View style={styles.cardSection}>
                <Text variant="bodyMedium" style={styles.equipmentTitle}>
                  Equipamentos disponíveis
                </Text>

                <View style={styles.equipmentGroup}>
                  <Text variant="labelSmall" color="secondary" style={styles.sectionLabel}>
                    Anilhas ({calcUnit})
                  </Text>
                  <View style={styles.plateChipsGrid}>
                    {availablePlatesList.map((plate) => {
                      const isEnabled = activePlates.includes(plate);
                      return (
                        <Pressable
                          key={plate}
                          onPress={() => handleTogglePlate(plate)}
                          style={({ pressed }) => [
                            styles.plateChip,
                            isEnabled && styles.plateChipSelected,
                            pressed && !reducedMotion && styles.pressedScale,
                          ]}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: isEnabled }}
                          accessibilityLabel={`Anilha de ${formatPlateChipLabel(plate)} ${calcUnit}`}
                        >
                          <Text
                            variant="labelSmall"
                            style={[
                              styles.plateChipText,
                              isEnabled && styles.plateChipTextSelected,
                            ]}
                          >
                            {formatPlateChipLabel(plate)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.equipmentGroup}>
                  <Text variant="labelSmall" color="secondary" style={styles.sectionLabel}>
                    Barra ({calcUnit})
                  </Text>
                  <View style={styles.barOptionsRow}>
                    {barOptions.map((bar) => {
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
                          accessibilityRole="radio"
                          accessibilityState={{ selected: isSelected }}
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

        {activeTab === 'plates' && onApplyWeight ? (
          <View style={styles.stickyFooter}>
            <Pressable
              onPress={handleApplyPlatesWeight}
              disabled={targetWeight <= 0 || calculation.totalActualWeight <= 0}
              style={({ pressed }) => [
                styles.applyButton,
                (targetWeight <= 0 || calculation.totalActualWeight <= 0) &&
                  styles.applyButtonDisabled,
                pressed && !reducedMotion && styles.pressedScale,
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Aplicar ${formatPlateChipLabel(calculation.totalActualWeight)} ${calcUnit}`}
            >
              <Check size={16} color={colors.onPrimary} strokeWidth={2.6} />
              <Text style={styles.applyButtonText}>
                Aplicar {formatPlateChipLabel(calculation.totalActualWeight)} {calcUnit}
              </Text>
            </Pressable>
          </View>
        ) : null}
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
    scrollView: {
      flex: 1,
    },
    content: {
      paddingVertical: 14,
      gap: 12,
      paddingBottom: 24,
    },
    stickyFooter: {
      paddingTop: 10,
      paddingBottom: 14,
      borderTopWidth: 1,
      borderTopColor: colors.outlineVariant,
      backgroundColor: colors.surfaceContainerLow,
    },
    pressedScale: {
      transform: [{ scale: 0.97 }],
    },
    cardSection: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: 18,
      padding: 14,
      gap: 12,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
    },
    sectionLabel: {
      fontSize: 12,
      fontWeight: '600',
    },
    targetHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    targetRowLabel: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.onSurface,
    },
    targetInputBox: {
      flex: 1,
      maxWidth: 112,
      backgroundColor: colors.surfaceContainerHighest,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      alignItems: 'center',
      justifyContent: 'center',
    },
    targetWeightInput: {
      fontSize: 20,
      fontFamily: fontFamilies.outfitBold,
      fontWeight: '700',
      color: colors.onSurface,
      textAlign: 'center',
      width: '100%',
      padding: 0,
      fontVariant: ['tabular-nums'],
    },
    unitToggle: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceContainer,
      borderRadius: 12,
      padding: 3,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      gap: 2,
    },
    unitPill: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 9,
    },
    unitPillActive: {
      backgroundColor: colors.primary,
    },
    unitPillText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.onSurfaceVariant,
    },
    unitPillTextActive: {
      color: colors.onPrimary,
      fontWeight: '700',
    },
    stepButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.surfaceContainerHigh,
      alignItems: 'center',
      justifyContent: 'center',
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
      paddingVertical: 7,
      borderRadius: radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.outlineVariant,
    },
    quickStepText: {
      fontSize: 12,
      color: colors.onSurfaceVariant,
      fontWeight: '600',
      fontVariant: ['tabular-nums'],
    },
    equipmentTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.onSurface,
    },
    equipmentGroup: {
      gap: 8,
    },
    plateChipsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    plateChip: {
      minWidth: 48,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: colors.surfaceContainer,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      alignItems: 'center',
      justifyContent: 'center',
    },
    plateChipSelected: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    plateChipText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.onSurfaceVariant,
      fontVariant: ['tabular-nums'],
    },
    plateChipTextSelected: {
      color: colors.onPrimary,
      fontWeight: '700',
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
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
    },
    barChipSelected: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    barChipText: {
      fontSize: 12,
      color: colors.onSurfaceVariant,
      fontWeight: '600',
    },
    barChipTextSelected: {
      color: colors.onPrimary,
      fontWeight: '700',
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
