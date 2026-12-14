import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  ScrollView,
  StyleSheet,
  View,
  Pressable,
  Modal,
  useWindowDimensions,
} from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  MoreVertical,
  Trophy,
  TrendingUp,
  Calendar,
  Lightbulb,
  Plus,
  Dumbbell,
  Info,
  Sparkles,
  Pencil,
  Archive,
  ChevronLeft,
  ChevronRight,
  X,
  Zap,
  Weight,
  Cable,
  User,
  Boxes,
  Sliders,
  CircleDot,
  ShieldCheck,
  HeartPulse,
  Ellipsis,
  Star,
} from 'lucide-react-native';
import Svg, {
  Defs,
  LinearGradient,
  Stop,
  Line,
  Path,
  Circle,
  Text as SvgText,
} from 'react-native-svg';
import { RootStackParamList } from '../navigation/types';
import { radii, spacing, fontFamilies, withAlpha, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import {
  ScreenHeader,
  Text,
  Button,
  PRBadge,
  BottomSheet,
  ConfirmModal,
  DateRangePickerSheet,
  formatCompactDateRange,
  Toast,
  triggerHaptic,
  type DateRangeResult,
} from '../ui';
import { useChartScrubGesture } from '../ui/useChartScrubGesture';
import {
  getExerciseById,
  getExerciseRecords,
  getExerciseSessionHistory,
  getExerciseEvolutionPoints,
  getActiveWorkouts,
  addExerciseToWorkout,
  createQuickWorkout,
  archiveExercise,
  WorkoutOption,
} from '../db/library';
import {
  deriveBodyRegion,
  parseExecutionTips,
  filterEvolutionByPeriod,
  filterByDateRange,
  formatPtBrDateMedium,
  formatPtBrDateLong,
  formatPtBrDateDayMonth,
  ExerciseItemData,
  type EvolutionPeriodFilter,
} from '../domain/search';
import {
  parseSecondaryMuscles,
  normalizeEquipmentName,
} from '../domain/exerciseCatalog';
import { formatarPeso, KG_TO_LB } from '../domain/weight';
import { calcEstimated1RM, type OneRMFormula } from '../domain/progressMath';
import { useSettingsStore } from '../store/useSettingsStore';
import {
  EXERCISE_DETAIL_FIXTURES,
  type ExerciseDetailFixtureMode,
} from '../dev/exerciseDetailFixtures';

const ptBrIntFormatter = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 0,
});
const ptBrPercentFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const HISTORY_PAGE_SIZE = 20;
const CHART_VIEWBOX_WIDTH = 340;
const CHART_START_X = 50;
const CHART_END_X = 315;

function formatChartPointDate(timestamp: number | null): string {
  if (!timestamp) return '—';
  const base = formatPtBrDateDayMonth(timestamp);
  const year = new Date(timestamp).getFullYear();
  if (year !== new Date().getFullYear()) {
    return `${base} ${year}`;
  }
  return base;
}

function formatWeightNumber(kg: number, unit: 'kg' | 'lb'): string {
  return formatarPeso(kg, unit).replace(/ (kg|lb)$/, '');
}

function formatRestDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const remS = safe % 60;
  return remS > 0 ? `${mins}m ${remS}s` : `${mins}m`;
}

function getAnchorIndices(length: number, maxLabels = 4): number[] {
  if (length <= 0) return [];
  if (length <= maxLabels) {
    return Array.from({ length }, (_, i) => i);
  }
  const indices = new Set<number>([0]);
  for (let i = 1; i < maxLabels - 1; i++) {
    indices.add(Math.round((i * (length - 1)) / (maxLabels - 1)));
  }
  indices.add(length - 1);
  return Array.from(indices).sort((a, b) => a - b);
}

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

interface EvolutionChartPoint {
  date: number;
  weight: number;
  epley1rmKg?: number;
  brzycki1rmKg?: number;
  bestSetWeightKg?: number;
  bestSetReps?: number;
}

interface ExerciseEvolutionChartProps {
  points: EvolutionChartPoint[];
  activePeakValueKg: number;
  unit: 'kg' | 'lb';
  chartMetric: 'weight' | 'e1rm';
  onChangeChartMetric: (metric: 'weight' | 'e1rm') => void;
  oneRmFormula: OneRMFormula;
  onChangeOneRmFormula: (formula: OneRMFormula) => void;
  period: EvolutionPeriodFilter;
  onChangePeriod: (period: EvolutionPeriodFilter) => void;
  isCustomPeriod: boolean;
  onOpenDatePicker: () => void;
  getEvolutionPointValueKg: (pt: EvolutionChartPoint) => number;
  colors: ThemeColors;
  styles: ReturnType<typeof createStyles>;
}

const ExerciseEvolutionChart = React.memo(function ExerciseEvolutionChart({
  points,
  activePeakValueKg,
  unit,
  chartMetric,
  onChangeChartMetric,
  oneRmFormula,
  onChangeOneRmFormula,
  period,
  onChangePeriod,
  isCustomPeriod,
  onOpenDatePicker,
  getEvolutionPointValueKg,
  colors,
  styles,
}: ExerciseEvolutionChartProps) {
  const [selectedPointIndex, setSelectedPointIndex] = useState<number | null>(null);

  useEffect(() => {
    setSelectedPointIndex(null);
  }, [points.length, chartMetric, period, oneRmFormula]);

  const handleSelectScrubIndex = useCallback((nextIndex: number) => {
    triggerHaptic('selection');
    setSelectedPointIndex(nextIndex);
  }, []);

  const { panGesture, handleChartLayout, getChartIndexFromLocationX } = useChartScrubGesture({
    pointCount: points.length,
    minPoints: 2,
    viewBoxWidth: CHART_VIEWBOX_WIDTH,
    chartStartX: CHART_START_X,
    chartEndX: CHART_END_X,
    selectedIndex: selectedPointIndex,
    onSelectIndex: handleSelectScrubIndex,
  });

  const handleStepChartPoint = useCallback(
    (direction: -1 | 1) => {
      const count = points.length;
      if (count < 2) return;
      triggerHaptic('selection');
      setSelectedPointIndex((prev) => {
        if (prev === null) {
          return direction === -1 ? count - 1 : 0;
        }
        const next = prev + direction;
        if (next < 0) return 0;
        if (next >= count) return null;
        return next;
      });
    },
    [points.length]
  );

  const handleChartTap = useCallback(
    (locationX: number) => {
      const nextIndex = getChartIndexFromLocationX(locationX);
      if (nextIndex === null) return;
      triggerHaptic('selection');
      setSelectedPointIndex((prev) => (prev === nextIndex ? null : nextIndex));
    },
    [getChartIndexFromLocationX]
  );

  const hasEnoughPoints = points.length >= 2;
  const topY = 20;
  const bottomY = 110;
  const startX = CHART_START_X;
  const endX = CHART_END_X;

  const { coords, yMax, yMin, midWeight, linePath, areaPath, xAxisIndices } = useMemo(() => {
    if (!hasEnoughPoints) {
      return {
        coords: [] as {
          x: number;
          y: number;
          weight: number;
          date: number;
          bestSetWeightKg?: number;
          bestSetReps?: number;
        }[],
        yMax: 0,
        yMin: 0,
        midWeight: 0,
        linePath: '',
        areaPath: '',
        xAxisIndices: [] as number[],
      };
    }

    const weights = points.map((p) => getEvolutionPointValueKg(p));
    const minW = Math.min(...weights);
    const maxW = Math.max(...weights);
    const diff = maxW - minW;

    const computedYMax = diff === 0 ? maxW + 2 : maxW + diff * 0.15;
    const computedYMin = diff === 0 ? Math.max(0, minW - 2) : Math.max(0, minW - diff * 0.15);
    const rawRange = computedYMax - computedYMin;
    const yRange = Number.isFinite(rawRange) && rawRange > 0 ? rawRange : 1;

    const chartWidth = endX - startX;
    const chartHeight = bottomY - topY;

    const computedCoords = points.map((p, idx) => {
      const safeWeight = getEvolutionPointValueKg(p);
      const x = startX + (idx / (points.length - 1)) * chartWidth;
      const normalizedY = (safeWeight - computedYMin) / yRange;
      const y = bottomY - normalizedY * chartHeight;
      return {
        x,
        y,
        weight: safeWeight,
        date: p.date,
        bestSetWeightKg: p.bestSetWeightKg,
        bestSetReps: p.bestSetReps,
      };
    });

    const computedLinePath = computedCoords.reduce(
      (acc, c, idx) => (idx === 0 ? `M ${c.x} ${c.y}` : `${acc} L ${c.x} ${c.y}`),
      ''
    );

    const computedAreaPath =
      computedCoords.length > 0
        ? `${computedLinePath} L ${computedCoords[computedCoords.length - 1].x} ${bottomY + 5} L ${computedCoords[0].x} ${bottomY + 5} Z`
        : '';

    return {
      coords: computedCoords,
      yMax: computedYMax,
      yMin: computedYMin,
      midWeight: (computedYMax + computedYMin) / 2,
      linePath: computedLinePath,
      areaPath: computedAreaPath,
      xAxisIndices: getAnchorIndices(computedCoords.length, 4),
    };
  }, [hasEnoughPoints, points, getEvolutionPointValueKg, startX, endX]);

  const activeIndex =
    selectedPointIndex !== null &&
    selectedPointIndex >= 0 &&
    selectedPointIndex < coords.length
      ? selectedPointIndex
      : null;
  const activePoint = activeIndex !== null ? coords[activeIndex] : null;
  const showAllCircles = coords.length <= 15;

  const customLabel =
    typeof period === 'object' && period.type === 'custom'
      ? period.label || formatCompactDateRange(period.startTs, period.endTs)
      : 'Datas';

  return (
    <View style={styles.chartContainer}>
      <View style={styles.chartHeaderRow}>
        <View style={styles.chartTopBar}>
          <View style={styles.chartPeakRow}>
            {activePoint ? (
              <>
                <Text variant="labelSmall" color="secondary" numberOfLines={1}>
                  {`${formatChartPointDate(activePoint.date)} ·`}
                </Text>
                <Text variant="bodyLarge" tabular style={styles.chartPeakValue}>
                  {formatarPeso(activePoint.weight, unit)}
                </Text>
                {chartMetric === 'e1rm' && activePoint.bestSetWeightKg && activePoint.bestSetReps ? (
                  <Text variant="labelSmall" color="secondary" tabular numberOfLines={1}>
                    {`(${formatarPeso(activePoint.bestSetWeightKg, unit)} × ${activePoint.bestSetReps})`}
                  </Text>
                ) : null}
              </>
            ) : (
              <>
                <Text variant="labelSmall" color="secondary">
                  {chartMetric === 'e1rm' ? 'Pico 1RM:' : 'Pico atual:'}
                </Text>
                <Text variant="bodyLarge" tabular style={styles.chartPeakValue}>
                  {points.length > 0 ? formatarPeso(activePeakValueKg, unit) : '—'}
                </Text>
              </>
            )}
          </View>

          {hasEnoughPoints && (
            <View style={styles.chartStepperRow}>
              {activePoint && (
                <Pressable
                  onPress={() => {
                    triggerHaptic('light');
                    setSelectedPointIndex(null);
                  }}
                  hitSlop={8}
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel="Voltar para pico atual"
                  style={({ pressed }) => [
                    styles.chartStepperBtn,
                    pressed && styles.chartStepperBtnPressed,
                  ]}
                >
                  <X size={14} color={colors.onSurfaceVariant} strokeWidth={2} />
                </Pressable>
              )}

              <Pressable
                onPress={() => handleStepChartPoint(-1)}
                disabled={activeIndex === 0}
                hitSlop={8}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel="Sessão anterior no gráfico"
                style={({ pressed }) => [
                  styles.chartStepperBtn,
                  activeIndex === 0 && styles.chartStepperBtnDisabled,
                  pressed && activeIndex !== 0 && styles.chartStepperBtnPressed,
                ]}
              >
                <ChevronLeft
                  size={16}
                  color={activeIndex === 0 ? colors.textMuted : colors.onSurfaceVariant}
                  strokeWidth={2}
                />
              </Pressable>

              <Pressable
                onPress={() => handleStepChartPoint(1)}
                hitSlop={8}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={
                  activeIndex === coords.length - 1
                    ? 'Voltar para pico atual'
                    : 'Próxima sessão no gráfico'
                }
                style={({ pressed }) => [
                  styles.chartStepperBtn,
                  pressed && styles.chartStepperBtnPressed,
                ]}
              >
                <ChevronRight
                  size={16}
                  color={colors.onSurfaceVariant}
                  strokeWidth={2}
                />
              </Pressable>
            </View>
          )}
        </View>

        <View style={styles.metricControlsRow}>
          <View style={styles.metricPillGroup} accessibilityRole="tablist">
            {([
              { key: 'weight', label: 'Carga' },
              { key: 'e1rm', label: '1RM est.' },
            ] as const).map((item) => {
              const isActive = chartMetric === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => {
                    if (chartMetric !== item.key) {
                      triggerHaptic('selection');
                      onChangeChartMetric(item.key);
                    }
                  }}
                  style={({ pressed }) => [
                    styles.metricPillBtn,
                    isActive && styles.metricPillBtnActive,
                    pressed && styles.periodChipPressed,
                  ]}
                  accessible={true}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isActive }}
                >
                  <Text
                    variant="labelSmall"
                    style={[
                      styles.metricPillText,
                      isActive && styles.metricPillTextActive,
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {chartMetric === 'e1rm' && (
            <View style={styles.metricPillGroup} accessibilityRole="tablist">
              {(['epley', 'brzycki'] as OneRMFormula[]).map((f) => {
                const isActive = oneRmFormula === f;
                return (
                  <Pressable
                    key={f}
                    onPress={() => {
                      if (oneRmFormula !== f) {
                        triggerHaptic('selection');
                        onChangeOneRmFormula(f);
                      }
                    }}
                    style={({ pressed }) => [
                      styles.metricPillBtn,
                      isActive && styles.metricPillBtnActive,
                      pressed && styles.periodChipPressed,
                    ]}
                    accessible={true}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: isActive }}
                  >
                    <Text
                      variant="labelSmall"
                      style={[
                        styles.metricPillText,
                        isActive && styles.metricPillTextActive,
                      ]}
                    >
                      {f === 'epley' ? 'Epley' : 'Brzycki'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        <View style={styles.periodChipsRow}>
          {(['4 sem', '3 meses', 'tudo'] as const).map((p) => {
            const isSelected = period === p;
            return (
              <Pressable
                key={p}
                onPress={() => {
                  triggerHaptic('selection');
                  onChangePeriod(p);
                }}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                style={({ pressed }) => [
                  styles.periodChip,
                  isSelected && styles.periodChipSelected,
                  pressed && styles.periodChipPressed,
                ]}
                accessible={true}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`Filtrar por ${p}`}
              >
                <Text
                  variant="labelSmall"
                  style={[
                    styles.periodChipText,
                    isSelected && styles.periodChipTextSelected,
                  ]}
                >
                  {p}
                </Text>
              </Pressable>
            );
          })}

          <Pressable
            onPress={() => {
              triggerHaptic('selection');
              onOpenDatePicker();
            }}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            style={({ pressed }) => [
              styles.periodChip,
              styles.periodDateChip,
              isCustomPeriod && styles.periodChipSelected,
              pressed && styles.periodChipPressed,
            ]}
            accessible={true}
            accessibilityRole="button"
            accessibilityState={{ selected: isCustomPeriod }}
            accessibilityLabel={
              isCustomPeriod
                ? `Período personalizado: ${customLabel}. Toque para alterar`
                : 'Selecionar intervalo de datas'
            }
          >
            <Calendar
              size={13}
              color={isCustomPeriod ? colors.onPrimary : colors.onSurfaceVariant}
              strokeWidth={2}
            />
            <Text
              variant="labelSmall"
              numberOfLines={1}
              style={[
                styles.periodChipText,
                isCustomPeriod && styles.periodChipTextSelected,
              ]}
            >
              {customLabel}
            </Text>
          </Pressable>
        </View>
      </View>

      {!hasEnoughPoints ? (
        <View style={styles.chartEmptyState}>
          <Text variant="bodySmall" color="secondary" style={styles.chartEmptyText}>
            {points.length === 0
              ? 'Nenhuma sessão registrada neste período.'
              : 'Apenas 1 sessão neste período. São necessárias pelo menos 2 sessões para traçar a evolução.'}
          </Text>
          <Pressable
            onPress={() => {
              triggerHaptic('selection');
              onChangePeriod('tudo');
            }}
            style={({ pressed }) => [
              styles.chartResetButton,
              pressed && styles.periodChipPressed,
            ]}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel="Voltar para todo o período"
          >
            <Text variant="labelSmall" style={styles.chartResetButtonText}>
              Mostrar tudo
            </Text>
          </Pressable>
        </View>
      ) : (
        <>
          <GestureDetector gesture={panGesture}>
            <Pressable
              onLayout={handleChartLayout}
              onPress={(e) => handleChartTap(e.nativeEvent.locationX)}
              pressRetentionOffset={{ top: 16, bottom: 16, left: 16, right: 16 }}
              accessible={true}
              accessibilityRole="adjustable"
              accessibilityLabel={
                activePoint
                  ? `${formatChartPointDate(activePoint.date)}: ${formatarPeso(activePoint.weight, unit)}`
                  : 'Gráfico de evolução de carga. Toque ou deslize para inspecionar os treinos.'
              }
              style={styles.svgWrapper}
            >
              <Svg viewBox="0 0 340 130" style={styles.svgStyle} pointerEvents="none">
                <Defs>
                  <LinearGradient id="evolutionGrad" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0%" stopColor={colors.primary} stopOpacity="0.30" />
                    <Stop offset="100%" stopColor={colors.primary} stopOpacity="0.0" />
                  </LinearGradient>
                </Defs>

                <Line
                  x1={startX - 10}
                  x2={endX + 15}
                  y1={topY}
                  y2={topY}
                  stroke={colors.outline}
                  strokeDasharray="3 3"
                  strokeOpacity={0.25}
                />
                <SvgText
                  x={6}
                  y={topY + 4}
                  fill={colors.onSurfaceVariant}
                  fontSize={10}
                  fontFamily="Outfit"
                  fontWeight="600"
                >
                  {formatWeightNumber(yMax, unit)}
                </SvgText>

                <Line
                  x1={startX - 10}
                  x2={endX + 15}
                  y1={(topY + bottomY) / 2}
                  y2={(topY + bottomY) / 2}
                  stroke={colors.outline}
                  strokeDasharray="3 3"
                  strokeOpacity={0.25}
                />
                <SvgText
                  x={6}
                  y={(topY + bottomY) / 2 + 4}
                  fill={colors.onSurfaceVariant}
                  fontSize={10}
                  fontFamily="Outfit"
                  fontWeight="600"
                >
                  {formatWeightNumber(midWeight, unit)}
                </SvgText>

                <Line
                  x1={startX - 10}
                  x2={endX + 15}
                  y1={bottomY}
                  y2={bottomY}
                  stroke={colors.outline}
                  strokeOpacity={0.25}
                />
                <SvgText
                  x={6}
                  y={bottomY + 4}
                  fill={colors.onSurfaceVariant}
                  fontSize={10}
                  fontFamily="Outfit"
                  fontWeight="600"
                >
                  {formatWeightNumber(yMin, unit)}
                </SvgText>

                {areaPath ? <Path d={areaPath} fill="url(#evolutionGrad)" /> : null}

                {linePath ? (
                  <Path
                    d={linePath}
                    fill="none"
                    stroke={colors.primaryText}
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ) : null}

                {activePoint && (
                  <Line
                    x1={activePoint.x}
                    x2={activePoint.x}
                    y1={topY}
                    y2={bottomY}
                    stroke={colors.primaryText}
                    strokeWidth={1.25}
                    strokeDasharray="3 3"
                    strokeOpacity={0.55}
                  />
                )}

                {coords.map((c, idx) => {
                  const isLast = idx === coords.length - 1;
                  const isSelected = activeIndex === idx;
                  const isHighlighted = activeIndex !== null ? isSelected : isLast;
                  if (!showAllCircles && !isLast && !isSelected) return null;
                  return (
                    <React.Fragment key={`pt-${idx}`}>
                      {isHighlighted && (
                        <Circle
                          cx={c.x}
                          cy={c.y}
                          r={10}
                          fill={colors.primary}
                          fillOpacity={0.2}
                        />
                      )}
                      <Circle
                        cx={c.x}
                        cy={c.y}
                        r={isHighlighted ? 6 : 4.5}
                        fill={isHighlighted ? colors.primary : colors.surfaceContainer}
                        stroke={isHighlighted ? colors.background : colors.primaryText}
                        strokeWidth={isHighlighted ? 2 : 2.5}
                      />
                    </React.Fragment>
                  );
                })}
              </Svg>
            </Pressable>
          </GestureDetector>

          <View style={styles.xAxisRow}>
            {xAxisIndices.map((idx) => {
              const c = coords[idx];
              const isLast = idx === coords.length - 1;
              return (
                <Text
                  key={`label-${idx}`}
                  variant="labelSmall"
                  tabular
                  numberOfLines={1}
                  style={[
                    styles.xAxisLabel,
                    isLast && styles.xAxisLabelLast,
                  ]}
                >
                  {formatPtBrDateDayMonth(c.date)}
                </Text>
              );
            })}
          </View>
        </>
      )}
    </View>
  );
});

export const ExerciseDetailScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isCompact = width <= 360;
  const route = useRoute<RouteProp<RootStackParamList, 'ExerciseDetail'>>();
  const exerciseId = route.params?.exerciseId;
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const unit = useSettingsStore((state) => state.unit);
  const oneRmFormula = useSettingsStore((state) => state.oneRmFormula);
  const setOneRmFormula = useSettingsStore((state) => state.setOneRmFormula);
  const oneRmMaxReps = useSettingsStore((state) => state.oneRmMaxReps);

  // Estados locais
  const [devFixtureMode, setDevFixtureMode] = useState<ExerciseDetailFixtureMode>('live');
  const activeFixture =
    __DEV__ && devFixtureMode !== 'live'
      ? EXERCISE_DETAIL_FIXTURES[devFixtureMode]
      : null;

  const [dbExercise, setDbExercise] = useState<ExerciseItemData | null>(null);
  const exercise = activeFixture ? activeFixture.exercise : dbExercise;
  const [period, setPeriod] = useState<EvolutionPeriodFilter>('4 sem');
  const [chartMetric, setChartMetric] = useState<'weight' | 'e1rm'>('weight');
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const isCustomPeriod = typeof period === 'object' && period.type === 'custom';
  const [menuVisible, setMenuVisible] = useState(false);
  const [archiveModalVisible, setArchiveModalVisible] = useState(false);
  const [bottomSheetVisible, setBottomSheetVisible] = useState(false);
  const [workouts, setWorkouts] = useState<WorkoutOption[]>([]);
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [visibleHistoryCount, setVisibleHistoryCount] = useState(HISTORY_PAGE_SIZE);

  useEffect(() => {
    setVisibleHistoryCount(HISTORY_PAGE_SIZE);
  }, [exerciseId, devFixtureMode, period]);

  // Carrega / recarrega os dados do exercício
  const loadExerciseData = useCallback(() => {
    if (!exerciseId) return;
    const ex = getExerciseById(exerciseId);
    setDbExercise(ex);
    setRefreshTrigger((prev) => prev + 1);
  }, [exerciseId]);

  useFocusEffect(
    useCallback(() => {
      loadExerciseData();
    }, [loadExerciseData])
  );

  // Consulta recordes pessoais (Maior carga e Melhor volume)
  const records = useMemo(() => {
    if (activeFixture) return activeFixture.records;
    if (!exerciseId) return { maxWeight: null, maxVolume: null };
    return getExerciseRecords(exerciseId);
  }, [activeFixture, exerciseId, refreshTrigger]);

  const hasRecords = Boolean(records.maxWeight);

  // Consulta pontos brutos de evolução para o gráfico
  const rawEvolutionPoints = useMemo(() => {
    if (activeFixture) return activeFixture.evolutionPoints;
    if (!exerciseId || !hasRecords) return [];
    return getExerciseEvolutionPoints(exerciseId);
  }, [activeFixture, exerciseId, hasRecords, refreshTrigger]);

  // Estatísticas e pontos filtrados conforme período selecionado
  const evolutionStats = useMemo(() => {
    return filterEvolutionByPeriod(rawEvolutionPoints, period);
  }, [rawEvolutionPoints, period]);

  const getEvolutionPointValueKg = useCallback(
    (pt: {
      weight: number;
      epley1rmKg?: number;
      brzycki1rmKg?: number;
      bestSetWeightKg?: number;
      bestSetReps?: number;
    }): number => {
      if (chartMetric === 'weight') {
        return Number.isFinite(pt.weight) ? pt.weight : 0;
      }
      if (oneRmFormula === 'brzycki') {
        if (typeof pt.brzycki1rmKg === 'number' && pt.brzycki1rmKg > 0) return pt.brzycki1rmKg;
        if (pt.bestSetWeightKg && pt.bestSetReps) {
          return calcEstimated1RM(pt.bestSetWeightKg, pt.bestSetReps, 'brzycki', null, oneRmMaxReps);
        }
        return Number.isFinite(pt.weight) ? pt.weight : 0;
      }
      if (typeof pt.epley1rmKg === 'number' && pt.epley1rmKg > 0) return pt.epley1rmKg;
      if (pt.bestSetWeightKg && pt.bestSetReps) {
        return calcEstimated1RM(pt.bestSetWeightKg, pt.bestSetReps, 'epley', null, oneRmMaxReps);
      }
      return Number.isFinite(pt.weight) ? pt.weight : 0;
    },
    [chartMetric, oneRmFormula, oneRmMaxReps]
  );

  const activeCycleChangePercent = useMemo(() => {
    const pts = evolutionStats.points;
    if (pts.length < 2) return 0;
    const first = getEvolutionPointValueKg(pts[0]);
    const last = getEvolutionPointValueKg(pts[pts.length - 1]);
    if (first <= 0) return 0;
    return Math.round(((last - first) / first) * 1000) / 10;
  }, [evolutionStats.points, getEvolutionPointValueKg]);

  const activePeakValueKg = useMemo(() => {
    if (evolutionStats.points.length === 0) return 0;
    return Math.max(...evolutionStats.points.map((p) => getEvolutionPointValueKg(p)));
  }, [evolutionStats.points, getEvolutionPointValueKg]);

  const handleOpenDatePicker = useCallback(() => {
    setDatePickerVisible(true);
  }, []);

  // Consulta histórico de sessões
  const sessionHistory = useMemo(() => {
    if (activeFixture) return activeFixture.sessionHistory;
    if (!exerciseId || !hasRecords) return [];
    return getExerciseSessionHistory(exerciseId, records.maxWeight?.weight);
  }, [activeFixture, exerciseId, hasRecords, records.maxWeight?.weight, refreshTrigger]);

  // Sincroniza o histórico apenas quando um período customizado está ativo
  const filteredSessionHistory = useMemo(() => {
    if (!isCustomPeriod) return sessionHistory;
    return filterByDateRange(sessionHistory, period.startTs, period.endTs);
  }, [sessionHistory, isCustomPeriod, period]);

  // Dicas de execução técnicas a partir das anotações salvas
  const tips = useMemo(() => {
    return parseExecutionTips(exercise?.notes);
  }, [exercise?.notes]);

  // Região corporal derivada do músculo
  const bodyRegion = useMemo(() => {
    return deriveBodyRegion(exercise?.muscleGroup ?? '');
  }, [exercise?.muscleGroup]);

  // Músculos secundários parseados
  const secondaryMusclesList = useMemo(() => {
    return parseSecondaryMuscles(exercise?.secondaryMuscles);
  }, [exercise?.secondaryMuscles]);

  const isDumbbell = useMemo(() => {
    return Boolean(exercise?.equipment?.toLowerCase().includes('halter'));
  }, [exercise?.equipment]);

  // Verifica se o modelo possui campo de favorito
  const hasFavoriteField = Boolean(exercise && 'isFavorite' in exercise);
  const isFavoriteActive = Boolean(exercise && (exercise as any).isFavorite);

  // Navega para edição no NewExerciseScreen
  const handleOpenEdit = useCallback(() => {
    if (!exercise) return;
    triggerHaptic('light');
    setMenuVisible(false);
    navigation.navigate('NewExercise', {
      exerciseId: exercise.id,
      initialName: exercise.name,
      fromScreen: 'Biblioteca',
    });
  }, [exercise, navigation]);

  // Abre bottom sheet para escolher treino
  const handleOpenAddToWorkout = useCallback(() => {
    triggerHaptic('light');
    const active = activeFixture ? activeFixture.workouts : getActiveWorkouts();
    setWorkouts(active);
    setBottomSheetVisible(true);
  }, [activeFixture]);

  // Adiciona exercício ao treino selecionado
  const handleSelectWorkout = useCallback(
    (workout: WorkoutOption) => {
      if (!exerciseId) return;
      try {
        addExerciseToWorkout(workout.id, exerciseId);
        triggerHaptic('success');
        setBottomSheetVisible(false);
        setToastMessage(`Exercício adicionado a ${workout.name}`);
        setToastVisible(true);
      } catch (err) {
        console.warn('Erro ao adicionar exercício:', err);
      }
    },
    [exerciseId]
  );

  // Cria treino rápido padrão se não houver treinos
  const handleCreateAndAdd = useCallback(() => {
    if (!exerciseId) return;
    try {
      const newWorkout = createQuickWorkout('Treino A');
      addExerciseToWorkout(newWorkout.id, exerciseId);
      triggerHaptic('success');
      setBottomSheetVisible(false);
      setToastMessage('Treino A criado e exercício adicionado');
      setToastVisible(true);
    } catch (err) {
      console.warn('Erro ao criar treino rápido:', err);
    }
  }, [exerciseId]);

  // Confirma arquivamento do exercício
  const handleConfirmArchive = useCallback(() => {
    if (!exerciseId) return;
    try {
      archiveExercise(exerciseId);
      triggerHaptic('medium');
      setArchiveModalVisible(false);
      navigation.goBack();
    } catch (err) {
      console.warn('Erro ao arquivar exercício:', err);
    }
  }, [exerciseId, navigation]);

  const renderEquipmentIcon = (equipmentName: string) => {
    const norm = normalizeEquipmentName(equipmentName);
    switch (norm) {
      case 'Barra':
        return <Weight size={14} color={colors.onSurfaceVariant} strokeWidth={1.75} />;
      case 'Halteres':
        return <Dumbbell size={14} color={colors.onSurfaceVariant} strokeWidth={1.75} />;
      case 'Máquina':
        return <Boxes size={14} color={colors.onSurfaceVariant} strokeWidth={1.75} />;
      case 'Cabo / Polia':
        return <Cable size={14} color={colors.onSurfaceVariant} strokeWidth={1.75} />;
      case 'Peso corporal':
        return <User size={14} color={colors.onSurfaceVariant} strokeWidth={1.75} />;
      case 'Smith':
        return <Sliders size={14} color={colors.onSurfaceVariant} strokeWidth={1.75} />;
      case 'Kettlebell':
        return <CircleDot size={14} color={colors.onSurfaceVariant} strokeWidth={1.75} />;
      case 'Barra de segurança':
        return <ShieldCheck size={14} color={colors.onSurfaceVariant} strokeWidth={1.75} />;
      case 'Cardio':
        return <HeartPulse size={14} color={colors.onSurfaceVariant} strokeWidth={1.75} />;
      case 'Outro':
      default:
        return <Ellipsis size={14} color={colors.onSurfaceVariant} strokeWidth={1.75} />;
    }
  };

  if (!exercise) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader
          title="Exercício"
          onBack={() => navigation.goBack()}
        />
        <View style={styles.notFoundContainer}>
          <Text variant="bodyLarge" color="secondary">
            Exercício não encontrado ou foi removido.
          </Text>
          <Button
            title="Voltar para a biblioteca"
            variant="secondary"
            onPress={() => navigation.goBack()}
            style={styles.notFoundButton}
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      {/* 1. CABEÇALHO */}
      <ScreenHeader
        title="Detalhes do exercício"
        onBack={() => navigation.goBack()}
        rightAction={
          <View style={styles.headerRightActions}>
            {hasFavoriteField && (
              <Pressable
                onPress={() => {
                  triggerHaptic('light');
                  // Se existir no modelo, acionaria atualização
                }}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel="Favoritar exercício"
                style={styles.headerIconButton}
              >
                <Star
                  size={20}
                  color={isFavoriteActive ? colors.primaryText : colors.onSurfaceVariant}
                  fill={isFavoriteActive ? colors.primaryText : 'none'}
                  strokeWidth={1.75}
                />
              </Pressable>
            )}

            <Pressable
              onPress={handleOpenEdit}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel="Editar exercício"
              style={styles.headerIconButton}
            >
              <Pencil size={20} color={colors.onSurfaceVariant} strokeWidth={1.75} />
            </Pressable>

            <Pressable
              onPress={() => {
                triggerHaptic('light');
                setMenuVisible(true);
              }}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel="Mais opções"
              style={styles.headerIconButton}
            >
              <MoreVertical size={20} color={colors.onSurfaceVariant} strokeWidth={1.75} />
            </Pressable>
          </View>
        }
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + 100 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* 2. IDENTIFICAÇÃO DO EXERCÍCIO */}
        <View style={styles.exerciseHeaderBlock}>
          {bodyRegion ? (
            <View style={styles.regionRow}>
              <Dumbbell size={15} color={colors.onSurfaceVariant} strokeWidth={1.75} />
              <Text variant="labelSmall" style={styles.regionText}>
                {bodyRegion}
              </Text>
            </View>
          ) : null}

          <Text variant="displayMedium" style={styles.exerciseName}>
            {exercise.name}
          </Text>

          {/* Linha de chips informativos principais (Músculo e Equipamento) */}
          <View style={styles.chipsRow}>
            {/* Músculo principal destacado com tint coral */}
            <View style={styles.primaryMuscleChip}>
              <Text variant="labelSmall" style={styles.primaryMuscleChipText}>
                {exercise.muscleGroup}
              </Text>
            </View>

            {/* Equipamento com ícone */}
            <View style={styles.infoPill}>
              {renderEquipmentIcon(exercise.equipment)}
              <Text variant="labelSmall" style={styles.infoPillText}>
                {exercise.equipment}
              </Text>
            </View>
          </View>

          {/* Linha discreta de metadados técnicos (Meta, Composto/Isolamento e Secundários) */}
          <View style={styles.metaTextRow}>
            <Text variant="bodySmall" color="secondary" style={styles.metaInlineText}>
              {exercise.defaultTargetType === 'time' ? 'Meta por tempo' : 'Meta por repetições'}
              {exercise.kind ? ` • ${exercise.kind === 'composto' ? 'Composto' : 'Isolamento'}` : ''}
              {secondaryMusclesList.length > 0 ? ` • Secundários: ${secondaryMusclesList.join(', ')}` : ''}
            </Text>
          </View>
        </View>

        {/* 3. RECORDES PESSOAIS (GRADE 2 COLUNAS, RADII.CARD 24PX, FLAT TONAL) */}
        <View style={styles.sectionContainer}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleLeft}>
              <View style={styles.trophyIconBox}>
                <Trophy size={14} color={colors.onPrimary} strokeWidth={2} />
              </View>
              <Text variant="bodyLarge" style={styles.sectionTitle}>
                Recordes pessoais
              </Text>
            </View>
            <Text variant="labelSmall" color="secondary">
              Ciclo atual
            </Text>
          </View>

          {hasRecords ? (
            <View style={styles.bentoGrid}>
              {/* Card 1: Maior carga */}
              <View style={[styles.bentoCard, isCompact && styles.bentoCardCompact]}>
                <View>
                  <View style={styles.recordHeaderRow}>
                    <Text variant="labelSmall" color="secondary" numberOfLines={1}>
                      Maior carga
                    </Text>
                    {isDumbbell && (
                      <Text variant="labelSmall" color="secondary" style={styles.dumbbellPill} numberOfLines={1}>
                        {isCompact ? '(2×)' : 'Halteres (2×)'}
                      </Text>
                    )}
                  </View>

                  <View style={styles.recordValueRow}>
                    <Text
                      variant="displayLarge"
                      tabular
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.6}
                      style={[styles.recordNumber, isCompact && styles.recordNumberCompact]}
                    >
                      {records.maxWeight
                        ? formatWeightNumber(records.maxWeight.weight, unit)
                        : '—'}
                    </Text>
                    <Text variant="bodyLarge" style={styles.recordUnit}>
                      {unit}
                    </Text>
                  </View>
                </View>

                <View style={styles.recordFooter}>
                  <Text variant="labelSmall" tabular style={styles.recordReps} numberOfLines={1}>
                    {records.maxWeight ? `× ${records.maxWeight.reps} reps` : '—'}
                  </Text>
                  <Text variant="labelSmall" color="secondary" numberOfLines={1}>
                    {formatPtBrDateMedium(records.maxWeight?.completedAt ?? null)}
                  </Text>
                </View>
              </View>

              {/* Card 2: Melhor volume */}
              <View style={[styles.bentoCard, isCompact && styles.bentoCardCompact]}>
                <View>
                  <View style={styles.recordHeaderRow}>
                    <Text variant="labelSmall" color="secondary" numberOfLines={1}>
                      Melhor volume
                    </Text>
                    {isDumbbell && (
                      <Text variant="labelSmall" color="secondary" style={styles.dumbbellPill} numberOfLines={1}>
                        {isCompact ? 'Total (2×)' : 'Volume total (2×)'}
                      </Text>
                    )}
                  </View>

                  <View style={styles.recordValueRow}>
                    <Text
                      variant="displayLarge"
                      tabular
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.6}
                      style={[styles.recordNumber, isCompact && styles.recordNumberCompact]}
                    >
                      {records.maxVolume
                        ? ptBrIntFormatter.format(
                            Math.round(
                              unit === 'lb'
                                ? records.maxVolume.volume * KG_TO_LB
                                : records.maxVolume.volume
                            )
                          )
                        : '—'}
                    </Text>
                    <Text variant="bodyLarge" style={styles.recordUnit}>
                      {unit}
                    </Text>
                  </View>
                </View>

                <View style={styles.recordFooter}>
                  <Text variant="labelSmall" tabular style={styles.recordReps} numberOfLines={1} adjustsFontSizeToFit>
                    {records.maxVolume
                      ? `${formatarPeso(records.maxVolume.weight, unit)} × ${records.maxVolume.reps}`
                      : '—'}
                  </Text>
                  <Text variant="labelSmall" color="secondary" numberOfLines={1}>
                    Volume série
                  </Text>
                </View>
              </View>
            </View>
          ) : (
            <View style={styles.emptyRecordsCard}>
              <View style={styles.bentoGrid}>
                <View style={[styles.bentoCard, isCompact && styles.bentoCardCompact]}>
                  <Text variant="labelSmall" color="secondary">
                    Maior carga
                  </Text>
                  <Text variant="displayLarge" tabular style={styles.recordNumberEmpty}>
                    —
                  </Text>
                  <Text variant="labelSmall" color="secondary">
                    Sem registros
                  </Text>
                </View>
                <View style={[styles.bentoCard, isCompact && styles.bentoCardCompact]}>
                  <Text variant="labelSmall" color="secondary">
                    Melhor volume
                  </Text>
                  <Text variant="displayLarge" tabular style={styles.recordNumberEmpty}>
                    —
                  </Text>
                  <Text variant="labelSmall" color="secondary">
                    Sem registros
                  </Text>
                </View>
              </View>

              <View style={styles.emptyRecordsNotice}>
                <Info size={16} color={colors.onSurfaceVariant} strokeWidth={1.75} />
                <Text variant="bodySmall" color="secondary" style={styles.emptyNoticeText}>
                  Registre este exercício para ver sua evolução
                </Text>
              </View>
            </View>
          )}
        </View>

        {/* 4. EVOLUÇÃO DE CARGA (EXIBIDO APENAS QUANDO HOUVER >= 2 SESSÕES TOTAIS) */}
        {hasRecords && rawEvolutionPoints.length >= 2 && (
          <View style={styles.sectionContainer}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionTitleLeft}>
                <TrendingUp size={20} color={colors.primaryText} strokeWidth={1.75} />
                <Text variant="bodyLarge" style={styles.sectionTitle}>
                  {chartMetric === 'e1rm' ? 'Evolução de 1RM' : 'Evolução de carga'}
                </Text>
              </View>

              {/* Badge de variação no ciclo */}
              {evolutionStats.points.length >= 2 && (
                <View style={styles.cycleBadge}>
                  <TrendingUp size={12} color={colors.onPrimary} strokeWidth={2} />
                  <Text variant="labelSmall" style={styles.cycleBadgeText}>
                    {`${activeCycleChangePercent >= 0 ? '+' : ''}${ptBrPercentFormatter.format(
                      activeCycleChangePercent
                    )}% no ciclo`}
                  </Text>
                </View>
              )}
            </View>

            {rawEvolutionPoints.length >= 2 && (
              <ExerciseEvolutionChart
                points={evolutionStats.points}
                activePeakValueKg={activePeakValueKg}
                unit={unit}
                chartMetric={chartMetric}
                onChangeChartMetric={setChartMetric}
                oneRmFormula={oneRmFormula}
                onChangeOneRmFormula={setOneRmFormula}
                period={period}
                onChangePeriod={setPeriod}
                isCustomPeriod={isCustomPeriod}
                onOpenDatePicker={handleOpenDatePicker}
                getEvolutionPointValueKg={getEvolutionPointValueKg}
                colors={colors}
                styles={styles}
              />
            )}
          </View>
        )}

        {/* 5. HISTÓRICO DE SESSÕES (SEM EXIBIÇÃO DE RPE) */}
        {hasRecords && sessionHistory.length > 0 && (
          <View style={styles.sectionContainer}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionTitleLeft}>
                <Calendar size={18} color={colors.onSurfaceVariant} strokeWidth={1.75} />
                <Text variant="bodyLarge" style={styles.sectionTitle}>
                  Histórico
                </Text>
              </View>
              <View style={[styles.countBadge, isCustomPeriod && styles.countBadgeFiltered]}>
                <Text
                  variant="labelSmall"
                  style={[styles.countBadgeText, isCustomPeriod && styles.countBadgeTextFiltered]}
                >
                  {isCustomPeriod
                    ? `${ptBrIntFormatter.format(filteredSessionHistory.length)} de ${ptBrIntFormatter.format(
                        sessionHistory.length
                      )} • filtrado`
                    : `${ptBrIntFormatter.format(filteredSessionHistory.length)} ${
                        filteredSessionHistory.length === 1 ? 'sessão' : 'sessões'
                      }`}
                </Text>
              </View>
            </View>

            <View style={styles.historyList}>
              {filteredSessionHistory.length === 0 ? (
                <View style={styles.historyEmptyCard}>
                  <Text variant="bodySmall" color="secondary">
                    Nenhuma sessão registrada neste intervalo.
                  </Text>
                  <Pressable
                    onPress={() => {
                      triggerHaptic('selection');
                      setPeriod('tudo');
                    }}
                    style={({ pressed }) => [
                      styles.chartResetButton,
                      pressed && styles.periodChipPressed,
                    ]}
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel="Limpar filtro de datas"
                  >
                    <Text variant="labelSmall" style={styles.chartResetButtonText}>
                      Mostrar tudo
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  {filteredSessionHistory.slice(0, visibleHistoryCount).map((item) => (
                <View key={item.sessionId} style={styles.historyCard}>
                  <View style={styles.historyCardHeader}>
                    <Text variant="bodyMedium" style={styles.historyDate}>
                      {formatPtBrDateLong(item.date)}
                    </Text>
                    {item.isAllTimePR ? (
                      <PRBadge label="Recorde" />
                    ) : (
                      <Text variant="labelSmall" color="secondary">
                        Sessão regular
                      </Text>
                    )}
                  </View>

                  <View style={styles.historyBestRow}>
                    <Text variant="headline" tabular style={styles.historyBestSet}>
                      {`${formatarPeso(item.bestWeight, unit)} × ${item.bestReps}`}
                    </Text>
                    <Text variant="labelSmall" color="secondary" style={styles.historyBestLabel}>
                      melhor série
                    </Text>
                  </View>

                  <View style={styles.historyMetaRow}>
                    <Text variant="labelSmall" tabular color="secondary">
                      {`vol. ${formatarPeso(item.totalVolume, unit)}`}
                    </Text>
                    <Text variant="labelSmall" color="secondary">
                      •
                    </Text>
                    <Text variant="labelSmall" tabular color="secondary">
                      {`${ptBrIntFormatter.format(item.setCount)} ${
                        item.setCount === 1 ? 'série' : 'séries'
                      }`}
                    </Text>
                    {exercise.defaultRestS ? (
                      <>
                        <Text variant="labelSmall" color="secondary">
                          •
                        </Text>
                        <Text variant="labelSmall" tabular color="secondary">
                          {`${formatRestDuration(exercise.defaultRestS)} descanso`}
                        </Text>
                      </>
                    ) : null}
                  </View>
                </View>
              ))}

              {filteredSessionHistory.length > visibleHistoryCount && (
                <Button
                  title={`Mostrar mais (${ptBrIntFormatter.format(
                    filteredSessionHistory.length - visibleHistoryCount
                  )} restantes)`}
                  variant="secondary"
                  onPress={() =>
                    setVisibleHistoryCount((prev) => prev + HISTORY_PAGE_SIZE)
                  }
                  style={styles.showMoreButton}
                />
              )}
                </>
              )}
            </View>
          </View>
        )}

        {/* 6. DICAS / NOTAS DE EXECUÇÃO (ÍCONE NEUTRO, SEM ÂMBAR) */}
        {tips.length > 0 && (
          <View style={styles.sectionContainer}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionTitleLeft}>
                <Lightbulb size={18} color={colors.onSurfaceVariant} strokeWidth={1.75} />
                <Text variant="bodyLarge" style={styles.sectionTitle}>
                  Dicas de execução
                </Text>
              </View>
            </View>

            <View style={styles.tipsList}>
              {tips.map((tip, idx) => (
                <View key={`tip-${idx}`} style={styles.tipCard}>
                  <View style={styles.tipIconBox}>
                    {idx === 0 ? (
                      <Dumbbell size={18} color={colors.onSurfaceVariant} strokeWidth={1.75} />
                    ) : idx === 1 ? (
                      <Sparkles size={18} color={colors.onSurfaceVariant} strokeWidth={1.75} />
                    ) : (
                      <Info size={18} color={colors.onSurfaceVariant} strokeWidth={1.75} />
                    )}
                  </View>
                  <View style={styles.tipContent}>
                    <Text variant="bodyMedium" style={styles.tipTitle}>
                      {tip.title}
                    </Text>
                    <Text variant="bodySmall" color="secondary" style={styles.tipText}>
                      {tip.text}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      {/* 7. BOTÃO FIXO INFERIOR */}
      <View
        style={[
          styles.floatingFooter,
          { paddingBottom: Math.max(spacing.md, insets.bottom + 8) },
        ]}
      >
        <Button
          title="Adicionar a um treino"
          icon={<Plus size={20} color={colors.onPrimary} strokeWidth={2.2} />}
          variant="primary"
          onPress={handleOpenAddToWorkout}
          style={styles.ctaButton}
        />
      </View>

      {/* Modal de opções do exercício */}
      <Modal
        visible={menuVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuVisible(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setMenuVisible(false)}
        >
          <View style={styles.menuCard}>
            <Pressable
              onPress={handleOpenEdit}
              style={styles.menuItem}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel="Editar exercício"
            >
              <Pencil size={18} color={colors.onSurface} strokeWidth={1.75} />
              <Text variant="bodyMedium" style={styles.menuItemText}>
                Editar exercício
              </Text>
            </Pressable>

            <View style={styles.menuDivider} />

            <Pressable
              onPress={() => {
                triggerHaptic('light');
                setMenuVisible(false);
                setArchiveModalVisible(true);
              }}
              style={styles.menuItem}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel="Arquivar exercício"
            >
              <Archive size={18} color={colors.error} strokeWidth={1.75} />
              <Text variant="bodyMedium" style={styles.menuItemDangerText}>
                Arquivar exercício
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      {/* ConfirmModal para arquivar */}
      <ConfirmModal
        visible={archiveModalVisible}
        title="Arquivar exercício?"
        description="O exercício sairá da biblioteca ativa. Seu histórico e recordes serão mantidos intactos."
        confirmLabel="Arquivar"
        cancelLabel="Cancelar"
        isDanger={true}
        onConfirm={handleConfirmArchive}
        onCancel={() => setArchiveModalVisible(false)}
      />

      {/* BottomSheet para selecionar treino */}
      <BottomSheet
        visible={bottomSheetVisible}
        onClose={() => setBottomSheetVisible(false)}
        title="Adicionar a um treino"
      >
        <View style={styles.sheetBody}>
          <Text variant="bodySmall" color="secondary" style={styles.sheetSubtitle}>
            Escolha em qual ficha deseja incluir este exercício com metas padrão (3 séries, 8 a 12 reps):
          </Text>

          {workouts.length > 0 ? (
            <ScrollView
              style={styles.workoutListScroll}
              contentContainerStyle={styles.workoutList}
              showsVerticalScrollIndicator={false}
            >
              {workouts.map((w) => (
                <Pressable
                  key={w.id}
                  onPress={() => handleSelectWorkout(w)}
                  style={styles.workoutItem}
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel={`Adicionar ao treino ${w.name}`}
                >
                  <View style={styles.workoutItemIcon}>
                    <Dumbbell size={18} color={colors.primaryText} strokeWidth={1.75} />
                  </View>
                  <View style={styles.workoutItemInfo}>
                    <Text
                      variant="headline"
                      numberOfLines={2}
                      style={styles.workoutItemName}
                    >
                      {w.name}
                    </Text>
                    <Text variant="labelSmall" color="secondary">
                      {`${ptBrIntFormatter.format(w.exerciseCount)} ${
                        w.exerciseCount === 1 ? 'exercício' : 'exercícios'
                      }`}
                    </Text>
                  </View>
                  <ChevronRight size={18} color={colors.onSurfaceVariant} strokeWidth={1.75} />
                </Pressable>
              ))}
            </ScrollView>
          ) : (
            <View style={styles.emptyWorkoutsSheet}>
              <Text variant="bodyMedium" color="secondary" style={styles.emptyWorkoutsText}>
                Nenhum treino ativo encontrado no momento.
              </Text>
              <Button
                title="+ Criar Treino A e adicionar"
                variant="primary"
                onPress={handleCreateAndAdd}
                style={styles.createWorkoutButton}
              />
            </View>
          )}
        </View>
      </BottomSheet>

      {/* Seletor de intervalo de datas customizado */}
      <DateRangePickerSheet
        visible={datePickerVisible}
        onClose={() => setDatePickerVisible(false)}
        initialStartTs={isCustomPeriod ? period.startTs : null}
        initialEndTs={isCustomPeriod ? period.endTs : null}
        onApply={(range: DateRangeResult) => {
          triggerHaptic('selection');
          setPeriod({
            type: 'custom',
            startTs: range.startTs,
            endTs: range.endTs,
            label: range.label || formatCompactDateRange(range.startTs, range.endTs),
          });
          setDatePickerVisible(false);
        }}
      />

      {/* Toast de confirmação */}
      <Toast
        visible={toastVisible}
        message={toastMessage}
        type="success"
        onDismiss={() => setToastVisible(false)}
      />

      {/* Dev-only fixture toggle (break-ui) */}
      {__DEV__ && (
        <View
          style={[
            devToggleStyles.track,
            { bottom: Math.max(spacing.md, insets.bottom + 8) + 68 },
          ]}
          pointerEvents="box-none"
        >
          <View style={devToggleStyles.pillBar}>
            {(
              [
                ['live', 'Live'],
                ['demo', 'Demo'],
                ['worst', 'Worst'],
                ['empty', 'Empty'],
                ['one', 'One'],
                ['huge', '1k'],
              ] as const
            ).map(([mode, label]) => {
              const active = devFixtureMode === mode;
              return (
                <Pressable
                  key={mode}
                  onPress={() => setDevFixtureMode(mode)}
                  style={[
                    devToggleStyles.segment,
                    active && devToggleStyles.segmentActive,
                  ]}
                >
                  <Text
                    variant="labelSmall"
                    style={[
                      devToggleStyles.segmentText,
                      active && devToggleStyles.segmentTextActive,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  headerIconButton: {
    width: spacing.touchTargetMin, // 48px
    height: spacing.touchTargetMin,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: spacing.margin,
    paddingTop: spacing.xs,
  },
  notFoundContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.margin,
  },
  notFoundButton: {
    marginTop: spacing.md,
  },

  // Identificação do exercício
  exerciseHeaderBlock: {
    marginBottom: spacing.lg,
  },
  regionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  regionText: {
    color: colors.onSurfaceVariant,
    fontFamily: fontFamilies.dmSansMedium,
    fontWeight: '500',
    letterSpacing: 0.5,
  },
  exerciseName: {
    fontFamily: fontFamilies.outfitBold,
    fontWeight: '700',
    fontSize: 28,
    lineHeight: 34,
    color: colors.onSurface,
    marginBottom: spacing.sm,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
  },
  primaryMuscleChip: {
    backgroundColor: colors.primaryContainer,
    borderWidth: 1,
    borderColor: withAlpha(colors.primaryText, 0.4),
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  primaryMuscleChipText: {
    fontFamily: fontFamilies.dmSansMedium,
    fontWeight: '600',
    color: colors.primaryText,
    fontSize: 12,
  },
  infoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  infoPillText: {
    color: colors.onSurface,
    fontFamily: fontFamilies.dmSansMedium,
    fontWeight: '500',
    fontSize: 12,
  },
  infoPillTextMuted: {
    color: colors.onSurfaceVariant,
    fontFamily: fontFamilies.dmSansMedium,
    fontWeight: '500',
    fontSize: 12,
  },
  metaTextRow: {
    marginTop: spacing.xs + 2,
  },
  metaInlineText: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.onSurfaceVariant,
    fontFamily: fontFamilies.dmSansRegular,
  },

  // Seções gerais
  sectionContainer: {
    marginBottom: spacing.xl,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  sectionTitleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexShrink: 1,
  },
  trophyIconBox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: colors.pr, // Âmbar exclusivo para PR/troféu
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    color: colors.onSurface,
    fontFamily: fontFamilies.outfitSemiBold,
    fontWeight: '600',
  },

  // Bento grid de recordes pessoais (2 colunas, 24px, flat tonal)
  bentoGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  bentoCard: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    backgroundColor: colors.surfaceContainer,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing.md,
    justifyContent: 'space-between',
    minHeight: 124,
  },
  bentoCardCompact: {
    padding: spacing.gutter, // 12px em telas <= 360px
    minHeight: 116,
  },
  recordHeaderRow: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 2,
    minWidth: 0,
  },
  dumbbellPill: {
    fontSize: 10,
    lineHeight: 14,
    color: colors.onSurfaceVariant,
  },
  recordValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    marginTop: 6,
    minWidth: 0,
  },
  recordNumber: {
    fontFamily: fontFamilies.outfitBold,
    fontSize: 32,
    lineHeight: 36,
    color: colors.onSurface,
    flexShrink: 1,
  },
  recordNumberCompact: {
    fontSize: 26,
    lineHeight: 30,
  },
  recordNumberEmpty: {
    color: colors.onSurfaceVariant,
    lineHeight: 36,
    marginTop: 4,
    marginBottom: 8,
  },
  recordUnit: {
    fontFamily: fontFamilies.dmSansMedium,
    color: colors.onSurfaceVariant,
    fontWeight: '500',
    flexShrink: 0,
  },
  recordFooter: {
    marginTop: spacing.md,
  },
  recordReps: {
    color: colors.onSurface,
    fontWeight: '600',
    fontFamily: fontFamilies.outfitSemiBold,
  },
  emptyRecordsCard: {
    flexDirection: 'column',
    gap: spacing.sm,
  },
  emptyRecordsNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingTop: 2,
  },
  emptyNoticeText: {
    fontStyle: 'italic',
  },

  // Evolução de carga
  cycleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.xs + 2,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  cycleBadgeText: {
    color: colors.onPrimary,
    fontFamily: fontFamilies.dmSansMedium,
    fontWeight: '700',
    fontSize: 11,
  },
  chartContainer: {
    backgroundColor: colors.surfaceContainer,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing.md,
  },
  chartHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  chartTopBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  chartPeakRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.xs,
    flexShrink: 1,
    minWidth: 0,
  },
  chartStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  chartStepperBtn: {
    width: 30,
    height: 30,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chartStepperBtnPressed: {
    transform: [{ scale: 0.95 }],
    backgroundColor: colors.surfaceContainerHighest,
  },
  chartStepperBtnDisabled: {
    opacity: 0.4,
  },
  chartPeakValue: {
    fontFamily: fontFamilies.outfitBold,
    fontWeight: '700',
    color: colors.onSurface,
  },
  metricControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  metricPillGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerHigh,
    borderRadius: radii.pill,
    padding: 2,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  metricPillBtn: {
    paddingHorizontal: 10,
    minHeight: 32,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricPillBtnActive: {
    backgroundColor: colors.primary,
  },
  metricPillText: {
    color: colors.onSurfaceVariant,
    fontSize: 12,
    fontFamily: fontFamilies.dmSansMedium,
    fontWeight: '500',
  },
  metricPillTextActive: {
    color: colors.onPrimary,
    fontFamily: fontFamilies.dmSansMedium,
    fontWeight: '700',
  },
  periodChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerHigh,
    borderRadius: radii.pill,
    padding: 3,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    gap: 2,
  },
  periodChip: {
    paddingHorizontal: 10,
    minHeight: 40,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodDateChip: {
    flexDirection: 'row',
    gap: 5,
    maxWidth: 140,
  },
  periodChipPressed: {
    transform: [{ scale: 0.97 }],
  },
  periodChipSelected: {
    backgroundColor: colors.primary,
  },
  periodChipText: {
    color: colors.onSurfaceVariant,
    fontSize: 12,
    fontFamily: fontFamilies.dmSansMedium,
    fontWeight: '500',
  },
  periodChipTextSelected: {
    color: colors.onPrimary,
    fontFamily: fontFamilies.dmSansMedium,
    fontWeight: '700',
  },
  chartEmptyState: {
    minHeight: 130,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    gap: spacing.sm,
  },
  chartEmptyText: {
    textAlign: 'center',
  },
  chartResetButton: {
    paddingHorizontal: spacing.md,
    minHeight: 36,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chartResetButtonText: {
    color: colors.primaryText,
    fontFamily: fontFamilies.dmSansMedium,
    fontWeight: '600',
  },
  svgWrapper: {
    width: '100%',
    height: 130,
  },
  svgStyle: {
    width: '100%',
    height: '100%',
  },
  xAxisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xs,
    marginTop: spacing.xs,
  },
  xAxisLabel: {
    color: colors.onSurfaceVariant,
    fontSize: 11,
    fontFamily: fontFamilies.outfitSemiBold,
    fontVariant: ['tabular-nums'],
  },
  xAxisLabelLast: {
    color: colors.primaryText,
    fontWeight: '700',
  },

  // Histórico
  countBadge: {
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    paddingHorizontal: spacing.xs + 2,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  countBadgeFiltered: {
    borderColor: withAlpha(colors.primary, 0.45),
    backgroundColor: withAlpha(colors.primary, 0.1),
  },
  countBadgeText: {
    color: colors.onSurfaceVariant,
    fontSize: 11,
    fontWeight: '500',
  },
  countBadgeTextFiltered: {
    color: colors.primaryText,
    fontWeight: '600',
  },
  historyEmptyCard: {
    backgroundColor: colors.surfaceContainer,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing.md,
    alignItems: 'center',
    gap: spacing.sm,
  },
  historyList: {
    gap: spacing.xs,
  },
  showMoreButton: {
    marginTop: spacing.xs,
  },
  historyCard: {
    backgroundColor: colors.surfaceContainer,
    borderRadius: radii.card, // 24px
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing.md,
  },
  historyCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  historyDate: {
    color: colors.onSurface,
    fontFamily: fontFamilies.dmSansMedium,
    fontWeight: '600',
  },
  historyBestRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.xs,
    marginVertical: 2,
  },
  historyBestSet: {
    color: colors.onSurface,
    fontFamily: fontFamilies.outfitBold,
    fontWeight: '700',
  },
  historyBestLabel: {
    color: colors.onSurfaceVariant,
    fontSize: 12,
  },
  historyMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: 4,
  },

  // Dicas de execução (ícones neutros)
  tipsList: {
    gap: spacing.xs,
  },
  tipCard: {
    backgroundColor: colors.surfaceContainer,
    borderRadius: radii.card, // 24px
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  tipIconBox: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tipContent: {
    flex: 1,
  },
  tipTitle: {
    color: colors.onSurface,
    fontFamily: fontFamilies.dmSansMedium,
    fontWeight: '700',
  },
  tipText: {
    color: colors.onSurfaceVariant,
    marginTop: 2,
    lineHeight: 18,
  },

  // Rodapé e botão flutuante
  floatingFooter: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: spacing.margin,
    paddingTop: spacing.md,
    backgroundColor: colors.background,
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
  },
  ctaButton: {
    width: '100%',
  },

  // Modal de opções (…)
  modalOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.margin,
  },
  menuCard: {
    width: '100%',
    maxWidth: 280,
    backgroundColor: colors.surfaceContainerHigh,
    borderRadius: radii.card,
    paddingVertical: spacing.xs,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    overflow: 'hidden',
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: spacing.touchTargetMin,
  },
  menuItemText: {
    color: colors.onSurface,
  },
  menuItemDangerText: {
    color: colors.error,
  },
  menuDivider: {
    height: 1,
    backgroundColor: colors.outlineVariant,
  },

  // BottomSheet de adicionar ao treino
  sheetBody: {
    paddingHorizontal: spacing.margin,
    paddingBottom: spacing.lg,
  },
  sheetSubtitle: {
    marginBottom: spacing.md,
    lineHeight: 18,
  },
  workoutListScroll: {
    maxHeight: 320,
  },
  workoutList: {
    gap: spacing.xs,
  },
  workoutItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerHigh,
    borderRadius: radii.card,
    padding: spacing.md,
    gap: spacing.sm,
    minHeight: spacing.touchTargetMin,
  },
  workoutItemIcon: {
    width: 36,
    height: 36,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceContainerHighest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  workoutItemInfo: {
    flex: 1,
  },
  workoutItemName: {
    color: colors.onSurface,
  },
  emptyWorkoutsSheet: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
    gap: spacing.md,
  },
  emptyWorkoutsText: {
    textAlign: 'center',
  },
  createWorkoutButton: {
    minWidth: 220,
  },
});

const devToggleStyles = StyleSheet.create({
  track: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 999,
  },
  pillBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E5E7EB',
    borderRadius: 999,
    padding: 3,
    gap: 2,
    borderWidth: 1,
    borderColor: '#D1D5DB',
  },
  segment: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  segmentActive: {
    backgroundColor: '#FFFFFF',
  },
  segmentText: {
    color: '#4B5563',
    fontSize: 11,
    fontWeight: '600',
  },
  segmentTextActive: {
    color: '#111827',
    fontWeight: '700',
  },
});
