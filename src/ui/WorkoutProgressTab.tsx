import React, { useState, useMemo } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  ScrollView,
  RefreshControlProps,
} from 'react-native';
import { Calendar, ChevronDown, Check, Folder, Dumbbell, Activity, X } from 'lucide-react-native';
import { radii, spacing, fontFamilies, withAlpha, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { Text } from './Text';
import { Card } from './Card';
import { BottomSheet } from './BottomSheet';
import { ProgressEvolutionChartCard } from './ProgressEvolutionChartCard';
import { triggerHaptic } from './haptics';
import { KG_TO_LB } from '../domain/weight';
import {
  PeriodFilter,
  QuickPeriod,
  isCustomDateRange,
  ProgressGroupFilterOption,
  ProgressWorkoutFilterOption,
  ProgressExerciseFilterOption,
  ProgressEvolutionPoint,
  WeightUnit,
} from '../db/progress';

export interface WorkoutProgressTabProps {
  unit: WeightUnit;
  period: PeriodFilter;
  periodLabel: string;
  customRangeLabel: string;
  onQuickPeriodChange: (quick: QuickPeriod) => void;
  onOpenDateRangeSheet: () => void;
  groups: ProgressGroupFilterOption[];
  workouts: ProgressWorkoutFilterOption[];
  exercises: ProgressExerciseFilterOption[];
  selectedGroupId: string | null;
  selectedWorkoutId: string | null;
  selectedExerciseId: string | null;
  onSelectGroup: (groupId: string | null) => void;
  onSelectWorkout: (workoutId: string | null) => void;
  onSelectExercise: (exerciseId: string | null) => void;
  onResetFilters: () => void;
  onStartWorkout?: (workoutId: string, workoutName: string) => void;
  points: ProgressEvolutionPoint[];
  bottomContentPadding: number;
  refreshControl: React.ReactElement<RefreshControlProps>;
}

const ptBrIntFormatter = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 0,
});

function formatInt(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value);
  return ptBrIntFormatter.format(Object.is(rounded, -0) ? 0 : rounded);
}

function formatTotalDuration(min: number): string {
  if (!Number.isFinite(min) || min <= 0) return '0 min';
  const r = Math.round(min);
  if (r < 60) return `${r} min`;
  const h = Math.floor(r / 60);
  const m = r % 60;
  return m === 0 ? `${formatInt(h)}h` : `${formatInt(h)}h ${m}min`;
}

export const WorkoutProgressTab: React.FC<WorkoutProgressTabProps> = ({
  unit,
  period,
  periodLabel,
  customRangeLabel,
  onQuickPeriodChange,
  onOpenDateRangeSheet,
  groups,
  workouts,
  exercises,
  selectedGroupId,
  selectedWorkoutId,
  selectedExerciseId,
  onSelectGroup,
  onSelectWorkout,
  onSelectExercise,
  onResetFilters,
  onStartWorkout,
  points,
  bottomContentPadding,
  refreshControl,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const [groupSheetOpen, setGroupSheetOpen] = useState(false);
  const [workoutSheetOpen, setWorkoutSheetOpen] = useState(false);
  const [exerciseSheetOpen, setExerciseSheetOpen] = useState(false);

  const isCustomRange = isCustomDateRange(period);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? null,
    [groups, selectedGroupId]
  );

  const availableWorkouts = useMemo(() => {
    if (!selectedGroupId) return [];
    return workouts.filter((w) => w.groupId === selectedGroupId);
  }, [workouts, selectedGroupId]);

  const selectedWorkout = useMemo(
    () => availableWorkouts.find((w) => w.id === selectedWorkoutId) ?? null,
    [availableWorkouts, selectedWorkoutId]
  );

  const availableExercises = useMemo(() => {
    if (selectedWorkoutId) {
      return exercises.filter((ex) => ex.workoutIds.includes(selectedWorkoutId));
    }
    if (selectedGroupId) {
      return exercises.filter((ex) => ex.groupIds.includes(selectedGroupId));
    }
    return exercises;
  }, [exercises, selectedGroupId, selectedWorkoutId]);

  const selectedExercise = useMemo(
    () => availableExercises.find((ex) => ex.id === selectedExerciseId) ?? null,
    [availableExercises, selectedExerciseId]
  );

  const summaryStats = useMemo(() => {
    let totalVolKg = 0;
    let totalSets = 0;
    let totalMin = 0;
    for (const p of points) {
      totalVolKg += p.volumeKg;
      totalSets += p.validSetsCount;
      totalMin += p.durationMin;
    }
    const convertedVol = unit === 'lb' ? totalVolKg * KG_TO_LB : totalVolKg;
    return {
      sessionsCount: points.length,
      volumeDisplay: `${formatInt(convertedVol)} ${unit}`,
      setsCount: totalSets,
      durationDisplay: formatTotalDuration(totalMin),
    };
  }, [points, unit]);

  return (
    <View style={styles.flexContainer}>
      <ScrollView
        style={styles.flexContainer}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: bottomContentPadding },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={refreshControl}
      >
        <View style={styles.tabContent}>
          {/* 1. Barra de período unificada (estilo SegmentedControl) + Datas */}
          <View style={styles.periodBarRow}>
            <View style={styles.periodTrack}>
              {(['7d', '30d', '90d', 'tudo'] as const).map((p) => {
                const isSelected = !isCustomRange && period === p;
                const label = p === '7d' ? '7d' : p === '30d' ? '30d' : p === '90d' ? '90d' : 'Tudo';
                return (
                  <Pressable
                    key={p}
                    onPress={() => onQuickPeriodChange(p)}
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    style={({ pressed }) => [
                      styles.periodSegment,
                      isSelected && styles.periodSegmentActive,
                      pressed && styles.pressed,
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

            <Pressable
              onPress={() => {
                triggerHaptic('light');
                onOpenDateRangeSheet();
              }}
              accessible={true}
              accessibilityRole="button"
              accessibilityState={{ selected: isCustomRange }}
              style={({ pressed }) => [
                styles.datePill,
                isCustomRange && styles.datePillActive,
                pressed && styles.pressed,
              ]}
            >
              <Calendar
                size={13}
                color={isCustomRange ? colors.primaryText : colors.onSurfaceVariant}
                strokeWidth={1.85}
              />
              <Text
                variant="labelSmall"
                numberOfLines={1}
                style={[
                  styles.periodSegmentText,
                  isCustomRange ? styles.periodTextActive : styles.periodTextInactive,
                ]}
              >
                {isCustomRange ? customRangeLabel : 'Datas'}
              </Text>
            </Pressable>
          </View>

          {/* 2. Pílulas compactas e modernas (sem prefixo redundante quando ativo) */}
          <View style={styles.filterPillsRow}>
            <Pressable
              onPress={() => {
                triggerHaptic('light');
                setGroupSheetOpen(true);
              }}
              style={({ pressed }) => [
                styles.filterPill,
                selectedGroupId !== null && styles.filterPillActive,
                pressed && styles.pressed,
              ]}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={`Filtrar por grupo: ${selectedGroup ? selectedGroup.name : 'Todos'}`}
            >
              <Folder
                size={13}
                color={selectedGroupId !== null ? colors.primaryText : colors.onSurfaceVariant}
                strokeWidth={1.85}
              />
              <Text
                variant="labelSmall"
                numberOfLines={1}
                style={[
                  styles.filterPillText,
                  selectedGroupId !== null && styles.filterPillTextActive,
                ]}
              >
                {selectedGroup ? selectedGroup.name : 'Grupo'}
              </Text>
              <ChevronDown
                size={13}
                color={selectedGroupId !== null ? colors.primaryText : colors.onSurfaceVariant}
                strokeWidth={2}
              />
            </Pressable>

            {selectedGroupId !== null && (
              <Pressable
                onPress={() => {
                  triggerHaptic('light');
                  setWorkoutSheetOpen(true);
                }}
                style={({ pressed }) => [
                  styles.filterPill,
                  selectedWorkoutId !== null && styles.filterPillActive,
                  pressed && styles.pressed,
                ]}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={`Filtrar por treino: ${selectedWorkout ? selectedWorkout.name : 'Todos'}`}
              >
                <Dumbbell
                  size={13}
                  color={selectedWorkoutId !== null ? colors.primaryText : colors.onSurfaceVariant}
                  strokeWidth={1.85}
                />
                <Text
                  variant="labelSmall"
                  numberOfLines={1}
                  style={[
                    styles.filterPillText,
                    selectedWorkoutId !== null && styles.filterPillTextActive,
                  ]}
                >
                  {selectedWorkout ? selectedWorkout.name : 'Treino'}
                </Text>
                <ChevronDown
                  size={13}
                  color={selectedWorkoutId !== null ? colors.primaryText : colors.onSurfaceVariant}
                  strokeWidth={2}
                />
              </Pressable>
            )}

            <Pressable
              onPress={() => {
                triggerHaptic('light');
                setExerciseSheetOpen(true);
              }}
              style={({ pressed }) => [
                styles.filterPill,
                selectedExerciseId !== null && styles.filterPillActive,
                pressed && styles.pressed,
              ]}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={`Filtrar por exercício: ${selectedExercise ? selectedExercise.name : 'Todos'}`}
            >
              <Activity
                size={13}
                color={selectedExerciseId !== null ? colors.primaryText : colors.onSurfaceVariant}
                strokeWidth={1.85}
              />
              <Text
                variant="labelSmall"
                numberOfLines={1}
                style={[
                  styles.filterPillText,
                  selectedExerciseId !== null && styles.filterPillTextActive,
                ]}
              >
                {selectedExercise ? selectedExercise.name : 'Exercício'}
              </Text>
              <ChevronDown
                size={13}
                color={selectedExerciseId !== null ? colors.primaryText : colors.onSurfaceVariant}
                strokeWidth={2}
              />
            </Pressable>

            {(selectedGroupId !== null || selectedWorkoutId !== null || selectedExerciseId !== null) && (
              <Pressable
                onPress={() => {
                  triggerHaptic('light');
                  onResetFilters();
                }}
                hitSlop={6}
                style={({ pressed }) => [
                  styles.clearFiltersBtn,
                  pressed && styles.pressed,
                ]}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel="Limpar filtros"
              >
                <X size={13} color={colors.onSurfaceVariant} strokeWidth={2.2} />
              </Pressable>
            )}
          </View>

          {/* 3. Card do Gráfico de Evolução */}
          <ProgressEvolutionChartCard
            unit={unit}
            periodLabel={periodLabel}
            selectedGroupName={selectedGroup?.name ?? null}
            selectedWorkoutId={selectedWorkoutId}
            selectedWorkoutName={selectedWorkout?.name ?? null}
            selectedExerciseId={selectedExerciseId}
            selectedExerciseName={selectedExercise?.name ?? null}
            isFiltered={
              selectedGroupId !== null ||
              selectedWorkoutId !== null ||
              selectedExerciseId !== null
            }
            onResetFilters={onResetFilters}
            onStartWorkout={onStartWorkout}
            points={points}
          />

          {/* 4. Resumo numérico compacto do recorte filtrado */}
          {points.length > 0 && (
            <Card variant="surface" style={styles.summaryCard}>
              <View style={styles.summaryGrid}>
                <View style={styles.summaryItem}>
                  <Text variant="labelSmall" color="secondary">
                    Sessões
                  </Text>
                  <Text variant="headline" tabular>
                    {formatInt(summaryStats.sessionsCount)}
                  </Text>
                </View>

                <View style={styles.summaryItem}>
                  <Text variant="labelSmall" color="secondary">
                    Volume total
                  </Text>
                  <Text variant="headline" tabular numberOfLines={1}>
                    {summaryStats.volumeDisplay}
                  </Text>
                </View>

                <View style={styles.summaryItem}>
                  <Text variant="labelSmall" color="secondary">
                    Séries
                  </Text>
                  <Text variant="headline" tabular>
                    {formatInt(summaryStats.setsCount)}
                  </Text>
                </View>

                <View style={styles.summaryItem}>
                  <Text variant="labelSmall" color="secondary">
                    Duração
                  </Text>
                  <Text variant="headline" tabular numberOfLines={1}>
                    {summaryStats.durationDisplay}
                  </Text>
                </View>
              </View>
            </Card>
          )}
        </View>
      </ScrollView>

      {/* BottomSheet de seleção de Grupo */}
      <BottomSheet
        visible={groupSheetOpen}
        onClose={() => setGroupSheetOpen(false)}
        title="Filtrar por grupo"
      >
        <ScrollView style={styles.sheetList} showsVerticalScrollIndicator={false}>
          <Pressable
            onPress={() => {
              triggerHaptic('selection');
              onSelectGroup(null);
              setGroupSheetOpen(false);
            }}
            style={({ pressed }) => [
              styles.sheetOption,
              selectedGroupId === null && styles.sheetOptionSelected,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.sheetOptionTextCol}>
              <Text variant="bodyMedium" style={styles.sheetOptionTitle}>
                Todos os grupos
              </Text>
              <Text variant="bodySmall" color="secondary">
                Exibir sessões de qualquer grupo
              </Text>
            </View>
            {selectedGroupId === null && (
              <Check size={18} color={colors.primary} strokeWidth={2.2} />
            )}
          </Pressable>

          {groups.map((g) => {
            const isSelected = selectedGroupId === g.id;
            return (
              <Pressable
                key={g.id}
                onPress={() => {
                  triggerHaptic('selection');
                  onSelectGroup(g.id);
                  setGroupSheetOpen(false);
                }}
                style={({ pressed }) => [
                  styles.sheetOption,
                  isSelected && styles.sheetOptionSelected,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.sheetOptionTextCol}>
                  <Text variant="bodyMedium" style={styles.sheetOptionTitle}>
                    {g.name}
                  </Text>
                  {g.isActive && (
                    <Text variant="labelSmall" style={{ color: colors.primaryText }}>
                      Grupo ativo
                    </Text>
                  )}
                </View>
                {isSelected && (
                  <Check size={18} color={colors.primary} strokeWidth={2.2} />
                )}
              </Pressable>
            );
          })}
        </ScrollView>
      </BottomSheet>

      {/* BottomSheet de seleção de Treino */}
      <BottomSheet
        visible={workoutSheetOpen}
        onClose={() => setWorkoutSheetOpen(false)}
        title={selectedGroup ? `Treinos · ${selectedGroup.name}` : 'Filtrar por treino'}
      >
        <ScrollView style={styles.sheetList} showsVerticalScrollIndicator={false}>
          <Pressable
            onPress={() => {
              triggerHaptic('selection');
              onSelectWorkout(null);
              setWorkoutSheetOpen(false);
            }}
            style={({ pressed }) => [
              styles.sheetOption,
              selectedWorkoutId === null && styles.sheetOptionSelected,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.sheetOptionTextCol}>
              <Text variant="bodyMedium" style={styles.sheetOptionTitle}>
                Todos do grupo
              </Text>
              <Text variant="bodySmall" color="secondary">
                Comparar sessões de todo o grupo
              </Text>
            </View>
            {selectedWorkoutId === null && (
              <Check size={18} color={colors.primary} strokeWidth={2.2} />
            )}
          </Pressable>

          {availableWorkouts.map((w) => {
            const isSelected = selectedWorkoutId === w.id;
            return (
              <Pressable
                key={w.id}
                onPress={() => {
                  triggerHaptic('selection');
                  onSelectWorkout(w.id);
                  setWorkoutSheetOpen(false);
                }}
                style={({ pressed }) => [
                  styles.sheetOption,
                  isSelected && styles.sheetOptionSelected,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.sheetOptionTextCol}>
                  <Text variant="bodyMedium" style={styles.sheetOptionTitle}>
                    {w.name}
                  </Text>
                </View>
                {isSelected && (
                  <Check size={18} color={colors.primary} strokeWidth={2.2} />
                )}
              </Pressable>
            );
          })}
        </ScrollView>
      </BottomSheet>

      {/* BottomSheet de seleção de Exercício */}
      <BottomSheet
        visible={exerciseSheetOpen}
        onClose={() => setExerciseSheetOpen(false)}
        title={
          selectedWorkout
            ? `Exercícios · ${selectedWorkout.name}`
            : selectedGroup
            ? `Exercícios · ${selectedGroup.name}`
            : 'Filtrar por exercício'
        }
      >
        <ScrollView style={styles.sheetList} showsVerticalScrollIndicator={false}>
          <Pressable
            onPress={() => {
              triggerHaptic('selection');
              onSelectExercise(null);
              setExerciseSheetOpen(false);
            }}
            style={({ pressed }) => [
              styles.sheetOption,
              selectedExerciseId === null && styles.sheetOptionSelected,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.sheetOptionTextCol}>
              <Text variant="bodyMedium" style={styles.sheetOptionTitle}>
                Todos os exercícios
              </Text>
              <Text variant="bodySmall" color="secondary">
                Somar volume e séries de todo o treino
              </Text>
            </View>
            {selectedExerciseId === null && (
              <Check size={18} color={colors.primary} strokeWidth={2.2} />
            )}
          </Pressable>

          {availableExercises.map((ex) => {
            const isSelected = selectedExerciseId === ex.id;
            return (
              <Pressable
                key={ex.id}
                onPress={() => {
                  triggerHaptic('selection');
                  onSelectExercise(ex.id);
                  setExerciseSheetOpen(false);
                }}
                style={({ pressed }) => [
                  styles.sheetOption,
                  isSelected && styles.sheetOptionSelected,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.sheetOptionTextCol}>
                  <Text variant="bodyMedium" style={styles.sheetOptionTitle}>
                    {ex.name}
                  </Text>
                  <Text variant="bodySmall" color="secondary">
                    {ex.muscleGroup}
                  </Text>
                </View>
                {isSelected && (
                  <Check size={18} color={colors.primary} strokeWidth={2.2} />
                )}
              </Pressable>
            );
          })}
        </ScrollView>
      </BottomSheet>
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    flexContainer: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: spacing.md,
      paddingTop: spacing.xs,
    },
    tabContent: {
      gap: spacing.md,
    },
    pressed: {
      transform: [{ scale: 0.97 }],
    },
    periodBarRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    periodTrack: {
      flex: 1,
      flexDirection: 'row',
      backgroundColor: colors.surfaceContainer,
      borderRadius: radii.pill,
      padding: 3,
      borderWidth: 1,
      borderColor: withAlpha(colors.outlineVariant, 0.55),
    },
    periodSegment: {
      flex: 1,
      paddingVertical: 7,
      paddingHorizontal: 4,
      borderRadius: radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    periodSegmentActive: {
      backgroundColor: withAlpha(colors.primary, 0.16),
    },
    periodSegmentText: {
      fontFamily: fontFamilies.dmSansMedium,
      fontSize: 12,
    },
    periodTextActive: {
      color: colors.primaryText,
      fontFamily: fontFamilies.outfitSemiBold,
    },
    periodTextInactive: {
      color: colors.onSurfaceVariant,
    },
    datePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceContainer,
      borderWidth: 1,
      borderColor: withAlpha(colors.outlineVariant, 0.55),
    },
    datePillActive: {
      backgroundColor: withAlpha(colors.primary, 0.16),
      borderColor: withAlpha(colors.primary, 0.45),
    },
    filterPillsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.xs,
      alignItems: 'center',
    },
    filterPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceContainer,
      borderWidth: 1,
      borderColor: withAlpha(colors.outlineVariant, 0.55),
      maxWidth: '100%',
    },
    filterPillActive: {
      backgroundColor: withAlpha(colors.primary, 0.14),
      borderColor: withAlpha(colors.primary, 0.45),
    },
    filterPillText: {
      fontFamily: fontFamilies.dmSansMedium,
      fontSize: 12.5,
      color: colors.onSurfaceVariant,
      flexShrink: 1,
    },
    filterPillTextActive: {
      color: colors.primaryText,
      fontFamily: fontFamilies.outfitSemiBold,
    },
    clearFiltersBtn: {
      width: 30,
      height: 30,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceContainer,
      borderWidth: 1,
      borderColor: withAlpha(colors.outlineVariant, 0.55),
      alignItems: 'center',
      justifyContent: 'center',
    },
    summaryCard: {
      padding: spacing.md,
    },
    summaryGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      rowGap: spacing.md,
    },
    summaryItem: {
      width: '50%',
      gap: 2,
      paddingRight: spacing.sm,
    },
    sheetList: {
      maxHeight: 340,
    },
    sheetOption: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.sm,
      borderRadius: radii.input,
      gap: spacing.sm,
    },
    sheetOptionSelected: {
      backgroundColor: withAlpha(colors.primary, 0.1),
    },
    sheetOptionTextCol: {
      flex: 1,
      gap: 2,
    },
    sheetOptionTitle: {
      fontFamily: fontFamilies.dmSansMedium,
    },
  });
