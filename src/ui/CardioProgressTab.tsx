import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type RefreshControlProps,
} from 'react-native';
import {
  Bike,
  Calendar,
  Footprints,
  Plus,
  Trash2,
} from 'lucide-react-native';
import type { CardioLog, CardioSource, CardioType } from '../db/schema';
import { formatCardioDetails } from '../db/cardio';
import {
  isCustomDateRange,
  type PeriodFilter,
  type QuickPeriod,
  type SessionHistoryItem,
  type WeightUnit,
} from '../db/progress';
import { fontFamilies, radii, spacing, withAlpha, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { Button } from './Button';
import { Card } from './Card';
import { ConsistencyCalendarCard } from './ConsistencyCalendarCard';
import { Text } from './Text';
import { triggerHaptic } from './haptics';

type CardioFilter = 'all' | CardioType;

export interface CardioProgressTabProps {
  logs: CardioLog[];
  unit: WeightUnit;
  frequencyGoal: number;
  weeklyStreak: number;
  period: PeriodFilter;
  periodLabel: string;
  customRangeLabel: string | null;
  onQuickPeriodChange: (period: QuickPeriod) => void;
  onOpenDateRangeSheet: () => void;
  onPressGoal: () => void;
  onStartCardio: () => void;
  onDeleteLog: (id: string) => void;
  bottomContentPadding: number;
  refreshControl?: React.ReactElement<RefreshControlProps>;
}

interface WeeklyCardioBar {
  index: number;
  label: string;
  dayOfMonth: number;
  durationSeconds: number;
  hasCardio: boolean;
  isToday: boolean;
}

const MODALITY_LABELS: Record<CardioType, string> = {
  treadmill: 'Esteira',
  stairs: 'Escada',
  bike: 'Bike',
};

const MODALITY_UNITS: Record<CardioType, string> = {
  treadmill: 'passos',
  stairs: 'degraus',
  bike: 'pedaladas',
};

const SOURCE_LABELS: Record<CardioSource, string> = {
  pedometer: 'Pedômetro',
  accelerometer: 'Acelerômetro',
  manual: 'Manual',
};

const WEEKDAY_LABELS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'] as const;
const FILTER_OPTIONS: { label: string; value: CardioFilter }[] = [
  { label: 'Todas', value: 'all' },
  { label: 'Esteira', value: 'treadmill' },
  { label: 'Escada', value: 'stairs' },
  { label: 'Bike', value: 'bike' },
];

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const ptBrInt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;

  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatTotalDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '0 min';
  const totalMinutes = Math.round(totalSeconds / 60);
  if (totalMinutes < 60) {
    return `${ptBrInt.format(Math.max(1, totalMinutes))} min`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const remMins = totalMinutes % 60;
  return remMins === 0 ? `${ptBrInt.format(hours)}h` : `${ptBrInt.format(hours)}h ${remMins}m`;
}

function formatDateTime(timestamp: number): string {
  const d = new Date(timestamp);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const hour = String(d.getHours()).padStart(2, '0');
  const minute = String(d.getMinutes()).padStart(2, '0');
  return `${day}/${month} · ${hour}:${minute}`;
}

function startOfLocalDay(ts: number): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function isWithinPeriod(timestamp: number, period: PeriodFilter, nowMs: number): boolean {
  if (period === 'tudo') return true;
  if (isCustomDateRange(period)) {
    const startMs = startOfLocalDay(period.startTs);
    const endMs = startOfLocalDay(period.endTs) + MS_PER_DAY - 1;
    return timestamp >= startMs && timestamp <= endMs;
  }
  const days = period === '7d' ? 7 : period === '30d' ? 30 : 90;
  const cutoff = startOfLocalDay(nowMs) - (days - 1) * MS_PER_DAY;
  return timestamp >= cutoff;
}

function buildWeeklyCardioBars(logs: CardioLog[], now: Date): WeeklyCardioBar[] {
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const jsDay = todayStart.getDay(); // 0=Dom, 1=Seg, ...
  const mondayOffset = jsDay === 0 ? -6 : 1 - jsDay;
  const monday = new Date(todayStart);
  monday.setDate(todayStart.getDate() + mondayOffset);

  const buckets = new Map<number, number>();
  for (const log of logs) {
    const key = startOfLocalDay(log.createdAt);
    buckets.set(key, (buckets.get(key) ?? 0) + Math.max(0, log.durationSeconds));
  }

  return WEEKDAY_LABELS.map((label, index) => {
    const dayDate = new Date(monday);
    dayDate.setDate(monday.getDate() + index);
    const dayStartMs = dayDate.getTime();
    const durationSeconds = buckets.get(dayStartMs) ?? 0;

    return {
      index,
      label,
      dayOfMonth: dayDate.getDate(),
      durationSeconds,
      hasCardio: durationSeconds > 0,
      isToday: dayStartMs === todayStart.getTime(),
    };
  });
}

function mapLogToCalendarSession(log: CardioLog): SessionHistoryItem {
  return {
    id: log.id,
    name: MODALITY_LABELS[log.type],
    startedAt: log.createdAt,
    endedAt: log.createdAt + log.durationSeconds * 1000,
    durationMin: Math.max(1, Math.round(log.durationSeconds / 60)),
    volumeKg: 0,
    hasPr: false,
  };
}

export const CardioProgressTab: React.FC<CardioProgressTabProps> = ({
  logs,
  unit,
  frequencyGoal,
  weeklyStreak,
  period,
  periodLabel,
  customRangeLabel,
  onQuickPeriodChange,
  onOpenDateRangeSheet,
  onPressGoal,
  onStartCardio,
  onDeleteLog,
  bottomContentPadding,
  refreshControl,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [modalityFilter, setModalityFilter] = useState<CardioFilter>('all');

  const isCustomRange = isCustomDateRange(period);

  const modalityFilteredLogs = useMemo(
    () =>
      modalityFilter === 'all'
        ? logs
        : logs.filter((log) => log.type === modalityFilter),
    [logs, modalityFilter]
  );

  const periodLogs = useMemo(() => {
    const nowMs = Date.now();
    return modalityFilteredLogs.filter((log) =>
      isWithinPeriod(log.createdAt, period, nowMs)
    );
  }, [modalityFilteredLogs, period]);

  const weeklyBars = useMemo(
    () => buildWeeklyCardioBars(modalityFilteredLogs, new Date()),
    [modalityFilteredLogs]
  );

  const maxWeeklySeconds = useMemo(
    () => Math.max(0, ...weeklyBars.map((b) => b.durationSeconds)),
    [weeklyBars]
  );

  const weeklyActiveDays = useMemo(
    () => weeklyBars.filter((b) => b.hasCardio).length,
    [weeklyBars]
  );

  const weeklyTotalSeconds = useMemo(
    () => weeklyBars.reduce((acc, b) => acc + b.durationSeconds, 0),
    [weeklyBars]
  );

  const calendarSessions = useMemo(
    () => modalityFilteredLogs.map(mapLogToCalendarSession),
    [modalityFilteredLogs]
  );

  const logById = useMemo(() => {
    const map = new Map<string, CardioLog>();
    for (const log of modalityFilteredLogs) {
      map.set(log.id, log);
    }
    return map;
  }, [modalityFilteredLogs]);

  const stats = useMemo(() => {
    const totalDurationSeconds = periodLogs.reduce(
      (acc, log) => acc + Math.max(0, log.durationSeconds),
      0
    );
    const totalStepsOrReps = periodLogs.reduce(
      (acc, log) => acc + Math.max(0, log.stepsOrReps),
      0
    );
    const sessionsCount = periodLogs.length;
    const avgDurationSeconds =
      sessionsCount > 0 ? Math.round(totalDurationSeconds / sessionsCount) : 0;

    return {
      totalDurationSeconds,
      totalStepsOrReps,
      sessionsCount,
      avgDurationSeconds,
    };
  }, [periodLogs]);

  const renderModalityIcon = (type: CardioType, size: number, color: string) => {
    if (type === 'bike') {
      return <Bike size={size} color={color} strokeWidth={1.9} />;
    }
    return <Footprints size={size} color={color} strokeWidth={1.9} />;
  };

  return (
    <View style={styles.flexContainer}>
      {/* Mesmo seletor de período sticky da aba Resumo */}
      <View style={styles.stickyPeriodBar}>
        <View style={styles.periodSegmentedTrack}>
          {(['7d', '30d', '90d', 'tudo'] as const).map((p) => {
            const isSelected = !isCustomRange && period === p;
            const label =
              p === '7d' ? '7d' : p === '30d' ? '30d' : p === '90d' ? '90d' : 'Tudo';
            return (
              <Pressable
                key={p}
                onPress={() => {
                  triggerHaptic('selection');
                  onQuickPeriodChange(p);
                }}
                accessible={true}
                accessibilityRole="tab"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`Filtrar por ${label}`}
                style={({ pressed }) => [
                  styles.periodOption,
                  isSelected && styles.periodOptionSelected,
                  pressed && !isSelected && { opacity: 0.72 },
                ]}
              >
                <Text
                  variant="bodySmall"
                  style={[
                    styles.periodOptionText,
                    isSelected && styles.periodOptionTextSelected,
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={() => {
            triggerHaptic('light');
            onOpenDateRangeSheet();
          }}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel={
            customRangeLabel
              ? `Período personalizado: ${customRangeLabel}. Toque para alterar.`
              : 'Escolher datas personalizadas'
          }
          style={({ pressed }) => [
            styles.calendarIconBtn,
            isCustomRange && styles.calendarIconBtnActive,
            pressed && { opacity: 0.75 },
          ]}
        >
          <Calendar
            size={18}
            color={isCustomRange ? colors.primaryText : colors.onSurfaceVariant}
            strokeWidth={1.9}
          />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: bottomContentPadding },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={refreshControl}
      >
        {/* Filtro compacto de modalidade */}
        <View style={styles.filterRow}>
          {FILTER_OPTIONS.map((opt) => {
            const isActive = modalityFilter === opt.value;
            return (
              <Pressable
                key={opt.value}
                onPress={() => {
                  triggerHaptic('selection');
                  setModalityFilter(opt.value);
                }}
                accessible={true}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
                style={({ pressed }) => [
                  styles.filterChip,
                  isActive && styles.filterChipActive,
                  pressed && !isActive && { opacity: 0.75 },
                ]}
              >
                <Text
                  variant="labelSmall"
                  style={[
                    styles.filterChipText,
                    isActive && styles.filterChipTextActive,
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* CARD: Atividade de cardio na semana (mesmo visual cápsula da aba Resumo) */}
        <Card variant="surface" style={styles.weeklyCard}>
          <View style={styles.weeklyHeader}>
            <View style={styles.weeklyTitleGroup}>
              <View style={styles.weeklyTitleRow}>
                <Calendar size={17} color={colors.primaryText} strokeWidth={1.9} />
                <Text variant="headline">Cardio na semana</Text>
              </View>
              <Text variant="bodySmall" color="secondary" tabular>
                {`Seg a Dom · ${weeklyActiveDays} ${
                  weeklyActiveDays === 1 ? 'dia ativo' : 'dias ativos'
                } · ${formatTotalDuration(weeklyTotalSeconds)}`}
              </Text>
            </View>
          </View>

          <View style={styles.barsContainer}>
            {weeklyBars.map((bar) => {
              const heightPercent = bar.hasCardio
                ? maxWeeklySeconds > 0
                  ? Math.max(
                      16,
                      Math.min(
                        100,
                        Math.round((bar.durationSeconds / maxWeeklySeconds) * 100)
                      )
                    )
                  : 16
                : 0;

              return (
                <View key={bar.index} style={styles.barCol}>
                  <View style={styles.barTrack}>
                    {bar.hasCardio ? (
                      <View
                        style={[
                          styles.barFill,
                          { height: `${heightPercent}%` },
                          styles.barFillActive,
                        ]}
                      />
                    ) : (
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

                  <View style={styles.todayDotContainer}>
                    {bar.isToday && <View style={styles.todayDayDot} />}
                  </View>
                </View>
              );
            })}
          </View>
        </Card>

        {/* Mesmo calendário padrão da tela Progresso */}
        <ConsistencyCalendarCard
          sessions={calendarSessions}
          frequencyGoal={frequencyGoal}
          weeklyStreak={weeklyStreak}
          unit={unit}
          title="Consistência de cardio"
          emptyDayText="Nenhum cardio registrado nesta data."
          summaryLabels={{
            trainedDaySingular: 'dia com cardio',
            trainedDayPlural: 'dias com cardio',
            sessionSingular: 'sessão',
            sessionPlural: 'sessões',
          }}
          formatSessionMeta={(sess) => {
            const log = logById.get(sess.id);
            if (!log) return `${sess.durationMin} min`;
            const details = formatCardioDetails(log);
            const base = `${formatClock(log.durationSeconds)} · ${ptBrInt.format(
              log.stepsOrReps
            )} ${MODALITY_UNITS[log.type]} · ${SOURCE_LABELS[log.source]}`;
            return details ? `${base} · ${details}` : base;
          }}
          onPressGoal={onPressGoal}
          onPressSession={() => onStartCardio()}
        />

        {/* Resumo compacto do período */}
        <Card variant="surface" style={styles.statsCard}>
          <View style={styles.statsHeader}>
            <Text variant="headline">Resumo do período</Text>
            <Text variant="labelSmall" color="muted">
              {customRangeLabel ?? periodLabel}
            </Text>
          </View>

          <View style={styles.statsGrid}>
            <View style={styles.statCell}>
              <Text variant="labelSmall" color="muted">
                Tempo total
              </Text>
              <Text variant="headline" tabular style={styles.statValue}>
                {formatTotalDuration(stats.totalDurationSeconds)}
              </Text>
            </View>
            <View style={styles.statCell}>
              <Text variant="labelSmall" color="muted">
                Sessões
              </Text>
              <Text variant="headline" tabular style={styles.statValue}>
                {ptBrInt.format(stats.sessionsCount)}
              </Text>
            </View>
            <View style={styles.statCell}>
              <Text variant="labelSmall" color="muted">
                {modalityFilter === 'bike'
                  ? 'Total pedaladas'
                  : modalityFilter === 'stairs'
                  ? 'Total degraus'
                  : 'Passos / reps'}
              </Text>
              <Text variant="headline" tabular style={styles.statValue}>
                {ptBrInt.format(stats.totalStepsOrReps)}
              </Text>
            </View>
            <View style={styles.statCell}>
              <Text variant="labelSmall" color="muted">
                Média/sessão
              </Text>
              <Text variant="headline" tabular style={styles.statValue}>
                {formatTotalDuration(stats.avgDurationSeconds)}
              </Text>
            </View>
          </View>
        </Card>

        {/* Histórico de cardio do período */}
        <View style={styles.historySection}>
          <View style={styles.historyHeaderRow}>
            <Text variant="headline">Histórico de cardio</Text>
            <Button
              title="Registrar"
              variant="secondary"
              onPress={onStartCardio}
              icon={<Plus size={16} color={colors.onSurface} strokeWidth={2.2} />}
              style={styles.registerButton}
            />
          </View>

          {periodLogs.length === 0 ? (
            <Card variant="surface" style={styles.emptyCard}>
              <Text variant="bodySmall" color="muted" style={styles.emptyText}>
                Nenhuma sessão de cardio neste período.
              </Text>
            </Card>
          ) : (
            <Card variant="surface" style={styles.historyCard}>
              {periodLogs.map((log, index) => {
                const isLast = index === periodLogs.length - 1;
                return (
                  <View
                    key={log.id}
                    style={[styles.historyRow, !isLast && styles.historyRowDivider]}
                  >
                    <View style={styles.historyIconBox}>
                      {renderModalityIcon(log.type, 16, colors.primaryText)}
                    </View>
                    <View style={styles.historyMain}>
                      <View style={styles.historyTopLine}>
                        <Text variant="bodyMedium" style={styles.historyName}>
                          {MODALITY_LABELS[log.type]}
                        </Text>
                        <Text variant="labelSmall" color="muted">
                          {SOURCE_LABELS[log.source]}
                        </Text>
                      </View>
                      <Text variant="bodySmall" color="muted" tabular>
                        {`${formatClock(log.durationSeconds)} · ${ptBrInt.format(
                          log.stepsOrReps
                        )} ${MODALITY_UNITS[log.type]} · ${formatDateTime(log.createdAt)}`}
                      </Text>
                      {formatCardioDetails(log) ? (
                        <Text variant="labelSmall" color="secondary" numberOfLines={1}>
                          {formatCardioDetails(log)}
                        </Text>
                      ) : null}
                    </View>
                    <Pressable
                      onPress={() => onDeleteLog(log.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Remover registro de ${MODALITY_LABELS[log.type]}`}
                      hitSlop={8}
                      style={styles.deleteButton}
                    >
                      <Trash2 size={16} color={colors.textMuted} strokeWidth={1.8} />
                    </Pressable>
                  </View>
                );
              })}
            </Card>
          )}
        </View>
      </ScrollView>
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    flexContainer: {
      flex: 1,
    },
    stickyPeriodBar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.margin,
      paddingTop: spacing.xs,
      paddingBottom: spacing.sm,
      gap: 10,
      backgroundColor: colors.background,
    },
    periodSegmentedTrack: {
      flex: 1,
      flexDirection: 'row',
      backgroundColor: colors.surfaceContainer,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      padding: 3,
      minHeight: 42,
      alignItems: 'center',
    },
    periodOption: {
      flex: 1,
      minHeight: 36,
      borderRadius: radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    periodOptionSelected: {
      backgroundColor: colors.primaryContainer,
    },
    periodOptionText: {
      color: colors.onSurfaceVariant,
      fontFamily: fontFamilies.dmSansMedium,
    },
    periodOptionTextSelected: {
      color: colors.primaryText,
      fontFamily: fontFamilies.dmSansMedium,
    },
    calendarIconBtn: {
      width: 42,
      height: 42,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceContainer,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      alignItems: 'center',
      justifyContent: 'center',
    },
    calendarIconBtnActive: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primary,
    },
    scrollContent: {
      paddingHorizontal: spacing.margin,
      paddingTop: spacing.xs,
      gap: spacing.gutter,
    },
    filterRow: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    filterChip: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceContainer,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
    },
    filterChipActive: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primary,
    },
    filterChipText: {
      color: colors.onSurfaceVariant,
      fontFamily: fontFamilies.dmSansMedium,
    },
    filterChipTextActive: {
      color: colors.primaryText,
    },
    weeklyCard: {
      gap: 18,
    },
    weeklyHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
    },
    weeklyTitleGroup: {
      gap: 2,
      flex: 1,
    },
    weeklyTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    barsContainer: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-end',
      paddingHorizontal: 4,
    },
    barCol: {
      alignItems: 'center',
      flex: 1,
      gap: 4,
    },
    barTrack: {
      width: 14,
      height: 76,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceContainerLowest,
      justifyContent: 'flex-end',
      alignItems: 'center',
      overflow: 'hidden',
      paddingBottom: 0,
      borderWidth: 1,
      borderColor: withAlpha(colors.outlineVariant, 0.5),
    },
    barFill: {
      width: '100%',
      borderRadius: radii.pill,
    },
    barFillActive: {
      backgroundColor: colors.primary,
    },
    barRestMarker: {
      width: 8,
      height: 3,
      borderRadius: radii.pill,
      backgroundColor: colors.outlineVariant,
      marginBottom: 4,
    },
    barDayLabel: {
      color: colors.onSurfaceVariant,
      marginTop: 2,
    },
    barDayLabelToday: {
      color: colors.primaryText,
      fontFamily: fontFamilies.dmSansMedium,
    },
    barDayNum: {
      color: colors.onSurfaceVariant,
    },
    barDayNumToday: {
      color: colors.primaryText,
      fontFamily: fontFamilies.outfitBold,
    },
    todayDotContainer: {
      height: 6,
      alignItems: 'center',
      justifyContent: 'center',
    },
    todayDayDot: {
      width: 4,
      height: 4,
      borderRadius: radii.pill,
      backgroundColor: colors.primary,
    },
    statsCard: {
      gap: 12,
    },
    statsHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    statsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
    },
    statCell: {
      flexBasis: '47%',
      flexGrow: 1,
      backgroundColor: colors.surfaceContainerHigh,
      borderRadius: radii.input,
      paddingVertical: 12,
      paddingHorizontal: 14,
      gap: 2,
    },
    statValue: {
      color: colors.onSurface,
    },
    historySection: {
      gap: spacing.sm,
    },
    historyHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    registerButton: {
      height: 40,
      minHeight: 40,
      paddingHorizontal: 14,
    },
    emptyCard: {
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.md,
    },
    emptyText: {
      textAlign: 'center',
    },
    historyCard: {
      padding: 0,
      overflow: 'hidden',
    },
    historyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm + 2,
      gap: spacing.sm,
    },
    historyRowDivider: {
      borderBottomWidth: 1,
      borderBottomColor: colors.outlineVariant,
    },
    historyIconBox: {
      width: 34,
      height: 34,
      borderRadius: radii.pill,
      backgroundColor: colors.primaryContainer,
      alignItems: 'center',
      justifyContent: 'center',
    },
    historyMain: {
      flex: 1,
      gap: 2,
    },
    historyTopLine: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    historyName: {
      color: colors.onSurface,
      fontFamily: fontFamilies.dmSansMedium,
    },
    deleteButton: {
      width: 36,
      height: 36,
      borderRadius: radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
