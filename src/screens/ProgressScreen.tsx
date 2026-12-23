import React, { useState, useCallback, useMemo, useEffect } from 'react';
import {
  ScrollView,
  StyleSheet,
  View,
  Pressable,
  RefreshControl,
  ActivityIndicator,
  ViewStyle,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList, MainTabParamList } from '../navigation/types';
import { radii, spacing, fontFamilies, withAlpha, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import {
  ScreenHeader,
  Card,
  Text,
  PRBadge,
  EmptyState,
  Button,
  SegmentedControl,
  SegmentOption,
  MuscleIcon,
  DateRangePickerSheet,
  DateRangeResult,
  ExportAiSummarySheet,
  AllExercisesSheet,
  StrengthProgressionRow,
  WorkoutProgressTab,
  CardioProgressTab,
  ConsistencyCalendarCard,
  WeeklyGoalSheet,
  Toast,
  ToastType,
  triggerHaptic,
} from '../ui';
import { startWorkoutSession } from '../db/workouts';
import { deleteCardioLog, getRecentCardioLogs } from '../db/cardio';
import type { CardioLog } from '../db/schema';
import {
  TrendingUp,
  Clock,
  Dumbbell,
  Calendar,
  ChevronRight,
  AlertCircle,
  RotateCcw,
  Flame,
  X,
  Share2,
  Settings,
} from 'lucide-react-native';
import {
  getProgressScreenData,
  ProgressScreenData,
  SessionHistoryItem,
  PRItem,
  WeightUnit,
  PeriodFilter,
  QuickPeriod,
  CustomDateRange,
  isCustomDateRange,
  updateWeeklyGoal,
} from '../db/progress';
import { formatarPeso, KG_TO_LB } from '../domain/weight';
import {
  calcWeeklyAverageSets,
  formatMuscleSeriesCount,
  shouldShowVolumeDelta,
} from '../domain/progressMath';
import { normalizeMuscleName } from '../domain/exerciseCatalog';
import {
  BreakUIToggle,
  getInitialDevFixtureMode,
  persistDevFixtureMode,
} from '../dev/BreakUIToggle';
import type { DevFixtureMode } from '../dev/activeSessionFixtures';
import { getProgressFixture } from '../dev/progressFixtures';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;
type TabView = 'resumo' | 'treinos' | 'historico' | 'recordes' | 'cardio';
type HistoryListItem =
  | { type: 'header'; id: string; title: string }
  | { type: 'session'; id: string; session: SessionHistoryItem };

const ptBrIntFormatter = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 0,
});

function formatPtBrInt(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value);
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  return ptBrIntFormatter.format(normalized);
}

function sanitizeDisplayText(value: string | null | undefined, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/\s+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

function isValidTimestamp(timestamp: number): boolean {
  return typeof timestamp === 'number' && Number.isFinite(timestamp) && timestamp > 0;
}

/** Formata minutos para padrão fitness em horas totais pt-BR (ex.: "45 min", "1h", "1.284h") */
function formatDurationMinutes(min: number): string {
  if (!Number.isFinite(min) || min <= 0) return '0 min';
  const rounded = Math.round(min);
  if (rounded < 60) {
    return `${ptBrIntFormatter.format(rounded)} min`;
  }
  const hours = Math.floor(rounded / 60);
  const remainingMin = rounded % 60;
  const hoursStr = ptBrIntFormatter.format(hours);
  if (remainingMin === 0 || hours >= 100) {
    return `${hoursStr}h`;
  }
  return `${hoursStr}h ${remainingMin}min`;
}

/** Formata volume com separador de milhar brasileiro */
function formatVolumeDisplay(volumeKg: number, unit: WeightUnit): string {
  const safeKg = Number.isFinite(volumeKg) ? volumeKg : 0;
  const converted = unit === 'lb' ? safeKg * KG_TO_LB : safeKg;
  return `${formatPtBrInt(converted)} ${unit}`;
}

/** Formata data para o histórico: "Hoje", "Ontem", "24 de out." ou data completa se futura */
function formatSessionDate(timestamp: number): string {
  if (!isValidTimestamp(timestamp)) return 'Data desconhecida';

  const d = new Date(timestamp);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const endOfToday = startOfToday + 24 * 60 * 60 * 1000 - 1;
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;

  const day = d.getDate();
  const months = [
    'jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.',
    'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.',
  ];

  if (timestamp > endOfToday) {
    return `${day} de ${months[d.getMonth()]} ${d.getFullYear()}`;
  }
  if (timestamp >= startOfToday) {
    return 'Hoje';
  }
  if (timestamp >= startOfYesterday) {
    return 'Ontem';
  }

  return `${day} de ${months[d.getMonth()]}`;
}

/** Formata data de cabeçalho de mês: "Novembro de 2026" */
function formatMonthYearHeader(timestamp: number): string {
  if (!isValidTimestamp(timestamp)) return 'Sem data';

  const d = new Date(timestamp);
  const months = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
  ];
  return `${months[d.getMonth()]} de ${d.getFullYear()}`;
}

/** Formata data de recorde no formato DD/MM/AAAA */
function formatPrDate(timestamp: number): string {
  if (!isValidTimestamp(timestamp)) return 'Data desconhecida';

  const d = new Date(timestamp);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

export const ProgressScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteProp<MainTabParamList, 'Progresso'>>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const [selectedTab, setSelectedTab] = useState<TabView>(
    route.params?.groupId || route.params?.workoutId || route.params?.exerciseId
      ? 'treinos'
      : 'resumo'
  );
  const [period, setPeriod] = useState<PeriodFilter>('30d');
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(
    route.params?.groupId ?? null
  );
  const [selectedWorkoutId, setSelectedWorkoutId] = useState<string | null>(
    route.params?.workoutId ?? null
  );
  const [selectedExerciseId, setSelectedExerciseId] = useState<string | null>(
    route.params?.exerciseId ?? null
  );
  const [isDateRangeSheetOpen, setIsDateRangeSheetOpen] = useState(false);
  const [isExportAiSheetOpen, setIsExportAiSheetOpen] = useState(false);
  const [isWeeklyGoalSheetOpen, setIsWeeklyGoalSheetOpen] = useState(false);
  const [toastState, setToastState] = useState<{
    visible: boolean;
    message: string;
    type: ToastType;
  }>({ visible: false, message: '', type: 'success' });
  const [data, setData] = useState<ProgressScreenData | null>(null);
  const [cardioLogs, setCardioLogs] = useState<CardioLog[]>([]);
  const [showAllMuscles, setShowAllMuscles] = useState(false);
  const [selectedMuscleFilter, setSelectedMuscleFilter] = useState<string | null>(null);
  const [isAllExercisesSheetOpen, setIsAllExercisesSheetOpen] = useState(false);
  const [selectedRoutineFilter, setSelectedRoutineFilter] = useState<string>('Todos');
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [devFixtureMode, setDevFixtureMode] = useState<DevFixtureMode>(() =>
    getInitialDevFixtureMode('live')
  );

  const loadProgressData = useCallback(
    (
      activePeriod: PeriodFilter = period,
      activeFixtureMode: DevFixtureMode = devFixtureMode,
      activeGroupId: string | null = selectedGroupId,
      activeWorkoutId: string | null = selectedWorkoutId,
      activeExerciseId: string | null = selectedExerciseId
    ) => {
      setHasError(false);
      try {
        const result =
          __DEV__ && activeFixtureMode !== 'live'
            ? getProgressFixture(activeFixtureMode, activePeriod)
            : getProgressScreenData(activePeriod, new Date(), {
                groupId: activeGroupId,
                workoutId: activeWorkoutId,
                exerciseId: activeExerciseId,
              });
        setData(result);
        try {
          setCardioLogs(getRecentCardioLogs(200));
        } catch {
          setCardioLogs([]);
        }
      } catch (error) {
        console.error('Erro ao carregar dados de progresso:', error);
        setHasError(true);
      } finally {
        setIsLoading(false);
        setRefreshing(false);
      }
    },
    [period, devFixtureMode, selectedGroupId, selectedWorkoutId, selectedExerciseId]
  );

  const handleDeleteCardioLog = useCallback((id: string) => {
    try {
      if (deleteCardioLog(id)) {
        triggerHaptic('light');
        setCardioLogs((prev) => prev.filter((item) => item.id !== id));
        setToastState({
          visible: true,
          message: 'Registro de cardio removido',
          type: 'success',
        });
      }
    } catch {
      setToastState({
        visible: true,
        message: 'Erro ao remover registro de cardio',
        type: 'error',
      });
    }
  }, []);

  // Navegação contextual vinda de GroupDetailScreen (abre aba "Treinos" com filtro aplicado)
  const routeGroupId = route.params?.groupId;
  const routeWorkoutId = route.params?.workoutId;
  const routeExerciseId = route.params?.exerciseId;
  useEffect(() => {
    if (
      routeGroupId !== undefined ||
      routeWorkoutId !== undefined ||
      routeExerciseId !== undefined
    ) {
      const nextGroupId = routeGroupId ?? null;
      const nextWorkoutId = routeWorkoutId ?? null;
      const nextExerciseId = routeExerciseId ?? null;
      setSelectedTab('treinos');
      setSelectedGroupId(nextGroupId);
      setSelectedWorkoutId(nextWorkoutId);
      setSelectedExerciseId(nextExerciseId);
      loadProgressData(period, devFixtureMode, nextGroupId, nextWorkoutId, nextExerciseId);
    }
  }, [routeGroupId, routeWorkoutId, routeExerciseId]);

  const handleSelectGroupFilter = useCallback(
    (groupId: string | null) => {
      setSelectedGroupId(groupId);
      setSelectedWorkoutId(null);
      setSelectedExerciseId(null);
      loadProgressData(period, devFixtureMode, groupId, null, null);
    },
    [loadProgressData, period, devFixtureMode]
  );

  const handleSelectWorkoutFilter = useCallback(
    (workoutId: string | null) => {
      setSelectedWorkoutId(workoutId);
      setSelectedExerciseId(null);
      loadProgressData(period, devFixtureMode, selectedGroupId, workoutId, null);
    },
    [loadProgressData, period, devFixtureMode, selectedGroupId]
  );

  const handleSelectExerciseFilter = useCallback(
    (exerciseId: string | null) => {
      setSelectedExerciseId(exerciseId);
      loadProgressData(period, devFixtureMode, selectedGroupId, selectedWorkoutId, exerciseId);
    },
    [loadProgressData, period, devFixtureMode, selectedGroupId, selectedWorkoutId]
  );

  const handleResetEvolutionFilters = useCallback(() => {
    setSelectedGroupId(null);
    setSelectedWorkoutId(null);
    setSelectedExerciseId(null);
    loadProgressData(period, devFixtureMode, null, null, null);
  }, [loadProgressData, period, devFixtureMode]);

  const handleStartFilteredWorkout = useCallback(
    (workoutId: string, workoutName: string) => {
      try {
        triggerHaptic('medium');
        const sessionId = startWorkoutSession(workoutId, workoutName);
        navigation.navigate('ActiveSession', { sessionId, workoutId });
      } catch (error) {
        console.error('Erro ao iniciar treino pelo gráfico:', error);
      }
    },
    [navigation]
  );

  const handleChangeDevFixture = useCallback(
    (next: DevFixtureMode) => {
      setDevFixtureMode(next);
      persistDevFixtureMode(next);
      setSelectedRoutineFilter('Todos');
      setShowAllMuscles(false);
      setSelectedMuscleFilter(null);
      setIsAllExercisesSheetOpen(false);
      loadProgressData(period, next);
    },
    [loadProgressData, period]
  );

  useFocusEffect(
    useCallback(() => {
      loadProgressData(period);
    }, [loadProgressData, period])
  );

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    triggerHaptic('light');
    loadProgressData(period);
  }, [loadProgressData, period]);

  const handleQuickPeriodChange = useCallback(
    (quick: QuickPeriod) => {
      if (period === quick) return;
      triggerHaptic('selection');
      setPeriod(quick);
      loadProgressData(quick);
    },
    [period, loadProgressData]
  );

  const handleApplyDateRange = useCallback(
    (range: DateRangeResult) => {
      const customFilter: CustomDateRange = {
        startTs: range.startTs,
        endTs: range.endTs,
        label: range.label,
      };
      setPeriod(customFilter);
      loadProgressData(customFilter);
    },
    [loadProgressData]
  );

  const handleSaveWeeklyGoal = useCallback(
    (newGoal: number) => {
      try {
        updateWeeklyGoal(newGoal);
        loadProgressData();
        setToastState({
          visible: true,
          message: `Meta atualizada para ${newGoal}×/semana`,
          type: 'success',
        });
      } catch (err) {
        console.warn('Erro ao salvar meta semanal:', err);
        setToastState({
          visible: true,
          message: 'Não foi possível salvar a meta semanal.',
          type: 'error',
        });
      }
    },
    [loadProgressData]
  );

  const tabOptions: SegmentOption<TabView>[] = [
    { label: 'Resumo', value: 'resumo' },
    { label: 'Treinos', value: 'treinos' },
    { label: 'Histórico', value: 'historico' },
    { label: 'Recordes', value: 'recordes' },
    { label: 'Cardio', value: 'cardio' },
  ];

  const unit: WeightUnit = data?.unit || 'kg';

  // Identificação do filtro customizado ativo
  const isCustomRange = useMemo(() => isCustomDateRange(period), [period]);
  const customRangeLabel = useMemo(() => (isCustomDateRange(period) ? period.label : ''), [period]);

  // Rótulo descritivo do período para o card de Volume Acumulado
  const periodLabel = useMemo(() => {
    if (isCustomDateRange(period)) {
      return period.label;
    }
    if (period === '7d') return '7 dias';
    if (period === '30d') return '30 dias';
    if (period === '90d') return '90 dias';
    return 'todo o período';
  }, [period]);

  // Volume máximo da semana para calibração das barras
  const maxWeeklyVol = useMemo(() => {
    if (!data || data.weeklyBars.length === 0) return 1;
    const vols = data.weeklyBars.map((b) => b.volumeKg);
    return Math.max(...vols, 1);
  }, [data]);

  // Contagem de treinos na semana
  const weeklyWorkoutCount = useMemo(() => {
    if (!data) return 0;
    return data.weeklyBars.filter((b) => b.hasWorkout).length;
  }, [data]);

  // Número de dias do período ativo e distribuição semanal de séries por músculo
  const periodDays = useMemo(() => {
    const MS_DAY = 24 * 60 * 60 * 1000;
    if (isCustomDateRange(period)) {
      return Math.max(1, Math.round((period.endTs - period.startTs) / MS_DAY));
    }
    if (period === '7d') return 7;
    if (period === '30d') return 30;
    if (period === '90d') return 90;
    if (!data || data.sessions.length === 0) return 7;
    const validTs = data.sessions
      .map((s) => (isValidTimestamp(s.endedAt) ? s.endedAt : s.startedAt))
      .filter((ts) => isValidTimestamp(ts));
    if (validTs.length === 0) return 7;
    const earliest = Math.min(...validTs);
    return Math.max(7, Math.round((Date.now() - earliest) / MS_DAY));
  }, [period, data]);

  const isWeeklyMuscleAverage = periodDays > 7;

  const displayedMuscleDistribution = useMemo(() => {
    if (!data) return [];
    return isWeeklyMuscleAverage
      ? calcWeeklyAverageSets(data.muscleDistribution, periodDays)
      : data.muscleDistribution;
  }, [data, isWeeklyMuscleAverage, periodDays]);

  // Músculo com maior número de séries para cálculo proporcional da barra
  const maxMuscleSets = useMemo(() => {
    if (displayedMuscleDistribution.length === 0) return 1;
    return displayedMuscleDistribution[0].sets || 1;
  }, [displayedMuscleDistribution]);

  // Músculos visíveis: 4 primeiros para aproximar evolução de força da primeira rolagem
  const visibleMuscles = useMemo(() => {
    if (showAllMuscles) return displayedMuscleDistribution;
    return displayedMuscleDistribution.slice(0, 4);
  }, [displayedMuscleDistribution, showAllMuscles]);

  // Exercícios filtrados pelo cross-filter de músculo (quando ativo)
  const filteredStrengthProgression = useMemo(() => {
    if (!data) return [];
    if (!selectedMuscleFilter) return data.strengthProgression;
    const normalizedFilter = normalizeMuscleName(selectedMuscleFilter);
    return data.strengthProgression.filter(
      (item) => normalizeMuscleName(item.muscleGroup) === normalizedFilter
    );
  }, [data, selectedMuscleFilter]);

  // Máximo de 4 exercícios visíveis na aba Resumo; o restante abre na AllExercisesSheet
  const visibleStrengthProgression = useMemo(
    () => filteredStrengthProgression.slice(0, 4),
    [filteredStrengthProgression]
  );

  const handleOpenExerciseDetail = useCallback(
    (exerciseId: string) => {
      navigation.navigate('ExerciseDetail', { exerciseId });
    },
    [navigation]
  );

  // Lista de rotinas únicas para filtro no histórico (ignora nomes vazios/só com espaços)
  const routineOptions = useMemo(() => {
    if (!data || data.sessions.length === 0) return ['Todos'];
    const names = Array.from(
      new Set(
        data.sessions
          .map((s) => sanitizeDisplayText(s.name, ''))
          .filter((name) => name.length > 0)
      )
    );
    return ['Todos', ...names];
  }, [data]);

  // Sessões filtradas por rotina e pelo período personalizado (quando ativo)
  const filteredSessions = useMemo(() => {
    if (!data) return [];
    let list = data.sessions;

    if (isCustomDateRange(period)) {
      list = list.filter(
        (s) => s.endedAt >= period.startTs && s.endedAt <= period.endTs
      );
    }

    if (selectedRoutineFilter === 'Todos') return list;
    return list.filter((s) => sanitizeDisplayText(s.name, '') === selectedRoutineFilter);
  }, [data, selectedRoutineFilter, period]);

  // Sessões agrupadas por mês e ano para hierarquia escaneável
  const groupedSessions = useMemo(() => {
    const groups: { [key: string]: { key: string; title: string; sessions: SessionHistoryItem[] } } = {};
    for (const sess of filteredSessions) {
      const ts = isValidTimestamp(sess.endedAt)
        ? sess.endedAt
        : isValidTimestamp(sess.startedAt)
        ? sess.startedAt
        : 0;
      let key = '0000-00';
      if (isValidTimestamp(ts)) {
        const d = new Date(ts);
        key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      }
      if (!groups[key]) {
        groups[key] = {
          key,
          title: formatMonthYearHeader(ts),
          sessions: [],
        };
      }
      groups[key].sessions.push(sess);
    }
    return Object.keys(groups)
      .sort((a, b) => b.localeCompare(a))
      .map((k) => groups[k]);
  }, [filteredSessions]);

  // Lista achatada para FlashList da aba Histórico
  const historyListItems = useMemo<HistoryListItem[]>(() => {
    const items: HistoryListItem[] = [];
    for (const group of groupedSessions) {
      items.push({
        type: 'header',
        id: `hdr_${group.key}`,
        title: group.title,
      });
      for (const sess of group.sessions) {
        items.push({
          type: 'session',
          id: `sess_${sess.id}`,
          session: sess,
        });
      }
    }
    return items;
  }, [groupedSessions]);

  const bottomContentPadding =
    spacing.tabBarHeight + insets.bottom + spacing.xl + (__DEV__ ? spacing.xl : 0);

  const renderPRCard = useCallback(
    (pr: PRItem, options?: { showDate?: boolean; style?: ViewStyle }) => {
      const showDate = options?.showDate ?? false;
      const exerciseName = sanitizeDisplayText(pr.exerciseName, 'Exercício sem nome');
      const muscleGroup = sanitizeDisplayText(pr.muscleGroup, 'Outro');
      const equipment = sanitizeDisplayText(pr.equipment, '');
      const subtitleText = equipment ? `${muscleGroup} · ${equipment}` : muscleGroup;
      const formattedReps = formatPtBrInt(pr.reps);

      return (
        <Card
          key={pr.exerciseId}
          variant="surface"
          onPress={() => {
            triggerHaptic('light');
            navigation.navigate('ExerciseDetail', { exerciseId: pr.exerciseId });
          }}
          accessibilityLabel={`Recorde em ${exerciseName}: ${formatarPeso(
            pr.weight,
            unit
          )} por ${formattedReps} ${pr.reps === 1 ? 'repetição' : 'repetições'}`}
          style={options?.style}
        >
          <View style={styles.prCardHeader}>
            <View style={styles.prLeftGroup}>
              <View style={styles.muscleIconContainer}>
                <MuscleIcon muscle={muscleGroup} size={22} />
              </View>
              <View style={styles.prTitleCol}>
                <Text variant="headline" numberOfLines={2} style={styles.prName}>
                  {exerciseName}
                </Text>
                <Text variant="bodySmall" color="secondary" numberOfLines={1}>
                  {subtitleText}
                </Text>
              </View>
            </View>
            {/* Âmbar sagrado e exclusivo de PR */}
            <PRBadge label="Recorde" style={styles.prBadgeFixed} />
          </View>

          <View style={styles.prCardFooter}>
            <View style={styles.prStatsCol}>
              <Text variant="headline" tabular style={styles.prLoadText}>
                {formatarPeso(pr.weight, unit)}{' '}
                <Text variant="bodyMedium" color="secondary">
                  ×
                </Text>{' '}
                {formattedReps} {pr.reps === 1 ? 'rep' : 'reps'}
              </Text>
              <Text
                variant="labelSmall"
                color="secondary"
                tabular
                style={styles.prE1rmText}
              >
                1RM est. {formatarPeso(pr.e1rmKg, unit)}
              </Text>
              {showDate && (
                <Text variant="labelSmall" color="muted">
                  Conquistado em {formatPrDate(pr.date)}
                </Text>
              )}
            </View>
            <ChevronRight
              size={18}
              color={colors.onSurfaceVariant}
              strokeWidth={1.75}
              style={styles.chevronFixed}
            />
          </View>
        </Card>
      );
    },
    [navigation, unit, styles, colors]
  );

  const renderHistoryItem = useCallback(
    ({ item }: { item: HistoryListItem }) => {
      if (item.type === 'header') {
        return (
          <Text variant="labelSmall" color="secondary" style={styles.monthHeaderTitle}>
            {item.title}
          </Text>
        );
      }

      const sess = item.session;
      const sessionName = sanitizeDisplayText(sess.name, 'Treino sem nome');
      const sessionTimestamp = isValidTimestamp(sess.endedAt)
        ? sess.endedAt
        : isValidTimestamp(sess.startedAt)
        ? sess.startedAt
        : 0;
      const sessionDateLabel = formatSessionDate(sessionTimestamp);

      return (
        <View style={styles.listItemSpacer}>
          <Card
            variant="surface"
            onPress={() => {
              triggerHaptic('light');
              navigation.navigate('SessionDetail', { sessionId: sess.id });
            }}
            accessibilityLabel={`Treino ${sessionName}, realizado em ${sessionDateLabel}`}
            style={styles.sessionCard}
          >
            <View style={styles.sessionHeaderRow}>
              <Text variant="headline" numberOfLines={2} style={styles.sessionName}>
                {sessionName}
              </Text>
              <Text variant="bodySmall" color="secondary" style={styles.sessionDateText}>
                {sessionDateLabel}
              </Text>
            </View>

            <View style={styles.sessionFooterRow}>
              <View style={styles.sessionStatsRow}>
                <View style={styles.metaItem}>
                  <Clock size={15} color={colors.onSurfaceVariant} strokeWidth={1.75} />
                  <Text variant="bodySmall" color="secondary" tabular>
                    {formatDurationMinutes(sess.durationMin)}
                  </Text>
                </View>

                <View style={styles.metaDot} />

                <View style={styles.metaItem}>
                  <Dumbbell size={15} color={colors.onSurfaceVariant} strokeWidth={1.75} />
                  <Text variant="bodySmall" color="secondary" tabular>
                    {formatVolumeDisplay(sess.volumeKg, unit)}
                  </Text>
                </View>
              </View>

              <View style={styles.sessionRightActions}>
                {sess.hasPr && <PRBadge label="Recorde" style={styles.sessionPrBadge} />}
                <ChevronRight
                  size={18}
                  color={colors.onSurfaceVariant}
                  strokeWidth={1.75}
                  style={styles.chevronFixed}
                />
              </View>
            </View>
          </Card>
        </View>
      );
    },
    [navigation, unit, styles, colors]
  );

  const renderPRListItem = useCallback(
    ({ item }: { item: PRItem }) => (
      <View style={styles.listItemSpacer}>
        {renderPRCard(item, { showDate: true, style: styles.prCard })}
      </View>
    ),
    [renderPRCard, styles]
  );

  const historyListHeader = useMemo(() => {
    if (!data) return null;
    const hasDateBadge = isCustomDateRange(period);
    const hasRoutineChips = routineOptions.length > 2;
    if (!hasDateBadge && !hasRoutineChips) return null;

    return (
      <View style={styles.historyHeaderContainer}>
        {/* 2.1 Chip de período personalizado ativo no histórico (com botão de remoção) */}
        {hasDateBadge && isCustomDateRange(period) && (
          <View style={styles.activeDateFilterBadge}>
            <Calendar size={14} color={colors.primaryText} strokeWidth={1.75} />
            <Text
              variant="labelSmall"
              color="coral"
              tabular
              numberOfLines={1}
              style={styles.activeDateFilterText}
            >
              {`Período: ${period.label}`}
            </Text>
            <Pressable
              onPress={() => {
                triggerHaptic('light');
                setPeriod('tudo');
                loadProgressData('tudo');
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel="Remover filtro de data"
              style={styles.clearDateFilterButton}
            >
              <X size={14} color={colors.primaryText} strokeWidth={2} />
            </Pressable>
          </View>
        )}

        {/* 2.2 Faixa horizontal de filtros por rotina */}
        {hasRoutineChips && (
          <View style={styles.routineFilterWrapper}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.routineFilterScroll}
            >
              {routineOptions.map((routine) => {
                const isSelected = selectedRoutineFilter === routine;
                return (
                  <Pressable
                    key={routine}
                    onPress={() => {
                      triggerHaptic('selection');
                      setSelectedRoutineFilter(routine);
                    }}
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={`Filtrar por treino ${routine}`}
                    hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                    style={[
                      styles.routineChip,
                      isSelected ? styles.routineChipActive : styles.routineChipInactive,
                    ]}
                  >
                    <Text
                      variant="bodySmall"
                      numberOfLines={1}
                      style={[
                        styles.routineChipText,
                        isSelected ? styles.routineChipTextActive : styles.routineChipTextInactive,
                      ]}
                    >
                      {routine}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}
      </View>
    );
  }, [data, period, routineOptions, selectedRoutineFilter, loadProgressData, styles, colors]);

  // Estado de erro amigável com botão de retry
  if (hasError) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <ScreenHeader
          title="Progresso"
          onOpenSettings={() => navigation.navigate('Ajustes')}
        />
        <View style={styles.errorContainer}>
          <View style={styles.errorIconCircle}>
            <AlertCircle size={32} color={colors.error} strokeWidth={1.75} />
          </View>
          <Text variant="headline" style={styles.errorTitle}>
            Falha ao carregar dados
          </Text>
          <Text variant="bodyMedium" color="secondary" style={styles.errorDescription}>
            Não foi possível ler o histórico de treinos. Seus dados continuam seguros no dispositivo.
          </Text>
          <Button
            title="Tentar novamente"
            variant="primary"
            onPress={() => loadProgressData(period)}
            icon={<RotateCcw size={18} color={colors.onPrimary} strokeWidth={1.75} />}
            style={styles.retryButton}
          />
        </View>
      </SafeAreaView>
    );
  }

  // Estado de carregamento inicial
  if (isLoading && !data) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <ScreenHeader
          title="Progresso"
          onOpenSettings={() => navigation.navigate('Ajustes')}
        />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text variant="bodySmall" color="secondary" style={styles.loadingText}>
            Carregando evolução...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const hasAnySession = Boolean(
    data && (data.sessions.length > 0 || cardioLogs.length > 0)
  );

  const refreshControlElement = (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={handleRefresh}
      tintColor={colors.primary}
      colors={[colors.primary]}
      progressBackgroundColor={colors.surfaceContainerHigh}
    />
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ScreenHeader
        title="Progresso"
        rightAction={
          <View style={styles.headerActionsRow}>
            {hasAnySession ? (
              <Pressable
                onPress={() => {
                  triggerHaptic('light');
                  setIsExportAiSheetOpen(true);
                }}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel="Exportar resumo para IA"
                style={styles.headerIconButton}
              >
                <Share2 size={20} color={colors.onSurfaceVariant} strokeWidth={1.75} />
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => {
                triggerHaptic('light');
                navigation.navigate('Ajustes');
              }}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel="Ajustes e configurações"
              style={styles.headerIconButton}
            >
              <Settings size={22} color={colors.onSurfaceVariant} strokeWidth={1.75} />
            </Pressable>
          </View>
        }
      />

      {!hasAnySession ? (
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: bottomContentPadding },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={refreshControlElement}
        >
          {/* EmptyState acionável quando não há treinos concluídos no aplicativo */}
          <EmptyState
            title="Sem treinos registrados"
            description="Conclua seu primeiro treino para acompanhar volume, histórico e recordes de carga."
            icon={<TrendingUp size={32} color={colors.primaryText} strokeWidth={1.75} />}
            primaryAction={{
              title: 'Iniciar um treino',
              onPress: () => {
                triggerHaptic('medium');
                (navigation as any).navigate('Treinos');
              },
            }}
            style={styles.emptyContainer}
          />
        </ScrollView>
      ) : (
        <View style={styles.flexContainer}>
          {/* 1. Controle segmentado principal: Resumo | Histórico | Recordes */}
          <View style={styles.segmentedControlWrapper}>
            <SegmentedControl
              options={tabOptions}
              value={selectedTab}
              onChange={(val) => setSelectedTab(val)}
              style={styles.segmentedControl}
            />
          </View>

          {/* ========================================================
              ABA 1: RESUMO
             ======================================================== */}
          {selectedTab === 'resumo' && data && (
            <View style={styles.flexContainer}>
              {/* Seletor de período compacto fixo (sticky) no topo da aba Resumo */}
              <View style={styles.stickyPeriodBar}>
                <View style={styles.periodSegmentedTrack}>
                  {(['7d', '30d', '90d', 'tudo'] as const).map((p) => {
                    const isSelected = !isCustomRange && period === p;
                    const label = p === '7d' ? '7d' : p === '30d' ? '30d' : p === '90d' ? '90d' : 'Tudo';
                    return (
                      <Pressable
                        key={p}
                        onPress={() => handleQuickPeriodChange(p)}
                        accessible={true}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        accessibilityLabel={`Filtrar por ${
                          p === 'tudo' ? 'todo o período' : `${p.replace('d', '')} dias`
                        }`}
                        style={({ pressed }) => [
                          styles.periodSegmentBtn,
                          isSelected && styles.periodSegmentBtnActive,
                          pressed && styles.periodChipPressed,
                        ]}
                      >
                        <Text
                          variant="labelSmall"
                          numberOfLines={1}
                          style={[
                            styles.periodSegmentText,
                            isSelected ? styles.periodTextActive : styles.periodTextInactive,
                          ]}
                        >
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {isCustomRange && customRangeLabel ? (
                  <Pressable
                    onPress={() => {
                      triggerHaptic('light');
                      setIsDateRangeSheetOpen(true);
                    }}
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel={`Período personalizado: ${customRangeLabel}. Toque para alterar.`}
                    style={({ pressed }) => [
                      styles.customRangeLabelChip,
                      pressed && styles.periodChipPressed,
                    ]}
                  >
                    <Text
                      variant="labelSmall"
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      style={styles.customRangeLabelText}
                    >
                      {customRangeLabel}
                    </Text>
                  </Pressable>
                ) : null}

                <Pressable
                  onPress={() => {
                    triggerHaptic('light');
                    setIsDateRangeSheetOpen(true);
                  }}
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isCustomRange }}
                  accessibilityLabel="Escolher intervalo personalizado"
                  style={({ pressed }) => [
                    styles.calendarIconButton,
                    isCustomRange && styles.calendarIconButtonActive,
                    pressed && styles.periodChipPressed,
                  ]}
                >
                  <Calendar
                    size={18}
                    color={isCustomRange ? colors.primaryText : colors.onSurfaceVariant}
                    strokeWidth={1.85}
                  />
                </Pressable>
              </View>

              <ScrollView
                style={styles.flexContainer}
                contentContainerStyle={[
                  styles.scrollContent,
                  { paddingBottom: bottomContentPadding },
                ]}
                showsVerticalScrollIndicator={false}
                refreshControl={refreshControlElement}
              >
                <View style={styles.tabContent}>
                {/* 1.1 CARD SUPERIOR FIXO: Atividade na semana (Seg a Dom · Informativo/Visual) */}
                <Card variant="surface" style={styles.chartCard}>
                  <View style={styles.chartHeader}>
                    <View style={styles.chartTitleCol}>
                      <View style={styles.chartTitleRow}>
                        <Calendar size={18} color={colors.primaryText} strokeWidth={1.75} />
                        <Text variant="headline" numberOfLines={1} style={styles.chartTitle}>
                          Atividade na semana
                        </Text>
                      </View>
                      <Text variant="bodySmall" color="secondary" tabular numberOfLines={1}>
                        {`Seg a Dom · ${weeklyWorkoutCount} de ${data.frequencyGoal} na meta`}
                      </Text>
                    </View>

                    {/* Badge de sequência semanal (Streak) enxuto para caber sem quebras em telas estreitas */}
                    {data.weeklyStreak >= 1 && (
                      <View style={styles.streakBadge}>
                        <Flame size={15} color={colors.primaryText} strokeWidth={2} />
                        <Text
                          variant="labelSmall"
                          tabular
                          style={styles.streakBadgeText}
                          accessibilityLabel={`${formatPtBrInt(data.weeklyStreak)} ${
                            data.weeklyStreak === 1 ? 'semana' : 'semanas'
                          } na meta`}
                        >
                          {`${formatPtBrInt(data.weeklyStreak)} ${data.weeklyStreak === 1 ? 'sem' : 'sems'}`}
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* 7 colunas puramente visuais/informativas com alto contraste */}
                  <View style={styles.barsContainer}>
                    {data.weeklyBars.map((bar) => {
                      const heightPercent = bar.hasWorkout
                        ? bar.volumeKg > 0 && maxWeeklyVol > 0
                          ? Math.max(
                              16,
                              Math.min(100, Math.round((bar.volumeKg / maxWeeklyVol) * 100))
                            )
                          : 16
                        : 0;

                      return (
                        <View key={bar.index} style={styles.barCol}>
                          {/* Trilho recuado de alto contraste sobre a superfície do cartão */}
                          <View style={styles.barTrack}>
                            {bar.hasWorkout ? (
                              <View
                                style={[
                                  styles.barFill,
                                  { height: `${heightPercent}%` },
                                  styles.barFillActive,
                                ]}
                              />
                            ) : (
                              /* Marcador sutil de dia de descanso */
                              <View style={styles.barRestMarker} />
                            )}
                          </View>

                          <Text
                            variant="labelSmall"
                            style={[
                              styles.barDayLabel,
                              bar.isToday && styles.barDayLabelToday,
                            ]}
                          >
                            {bar.label}
                          </Text>

                          <Text
                            variant="bodySmall"
                            tabular
                            style={[
                              styles.barDayNum,
                              bar.isToday && styles.barDayNumToday,
                            ]}
                          >
                            {bar.dayOfMonth}
                          </Text>

                          {/* Ponto coral discreto abaixo do número apenas no dia de Hoje */}
                          <View style={styles.todayDotContainer}>
                            {bar.isToday && <View style={styles.todayDayDot} />}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </Card>

                {/* 1.1.5 CALENDÁRIO MENSAL DE CONSISTÊNCIA + STREAK + META */}
                <ConsistencyCalendarCard
                  sessions={data.sessions}
                  frequencyGoal={data.frequencyGoal}
                  weeklyStreak={data.weeklyStreak}
                  unit={unit}
                  onPressGoal={() => setIsWeeklyGoalSheetOpen(true)}
                  onPressSession={(sessionId) =>
                    navigation.navigate('SessionDetail', { sessionId })
                  }
                />

                {/* 1.2 CARD: Volume de carga */}
                <Card variant="surface" style={styles.metricsCard}>
                  <View style={styles.metricsHeader}>
                    <Text variant="bodySmall" color="secondary" numberOfLines={1} style={styles.metricsSubtitle}>
                      Volume de carga
                    </Text>

                    {/* Badge de tendência Δ% em cor neutra */}
                    {shouldShowVolumeDelta(
                      data.volumeDeltaPercent,
                      data.previousPeriodWorkoutCount
                    ) && (
                      <View style={[styles.deltaBadge, styles.deltaBadgeNeutral]}>
                        <Text
                          variant="labelSmall"
                          tabular
                          numberOfLines={1}
                          style={[styles.deltaText, styles.deltaTextNeutral]}
                        >
                          {data.volumeDeltaPercent! > 0
                            ? `+${formatPtBrInt(data.volumeDeltaPercent!)}%`
                            : `${formatPtBrInt(data.volumeDeltaPercent!)}%`}{' '}
                          vs período anterior
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Número principal em Outfit Bold tabular + unidade */}
                  <Text
                    variant="displayLarge"
                    tabular
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.72}
                    style={styles.volumeDisplay}
                  >
                    {formatVolumeDisplay(data.periodVolumeKg, unit)}
                  </Text>

                  <View style={styles.metricsDivider} />

                  {/* Linha inferior com 3 métricas tabulares */}
                  <View style={styles.metricsSubRow}>
                    <View style={styles.subMetricCol}>
                      <Text variant="labelSmall" color="secondary" numberOfLines={1}>
                        Treinos
                      </Text>
                      <Text
                        variant="headline"
                        tabular
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.75}
                        style={styles.subMetricVal}
                      >
                        {formatPtBrInt(data.periodWorkoutCount)}
                      </Text>
                    </View>

                    <View style={styles.subMetricVerticalLine} />

                    <View style={styles.subMetricCol}>
                      <Text variant="labelSmall" color="secondary" numberOfLines={1}>
                        Séries válidas
                      </Text>
                      <Text
                        variant="headline"
                        tabular
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.75}
                        style={styles.subMetricVal}
                      >
                        {formatPtBrInt(data.periodValidSetsCount)}
                      </Text>
                    </View>

                    <View style={styles.subMetricVerticalLine} />

                    <View style={styles.subMetricCol}>
                      <Text variant="labelSmall" color="secondary" numberOfLines={1}>
                        Tempo total
                      </Text>
                      <Text
                        variant="headline"
                        tabular
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.75}
                        style={styles.subMetricVal}
                      >
                        {formatDurationMinutes(data.periodDurationMin)}
                      </Text>
                    </View>
                  </View>
                </Card>

                {/* 1.5 CARD: Séries por músculo (primeiros 4 músculos visíveis para compactar rolagem) */}
                <Card variant="surface" style={styles.muscleCard}>
                  <View style={styles.muscleHeader}>
                    <View style={styles.muscleTitleCol}>
                      <Text variant="headline">Séries por músculo</Text>
                      <Text variant="bodySmall" color="secondary">
                        {isWeeklyMuscleAverage
                          ? 'Média por semana · principal 1× · secundário 0,5× (sem aquecimento)'
                          : 'Principal 1× · secundário 0,5× (sem aquecimento)'}
                      </Text>
                    </View>
                    <View style={styles.muscleCountPill}>
                      <Text variant="labelSmall" tabular numberOfLines={1} style={styles.muscleCountText}>
                        {formatPtBrInt(displayedMuscleDistribution.length)}{' '}
                        {displayedMuscleDistribution.length === 1 ? 'grupo' : 'grupos'}
                      </Text>
                    </View>
                  </View>

                  {displayedMuscleDistribution.length === 0 ? (
                    <View style={styles.emptyMuscleContainer}>
                      <Text variant="bodySmall" color="secondary" style={styles.emptyMuscleText}>
                        Nenhuma série válida neste período
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.muscleList}>
                      {visibleMuscles.map((item) => {
                        const percent = Math.max(
                          6,
                          Math.min(100, Math.round((item.sets / maxMuscleSets) * 100))
                        );
                        const isMuscleSelected =
                          selectedMuscleFilter !== null &&
                          normalizeMuscleName(selectedMuscleFilter) ===
                            normalizeMuscleName(item.muscle);

                        return (
                          <Pressable
                            key={item.muscle}
                            onPress={() => {
                              triggerHaptic('selection');
                              setSelectedMuscleFilter((prev) =>
                                prev !== null &&
                                normalizeMuscleName(prev) === normalizeMuscleName(item.muscle)
                                  ? null
                                  : item.muscle
                              );
                            }}
                            accessible={true}
                            accessibilityRole="button"
                            accessibilityState={{ selected: isMuscleSelected }}
                            accessibilityLabel={
                              isMuscleSelected
                                ? `Remover filtro de ${item.muscle}`
                                : `Filtrar evolução de força por ${item.muscle}`
                            }
                            style={({ pressed }) => [
                              styles.muscleRow,
                              isMuscleSelected && styles.muscleRowSelected,
                              pressed && styles.muscleRowPressed,
                            ]}
                          >
                            <View
                              style={[
                                styles.muscleIconContainer,
                                isMuscleSelected && styles.muscleIconContainerSelected,
                              ]}
                            >
                              <MuscleIcon muscle={item.muscle} size={22} />
                            </View>

                            <View style={styles.muscleInfoCol}>
                              <View style={styles.muscleLabelRow}>
                                <Text
                                  variant="bodyMedium"
                                  numberOfLines={1}
                                  style={[
                                    styles.muscleName,
                                    isMuscleSelected && styles.muscleNameSelected,
                                  ]}
                                >
                                  {item.muscle}
                                </Text>
                                <Text
                                  variant="bodyMedium"
                                  tabular
                                  numberOfLines={1}
                                  style={[
                                    styles.muscleSetsText,
                                    isMuscleSelected && styles.muscleNameSelected,
                                  ]}
                                >
                                  {formatMuscleSeriesCount(item.sets, isWeeklyMuscleAverage)}
                                </Text>
                              </View>

                              {/* Barra horizontal proporcional em coral */}
                              <View style={styles.muscleProgressBarTrack}>
                                <View
                                  style={[
                                    styles.muscleProgressBarFill,
                                    { width: `${percent}%` },
                                  ]}
                                />
                              </View>
                            </View>
                          </Pressable>
                        );
                      })}

                      {/* Botão Ver todos / Mostrar menos quando houver mais de 4 grupos */}
                      {displayedMuscleDistribution.length > 4 && (
                        <Pressable
                          onPress={() => {
                            triggerHaptic('light');
                            setShowAllMuscles((prev) => !prev);
                          }}
                          accessible={true}
                          accessibilityRole="button"
                          accessibilityLabel={
                            showAllMuscles
                              ? 'Mostrar menos grupos musculares'
                              : `Ver todos os ${formatPtBrInt(displayedMuscleDistribution.length)} grupos musculares`
                          }
                          style={styles.showMoreMusclesButton}
                        >
                          <Text variant="bodySmall" color="coral" style={styles.showMoreMusclesText}>
                            {showAllMuscles ? 'Mostrar menos' : 'Ver todos'}
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  )}
                </Card>

                {/* 1.6 BLOCO: Evolução de força (e1RM - cross-filter por músculo + Bottom Sheet) */}
                {(data.strengthProgression.length > 0 || selectedMuscleFilter !== null) && (
                  <View style={styles.strengthSection}>
                    <View style={styles.strengthHeaderRow}>
                      <View style={styles.sectionHeaderCol}>
                        <Text variant="headline">Evolução de força</Text>
                        <Text variant="bodySmall" color="secondary">
                          1RM estimado nos exercícios principais
                        </Text>
                      </View>

                      {selectedMuscleFilter !== null && (
                        <Pressable
                          onPress={() => {
                            triggerHaptic('light');
                            setSelectedMuscleFilter(null);
                          }}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          accessible={true}
                          accessibilityRole="button"
                          accessibilityLabel={`Remover filtro de músculo ${selectedMuscleFilter}`}
                          style={({ pressed }) => [
                            styles.strengthFilterChip,
                            pressed && styles.strengthFilterChipPressed,
                          ]}
                        >
                          <Text
                            variant="labelSmall"
                            color="coral"
                            numberOfLines={1}
                            style={styles.strengthFilterChipText}
                          >
                            {selectedMuscleFilter}
                          </Text>
                          <X size={14} color={colors.primaryText} strokeWidth={2} />
                        </Pressable>
                      )}
                    </View>

                    <Card variant="surface" style={styles.strengthCard}>
                      {filteredStrengthProgression.length === 0 ? (
                        <View style={styles.emptyStrengthContainer}>
                          <Text
                            variant="bodySmall"
                            color="secondary"
                            style={styles.emptyStrengthText}
                          >
                            {`Nenhum exercício de ${selectedMuscleFilter} registrado neste período.`}
                          </Text>
                          <Button
                            title="Limpar filtro"
                            variant="secondary"
                            onPress={() => {
                              triggerHaptic('light');
                              setSelectedMuscleFilter(null);
                            }}
                            style={styles.clearStrengthFilterButton}
                          />
                        </View>
                      ) : (
                        <>
                          {visibleStrengthProgression.map((item, idx) => (
                            <StrengthProgressionRow
                              key={item.exerciseId}
                              item={item}
                              unit={unit}
                              onPress={handleOpenExerciseDetail}
                              showDivider={idx < visibleStrengthProgression.length - 1}
                            />
                          ))}

                          {/* Botão Ver todos os exercícios -> abre AllExercisesSheet */}
                          {filteredStrengthProgression.length > 4 && (
                            <Pressable
                              onPress={() => {
                                triggerHaptic('light');
                                setIsAllExercisesSheetOpen(true);
                              }}
                              accessible={true}
                              accessibilityRole="button"
                              accessibilityLabel={`Ver todos os ${formatPtBrInt(
                                filteredStrengthProgression.length
                              )} exercícios na evolução de força`}
                              style={styles.showMoreMusclesButton}
                            >
                              <Text variant="bodySmall" color="coral" style={styles.showMoreMusclesText}>
                                {`Ver todos os exercícios (${formatPtBrInt(
                                  filteredStrengthProgression.length
                                )})`}
                              </Text>
                            </Pressable>
                          )}
                        </>
                      )}
                    </Card>
                  </View>
                )}

                {/* 1.7 BLOCO: Recordes recentes */}
                {data.prs.length > 0 && (
                  <View style={styles.recentPrsSection}>
                    <View style={styles.sectionHeaderRow}>
                      <Text variant="headline">Recordes recentes</Text>
                      <Pressable
                        onPress={() => {
                          triggerHaptic('selection');
                          setSelectedTab('recordes');
                        }}
                        accessible={true}
                        accessibilityRole="button"
                        accessibilityLabel="Ver todos os recordes pessoais"
                        style={styles.seeAllButton}
                      >
                        <Text variant="bodySmall" color="coral">
                          Ver todos
                        </Text>
                        <ChevronRight size={16} color={colors.primaryText} strokeWidth={1.75} />
                      </Pressable>
                    </View>

                    {data.prs
                      .slice(0, 2)
                      .map((pr) =>
                        renderPRCard(pr, { showDate: false, style: styles.previewPrCard })
                      )}
                  </View>
                )}
                </View>
              </ScrollView>
            </View>
          )}

          {/* ========================================================
              ABA 2: TREINOS (Evolução filtrada por Grupo e Treino)
             ======================================================== */}
          {selectedTab === 'treinos' && data && (
            <WorkoutProgressTab
              unit={data.unit}
              period={period}
              periodLabel={periodLabel}
              customRangeLabel={customRangeLabel}
              onQuickPeriodChange={handleQuickPeriodChange}
              onOpenDateRangeSheet={() => setIsDateRangeSheetOpen(true)}
              groups={data.groupFilterOptions ?? []}
              workouts={data.workoutFilterOptions ?? []}
              exercises={data.exerciseFilterOptions ?? []}
              selectedGroupId={selectedGroupId}
              selectedWorkoutId={selectedWorkoutId}
              selectedExerciseId={selectedExerciseId}
              onSelectGroup={handleSelectGroupFilter}
              onSelectWorkout={handleSelectWorkoutFilter}
              onSelectExercise={handleSelectExerciseFilter}
              onResetFilters={handleResetEvolutionFilters}
              onStartWorkout={handleStartFilteredWorkout}
              points={data.evolutionPoints ?? []}
              bottomContentPadding={bottomContentPadding}
              refreshControl={refreshControlElement}
            />
          )}

          {/* ========================================================
              ABA 3: HISTÓRICO DE SESSÕES (FlashList virtualizada)
             ======================================================== */}
          {selectedTab === 'historico' && data && (
            <View style={styles.flexContainer}>
              <FlashList
                data={historyListItems}
                extraData={colors}
                renderItem={renderHistoryItem}
                getItemType={(item) => item.type}
                keyExtractor={(item) => item.id}
                ListHeaderComponent={historyListHeader}
                ListEmptyComponent={
                  <View style={styles.emptyFilteredContainer}>
                    <Text variant="bodySmall" color="secondary" style={styles.emptyFilteredText}>
                      {isCustomDateRange(period)
                        ? `Nenhum treino encontrado para "${selectedRoutineFilter}" no período selecionado`
                        : `Nenhum treino encontrado para "${selectedRoutineFilter}"`}
                    </Text>
                  </View>
                }
                refreshControl={refreshControlElement}
                contentContainerStyle={[
                  styles.flashListContent,
                  { paddingBottom: bottomContentPadding },
                ]}
                showsVerticalScrollIndicator={false}
              />
            </View>
          )}

          {/* ========================================================
              ABA 3: RECORDES PESSOAIS (FlashList virtualizada)
             ======================================================== */}
          {selectedTab === 'recordes' && data && (
            <View style={styles.flexContainer}>
              <FlashList
                data={data.prs}
                extraData={colors}
                renderItem={renderPRListItem}
                getItemType={() => 'pr_card'}
                keyExtractor={(item) => item.exerciseId}
                ListEmptyComponent={
                  <EmptyState
                    title="Sem recordes registrados"
                    description="Conclua exercícios para estabelecer suas primeiras marcas de carga máxima."
                    icon={<TrendingUp size={32} color={colors.primaryText} strokeWidth={1.75} />}
                    style={styles.emptyPrsContainer}
                  />
                }
                refreshControl={refreshControlElement}
                contentContainerStyle={[
                  styles.flashListContent,
                  { paddingBottom: bottomContentPadding },
                ]}
                showsVerticalScrollIndicator={false}
              />
            </View>
          )}

          {/* ========================================================
              ABA 5: CARDIO (Atividade semanal + Consistência + Histórico)
             ======================================================== */}
          {selectedTab === 'cardio' && data && (
            <CardioProgressTab
              logs={cardioLogs}
              unit={unit}
              frequencyGoal={data.frequencyGoal}
              weeklyStreak={data.weeklyStreak}
              period={period}
              periodLabel={periodLabel}
              customRangeLabel={customRangeLabel}
              onQuickPeriodChange={handleQuickPeriodChange}
              onOpenDateRangeSheet={() => setIsDateRangeSheetOpen(true)}
              onPressGoal={() => setIsWeeklyGoalSheetOpen(true)}
              onStartCardio={() => navigation.navigate('CardioTracker')}
              onDeleteLog={handleDeleteCardioLog}
              bottomContentPadding={bottomContentPadding}
              refreshControl={refreshControlElement}
            />
          )}
        </View>
      )}

      {/* Modal / Bottom Sheet de seleção de período personalizado */}
      <DateRangePickerSheet
        visible={isDateRangeSheetOpen}
        onClose={() => setIsDateRangeSheetOpen(false)}
        onApply={handleApplyDateRange}
        initialStartTs={isCustomDateRange(period) ? period.startTs : null}
        initialEndTs={isCustomDateRange(period) ? period.endTs : null}
      />

      {/* Bottom Sheet com busca e filtro por músculo para todos os exercícios */}
      <AllExercisesSheet
        visible={isAllExercisesSheetOpen}
        onClose={() => setIsAllExercisesSheetOpen(false)}
        exercises={data?.strengthProgression ?? []}
        unit={unit}
        initialMuscleFilter={selectedMuscleFilter}
        onSelectExercise={handleOpenExerciseDetail}
      />

      {/* Bottom Sheet de exportação em Markdown para análise por IA */}
      <ExportAiSummarySheet
        visible={isExportAiSheetOpen}
        onClose={() => setIsExportAiSheetOpen(false)}
        initialPeriod={period}
        groupId={selectedGroupId}
        workoutId={selectedWorkoutId}
        onNotify={(message, type = 'success') =>
          setToastState({ visible: true, message, type })
        }
      />

      <WeeklyGoalSheet
        visible={isWeeklyGoalSheetOpen}
        currentGoal={data?.frequencyGoal ?? 3}
        onClose={() => setIsWeeklyGoalSheetOpen(false)}
        onSave={handleSaveWeeklyGoal}
      />

      <Toast
        visible={toastState.visible}
        message={toastState.message}
        type={toastState.type}
        onDismiss={() => setToastState((prev) => ({ ...prev, visible: false }))}
      />

      {__DEV__ && (
        <BreakUIToggle
          value={devFixtureMode}
          onChange={handleChangeDevFixture}
          includeLive={true}
          bottomOffset={Math.max(insets.bottom, 6) + 4}
        />
      )}
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  headerIconButton: {
    minWidth: spacing.touchTargetMin,
    minHeight: spacing.touchTargetMin,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.input,
  },
  flexContainer: {
    flex: 1,
  },
  segmentedControlWrapper: {
    paddingHorizontal: spacing.margin,
    paddingBottom: spacing.sm,
  },
  scrollContent: {
    paddingHorizontal: spacing.margin,
    gap: spacing.gutter,
  },
  flashListContent: {
    paddingHorizontal: spacing.margin,
    paddingTop: spacing.xs,
  },
  historyHeaderContainer: {
    gap: spacing.gutter,
    marginBottom: spacing.xs,
  },
  listItemSpacer: {
    marginBottom: spacing.gutter,
  },
  segmentedControl: {
    marginBottom: spacing.xs,
  },
  tabContent: {
    gap: spacing.gutter,
  },

  // Seletor de período compacto fixo (sticky) no topo da aba Resumo
  stickyPeriodBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.margin,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
    backgroundColor: colors.background,
  },
  periodSegmentedTrack: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainer,
    borderRadius: radii.pill,
    padding: 3,
    gap: 2,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  periodSegmentBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: radii.pill,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xs,
  },
  periodSegmentBtnActive: {
    backgroundColor: colors.primaryContainer,
  },
  periodSegmentText: {
    fontFamily: fontFamilies.dmSansMedium,
    fontSize: 13,
    textAlign: 'center',
  },
  periodChipPressed: {
    transform: [{ scale: 0.97 }],
  },
  customRangeLabelChip: {
    maxWidth: 124,
    minHeight: spacing.touchTargetMin,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.primaryContainer,
    borderWidth: 1,
    borderColor: colors.primaryText,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 1,
  },
  customRangeLabelText: {
    fontFamily: fontFamilies.dmSansMedium,
    color: colors.primaryText,
    fontSize: 12,
  },
  calendarIconButton: {
    width: spacing.touchTargetMin,
    height: spacing.touchTargetMin,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  calendarIconButtonActive: {
    backgroundColor: colors.primaryContainer,
    borderColor: colors.primaryText,
  },
  periodTextActive: {
    color: colors.primaryText,
  },
  periodTextInactive: {
    color: colors.onSurfaceVariant,
  },

  // Card: Atividade na semana e Streak (Topo do Resumo)
  chartCard: {
    gap: spacing.sm,
    padding: spacing.cardPadding,
  },
  chartHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  chartTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  chartTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  chartTitle: {
    fontSize: 18,
  },
  streakBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surfaceContainerHigh,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    flexShrink: 0,
  },
  streakBadgeText: {
    color: colors.primaryText, // coral legível sobre o cartão (nunca âmbar)
    fontFamily: fontFamilies.outfitSemiBold,
    fontSize: 12,
  },
  barsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 116,
    paddingTop: spacing.xs,
    gap: 4,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingVertical: 4,
    borderRadius: 12,
    gap: 2,
  },
  barTrack: {
    width: 14,
    height: 64,
    // Trilho recuado em relação ao cartão, visível nos dois temas
    backgroundColor: colors.surfaceDim,
    borderRadius: radii.pill,
    justifyContent: 'flex-end',
    alignItems: 'center',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: radii.pill,
  },
  barFillActive: {
    backgroundColor: colors.primary, // Coral nos dias com treino
  },
  barRestMarker: {
    width: 6,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.outline, // Marcador mínimo nítido em descanso
    marginBottom: 4,
  },
  barDayLabel: {
    color: colors.onSurfaceVariant,
    fontSize: 11,
  },
  barDayLabelToday: {
    color: colors.primaryText,
    fontFamily: fontFamilies.outfitSemiBold,
  },
  barDayNum: {
    fontSize: 12,
    color: colors.textMuted,
    fontFamily: fontFamilies.outfitSemiBold,
  },
  barDayNumToday: {
    color: colors.primaryText,
  },
  todayDotContainer: {
    height: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  todayDayDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primary,
  },

  // Card: Volume acumulado
  metricsCard: {
    gap: spacing.sm,
    padding: spacing.cardPadding,
  },
  metricsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  metricsSubtitle: {
    flex: 1,
    minWidth: 0,
  },
  deltaBadge: {
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    flexShrink: 1,
    maxWidth: '58%',
  },
  deltaBadgePositive: {
    backgroundColor: withAlpha(colors.successText, 0.14),
    borderWidth: 1,
    borderColor: withAlpha(colors.successText, 0.3),
  },
  deltaBadgeNegative: {
    backgroundColor: withAlpha(colors.error, 0.14),
    borderWidth: 1,
    borderColor: withAlpha(colors.error, 0.3),
  },
  deltaBadgeNeutral: {
    backgroundColor: withAlpha(colors.onSurfaceVariant, 0.12),
    borderWidth: 1,
    borderColor: withAlpha(colors.onSurfaceVariant, 0.25),
  },
  deltaText: {
    fontFamily: fontFamilies.outfitSemiBold,
    fontSize: 12,
  },
  deltaTextPositive: {
    color: colors.successText,
  },
  deltaTextNegative: {
    color: colors.error,
  },
  deltaTextNeutral: {
    color: colors.onSurfaceVariant,
  },
  volumeDisplay: {
    fontSize: 36,
    lineHeight: 42,
    fontFamily: fontFamilies.outfitBold,
    color: colors.onSurface,
  },
  metricsDivider: {
    height: 1,
    backgroundColor: colors.outlineVariant,
    marginVertical: spacing.xs,
  },
  metricsSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  subMetricCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  subMetricVal: {
    fontFamily: fontFamilies.outfitSemiBold,
    color: colors.onSurface,
    fontSize: 18,
  },
  subMetricVerticalLine: {
    width: 1,
    height: 36,
    backgroundColor: colors.outlineVariant,
    marginHorizontal: spacing.sm,
  },

  // Card: Séries por músculo
  muscleCard: {
    gap: spacing.sm,
    padding: spacing.cardPadding,
  },
  muscleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  muscleTitleCol: {
    gap: 2,
    flex: 1,
    minWidth: 0,
  },
  muscleCountPill: {
    backgroundColor: colors.surfaceContainerHigh,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    flexShrink: 0,
  },
  muscleCountText: {
    color: colors.onSurfaceVariant,
    fontFamily: fontFamilies.outfitSemiBold,
  },
  emptyMuscleContainer: {
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyMuscleText: {
    textAlign: 'center',
  },
  muscleList: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  muscleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.xs,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  muscleRowSelected: {
    backgroundColor: colors.primaryContainer,
    borderColor: colors.primaryText,
  },
  muscleRowPressed: {
    transform: [{ scale: 0.98 }],
  },
  muscleIconContainerSelected: {
    backgroundColor: withAlpha(colors.primary, 0.16),
  },
  muscleNameSelected: {
    color: colors.primaryText,
  },
  muscleIconContainer: {
    width: 40,
    height: 40,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  muscleInfoCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  muscleLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  muscleName: {
    fontFamily: fontFamilies.dmSansMedium,
    color: colors.onSurface,
    fontSize: 15,
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
  },
  muscleSetsText: {
    fontFamily: fontFamilies.outfitSemiBold,
    color: colors.onSurface,
    fontSize: 14,
    flexShrink: 0,
  },
  muscleProgressBarTrack: {
    height: 6,
    backgroundColor: colors.surfaceContainerHigh,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  muscleProgressBarFill: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: radii.pill,
  },
  showMoreMusclesButton: {
    minHeight: spacing.touchTargetMin,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    marginTop: spacing.xs,
  },
  showMoreMusclesText: {
    fontFamily: fontFamilies.dmSansMedium,
  },

  // Bloco: Evolução de força
  strengthSection: {
    gap: spacing.xs,
  },
  strengthHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  sectionHeaderCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
    paddingHorizontal: 2,
    marginBottom: spacing.xs,
  },
  strengthFilterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryContainer,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.primaryText,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    flexShrink: 0,
  },
  strengthFilterChipPressed: {
    transform: [{ scale: 0.97 }],
  },
  strengthFilterChipText: {
    fontFamily: fontFamilies.dmSansMedium,
    maxWidth: 130,
  },
  emptyStrengthContainer: {
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  emptyStrengthText: {
    textAlign: 'center',
  },
  clearStrengthFilterButton: {
    marginTop: spacing.xs,
  },
  strengthCard: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },

  // Bloco: Recordes recentes
  recentPrsSection: {
    gap: spacing.xs,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 2,
    marginBottom: spacing.xs,
  },
  seeAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  previewPrCard: {
    gap: spacing.sm,
    padding: spacing.cardPadding,
  },
  prCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  prLeftGroup: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  prTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  prBadgeFixed: {
    flexShrink: 0,
  },
  chevronFixed: {
    flexShrink: 0,
  },
  prName: {
    fontSize: 17,
  },
  prCardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  prStatsCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  prLoadText: {
    fontSize: 20,
    color: colors.onSurface,
  },
  prE1rmText: {
    fontSize: 12,
    fontFamily: fontFamilies.outfitSemiBold,
  },

  // Tag de data personalizada ativa no Histórico
  activeDateFilterBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primaryContainer,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: colors.primaryText,
    alignSelf: 'flex-start',
    maxWidth: '100%',
    marginBottom: spacing.xs,
  },
  activeDateFilterText: {
    fontFamily: fontFamilies.dmSansMedium,
    flexShrink: 1,
  },
  clearDateFilterButton: {
    marginLeft: 4,
    padding: 2,
    flexShrink: 0,
  },

  // Filtros de rotina na aba Histórico
  routineFilterWrapper: {
    marginBottom: spacing.xs,
  },
  routineFilterScroll: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingVertical: 2,
  },
  routineChip: {
    minHeight: 42,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
  },
  routineChipActive: {
    backgroundColor: colors.primaryContainer,
    borderColor: colors.primaryText,
  },
  routineChipInactive: {
    backgroundColor: colors.surfaceContainer,
    borderColor: colors.outlineVariant,
  },
  routineChipText: {
    fontFamily: fontFamilies.dmSansMedium,
    fontSize: 13,
    maxWidth: 220,
  },
  routineChipTextActive: {
    color: colors.primaryText,
  },
  routineChipTextInactive: {
    color: colors.onSurfaceVariant,
  },

  // Agrupamento por mês no Histórico
  monthHeaderTitle: {
    fontFamily: fontFamilies.dmSansMedium,
    fontSize: 13,
    paddingHorizontal: 2,
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
  },
  emptyFilteredContainer: {
    paddingVertical: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyFilteredText: {
    textAlign: 'center',
  },

  // Cards de sessão (Histórico)
  sessionCard: {
    gap: spacing.md,
    minHeight: 80,
    padding: spacing.cardPadding,
  },
  sessionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  sessionName: {
    flex: 1,
    minWidth: 0,
    fontSize: 17,
  },
  sessionDateText: {
    flexShrink: 0,
  },
  sessionFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  sessionStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    flexShrink: 1,
    minWidth: 0,
    gap: spacing.sm,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaDot: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.outline,
  },
  sessionRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: spacing.sm,
  },
  sessionPrBadge: {
    alignSelf: 'center',
    flexShrink: 0,
  },

  // Cards de Recordes Pessoais
  prCard: {
    gap: spacing.sm,
    minHeight: 84,
    padding: spacing.cardPadding,
  },

  // Estados de erro e carregamento
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.margin,
    gap: spacing.md,
  },
  errorIconCircle: {
    width: 64,
    height: 64,
    borderRadius: radii.pill,
    backgroundColor: colors.errorContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorTitle: {
    textAlign: 'center',
  },
  errorDescription: {
    textAlign: 'center',
    maxWidth: 300,
  },
  retryButton: {
    width: '100%',
    maxWidth: 280,
    marginTop: spacing.sm,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.md,
  },
  loadingText: {
    textAlign: 'center',
  },
  emptyContainer: {
    marginTop: spacing.xl,
  },
  emptyPrsContainer: {
    paddingVertical: spacing.xl,
  },
});
