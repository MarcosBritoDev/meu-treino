import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
  PanResponder,
  LayoutChangeEvent,
} from 'react-native';
import Svg, {
  Path,
  Circle,
  Line,
  Defs,
  LinearGradient,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { TrendingUp, ChevronRight, ChevronDown, Check, Search, X } from 'lucide-react-native';
import { radii, spacing, fontFamilies, withAlpha, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { Card } from './Card';
import { Text } from './Text';
import { BottomSheet } from './BottomSheet';
import { MuscleIcon } from './MuscleIcon';
import { triggerHaptic } from './haptics';
import { formatarPeso, KG_TO_LB } from '../domain/weight';
import { calcEstimated1RM, DEFAULT_MAX_1RM_REPS, type OneRMFormula } from '../domain/progressMath';
import { normalizeSearchText } from '../domain/search';
import type {
  StrengthProgressionItem,
  Exercise1RMPoint,
  WeightUnit,
} from '../db/progress';

export interface StrengthCurveCardProps {
  exercises: StrengthProgressionItem[];
  unit: WeightUnit;
  formula: OneRMFormula;
  maxReps?: number;
  onFormulaChange: (formula: OneRMFormula) => void;
  onOpenExerciseDetail?: (exerciseId: string) => void;
}

const CHART_VIEWBOX_WIDTH = 320;
const CHART_VIEWBOX_HEIGHT = 148;
const CHART_START_X = 40;
const CHART_END_X = 308;
const CHART_TOP_Y = 18;
const CHART_BOTTOM_Y = 114;

const ptBrIntFormatter = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 0,
});

const ptBrDecimal1Formatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

function formatShortDate(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '—';
  const d = new Date(timestamp);
  const day = String(d.getDate()).padStart(2, '0');
  const months = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  return `${day} ${months[d.getMonth()]}`;
}

function formatAxisWeight(kgValue: number, unit: WeightUnit): string {
  const val = unit === 'lb' ? kgValue * KG_TO_LB : kgValue;
  if (!Number.isFinite(val) || val <= 0) return '0';
  return String(Math.round(val));
}

function getAnchorIndices(length: number, maxLabels: number): number[] {
  if (length <= 0) return [];
  if (length === 1) return [0];
  if (length <= maxLabels) return Array.from({ length }, (_, i) => i);
  const indices = new Set<number>([0, length - 1]);
  const step = (length - 1) / (maxLabels - 1);
  for (let i = 1; i < maxLabels - 1; i++) {
    indices.add(Math.round(i * step));
  }
  return Array.from(indices).sort((a, b) => a - b);
}

function getPoint1RMKg(
  point: Exercise1RMPoint,
  formula: OneRMFormula,
  maxReps: number = DEFAULT_MAX_1RM_REPS
): number {
  if (formula === 'brzycki') {
    return point.brzycki1rmKg > 0
      ? point.brzycki1rmKg
      : calcEstimated1RM(point.bestWeightKg, point.bestReps, 'brzycki', null, maxReps);
  }
  return point.epley1rmKg > 0
    ? point.epley1rmKg
    : calcEstimated1RM(point.bestWeightKg, point.bestReps, 'epley', null, maxReps);
}

function formatDeltaText(deltaKg: number, unit: WeightUnit): {
  text: string;
  direction: 'up' | 'down' | 'flat';
} {
  const raw = unit === 'lb' ? deltaKg * KG_TO_LB : deltaKg;
  const safe = Number.isFinite(raw) ? raw : 0;
  const rounded = Math.round(safe * 10) / 10;
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  const formatted = ptBrDecimal1Formatter.format(Math.abs(normalized));

  if (normalized > 0) {
    return { text: `+${formatted} ${unit}`, direction: 'up' };
  }
  if (normalized < 0) {
    return { text: `-${formatted} ${unit}`, direction: 'down' };
  }
  return { text: `0 ${unit}`, direction: 'flat' };
}

/**
 * Cartão interativo com curva de 1RM estimado (Epley / Brzycki) por exercício.
 */
export const StrengthCurveCard: React.FC<StrengthCurveCardProps> = ({
  exercises,
  unit,
  formula,
  maxReps = DEFAULT_MAX_1RM_REPS,
  onFormulaChange,
  onOpenExerciseDetail,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const [selectedExerciseId, setSelectedExerciseId] = useState<string | null>(
    exercises[0]?.exerciseId ?? null
  );
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sheetMuscleFilter, setSheetMuscleFilter] = useState<string | null>(null);

  // Sincroniza o exercício selecionado quando a lista muda (ex: filtro de músculo)
  useEffect(() => {
    if (exercises.length === 0) {
      setSelectedExerciseId(null);
      return;
    }
    const stillExists = exercises.some((e) => e.exerciseId === selectedExerciseId);
    if (!stillExists) {
      setSelectedExerciseId(exercises[0].exerciseId);
    }
  }, [exercises, selectedExerciseId]);

  const selectedExercise = useMemo(
    () => exercises.find((e) => e.exerciseId === selectedExerciseId) ?? exercises[0] ?? null,
    [exercises, selectedExerciseId]
  );

  const points: Exercise1RMPoint[] = useMemo(() => {
    if (!selectedExercise) return [];
    if (selectedExercise.history && selectedExercise.history.length > 0) {
      return selectedExercise.history;
    }
    return [];
  }, [selectedExercise]);

  useEffect(() => {
    setSelectedIndex(null);
  }, [selectedExercise?.exerciseId, formula, points.length]);

  const chartWidthPxRef = useRef<number>(0);
  const pointCountRef = useRef<number>(points.length);
  const selectedIndexRef = useRef<number | null>(selectedIndex);

  pointCountRef.current = points.length;
  selectedIndexRef.current = selectedIndex;

  const getChartIndexFromLocationX = useCallback((locationX: number): number | null => {
    const count = pointCountRef.current;
    const widthPx = chartWidthPxRef.current;
    if (count <= 0 || widthPx <= 0 || !Number.isFinite(locationX)) return null;
    if (count === 1) return 0;

    const svgX = (locationX / widthPx) * CHART_VIEWBOX_WIDTH;
    const span = CHART_END_X - CHART_START_X;
    const ratio = span > 0 ? (svgX - CHART_START_X) / span : 0;
    const clamped = Math.max(0, Math.min(1, ratio));
    const idx = Math.round(clamped * (count - 1));
    return Math.max(0, Math.min(count - 1, idx));
  }, []);

  const handleChartTap = useCallback(
    (locationX: number) => {
      const nextIndex = getChartIndexFromLocationX(locationX);
      if (nextIndex === null) return;
      triggerHaptic('selection');
      setSelectedIndex((prev) => (prev === nextIndex ? null : nextIndex));
    },
    [getChartIndexFromLocationX]
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) =>
          pointCountRef.current >= 2 &&
          Math.abs(g.dx) > Math.abs(g.dy) &&
          Math.abs(g.dx) > 6,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          const nextIndex = getChartIndexFromLocationX(e.nativeEvent.locationX);
          if (nextIndex !== null && nextIndex !== selectedIndexRef.current) {
            triggerHaptic('selection');
            setSelectedIndex(nextIndex);
          }
        },
        onPanResponderMove: (e) => {
          const nextIndex = getChartIndexFromLocationX(e.nativeEvent.locationX);
          if (nextIndex !== null && nextIndex !== selectedIndexRef.current) {
            triggerHaptic('selection');
            setSelectedIndex(nextIndex);
          }
        },
      }),
    [getChartIndexFromLocationX]
  );

  const handleChartLayout = useCallback((e: LayoutChangeEvent) => {
    chartWidthPxRef.current = e.nativeEvent.layout.width;
  }, []);

  const chartData = useMemo(() => {
    if (points.length === 0) {
      return {
        coords: [] as { x: number; y: number; valueKg: number; point: Exercise1RMPoint }[],
        yMax: 1,
        yMid: 0.5,
        yMin: 0,
        peakKg: 0,
        peakY: CHART_TOP_Y,
        xAxisIndices: [] as number[],
        linePath: '',
        areaPath: '',
      };
    }

    const values = points.map((p) => getPoint1RMKg(p, formula, maxReps));
    const maxVal = Math.max(...values, 1);
    const minVal = Math.min(...values);
    const diff = maxVal - minVal;

    const yMax = diff === 0 ? maxVal + Math.max(2, maxVal * 0.1) : maxVal + diff * 0.18;
    const yMin =
      diff === 0
        ? Math.max(0, minVal - Math.max(2, minVal * 0.1))
        : Math.max(0, minVal - diff * 0.18);
    const yRange = Math.max(1, yMax - yMin);

    const chartWidth = CHART_END_X - CHART_START_X;
    const chartHeight = CHART_BOTTOM_Y - CHART_TOP_Y;

    const coords = points.map((p, idx) => {
      const valueKg = values[idx];
      const x =
        points.length === 1
          ? CHART_START_X + chartWidth / 2
          : CHART_START_X + (idx / (points.length - 1)) * chartWidth;
      const norm = (valueKg - yMin) / yRange;
      const y = CHART_BOTTOM_Y - Math.max(0, Math.min(1, norm)) * chartHeight;
      return { x, y, valueKg, point: p };
    });

    const linePath =
      coords.length >= 2
        ? coords.reduce(
            (acc, c, idx) => (idx === 0 ? `M ${c.x} ${c.y}` : `${acc} L ${c.x} ${c.y}`),
            ''
          )
        : '';

    const areaPath =
      coords.length >= 2
        ? `${linePath} L ${coords[coords.length - 1].x} ${CHART_BOTTOM_Y} L ${coords[0].x} ${CHART_BOTTOM_Y} Z`
        : '';

    const peakNorm = (maxVal - yMin) / yRange;
    const peakY = CHART_BOTTOM_Y - Math.max(0, Math.min(1, peakNorm)) * chartHeight;

    return {
      coords,
      yMax,
      yMid: (yMax + yMin) / 2,
      yMin,
      peakKg: maxVal,
      peakY,
      xAxisIndices: getAnchorIndices(coords.length, 4),
      linePath,
      areaPath,
    };
  }, [points, formula, maxReps]);

  if (!selectedExercise) return null;

  const activeIndex =
    selectedIndex !== null && selectedIndex >= 0 && selectedIndex < chartData.coords.length
      ? selectedIndex
      : null;
  const activeCoord = activeIndex !== null ? chartData.coords[activeIndex] : null;
  const latestCoord =
    chartData.coords.length > 0 ? chartData.coords[chartData.coords.length - 1] : null;

  const displayValueKg = activeCoord
    ? activeCoord.valueKg
    : latestCoord
    ? latestCoord.valueKg
    : formula === 'brzycki'
    ? selectedExercise.currentBrzycki1rmKg ??
      calcEstimated1RM(selectedExercise.bestWeightKg, selectedExercise.bestReps, 'brzycki', null, maxReps)
    : selectedExercise.currentE1rmKg;

  const displayDeltaKg = activeCoord
    ? points.length > 0
      ? Math.round((activeCoord.valueKg - getPoint1RMKg(points[0], formula, maxReps)) * 10) / 10
      : 0
    : formula === 'brzycki'
    ? selectedExercise.brzyckiDeltaKg ?? selectedExercise.deltaKg
    : selectedExercise.deltaKg;

  const deltaInfo = formatDeltaText(displayDeltaKg, unit);
  const displayWeightKg = activeCoord
    ? activeCoord.point.bestWeightKg
    : latestCoord
    ? latestCoord.point.bestWeightKg
    : selectedExercise.bestWeightKg;
  const displayReps = activeCoord
    ? activeCoord.point.bestReps
    : latestCoord
    ? latestCoord.point.bestReps
    : selectedExercise.bestReps;

  const showAllCircles = chartData.coords.length <= 14;

  const uniqueMuscles = useMemo(() => {
    const set = new Set<string>();
    for (const ex of exercises) {
      if (ex.muscleGroup) set.add(ex.muscleGroup);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [exercises]);

  const filteredPickerExercises = useMemo(() => {
    const q = normalizeSearchText(searchQuery);
    return exercises.filter((ex) => {
      if (sheetMuscleFilter && ex.muscleGroup !== sheetMuscleFilter) return false;
      if (!q) return true;
      return (
        normalizeSearchText(ex.name).includes(q) ||
        normalizeSearchText(ex.muscleGroup).includes(q)
      );
    });
  }, [exercises, searchQuery, sheetMuscleFilter]);

  return (
    <Card variant="surface" style={styles.card}>
      {/* Cabeçalho + Seletor Epley / Brzycki */}
      <View style={styles.headerRow}>
        <View style={styles.headerTitleCol}>
          <View style={styles.titleLine}>
            <TrendingUp size={16} color={colors.primaryText} strokeWidth={1.85} />
            <Text variant="headline" numberOfLines={1} style={styles.cardTitle}>
              Curva de 1RM
            </Text>
          </View>
          <Text variant="labelSmall" color="secondary" numberOfLines={1}>
            {formula === 'epley'
              ? 'Epley · Carga × (1 + reps/30)'
              : 'Brzycki · Carga × 36 / (37 − reps)'}
          </Text>
        </View>

        <View style={styles.formulaToggle} accessibilityRole="tablist">
          {(['epley', 'brzycki'] as OneRMFormula[]).map((item) => {
            const isActive = formula === item;
            return (
              <Pressable
                key={item}
                onPress={() => {
                  if (formula !== item) {
                    triggerHaptic('selection');
                    onFormulaChange(item);
                  }
                }}
                style={({ pressed }) => [
                  styles.formulaBtn,
                  isActive && styles.formulaBtnActive,
                  pressed && styles.pressScale,
                ]}
                accessible={true}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
                accessibilityLabel={item === 'epley' ? 'Fórmula Epley' : 'Fórmula Brzycki'}
              >
                <Text
                  variant="labelSmall"
                  style={[styles.formulaBtnText, isActive && styles.formulaBtnTextActive]}
                >
                  {item === 'epley' ? 'Epley' : 'Brzycki'}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Seletor compacto de exercício (abre BottomSheet com busca e filtro de músculo) */}
      <Pressable
        onPress={() => {
          if (exercises.length <= 1) return;
          triggerHaptic('light');
          setSearchQuery('');
          setSheetMuscleFilter(null);
          setPickerOpen(true);
        }}
        disabled={exercises.length <= 1}
        style={({ pressed }) => [
          styles.exerciseSelectorBtn,
          exercises.length > 1 && pressed && styles.pressScale,
        ]}
        accessible={true}
        accessibilityRole="button"
        accessibilityLabel={`Exercício selecionado: ${selectedExercise.name}. Toque para trocar`}
      >
        <View style={styles.selectorIconWrap}>
          <MuscleIcon muscle={selectedExercise.muscleGroup} size={18} />
        </View>
        <View style={styles.selectorTextCol}>
          <Text variant="bodyMedium" numberOfLines={1} style={styles.selectorTitle}>
            {selectedExercise.name}
          </Text>
          <Text variant="labelSmall" color="secondary" numberOfLines={1}>
            {`${selectedExercise.muscleGroup} · ${selectedExercise.sessionCount} ${
              selectedExercise.sessionCount === 1 ? 'sessão' : 'sessões'
            }`}
          </Text>
        </View>
        {exercises.length > 1 && (
          <ChevronDown size={18} color={colors.onSurfaceVariant} strokeWidth={1.85} />
        )}
      </Pressable>

      {/* Leitura principal (ponto selecionado ou mais recente) */}
      <View style={styles.readoutRow}>
        <View style={styles.readoutLeft}>
          <View style={styles.readoutValueRow}>
            <Text variant="numberMedium" tabular style={styles.readoutValue}>
              {formatarPeso(displayValueKg, unit)}
            </Text>
            <View
              style={[
                styles.deltaBadge,
                deltaInfo.direction === 'up'
                  ? styles.deltaBadgeUp
                  : deltaInfo.direction === 'down'
                  ? styles.deltaBadgeDown
                  : styles.deltaBadgeFlat,
              ]}
            >
              <Text
                variant="labelSmall"
                tabular
                style={[
                  styles.deltaText,
                  deltaInfo.direction === 'up'
                    ? styles.deltaTextUp
                    : deltaInfo.direction === 'down'
                    ? styles.deltaTextDown
                    : styles.deltaTextFlat,
                ]}
              >
                {deltaInfo.text}
              </Text>
            </View>
          </View>
          <Text variant="bodySmall" color="secondary" tabular numberOfLines={1}>
            {activeCoord
              ? `${formatShortDate(activeCoord.point.date)} · Melhor série: ${formatarPeso(
                  displayWeightKg,
                  unit
                )} × ${ptBrIntFormatter.format(Math.round(displayReps))}`
              : `Melhor série: ${formatarPeso(displayWeightKg, unit)} × ${ptBrIntFormatter.format(
                  Math.round(displayReps)
                )} · ${selectedExercise.sessionCount} sessões`}
          </Text>
        </View>

        {activeCoord && (
          <Pressable
            onPress={() => {
              triggerHaptic('light');
              setSelectedIndex(null);
            }}
            hitSlop={8}
            style={({ pressed }) => [styles.clearScrubBtn, pressed && styles.pressScale]}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel="Limpar seleção do gráfico"
          >
            <X size={14} color={colors.onSurfaceVariant} strokeWidth={2} />
          </Pressable>
        )}
      </View>

      {/* Gráfico SVG da curva de 1RM */}
      {chartData.coords.length >= 2 ? (
        <View
          style={styles.chartTouchArea}
          onLayout={handleChartLayout}
          {...panResponder.panHandlers}
        >
          <Pressable
            onPress={(e) => handleChartTap(e.nativeEvent.locationX)}
            style={styles.chartPressable}
          >
            <Svg
              width="100%"
              height={156}
              viewBox={`0 0 ${CHART_VIEWBOX_WIDTH} ${CHART_VIEWBOX_HEIGHT}`}
            >
              <Defs>
                <LinearGradient id="strengthCurveGrad" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0%" stopColor={colors.primary} stopOpacity="0.26" />
                  <Stop offset="100%" stopColor={colors.primary} stopOpacity="0.01" />
                </LinearGradient>
              </Defs>

              {/* Linhas de grade horizontais */}
              {[CHART_TOP_Y, (CHART_TOP_Y + CHART_BOTTOM_Y) / 2, CHART_BOTTOM_Y].map(
                (gy, i) => (
                  <Line
                    key={`grid-${i}`}
                    x1={CHART_START_X}
                    y1={gy}
                    x2={CHART_END_X}
                    y2={gy}
                    stroke={withAlpha(colors.outline, 0.24)}
                    strokeWidth={1}
                    strokeDasharray={i === 2 ? undefined : '3 3'}
                  />
                )
              )}

              {/* Linha de referência do pico de 1RM */}
              <Line
                x1={CHART_START_X}
                y1={chartData.peakY}
                x2={CHART_END_X}
                y2={chartData.peakY}
                stroke={withAlpha(colors.primary, 0.45)}
                strokeWidth={1}
                strokeDasharray="4 3"
              />

              {/* Eixo Y */}
              <SvgText
                x={CHART_START_X - 6}
                y={CHART_TOP_Y + 4}
                fill={colors.onSurfaceVariant}
                fontSize={10}
                textAnchor="end"
              >
                {formatAxisWeight(chartData.yMax, unit)}
              </SvgText>
              <SvgText
                x={CHART_START_X - 6}
                y={(CHART_TOP_Y + CHART_BOTTOM_Y) / 2 + 3}
                fill={colors.onSurfaceVariant}
                fontSize={10}
                textAnchor="end"
              >
                {formatAxisWeight(chartData.yMid, unit)}
              </SvgText>
              <SvgText
                x={CHART_START_X - 6}
                y={CHART_BOTTOM_Y + 3}
                fill={colors.onSurfaceVariant}
                fontSize={10}
                textAnchor="end"
              >
                {formatAxisWeight(chartData.yMin, unit)}
              </SvgText>

              {/* Área e curva */}
              {chartData.areaPath ? (
                <Path d={chartData.areaPath} fill="url(#strengthCurveGrad)" />
              ) : null}
              {chartData.linePath ? (
                <Path
                  d={chartData.linePath}
                  fill="none"
                  stroke={colors.primary}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : null}

              {/* Guia vertical ao selecionar um ponto */}
              {activeCoord && (
                <Line
                  x1={activeCoord.x}
                  y1={CHART_TOP_Y}
                  x2={activeCoord.x}
                  y2={CHART_BOTTOM_Y}
                  stroke={withAlpha(colors.primary, 0.55)}
                  strokeWidth={1.25}
                  strokeDasharray="3 3"
                />
              )}

              {/* Pontos */}
              {chartData.coords.map((c, idx) => {
                const isSelected = activeIndex === idx;
                const isLastIdle = activeIndex === null && idx === chartData.coords.length - 1;
                if (!showAllCircles && !isSelected && !isLastIdle) return null;

                return (
                  <React.Fragment key={c.point.sessionId || `pt-${idx}`}>
                    {(isSelected || isLastIdle) && (
                      <Circle
                        cx={c.x}
                        cy={c.y}
                        r={isSelected ? 7 : 5.5}
                        fill={withAlpha(colors.primary, 0.22)}
                      />
                    )}
                    <Circle
                      cx={c.x}
                      cy={c.y}
                      r={isSelected ? 4 : isLastIdle ? 3.5 : 2.5}
                      fill={isSelected || isLastIdle ? colors.primary : colors.surfaceContainer}
                      stroke={colors.primary}
                      strokeWidth={isSelected || isLastIdle ? 1.5 : 1.75}
                    />
                  </React.Fragment>
                );
              })}

              {/* Rótulos do eixo X */}
              {chartData.xAxisIndices.map((idx) => {
                const c = chartData.coords[idx];
                if (!c) return null;
                const anchor =
                  idx === 0
                    ? 'start'
                    : idx === chartData.coords.length - 1
                    ? 'end'
                    : 'middle';
                return (
                  <SvgText
                    key={`x-${idx}`}
                    x={c.x}
                    y={CHART_BOTTOM_Y + 20}
                    fill={colors.onSurfaceVariant}
                    fontSize={10}
                    textAnchor={anchor}
                  >
                    {formatShortDate(c.point.date)}
                  </SvgText>
                );
              })}
            </Svg>
          </Pressable>
        </View>
      ) : (
        <View style={styles.insufficientBox}>
          <Text variant="bodySmall" color="secondary">
            Registre pelo menos 2 sessões neste período para visualizar a curva completa.
          </Text>
        </View>
      )}

      {/* Rodapé com atalho para detalhes do exercício */}
      {onOpenExerciseDetail && (
        <Pressable
          onPress={() => {
            triggerHaptic('light');
            onOpenExerciseDetail(selectedExercise.exerciseId);
          }}
          style={({ pressed }) => [styles.footerLink, pressed && styles.pressScale]}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel={`Abrir histórico completo de ${selectedExercise.name}`}
        >
          <Text variant="labelSmall" color="coral" style={styles.footerLinkText}>
            {`Histórico e PRs de ${selectedExercise.name}`}
          </Text>
          <ChevronRight size={14} color={colors.primaryText} strokeWidth={2} />
        </Pressable>
      )}

      {/* BottomSheet de seleção de exercício com busca e filtro por músculo */}
      <BottomSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Selecionar exercício"
      >
        <View style={styles.sheetBody}>
          <View style={styles.searchBox}>
            <Search size={16} color={colors.onSurfaceVariant} strokeWidth={1.85} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Buscar exercício ou músculo..."
              placeholderTextColor={colors.onSurfaceVariant}
              style={styles.searchInput}
              returnKeyType="search"
              autoCorrect={false}
            />
            {searchQuery.length > 0 && (
              <Pressable
                onPress={() => setSearchQuery('')}
                hitSlop={8}
                style={({ pressed }) => [pressed && styles.pressScale]}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel="Limpar busca"
              >
                <X size={16} color={colors.onSurfaceVariant} strokeWidth={1.85} />
              </Pressable>
            )}
          </View>

          {uniqueMuscles.length > 1 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.sheetMuscleRow}
              style={styles.sheetMuscleScroll}
            >
              <Pressable
                onPress={() => {
                  triggerHaptic('selection');
                  setSheetMuscleFilter(null);
                }}
                style={({ pressed }) => [
                  styles.sheetMuscleChip,
                  sheetMuscleFilter === null && styles.sheetMuscleChipActive,
                  pressed && styles.pressScale,
                ]}
              >
                <Text
                  variant="labelSmall"
                  style={[
                    styles.sheetMuscleChipText,
                    sheetMuscleFilter === null && styles.sheetMuscleChipTextActive,
                  ]}
                >
                  Todos
                </Text>
              </Pressable>
              {uniqueMuscles.map((m) => {
                const active = sheetMuscleFilter === m;
                return (
                  <Pressable
                    key={m}
                    onPress={() => {
                      triggerHaptic('selection');
                      setSheetMuscleFilter(active ? null : m);
                    }}
                    style={({ pressed }) => [
                      styles.sheetMuscleChip,
                      active && styles.sheetMuscleChipActive,
                      pressed && styles.pressScale,
                    ]}
                  >
                    <Text
                      variant="labelSmall"
                      style={[
                        styles.sheetMuscleChipText,
                        active && styles.sheetMuscleChipTextActive,
                      ]}
                    >
                      {m}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          <ScrollView
            style={styles.sheetList}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {filteredPickerExercises.length === 0 ? (
              <View style={styles.sheetEmpty}>
                <Text variant="bodySmall" color="secondary">
                  Nenhum exercício encontrado.
                </Text>
              </View>
            ) : (
              filteredPickerExercises.map((ex) => {
                const isSelected = ex.exerciseId === selectedExercise.exerciseId;
                const ex1rmKg =
                  formula === 'brzycki'
                    ? ex.currentBrzycki1rmKg ??
                      calcEstimated1RM(ex.bestWeightKg, ex.bestReps, 'brzycki', null, maxReps)
                    : ex.currentE1rmKg;
                return (
                  <Pressable
                    key={ex.exerciseId}
                    onPress={() => {
                      triggerHaptic('selection');
                      setSelectedExerciseId(ex.exerciseId);
                      setPickerOpen(false);
                    }}
                    style={({ pressed }) => [
                      styles.sheetItemRow,
                      isSelected && styles.sheetItemRowSelected,
                      pressed && styles.pressScale,
                    ]}
                  >
                    <MuscleIcon muscle={ex.muscleGroup} size={18} />
                    <View style={styles.sheetItemTextCol}>
                      <Text variant="bodyMedium" numberOfLines={1} style={styles.sheetItemName}>
                        {ex.name}
                      </Text>
                      <Text variant="labelSmall" color="secondary" numberOfLines={1}>
                        {`${ex.muscleGroup} · ${ex.sessionCount} ${
                          ex.sessionCount === 1 ? 'sessão' : 'sessões'
                        }`}
                      </Text>
                    </View>
                    <Text variant="bodySmall" tabular style={styles.sheetItem1rm}>
                      {formatarPeso(ex1rmKg, unit)}
                    </Text>
                    {isSelected && (
                      <Check size={16} color={colors.primaryText} strokeWidth={2.2} />
                    )}
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </View>
      </BottomSheet>
    </Card>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      padding: spacing.lg,
      marginBottom: spacing.md,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.sm,
      marginBottom: spacing.sm,
    },
    headerTitleCol: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    titleLine: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    cardTitle: {
      flexShrink: 1,
    },
    formulaToggle: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceContainer,
      borderRadius: radii.pill,
      padding: 2,
      borderWidth: 1,
      borderColor: withAlpha(colors.outline, 0.25),
    },
    formulaBtn: {
      paddingHorizontal: spacing.sm,
      paddingVertical: 5,
      borderRadius: radii.pill,
    },
    formulaBtnActive: {
      backgroundColor: colors.surfaceContainerHigh,
    },
    formulaBtnText: {
      color: colors.onSurfaceVariant,
      fontFamily: fontFamilies.dmSansMedium,
    },
    formulaBtnTextActive: {
      color: colors.primaryText,
      fontFamily: fontFamilies.outfitSemiBold,
    },
    exerciseSelectorBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 48,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      marginBottom: spacing.md,
      borderRadius: radii.input,
      backgroundColor: colors.surfaceContainerHigh,
      borderWidth: 1,
      borderColor: withAlpha(colors.outline, 0.25),
    },
    selectorIconWrap: {
      width: 32,
      height: 32,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceContainer,
      alignItems: 'center',
      justifyContent: 'center',
    },
    selectorTextCol: {
      flex: 1,
      minWidth: 0,
      gap: 1,
    },
    selectorTitle: {
      fontFamily: fontFamilies.outfitSemiBold,
      color: colors.onSurface,
    },
    sheetBody: {
      gap: spacing.sm,
      paddingBottom: spacing.md,
    },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: 44,
      paddingHorizontal: spacing.sm,
      borderRadius: radii.input,
      backgroundColor: colors.surfaceContainerHigh,
      borderWidth: 1,
      borderColor: withAlpha(colors.outline, 0.25),
    },
    searchInput: {
      flex: 1,
      color: colors.onSurface,
      fontFamily: fontFamilies.dmSansRegular,
      fontSize: 15,
      paddingVertical: 8,
    },
    sheetMuscleScroll: {
      flexGrow: 0,
    },
    sheetMuscleRow: {
      gap: spacing.xs,
      paddingVertical: 2,
    },
    sheetMuscleChip: {
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceContainerHigh,
      borderWidth: 1,
      borderColor: withAlpha(colors.outline, 0.22),
    },
    sheetMuscleChipActive: {
      backgroundColor: withAlpha(colors.primary, 0.14),
      borderColor: withAlpha(colors.primary, 0.55),
    },
    sheetMuscleChipText: {
      color: colors.onSurfaceVariant,
      fontFamily: fontFamilies.dmSansMedium,
    },
    sheetMuscleChipTextActive: {
      color: colors.primaryText,
      fontFamily: fontFamilies.outfitSemiBold,
    },
    sheetList: {
      maxHeight: 340,
    },
    sheetEmpty: {
      paddingVertical: spacing.lg,
      alignItems: 'center',
    },
    sheetItemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 52,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radii.input,
    },
    sheetItemRowSelected: {
      backgroundColor: withAlpha(colors.primary, 0.1),
    },
    sheetItemTextCol: {
      flex: 1,
      minWidth: 0,
      gap: 1,
    },
    sheetItemName: {
      color: colors.onSurface,
      fontFamily: fontFamilies.dmSansMedium,
    },
    sheetItem1rm: {
      color: colors.onSurfaceVariant,
      fontFamily: fontFamilies.outfitSemiBold,
    },
    readoutRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.xs,
      gap: spacing.sm,
    },
    readoutLeft: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    readoutValueRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    readoutValue: {
      color: colors.onSurface,
    },
    deltaBadge: {
      paddingHorizontal: spacing.sm,
      paddingVertical: 2,
      borderRadius: radii.pill,
    },
    deltaBadgeUp: {
      backgroundColor: withAlpha(colors.success, 0.14),
    },
    deltaBadgeDown: {
      backgroundColor: withAlpha(colors.error, 0.14),
    },
    deltaBadgeFlat: {
      backgroundColor: colors.surfaceContainer,
    },
    deltaText: {
      fontFamily: fontFamilies.outfitSemiBold,
    },
    deltaTextUp: {
      color: colors.success,
    },
    deltaTextDown: {
      color: colors.error,
    },
    deltaTextFlat: {
      color: colors.onSurfaceVariant,
    },
    clearScrubBtn: {
      width: 28,
      height: 28,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceContainerHigh,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chartTouchArea: {
      marginTop: spacing.xs,
    },
    chartPressable: {
      width: '100%',
    },
    insufficientBox: {
      paddingVertical: spacing.lg,
      alignItems: 'center',
    },
    footerLink: {
      marginTop: spacing.sm,
      paddingTop: spacing.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: withAlpha(colors.outline, 0.25),
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    footerLinkText: {
      flex: 1,
    },
    pressScale: {
      transform: [{ scale: 0.97 }],
    },
  });
