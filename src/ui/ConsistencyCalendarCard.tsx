import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  Award,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  Target,
  X,
} from 'lucide-react-native';
import { fontFamilies, radii, withAlpha, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { Card } from './Card';
import { Text } from './Text';
import { PRBadge } from './PRBadge';
import { triggerHaptic } from './haptics';
import type { SessionHistoryItem, WeightUnit } from '../db/progress';
import { KG_TO_LB } from '../domain/weight';
import {
  buildMonthCalendar,
  calcBestWeeklyStreak,
  CalendarDayCell,
  groupSessionsByDateKey,
  MONTH_NAMES_PT,
  WEEKDAY_SHORT_LABELS,
} from '../domain/consistency';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

export interface ConsistencyCalendarCardProps {
  sessions: SessionHistoryItem[];
  frequencyGoal: number;
  weeklyStreak: number;
  unit: WeightUnit;
  onPressGoal: () => void;
  onPressSession: (sessionId: string) => void;
  referenceDate?: Date;
}

const ptBrInt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

function formatVolume(volumeKg: number, unit: WeightUnit): string {
  const safeKg = Number.isFinite(volumeKg) ? volumeKg : 0;
  const converted = unit === 'lb' ? safeKg * KG_TO_LB : safeKg;
  return `${ptBrInt.format(Math.round(converted))} ${unit}`;
}

function formatSelectedDateTitle(cell: CalendarDayCell): string {
  const d = new Date(cell.year, cell.month, cell.dayOfMonth);
  const weekdays = [
    'Domingo',
    'Segunda-feira',
    'Terça-feira',
    'Quarta-feira',
    'Quinta-feira',
    'Sexta-feira',
    'Sábado',
  ];
  const monthName = (MONTH_NAMES_PT[cell.month] ?? '').toLowerCase();
  return `${weekdays[d.getDay()]}, ${cell.dayOfMonth} de ${monthName}`;
}

interface DayCellButtonProps {
  cell: CalendarDayCell;
  isSelected: boolean;
  onSelect: (cell: CalendarDayCell) => void;
}

const DayCellButton: React.FC<DayCellButtonProps> = React.memo(
  ({ cell, isSelected, onSelect }) => {
    const styles = useThemedStyles(createStyles);
    const reducedMotion = useReducedMotion();
    const scale = useSharedValue(1);

    const animStyle = useAnimatedStyle(() => ({
      transform: [{ scale: scale.value }],
    }));

    const isTrained = cell.isCurrentMonth && cell.workoutCount > 0;
    const isInteractive = cell.isCurrentMonth && !cell.isFuture;

    const handlePressIn = () => {
      if (!isInteractive || reducedMotion) return;
      scale.value = withTiming(0.92, { duration: 100, easing: EASE_OUT });
    };

    const handlePressOut = () => {
      if (!isInteractive || reducedMotion) return;
      scale.value = withTiming(1, { duration: 150, easing: EASE_OUT });
    };

    if (!cell.isCurrentMonth) {
      return (
        <View style={styles.dayCellSlot}>
          <Text variant="labelSmall" tabular style={styles.dayNumOutOfMonth}>
            {cell.dayOfMonth}
          </Text>
        </View>
      );
    }

    return (
      <Animated.View style={[styles.dayCellSlot, animStyle]}>
        <Pressable
          onPress={() => {
            if (!isInteractive) return;
            triggerHaptic('light');
            onSelect(cell);
          }}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          disabled={!isInteractive}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel={`${cell.dayOfMonth} de ${MONTH_NAMES_PT[cell.month]}, ${
            isTrained
              ? `${cell.workoutCount} ${cell.workoutCount === 1 ? 'treino' : 'treinos'}`
              : 'sem treino'
          }`}
          accessibilityState={{ selected: isSelected, disabled: !isInteractive }}
          style={[
            styles.dayCircle,
            isTrained && styles.dayCircleTrained,
            !isTrained && cell.isToday && styles.dayCircleToday,
            isTrained && cell.isToday && styles.dayCircleTodayTrained,
            isSelected && styles.dayCircleSelected,
            cell.isFuture && styles.dayCircleFuture,
          ]}
        >
          <Text
            variant="labelSmall"
            tabular
            style={[
              styles.dayNum,
              isTrained && styles.dayNumTrained,
              !isTrained && cell.isToday && styles.dayNumToday,
              cell.isFuture && styles.dayNumFuture,
            ]}
          >
            {cell.dayOfMonth}
          </Text>

          {isTrained && cell.hasPr && <View style={styles.prDot} />}
          {isTrained && cell.workoutCount > 1 && !cell.hasPr && (
            <View style={styles.multiDot} />
          )}
        </Pressable>
      </Animated.View>
    );
  }
);

export const ConsistencyCalendarCard: React.FC<ConsistencyCalendarCardProps> = ({
  sessions,
  frequencyGoal,
  weeklyStreak,
  unit,
  onPressGoal,
  onPressSession,
  referenceDate,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const reducedMotion = useReducedMotion();

  const now = useMemo(() => referenceDate ?? new Date(), [referenceDate]);
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);

  // Animação direcional suave ao trocar de mês
  const gridOpacity = useSharedValue(1);
  const gridTranslateX = useSharedValue(0);

  // Animação de entrada do painel de detalhe do dia selecionado
  const detailOpacity = useSharedValue(0);
  const detailScale = useSharedValue(0.97);

  const isViewingCurrentMonth =
    viewYear === now.getFullYear() && viewMonth === now.getMonth();

  const sessionsByDateKey = useMemo(
    () => groupSessionsByDateKey(sessions),
    [sessions]
  );

  const calendar = useMemo(
    () => buildMonthCalendar(viewYear, viewMonth, sessionsByDateKey, frequencyGoal, now),
    [viewYear, viewMonth, sessionsByDateKey, frequencyGoal, now]
  );

  const bestStreak = useMemo(() => {
    const dates = sessions.map((s) => s.endedAt || s.startedAt);
    return Math.max(weeklyStreak, calcBestWeeklyStreak(dates, frequencyGoal));
  }, [sessions, frequencyGoal, weeklyStreak]);

  const selectedCell = useMemo(() => {
    if (!selectedDateKey) return null;
    for (const week of calendar.weeks) {
      for (const day of week.days) {
        if (day.dateKey === selectedDateKey && day.isCurrentMonth) {
          return day;
        }
      }
    }
    return null;
  }, [calendar.weeks, selectedDateKey]);

  useEffect(() => {
    if (selectedCell) {
      if (reducedMotion) {
        detailOpacity.value = withTiming(1, { duration: 120 });
        detailScale.value = 1;
      } else {
        detailOpacity.value = 0;
        detailScale.value = 0.97;
        detailOpacity.value = withTiming(1, { duration: 180, easing: EASE_OUT });
        detailScale.value = withTiming(1, { duration: 200, easing: EASE_OUT });
      }
    }
  }, [selectedCell, reducedMotion, detailOpacity, detailScale]);

  const animateMonthSwitch = useCallback(
    (direction: -1 | 1) => {
      if (reducedMotion) {
        gridOpacity.value = 0.6;
        gridOpacity.value = withTiming(1, { duration: 120 });
        return;
      }
      gridOpacity.value = 0.4;
      gridTranslateX.value = direction * 14;
      gridOpacity.value = withTiming(1, { duration: 180, easing: EASE_OUT });
      gridTranslateX.value = withTiming(0, { duration: 200, easing: EASE_OUT });
    },
    [reducedMotion, gridOpacity, gridTranslateX]
  );

  const handlePrevMonth = () => {
    triggerHaptic('light');
    setSelectedDateKey(null);
    animateMonthSwitch(-1);
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (isViewingCurrentMonth) return;
    triggerHaptic('light');
    setSelectedDateKey(null);
    animateMonthSwitch(1);
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleJumpToToday = () => {
    if (isViewingCurrentMonth) return;
    triggerHaptic('selection');
    setSelectedDateKey(null);
    animateMonthSwitch(1);
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
  };

  const handleSelectDay = useCallback((cell: CalendarDayCell) => {
    setSelectedDateKey((prev) => (prev === cell.dateKey ? null : cell.dateKey));
  }, []);

  const gridAnimatedStyle = useAnimatedStyle(() => ({
    opacity: gridOpacity.value,
    transform: [{ translateX: gridTranslateX.value }],
  }));

  const detailAnimatedStyle = useAnimatedStyle(() => ({
    opacity: detailOpacity.value,
    transform: [{ scale: detailScale.value }],
  }));

  return (
    <Card variant="surface" style={styles.card}>
      {/* CABEÇALHO + BOTÃO DE META SEMANAL */}
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Calendar size={18} color={colors.primaryText} strokeWidth={1.75} />
          <Text variant="headline" numberOfLines={1}>
            Consistência
          </Text>
        </View>

        <Pressable
          onPress={() => {
            triggerHaptic('light');
            onPressGoal();
          }}
          hitSlop={6}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel={`Meta semanal: ${frequencyGoal} treinos por semana. Toque para alterar`}
          style={({ pressed }) => [
            styles.goalButton,
            pressed && styles.goalButtonPressed,
          ]}
        >
          <Target size={13} color={colors.primaryText} strokeWidth={2} />
          <Text variant="labelSmall" tabular style={styles.goalButtonText}>
            {`Meta ${frequencyGoal}×/sem`}
          </Text>
        </Pressable>
      </View>

      {/* FAIXA DE SEQUÊNCIA (STREAK ATUAL E RECORDE) */}
      <View style={styles.streakRow}>
        <View
          style={[
            styles.streakPill,
            weeklyStreak >= 1 ? styles.streakPillActive : styles.streakPillMuted,
          ]}
        >
          <Flame
            size={15}
            color={weeklyStreak >= 1 ? colors.primaryText : colors.onSurfaceVariant}
            strokeWidth={2}
          />
          <Text
            variant="labelSmall"
            tabular
            style={[
              styles.streakValueText,
              weeklyStreak === 0 && styles.streakValueMuted,
            ]}
          >
            {weeklyStreak >= 1
              ? `${weeklyStreak} ${weeklyStreak === 1 ? 'semana' : 'semanas'} seguidas`
              : '0 semanas seguidas'}
          </Text>
        </View>

        {bestStreak > 0 && (
          <View style={styles.recordPill}>
            <Award size={14} color={colors.prText} strokeWidth={2} />
            <Text variant="labelSmall" tabular style={styles.recordText}>
              {`Recorde ${bestStreak} sem`}
            </Text>
          </View>
        )}
      </View>

      {/* NAVEGADOR DO MÊS */}
      <View style={styles.monthNavRow}>
        <Pressable
          onPress={handlePrevMonth}
          hitSlop={8}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel="Mês anterior"
          style={({ pressed }) => [
            styles.navIconBtn,
            pressed && styles.navIconBtnPressed,
          ]}
        >
          <ChevronLeft size={18} color={colors.onSurface} strokeWidth={2} />
        </Pressable>

        <View style={styles.monthTitleCluster}>
          <Text variant="bodyLarge" style={styles.monthTitleText}>
            {`${calendar.monthLabel} ${calendar.year}`}
          </Text>
          {!isViewingCurrentMonth && (
            <Pressable
              onPress={handleJumpToToday}
              hitSlop={6}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel="Voltar para o mês atual"
              style={({ pressed }) => [
                styles.todayJumpPill,
                pressed && styles.goalButtonPressed,
              ]}
            >
              <Text variant="labelSmall" style={styles.todayJumpText}>
                Hoje
              </Text>
            </Pressable>
          )}
        </View>

        <Pressable
          onPress={handleNextMonth}
          disabled={isViewingCurrentMonth}
          hitSlop={8}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel="Próximo mês"
          accessibilityState={{ disabled: isViewingCurrentMonth }}
          style={({ pressed }) => [
            styles.navIconBtn,
            isViewingCurrentMonth && styles.navIconBtnDisabled,
            pressed && !isViewingCurrentMonth && styles.navIconBtnPressed,
          ]}
        >
          <ChevronRight
            size={18}
            color={isViewingCurrentMonth ? colors.textMuted : colors.onSurface}
            strokeWidth={2}
          />
        </Pressable>
      </View>

      {/* CABEÇALHO DOS DIAS DA SEMANA + COLUNA META */}
      <View style={styles.weekdayHeaderRow}>
        {WEEKDAY_SHORT_LABELS.map((label) => (
          <View key={label} style={styles.weekdayHeaderCell}>
            <Text variant="labelSmall" color="muted" style={styles.weekdayHeaderText}>
              {label}
            </Text>
          </View>
        ))}
        <View style={styles.weekGoalHeaderCell}>
          <Text variant="labelSmall" color="muted" style={styles.weekGoalHeaderText}>
            Meta
          </Text>
        </View>
      </View>

      {/* GRADE MENSAL */}
      <Animated.View style={[styles.gridContainer, gridAnimatedStyle]}>
        {calendar.weeks.map((week) => (
          <View key={week.weekIndex} style={styles.weekRow}>
            {week.days.map((day) => (
              <DayCellButton
                key={day.dateKey}
                cell={day}
                isSelected={selectedDateKey === day.dateKey}
                onSelect={handleSelectDay}
              />
            ))}

            {/* Indicador semanal da meta */}
            <View style={styles.weekGoalCell}>
              {week.hitGoal ? (
                <View style={styles.weekGoalHitBadge}>
                  <Check size={12} color={colors.onSuccess} strokeWidth={3} />
                </View>
              ) : (
                <Text variant="labelSmall" tabular color="muted" style={styles.weekGoalFraction}>
                  {`${week.trainedDaysCount}/${frequencyGoal}`}
                </Text>
              )}
            </View>
          </View>
        ))}
      </Animated.View>

      {/* DETALHE DO DIA SELECIONADO */}
      {selectedCell && (
        <Animated.View style={[styles.selectedDayPanel, detailAnimatedStyle]}>
          <View style={styles.selectedDayHeader}>
            <Text variant="labelSmall" style={styles.selectedDayTitle}>
              {formatSelectedDateTitle(selectedCell)}
            </Text>
            <Pressable
              onPress={() => {
                triggerHaptic('light');
                setSelectedDateKey(null);
              }}
              hitSlop={8}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel="Fechar detalhe do dia"
              style={({ pressed }) => [styles.closeDetailBtn, pressed && styles.navIconBtnPressed]}
            >
              <X size={14} color={colors.onSurfaceVariant} strokeWidth={2} />
            </Pressable>
          </View>

          {selectedCell.sessions.length === 0 ? (
            <Text variant="bodySmall" color="secondary">
              Dia de descanso — nenhum treino concluído nesta data.
            </Text>
          ) : (
            <View style={styles.selectedSessionsList}>
              {selectedCell.sessions.map((sess) => (
                <Pressable
                  key={sess.id}
                  onPress={() => {
                    triggerHaptic('light');
                    onPressSession(sess.id);
                  }}
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel={`Abrir treino ${sess.name}`}
                  style={({ pressed }) => [
                    styles.selectedSessionRow,
                    pressed && styles.selectedSessionRowPressed,
                  ]}
                >
                  <View style={styles.selectedSessionInfo}>
                    <View style={styles.selectedSessionTitleRow}>
                      <Text variant="bodyMedium" numberOfLines={1} style={styles.sessionNameText}>
                        {sess.name}
                      </Text>
                      {sess.hasPr && <PRBadge />}
                    </View>
                    <View style={styles.selectedSessionMetaRow}>
                      <Clock size={12} color={colors.onSurfaceVariant} strokeWidth={1.75} />
                      <Text variant="bodySmall" color="secondary" tabular>
                        {`${sess.durationMin} min · ${formatVolume(sess.volumeKg, unit)}`}
                      </Text>
                    </View>
                  </View>
                  <ChevronRight size={16} color={colors.onSurfaceVariant} strokeWidth={2} />
                </Pressable>
              ))}
            </View>
          )}
        </Animated.View>
      )}

      {/* RESUMO DO MÊS */}
      <View style={styles.footerRow}>
        <Text variant="bodySmall" color="secondary" tabular>
          {`${calendar.trainedDaysCount} ${
            calendar.trainedDaysCount === 1 ? 'dia treinado' : 'dias treinados'
          } · ${calendar.totalSessionsCount} ${
            calendar.totalSessionsCount === 1 ? 'treino' : 'treinos'
          } · ${calendar.weeksHitGoalCount} ${
            calendar.weeksHitGoalCount === 1 ? 'semana' : 'semanas'
          } na meta`}
        </Text>
      </View>
    </Card>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      gap: 14,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      flex: 1,
    },
    goalButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radii.pill,
      backgroundColor: withAlpha(colors.primary, 0.12),
      borderWidth: 1,
      borderColor: withAlpha(colors.primary, 0.25),
    },
    goalButtonPressed: {
      transform: [{ scale: 0.96 }],
      opacity: 0.85,
    },
    goalButtonText: {
      color: colors.primaryText,
      fontFamily: fontFamilies.dmSansMedium,
    },
    streakRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 8,
    },
    streakPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radii.pill,
    },
    streakPillActive: {
      backgroundColor: withAlpha(colors.primary, 0.14),
    },
    streakPillMuted: {
      backgroundColor: colors.surfaceContainerHigh,
    },
    streakValueText: {
      color: colors.primaryText,
      fontFamily: fontFamilies.dmSansMedium,
    },
    streakValueMuted: {
      color: colors.onSurfaceVariant,
    },
    recordPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radii.pill,
      backgroundColor: withAlpha(colors.pr, 0.12),
    },
    recordText: {
      color: colors.prText,
      fontFamily: fontFamilies.dmSansMedium,
    },
    monthNavRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: 2,
    },
    navIconBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: colors.surfaceContainerHigh,
      alignItems: 'center',
      justifyContent: 'center',
    },
    navIconBtnPressed: {
      transform: [{ scale: 0.93 }],
      opacity: 0.8,
    },
    navIconBtnDisabled: {
      opacity: 0.35,
    },
    monthTitleCluster: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    monthTitleText: {
      fontFamily: fontFamilies.outfitSemiBold,
      color: colors.onSurface,
    },
    todayJumpPill: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceContainerHighest,
    },
    todayJumpText: {
      color: colors.primaryText,
      fontFamily: fontFamilies.dmSansMedium,
      fontSize: 11,
    },
    weekdayHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingBottom: 2,
    },
    weekdayHeaderCell: {
      flex: 1,
      alignItems: 'center',
    },
    weekdayHeaderText: {
      fontSize: 11,
      fontFamily: fontFamilies.dmSansMedium,
    },
    weekGoalHeaderCell: {
      width: 32,
      alignItems: 'center',
    },
    weekGoalHeaderText: {
      fontSize: 10,
      fontFamily: fontFamilies.dmSansMedium,
    },
    gridContainer: {
      gap: 6,
    },
    weekRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    dayCellSlot: {
      flex: 1,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayCircle: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
    },
    dayCircleTrained: {
      backgroundColor: colors.primary,
    },
    dayCircleToday: {
      borderWidth: 1.5,
      borderColor: colors.primary,
      backgroundColor: withAlpha(colors.primary, 0.08),
    },
    dayCircleTodayTrained: {
      borderWidth: 2,
      borderColor: withAlpha(colors.onSurface, 0.5),
    },
    dayCircleSelected: {
      borderWidth: 2,
      borderColor: colors.onSurface,
    },
    dayCircleFuture: {
      opacity: 0.35,
    },
    dayNum: {
      fontSize: 12,
      fontFamily: fontFamilies.dmSansMedium,
      color: colors.onSurface,
    },
    dayNumTrained: {
      color: colors.onPrimary,
      fontFamily: fontFamilies.outfitBold,
    },
    dayNumToday: {
      color: colors.primaryText,
      fontFamily: fontFamilies.outfitBold,
    },
    dayNumFuture: {
      color: colors.textMuted,
    },
    dayNumOutOfMonth: {
      fontSize: 11,
      color: colors.textMuted,
      opacity: 0.25,
    },
    prDot: {
      position: 'absolute',
      top: 2,
      right: 2,
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.pr,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    multiDot: {
      position: 'absolute',
      bottom: 2,
      width: 4,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.onPrimary,
      opacity: 0.85,
    },
    weekGoalCell: {
      width: 32,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
    },
    weekGoalHitBadge: {
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: colors.success,
      alignItems: 'center',
      justifyContent: 'center',
    },
    weekGoalFraction: {
      fontSize: 11,
    },
    selectedDayPanel: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: radii.input,
      padding: 12,
      gap: 10,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
    },
    selectedDayHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    selectedDayTitle: {
      color: colors.onSurface,
      fontFamily: fontFamilies.dmSansMedium,
    },
    closeDetailBtn: {
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: colors.surfaceContainerHigh,
      alignItems: 'center',
      justifyContent: 'center',
    },
    selectedSessionsList: {
      gap: 8,
    },
    selectedSessionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surfaceContainer,
      borderRadius: radii.input,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      gap: 8,
    },
    selectedSessionRowPressed: {
      transform: [{ scale: 0.98 }],
      opacity: 0.88,
    },
    selectedSessionInfo: {
      flex: 1,
      gap: 3,
    },
    selectedSessionTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    sessionNameText: {
      flexShrink: 1,
      fontSize: 14,
      fontFamily: fontFamilies.dmSansMedium,
    },
    selectedSessionMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    footerRow: {
      paddingTop: 4,
      borderTopWidth: 1,
      borderTopColor: colors.outlineVariant,
      alignItems: 'center',
    },
  });
