import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  PanResponder,
  LayoutChangeEvent,
} from 'react-native';
import Svg, {
  Path,
  Circle,
  Rect,
  Line,
  Defs,
  LinearGradient,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import {
  TrendingUp,
  X,
  Play,
  RotateCcw,
} from 'lucide-react-native';
import { radii, spacing, fontFamilies, withAlpha, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { Card } from './Card';
import { Text } from './Text';
import { Button } from './Button';
import { triggerHaptic } from './haptics';
import { formatarPeso, KG_TO_LB } from '../domain/weight';
import { calcEstimated1RM, DEFAULT_MAX_1RM_REPS, type OneRMFormula } from '../domain/progressMath';
import { useSettingsStore } from '../store/useSettingsStore';
import type {
  ProgressEvolutionPoint,
  WeightUnit,
} from '../db/progress';

export type EvolutionMetric = 'volume' | 'sets' | 'e1rm';

export interface ProgressEvolutionChartCardProps {
  unit: WeightUnit;
  periodLabel?: string;
  selectedGroupName: string | null;
  selectedWorkoutId: string | null;
  selectedWorkoutName: string | null;
  selectedExerciseId: string | null;
  selectedExerciseName: string | null;
  isFiltered: boolean;
  onResetFilters: () => void;
  onStartWorkout?: (workoutId: string, workoutName: string) => void;
  points: ProgressEvolutionPoint[];
}

const CHART_VIEWBOX_WIDTH = 320;
const CHART_VIEWBOX_HEIGHT = 148;
const CHART_START_X = 38;
const CHART_END_X = 310;
const CHART_TOP_Y = 16;
const CHART_BOTTOM_Y = 116;

const ptBrIntFormatter = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 0,
});

function formatInt(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value);
  return ptBrIntFormatter.format(Object.is(rounded, -0) ? 0 : rounded);
}

function formatShortDate(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '—';
  const d = new Date(timestamp);
  const day = String(d.getDate()).padStart(2, '0');
  const months = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  return `${day} ${months[d.getMonth()]}`;
}

function formatDurationCompact(min: number): string {
  if (!Number.isFinite(min) || min <= 0) return '1 min';
  const r = Math.round(min);
  if (r < 60) return `${r} min`;
  const h = Math.floor(r / 60);
  const m = r % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}min`;
}

function getPointE1rmKg(
  point: ProgressEvolutionPoint,
  formula: OneRMFormula,
  maxReps: number = DEFAULT_MAX_1RM_REPS
): number {
  if (formula === 'brzycki') {
    if (typeof point.brzycki1rmKg === 'number' && point.brzycki1rmKg > 0) {
      return point.brzycki1rmKg;
    }
    if (point.bestWeightKg && point.bestReps) {
      return calcEstimated1RM(point.bestWeightKg, point.bestReps, 'brzycki', null, maxReps);
    }
    return 0;
  }
  if (typeof point.epley1rmKg === 'number' && point.epley1rmKg > 0) {
    return point.epley1rmKg;
  }
  if (point.bestWeightKg && point.bestReps) {
    return calcEstimated1RM(point.bestWeightKg, point.bestReps, 'epley', null, maxReps);
  }
  return 0;
}

function formatMetricValue(
  point: ProgressEvolutionPoint,
  metric: EvolutionMetric,
  unit: WeightUnit,
  formula: OneRMFormula,
  maxReps: number
): string {
  if (metric === 'sets') {
    const n = Math.max(0, Math.round(point.validSetsCount));
    return `${formatInt(n)} ${n === 1 ? 'série' : 'séries'}`;
  }
  if (metric === 'e1rm') {
    const kg = getPointE1rmKg(point, formula, maxReps);
    return kg > 0 ? formatarPeso(kg, unit) : `0 ${unit}`;
  }
  const converted = unit === 'lb' ? point.volumeKg * KG_TO_LB : point.volumeKg;
  return `${formatInt(converted)} ${unit}`;
}

function getNumericMetricValue(
  point: ProgressEvolutionPoint,
  metric: EvolutionMetric,
  unit: WeightUnit,
  formula: OneRMFormula,
  maxReps: number
): number {
  if (metric === 'sets') {
    return Math.max(0, point.validSetsCount);
  }
  if (metric === 'e1rm') {
    const kg = getPointE1rmKg(point, formula, maxReps);
    return Math.max(0, unit === 'lb' ? kg * KG_TO_LB : kg);
  }
  return Math.max(0, unit === 'lb' ? point.volumeKg * KG_TO_LB : point.volumeKg);
}

function formatAxisLabel(value: number, metric: EvolutionMetric): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  if (metric === 'sets') return String(Math.round(value));
  if (value >= 1000) {
    const k = value / 1000;
    return k >= 10 ? `${Math.round(k)}k` : `${k.toFixed(1).replace('.0', '')}k`;
  }
  return String(Math.round(value));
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

export const ProgressEvolutionChartCard: React.FC<ProgressEvolutionChartCardProps> = ({
  unit,
  periodLabel,
  selectedGroupName,
  selectedWorkoutId,
  selectedWorkoutName,
  selectedExerciseId,
  selectedExerciseName,
  isFiltered,
  onResetFilters,
  onStartWorkout,
  points,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const oneRmMaxReps = useSettingsStore((s) => s.oneRmMaxReps);
  const formula = useSettingsStore((s) => s.oneRmFormula);
  const setFormula = useSettingsStore((s) => s.setOneRmFormula);
  const [metric, setMetric] = useState<EvolutionMetric>('volume');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  useEffect(() => {
    if (!selectedExerciseId && metric === 'e1rm') {
      setMetric('volume');
    }
  }, [selectedExerciseId, metric]);

  const chartWidthPxRef = useRef<number>(0);
  const pointCountRef = useRef<number>(points.length);
  const selectedIndexRef = useRef<number | null>(selectedIndex);
  const isWorkoutCurve = selectedWorkoutId !== null || selectedExerciseId !== null;

  pointCountRef.current = points.length;
  selectedIndexRef.current = selectedIndex;

  useEffect(() => {
    setSelectedIndex(null);
  }, [selectedGroupName, selectedWorkoutId, selectedExerciseId, points.length, metric, formula]);

  const getChartIndexFromLocationX = useCallback(
    (locationX: number): number | null => {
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
    },
    []
  );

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
          pointCountRef.current >= 1 &&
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
      return { coords: [], yMax: 1, yMid: 0.5, xAxisIndices: [] as number[], linePath: '', areaPath: '' };
    }

    const values = points.map((p) => getNumericMetricValue(p, metric, unit, formula, oneRmMaxReps));
    const maxVal = Math.max(...values, 1);
    const minVal = isWorkoutCurve ? Math.min(...values) : 0;
    const diff = maxVal - minVal;

    const yMax = isWorkoutCurve
      ? diff === 0
        ? maxVal + Math.max(1, maxVal * 0.15)
        : maxVal + diff * 0.15
      : maxVal * 1.15;
    const yMin = isWorkoutCurve
      ? diff === 0
        ? Math.max(0, minVal - Math.max(1, minVal * 0.15))
        : Math.max(0, minVal - diff * 0.15)
      : 0;

    const yRange = Math.max(1, yMax - yMin);
    const chartWidth = CHART_END_X - CHART_START_X;
    const chartHeight = CHART_BOTTOM_Y - CHART_TOP_Y;

    const coords = points.map((p, idx) => {
      const val = values[idx];
      const x =
        points.length === 1
          ? CHART_START_X + chartWidth / 2
          : isWorkoutCurve
          ? CHART_START_X + (idx / (points.length - 1)) * chartWidth
          : CHART_START_X + ((idx + 0.5) / points.length) * chartWidth;
      const norm = (val - yMin) / yRange;
      const y = CHART_BOTTOM_Y - Math.max(0, Math.min(1, norm)) * chartHeight;
      return { x, y, value: val, point: p };
    });

    const linePath =
      isWorkoutCurve && coords.length >= 2
        ? coords.reduce(
            (acc, c, idx) => (idx === 0 ? `M ${c.x} ${c.y}` : `${acc} L ${c.x} ${c.y}`),
            ''
          )
        : '';

    const areaPath =
      isWorkoutCurve && coords.length >= 2
        ? `${linePath} L ${coords[coords.length - 1].x} ${CHART_BOTTOM_Y} L ${coords[0].x} ${CHART_BOTTOM_Y} Z`
        : '';

    const xAxisIndices = getAnchorIndices(coords.length, 4);
    const yMid = (yMax + yMin) / 2;

    return { coords, yMax, yMid, xAxisIndices, linePath, areaPath };
  }, [points, metric, unit, formula, oneRmMaxReps, isWorkoutCurve]);

  const activeIndex =
    selectedIndex !== null && selectedIndex >= 0 && selectedIndex < chartData.coords.length
      ? selectedIndex
      : null;
  const activeCoord = activeIndex !== null ? chartData.coords[activeIndex] : null;
  const latestPoint = points.length > 0 ? points[points.length - 1] : null;

  const barWidth = useMemo(() => {
    const count = Math.max(1, points.length);
    const span = CHART_END_X - CHART_START_X;
    const slot = span / count;
    return Math.max(6, Math.min(26, slot * 0.56));
  }, [points.length]);

  const showAllCircles = chartData.coords.length <= 15;

  return (
    <Card variant="surface" style={styles.card}>
      <View style={styles.headerTopRow}>
        <View style={styles.titleRow}>
          <TrendingUp size={18} color={colors.primaryText} strokeWidth={1.75} />
          <Text variant="headline" numberOfLines={1} style={styles.cardTitle}>
            {selectedExerciseName
              ? `Evolução · ${selectedExerciseName}`
              : selectedWorkoutName
              ? `Evolução · ${selectedWorkoutName}`
              : selectedGroupName
              ? `Sessões · ${selectedGroupName}`
              : 'Evolução por sessão'}
          </Text>
        </View>

        <View style={styles.metricToggle}>
          <Pressable
            onPress={() => {
              if (metric !== 'volume') {
                triggerHaptic('selection');
                setMetric('volume');
              }
            }}
            style={({ pressed }) => [
              styles.metricToggleBtn,
              metric === 'volume' && styles.metricToggleBtnActive,
              pressed && styles.pressed,
            ]}
            accessible={true}
            accessibilityRole="button"
            accessibilityState={{ selected: metric === 'volume' }}
          >
            <Text
              variant="labelSmall"
              style={[
                styles.metricToggleText,
                metric === 'volume' && styles.metricToggleTextActive,
              ]}
            >
              Volume
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              if (metric !== 'sets') {
                triggerHaptic('selection');
                setMetric('sets');
              }
            }}
            style={({ pressed }) => [
              styles.metricToggleBtn,
              metric === 'sets' && styles.metricToggleBtnActive,
              pressed && styles.pressed,
            ]}
            accessible={true}
            accessibilityRole="button"
            accessibilityState={{ selected: metric === 'sets' }}
          >
            <Text
              variant="labelSmall"
              style={[
                styles.metricToggleText,
                metric === 'sets' && styles.metricToggleTextActive,
              ]}
            >
              Séries
            </Text>
          </Pressable>
          {selectedExerciseId !== null && (
            <Pressable
              onPress={() => {
                if (metric !== 'e1rm') {
                  triggerHaptic('selection');
                  setMetric('e1rm');
                }
              }}
              style={({ pressed }) => [
                styles.metricToggleBtn,
                metric === 'e1rm' && styles.metricToggleBtnActive,
                pressed && styles.pressed,
              ]}
              accessible={true}
              accessibilityRole="button"
              accessibilityState={{ selected: metric === 'e1rm' }}
            >
              <Text
                variant="labelSmall"
                style={[
                  styles.metricToggleText,
                  metric === 'e1rm' && styles.metricToggleTextActive,
                ]}
              >
                1RM
              </Text>
            </Pressable>
          )}
        </View>
      </View>

      {selectedExerciseId !== null && metric === 'e1rm' && (
        <View style={styles.formulaRow}>
          <Text variant="labelSmall" color="secondary">
            {formula === 'epley' ? 'Fórmula Epley' : 'Fórmula Brzycki'}
          </Text>
          <View style={styles.formulaToggle}>
            {(['epley', 'brzycki'] as OneRMFormula[]).map((f) => {
              const active = formula === f;
              return (
                <Pressable
                  key={f}
                  onPress={() => {
                    if (formula !== f) {
                      triggerHaptic('selection');
                      setFormula(f);
                    }
                  }}
                  style={({ pressed }) => [
                    styles.formulaToggleBtn,
                    active && styles.formulaToggleBtnActive,
                    pressed && styles.pressed,
                  ]}
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text
                    variant="labelSmall"
                    style={[
                      styles.formulaToggleText,
                      active && styles.formulaToggleTextActive,
                    ]}
                  >
                    {f === 'epley' ? 'Epley' : 'Brzycki'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      {points.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text variant="bodyMedium" style={styles.emptyTitle}>
            {selectedExerciseName
              ? `Sem sessões com ${selectedExerciseName}`
              : selectedWorkoutName
              ? `Sem sessões de ${selectedWorkoutName}`
              : selectedGroupName
              ? `Sem sessões de ${selectedGroupName}`
              : 'Nenhuma sessão concluída'}
          </Text>
          <Text variant="bodySmall" color="secondary" style={styles.emptySubtitle}>
            {selectedExerciseName
              ? 'Conclua uma sessão com este exercício para acompanhar sua evolução.'
              : selectedWorkoutName
              ? 'Conclua uma sessão deste treino para acompanhar a curva de evolução.'
              : 'Conclua treinos neste período ou ajuste os filtros acima.'}
          </Text>

          <View style={styles.emptyActions}>
            {selectedWorkoutId && selectedWorkoutName && onStartWorkout && (
              <Button
                title={`Iniciar ${selectedWorkoutName}`}
                variant="primary"
                size="sm"
                icon={<Play size={14} color={colors.onPrimary} strokeWidth={2.2} />}
                onPress={() => onStartWorkout(selectedWorkoutId, selectedWorkoutName)}
              />
            )}
            {isFiltered && (
              <Button
                title="Voltar para Todos"
                variant="secondary"
                size="sm"
                icon={<RotateCcw size={14} color={colors.onSurface} strokeWidth={2} />}
                onPress={() => {
                  triggerHaptic('light');
                  onResetFilters();
                }}
              />
            )}
          </View>
        </View>
      ) : (
        <>
          <View style={styles.readoutRow}>
            <View style={styles.readoutLeft}>
              {activeCoord ? (
                <>
                  <Text variant="bodyLarge" tabular style={styles.readoutValue}>
                    {formatMetricValue(activeCoord.point, metric, unit, formula, oneRmMaxReps)}
                  </Text>
                  <Text variant="bodySmall" color="secondary" tabular numberOfLines={1}>
                    {metric === 'e1rm' && activeCoord.point.bestWeightKg && activeCoord.point.bestReps
                      ? `${formatShortDate(activeCoord.point.date)} · Melhor série: ${formatarPeso(
                          activeCoord.point.bestWeightKg,
                          unit
                        )} × ${activeCoord.point.bestReps}`
                      : `${activeCoord.point.workoutName} · ${formatShortDate(
                          activeCoord.point.date
                        )} · ${formatDurationCompact(activeCoord.point.durationMin)}`}
                  </Text>
                </>
              ) : latestPoint ? (
                <>
                  <Text variant="bodyLarge" tabular style={styles.readoutValue}>
                    {formatMetricValue(latestPoint, metric, unit, formula, oneRmMaxReps)}
                  </Text>
                  <Text variant="bodySmall" color="secondary" tabular numberOfLines={1}>
                    {metric === 'e1rm' && latestPoint.bestWeightKg && latestPoint.bestReps
                      ? `Última (${formatShortDate(latestPoint.date)}): ${formatarPeso(
                          latestPoint.bestWeightKg,
                          unit
                        )} × ${latestPoint.bestReps} · ${points.length} ${
                          points.length === 1 ? 'sessão' : 'sessões'
                        }`
                      : `Última: ${latestPoint.workoutName} · ${formatShortDate(
                          latestPoint.date
                        )} · ${points.length} ${points.length === 1 ? 'sessão' : 'sessões'}`}
                  </Text>
                </>
              ) : null}
            </View>

            {activeCoord && (
              <Pressable
                onPress={() => {
                  triggerHaptic('light');
                  setSelectedIndex(null);
                }}
                hitSlop={8}
                style={({ pressed }) => [
                  styles.clearScrubBtn,
                  pressed && styles.pressed,
                ]}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel="Limpar seleção do gráfico"
              >
                <X size={14} color={colors.onSurfaceVariant} strokeWidth={2} />
              </Pressable>
            )}
          </View>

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
                height={164}
                viewBox={`0 0 ${CHART_VIEWBOX_WIDTH} ${CHART_VIEWBOX_HEIGHT}`}
              >
                <Defs>
                  <LinearGradient id="evolutionAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0%" stopColor={colors.primary} stopOpacity="0.24" />
                    <Stop offset="100%" stopColor={colors.primary} stopOpacity="0.01" />
                  </LinearGradient>
                </Defs>

                {[CHART_TOP_Y, (CHART_TOP_Y + CHART_BOTTOM_Y) / 2, CHART_BOTTOM_Y].map(
                  (gy, i) => (
                    <Line
                      key={`grid-${i}`}
                      x1={CHART_START_X}
                      y1={gy}
                      x2={CHART_END_X}
                      y2={gy}
                      stroke={withAlpha(colors.outline, 0.25)}
                      strokeWidth={1}
                      strokeDasharray={i === 2 ? undefined : '3 3'}
                    />
                  )
                )}

                <SvgText
                  x={CHART_START_X - 6}
                  y={CHART_TOP_Y + 4}
                  fill={colors.onSurfaceVariant}
                  fontSize={10}
                  textAnchor="end"
                >
                  {formatAxisLabel(chartData.yMax, metric)}
                </SvgText>
                <SvgText
                  x={CHART_START_X - 6}
                  y={(CHART_TOP_Y + CHART_BOTTOM_Y) / 2 + 3}
                  fill={colors.onSurfaceVariant}
                  fontSize={10}
                  textAnchor="end"
                >
                  {formatAxisLabel(chartData.yMid, metric)}
                </SvgText>
                <SvgText
                  x={CHART_START_X - 6}
                  y={CHART_BOTTOM_Y + 3}
                  fill={colors.onSurfaceVariant}
                  fontSize={10}
                  textAnchor="end"
                >
                  0
                </SvgText>

                {activeCoord && (
                  <Line
                    x1={activeCoord.x}
                    y1={CHART_TOP_Y - 4}
                    x2={activeCoord.x}
                    y2={CHART_BOTTOM_Y}
                    stroke={withAlpha(colors.primary, 0.55)}
                    strokeWidth={1.25}
                    strokeDasharray="3 3"
                  />
                )}

                {isWorkoutCurve ? (
                  <>
                    {chartData.areaPath ? (
                      <Path d={chartData.areaPath} fill="url(#evolutionAreaGrad)" />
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
                    {chartData.coords.map((c, idx) => {
                      const isActive = idx === activeIndex;
                      if (!isActive && !showAllCircles && idx !== chartData.coords.length - 1) {
                        return null;
                      }
                      return (
                        <Circle
                          key={c.point.sessionId}
                          cx={c.x}
                          cy={c.y}
                          r={isActive ? 5.5 : 3.5}
                          fill={isActive ? colors.primary : colors.surface}
                          stroke={colors.primary}
                          strokeWidth={isActive ? 2.5 : 2}
                        />
                      );
                    })}
                  </>
                ) : (
                  chartData.coords.map((c, idx) => {
                    const isActive = idx === activeIndex;
                    const barHeight = Math.max(4, CHART_BOTTOM_Y - c.y);
                    return (
                      <Rect
                        key={c.point.sessionId}
                        x={c.x - barWidth / 2}
                        y={CHART_BOTTOM_Y - barHeight}
                        width={barWidth}
                        height={barHeight}
                        rx={Math.min(4, barWidth / 2)}
                        fill={
                          activeIndex === null
                            ? colors.primary
                            : isActive
                            ? colors.primary
                            : withAlpha(colors.primary, 0.35)
                        }
                      />
                    );
                  })
                )}

                {chartData.xAxisIndices.map((idx) => {
                  const c = chartData.coords[idx];
                  if (!c) return null;
                  const isFirst = idx === 0;
                  const isLast = idx === chartData.coords.length - 1;
                  const anchor =
                    chartData.coords.length === 1
                      ? 'middle'
                      : isFirst
                      ? 'start'
                      : isLast
                      ? 'end'
                      : 'middle';
                  return (
                    <SvgText
                      key={`x-${idx}`}
                      x={c.x}
                      y={CHART_VIEWBOX_HEIGHT - 6}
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
        </>
      )}
    </Card>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    pressed: {
      transform: [{ scale: 0.97 }],
    },
    card: {
      padding: spacing.md,
      gap: spacing.sm,
    },
    headerTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      flex: 1,
      minWidth: 0,
    },
    cardTitle: {
      flexShrink: 1,
    },
    metricToggle: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceContainer,
      borderRadius: radii.pill,
      padding: 2,
      borderWidth: 1,
      borderColor: withAlpha(colors.outlineVariant, 0.55),
    },
    metricToggleBtn: {
      paddingHorizontal: 11,
      paddingVertical: 4,
      borderRadius: radii.pill,
    },
    metricToggleBtnActive: {
      backgroundColor: colors.primary,
    },
    metricToggleText: {
      color: colors.onSurfaceVariant,
      fontFamily: fontFamilies.medium,
    },
    metricToggleTextActive: {
      color: colors.onPrimary,
      fontFamily: fontFamilies.semiBold,
    },
    formulaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    formulaToggle: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceContainer,
      borderRadius: radii.pill,
      padding: 2,
      borderWidth: 1,
      borderColor: withAlpha(colors.outlineVariant, 0.5),
    },
    formulaToggleBtn: {
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: radii.pill,
    },
    formulaToggleBtnActive: {
      backgroundColor: colors.surfaceContainerHigh,
    },
    formulaToggleText: {
      color: colors.onSurfaceVariant,
      fontFamily: fontFamilies.dmSansMedium,
    },
    formulaToggleTextActive: {
      color: colors.primaryText,
      fontFamily: fontFamilies.outfitSemiBold,
    },
    readoutRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
      minHeight: 42,
    },
    readoutLeft: {
      flex: 1,
      gap: 2,
    },
    readoutValue: {
      fontFamily: fontFamilies.bold,
      color: colors.onSurface,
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
      width: '100%',
    },
    chartPressable: {
      width: '100%',
    },
    emptyBox: {
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.xs,
      alignItems: 'center',
      gap: spacing.xs,
    },
    emptyTitle: {
      fontFamily: fontFamilies.semiBold,
      textAlign: 'center',
    },
    emptySubtitle: {
      textAlign: 'center',
      maxWidth: 280,
    },
    emptyActions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: spacing.sm,
      marginTop: spacing.xs,
    },
  });
