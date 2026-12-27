import React, { useState, useMemo, useEffect, useCallback, startTransition } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
  Keyboard,
  BackHandler,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Search, X, ChevronRight, ChevronDown, ChevronUp, Layers } from 'lucide-react-native';
import { radii, spacing, fontFamilies, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { Text } from './Text';
import { BottomSheet } from './BottomSheet';
import { MuscleIcon } from './MuscleIcon';
import { Button } from './Button';
import { triggerHaptic } from './haptics';
import type { StrengthProgressionItem, WeightUnit } from '../db/progress';
import type { OneRMFormula } from '../domain/progressMath';
import { formatarPeso, KG_TO_LB } from '../domain/weight';
import {
  MUSCLE_REGIONS,
  MuscleRegion,
  normalizeMuscleName,
} from '../domain/exerciseCatalog';
import { normalizeSearchText } from '../domain/search';

const ptBrIntFormatter = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 0,
});

const ptBrDecimal1Formatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

function sanitizeText(value: string | null | undefined, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/\s+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

export interface StrengthProgressionRowProps {
  item: StrengthProgressionItem;
  unit: WeightUnit;
  oneRmFormula?: OneRMFormula;
  onPress: (exerciseId: string) => void;
  showDivider?: boolean;
}

/**
 * Linha reutilizável de evolução de força (1RM estimado + melhor série + delta).
 * Compartilhada entre a aba Resumo de ProgressScreen e AllExercisesSheet.
 */
export const StrengthProgressionRow: React.FC<StrengthProgressionRowProps> = ({
  item,
  unit,
  oneRmFormula = 'epley',
  onPress,
  showDivider = false,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createRowStyles);

  const exerciseName = sanitizeText(item.name, 'Exercício sem nome');
  const useBrzycki = oneRmFormula === 'brzycki' && item.currentBrzycki1rmKg !== undefined;
  const activeE1rmKg = useBrzycki ? item.currentBrzycki1rmKg! : item.currentE1rmKg;
  const activeDeltaKg = useBrzycki ? (item.brzyckiDeltaKg ?? item.deltaKg) : item.deltaKg;
  const e1rmFormatted = formatarPeso(activeE1rmKg, unit);

  const rawDelta = unit === 'lb' ? activeDeltaKg * KG_TO_LB : activeDeltaKg;
  const safeDelta = Number.isFinite(rawDelta) ? rawDelta : 0;
  const roundedDelta = Math.round(safeDelta * 10) / 10;
  const normalizedDelta = Object.is(roundedDelta, -0) ? 0 : roundedDelta;
  const deltaFormatted = ptBrDecimal1Formatter.format(Math.abs(normalizedDelta));

  const deltaText =
    normalizedDelta > 0
      ? `+${deltaFormatted} ${unit}`
      : normalizedDelta < 0
      ? `-${deltaFormatted} ${unit}`
      : `0 ${unit}`;

  const reps = Number.isFinite(item.bestReps) ? Math.round(item.bestReps) : 0;
  const bestSetText = `${formatarPeso(item.bestWeightKg, unit)} × ${ptBrIntFormatter.format(reps)}`;

  return (
    <>
      <Pressable
        onPress={() => {
          triggerHaptic('light');
          onPress(item.exerciseId);
        }}
        accessible={true}
        accessibilityRole="button"
        accessibilityLabel={`Evolução em ${exerciseName}: ${e1rmFormatted}, variação ${deltaText}`}
        style={({ pressed }) => [
          styles.row,
          pressed && styles.rowPressed,
        ]}
      >
        <View style={styles.iconContainer}>
          <MuscleIcon muscle={item.muscleGroup} size={22} />
        </View>

        <View style={styles.infoCol}>
          <Text variant="bodyLarge" numberOfLines={2} style={styles.name}>
            {exerciseName}
          </Text>
          <Text variant="bodySmall" color="secondary" numberOfLines={1} style={styles.bestSet}>
            Melhor série: {bestSetText}
          </Text>
        </View>

        <View style={styles.rightCol}>
          <Text variant="headline" tabular style={styles.e1rmText}>
            {e1rmFormatted}
          </Text>
          <View style={styles.deltaRow}>
            <Text
              variant="labelSmall"
              tabular
              style={[
                styles.deltaText,
                normalizedDelta > 0
                  ? styles.deltaPositive
                  : normalizedDelta < 0
                  ? styles.deltaNegative
                  : styles.deltaZero,
              ]}
            >
              {deltaText}
            </Text>
            <ChevronRight
              size={16}
              color={colors.onSurfaceVariant}
              strokeWidth={1.75}
              style={styles.chevron}
            />
          </View>
        </View>
      </Pressable>

      {showDivider && <View style={styles.divider} />}
    </>
  );
};

export interface AllExercisesSheetProps {
  visible: boolean;
  onClose: () => void;
  exercises: StrengthProgressionItem[];
  unit: WeightUnit;
  oneRmFormula?: OneRMFormula;
  initialMuscleFilter: string | null;
  onSelectExercise: (exerciseId: string) => void;
}

/**
 * Bottom Sheet dedicada para buscar e filtrar todos os exercícios na Evolução de força.
 * Isola o estado da busca para evitar re-renders em ProgressScreen e alterna para
 * grade granular de músculos inline (evitando empilhamento de modais nativos).
 */
export const AllExercisesSheet: React.FC<AllExercisesSheetProps> = ({
  visible,
  onClose,
  exercises,
  unit,
  oneRmFormula = 'epley',
  initialMuscleFilter,
  onSelectExercise,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createSheetStyles);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMuscle, setSelectedMuscle] = useState<string | null>(initialMuscleFilter);
  const [isMuscleGridOpen, setIsMuscleGridOpen] = useState(false);
  const [contentReady, setContentReady] = useState(false);

  useEffect(() => {
    if (visible) {
      setSelectedMuscle(initialMuscleFilter);
      setIsMuscleGridOpen(false);
      startTransition(() => {
        setContentReady(true);
      });
    } else {
      setSearchQuery('');
      setIsMuscleGridOpen(false);
      setContentReady(false);
    }
  }, [visible, initialMuscleFilter]);

  // Botão Voltar do Android fecha primeiro a grade inline de músculos, mantendo a Sheet aberta
  useEffect(() => {
    if (!visible || !isMuscleGridOpen) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setIsMuscleGridOpen(false);
      return true;
    });
    return () => subscription.remove();
  }, [visible, isMuscleGridOpen]);

  const handleClose = useCallback(() => {
    setSearchQuery('');
    setIsMuscleGridOpen(false);
    onClose();
  }, [onClose]);

  const handleToggleMuscleGrid = useCallback(() => {
    Keyboard.dismiss();
    triggerHaptic('selection');
    setIsMuscleGridOpen((prev) => !prev);
  }, []);

  // Contagem de exercícios por músculo normalizado para montar a grade granular por região
  const muscleCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ex of exercises) {
      const normalized = normalizeMuscleName(ex.muscleGroup);
      if (normalized) {
        counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
      }
    }
    return counts;
  }, [exercises]);

  const availableRegions = useMemo(() => {
    const regions: { region: MuscleRegion; muscles: string[] }[] = [];
    const mapped = new Set<string>();

    (Object.entries(MUSCLE_REGIONS) as [MuscleRegion, readonly string[]][]).forEach(
      ([region, muscles]) => {
        const present = muscles.filter((m) => muscleCounts.has(m));
        if (present.length > 0) {
          present.forEach((m) => mapped.add(m));
          regions.push({ region, muscles: present });
        }
      }
    );

    // Garante que qualquer grupo fora do catálogo padrão também apareça
    const extras: string[] = [];
    muscleCounts.forEach((_, m) => {
      if (!mapped.has(m)) extras.push(m);
    });
    if (extras.length > 0) {
      regions.push({ region: 'Core e gerais', muscles: extras });
    }

    return regions;
  }, [muscleCounts]);

  const filteredExercises = useMemo(() => {
    const normalizedQuery = normalizeSearchText(searchQuery);
    const normalizedSelectedMuscle = selectedMuscle ? normalizeMuscleName(selectedMuscle) : null;

    return exercises.filter((item) => {
      if (
        normalizedSelectedMuscle &&
        normalizeMuscleName(item.muscleGroup) !== normalizedSelectedMuscle
      ) {
        return false;
      }
      if (normalizedQuery.length > 0) {
        return normalizeSearchText(item.name).includes(normalizedQuery);
      }
      return true;
    });
  }, [exercises, searchQuery, selectedMuscle]);

  const handleSelectRow = useCallback(
    (exerciseId: string) => {
      handleClose();
      onSelectExercise(exerciseId);
    },
    [handleClose, onSelectExercise]
  );

  const handleClearFilters = useCallback(() => {
    triggerHaptic('light');
    setSearchQuery('');
    setSelectedMuscle(null);
  }, []);

  const renderItem = useCallback(
    ({ item, index }: { item: StrengthProgressionItem; index: number }) => (
      <StrengthProgressionRow
        item={item}
        unit={unit}
        oneRmFormula={oneRmFormula}
        onPress={handleSelectRow}
        showDivider={index < filteredExercises.length - 1}
      />
    ),
    [unit, oneRmFormula, handleSelectRow, filteredExercises.length]
  );

  const hasActiveFilter = searchQuery.trim().length > 0 || selectedMuscle !== null;
  const activeMuscleLabel = selectedMuscle ? normalizeMuscleName(selectedMuscle) : null;
  const resultCount = filteredExercises.length;
  const resultCountLabel = `${ptBrIntFormatter.format(resultCount)} ${
    resultCount === 1 ? 'exercício' : 'exercícios'
  }`;

  return (
    <BottomSheet
      visible={visible}
      onClose={handleClose}
      title="Evolução de força"
      heightPercent={85}
    >
      {!contentReady ? (
        <View style={styles.container} />
      ) : (
      <View style={styles.container}>
        {/* Campo de busca com 100% de largura */}
        <View style={styles.searchBar}>
          <Search size={18} color={colors.onSurfaceVariant} strokeWidth={1.75} />
          <TextInput
            value={searchQuery}
            onChangeText={(text) => {
              if (isMuscleGridOpen) setIsMuscleGridOpen(false);
              setSearchQuery(text);
            }}
            placeholder="Buscar exercício..."
            placeholderTextColor={colors.textMuted}
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
            maxFontSizeMultiplier={1.3}
            style={styles.searchInput}
            accessible={true}
            accessibilityLabel="Buscar exercício por nome"
          />
          {searchQuery.length > 0 && (
            <Pressable
              onPress={() => {
                triggerHaptic('light');
                setSearchQuery('');
              }}
              hitSlop={8}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel="Limpar busca"
              style={styles.clearSearchButton}
            >
              <X size={16} color={colors.onSurfaceVariant} strokeWidth={2} />
            </Pressable>
          )}
        </View>

        {/* Linha de filtro abaixo da busca: pílula de músculo à esquerda + contador à direita */}
        <View style={styles.filterMetaRow}>
          <View
            style={[
              styles.filterPill,
              activeMuscleLabel !== null || isMuscleGridOpen
                ? styles.filterPillActive
                : styles.filterPillInactive,
            ]}
          >
            <Pressable
              onPress={handleToggleMuscleGrid}
              accessible={true}
              accessibilityRole="button"
              accessibilityState={{ expanded: isMuscleGridOpen }}
              accessibilityLabel={
                activeMuscleLabel
                  ? `Filtro de músculo: ${activeMuscleLabel}. Toque para alterar.`
                  : 'Filtrar por músculo: Todos os músculos'
              }
              style={({ pressed }) => [
                styles.filterPillTrigger,
                pressed && styles.filterPillPressed,
              ]}
            >
              <Text
                variant="bodySmall"
                numberOfLines={1}
                style={[
                  styles.filterPillText,
                  activeMuscleLabel !== null || isMuscleGridOpen
                    ? styles.filterPillTextActive
                    : styles.filterPillTextInactive,
                ]}
              >
                {activeMuscleLabel ?? 'Todos os músculos'}
              </Text>
              {activeMuscleLabel === null &&
                (isMuscleGridOpen ? (
                  <ChevronUp size={15} color={colors.primaryText} strokeWidth={2} />
                ) : (
                  <ChevronDown size={15} color={colors.onSurfaceVariant} strokeWidth={1.75} />
                ))}
            </Pressable>

            {activeMuscleLabel !== null && (
              <Pressable
                onPress={() => {
                  triggerHaptic('light');
                  setSelectedMuscle(null);
                }}
                hitSlop={8}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={`Remover filtro de ${activeMuscleLabel}`}
                style={styles.filterPillClearBtn}
              >
                <X size={14} color={colors.primaryText} strokeWidth={2} />
              </Pressable>
            )}
          </View>

          <Text variant="labelSmall" color="secondary" tabular numberOfLines={1}>
            {resultCountLabel}
          </Text>
        </View>

        {/* Conteúdo principal: Grade granular de músculos inline OU Lista de exercícios */}
        {isMuscleGridOpen ? (
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.gridScrollContent}
          >
            {/* Opção "Todos os músculos" */}
            <Pressable
              onPress={() => {
                triggerHaptic('selection');
                setSelectedMuscle(null);
                setIsMuscleGridOpen(false);
              }}
              accessible={true}
              accessibilityRole="button"
              accessibilityState={{ selected: activeMuscleLabel === null }}
              accessibilityLabel="Todos os músculos"
              style={({ pressed }) => [
                styles.gridAllBtn,
                activeMuscleLabel === null && styles.gridCardSelected,
                pressed && styles.gridCardPressed,
              ]}
            >
              <Layers
                size={18}
                color={activeMuscleLabel === null ? colors.primaryText : colors.onSurfaceVariant}
                strokeWidth={1.75}
              />
              <Text
                variant="bodyMedium"
                style={[
                  styles.gridAllText,
                  activeMuscleLabel === null && styles.gridCardTextSelected,
                ]}
              >
                Todos os músculos
              </Text>
            </Pressable>

            {availableRegions.map(({ region, muscles }) => (
              <View key={region} style={styles.regionSection}>
                <Text variant="labelSmall" color="secondary" style={styles.regionTitle}>
                  {region}
                </Text>

                <View style={styles.gridWrap}>
                  {muscles.map((muscle) => {
                    const isSelected = activeMuscleLabel === muscle;
                    const count = muscleCounts.get(muscle) ?? 0;

                    return (
                      <Pressable
                        key={muscle}
                        onPress={() => {
                          triggerHaptic('selection');
                          setSelectedMuscle(isSelected ? null : muscle);
                          setIsMuscleGridOpen(false);
                        }}
                        accessible={true}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        accessibilityLabel={`${muscle}, ${count} ${
                          count === 1 ? 'exercício' : 'exercícios'
                        }`}
                        style={({ pressed }) => [
                          styles.gridCard,
                          isSelected && styles.gridCardSelected,
                          pressed && styles.gridCardPressed,
                        ]}
                      >
                        <View
                          style={[
                            styles.gridIconBox,
                            isSelected && styles.gridIconBoxSelected,
                          ]}
                        >
                          <MuscleIcon muscle={muscle} size={20} />
                        </View>
                        <View style={styles.gridCardInfo}>
                          <Text
                            variant="bodySmall"
                            numberOfLines={2}
                            style={[
                              styles.gridCardTitle,
                              isSelected && styles.gridCardTextSelected,
                            ]}
                          >
                            {muscle}
                          </Text>
                          <Text variant="labelSmall" color="muted" tabular>
                            {ptBrIntFormatter.format(count)}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </ScrollView>
        ) : filteredExercises.length === 0 ? (
          <View style={styles.emptyState}>
            <Text variant="headline" style={styles.emptyTitle}>
              Nenhum exercício encontrado
            </Text>
            <Text variant="bodySmall" color="secondary" style={styles.emptySubtitle}>
              {searchQuery.trim().length > 0 && activeMuscleLabel
                ? `Sem resultados para "${searchQuery.trim()}" em ${activeMuscleLabel}.`
                : searchQuery.trim().length > 0
                ? `Sem resultados para "${searchQuery.trim()}".`
                : `Nenhum exercício registrado em ${activeMuscleLabel} neste período.`}
            </Text>
            {hasActiveFilter && (
              <Button
                title="Limpar filtros"
                variant="secondary"
                onPress={handleClearFilters}
                style={styles.clearFiltersButton}
              />
            )}
          </View>
        ) : (
          <View style={styles.listWrapper}>
            <FlashList
              data={filteredExercises}
              keyExtractor={(item) => item.exerciseId}
              getItemType={() => 'exercise_row'}
              renderItem={renderItem}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.listContent}
            />
          </View>
        )}
      </View>
      )}
    </BottomSheet>
  );
};

const createRowStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 64,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.xs,
      gap: spacing.sm,
    },
    rowPressed: {
      backgroundColor: colors.surfaceContainerHigh,
      borderRadius: radii.sm,
      transform: [{ scale: 0.98 }],
    },
    iconContainer: {
      width: 40,
      height: 40,
      borderRadius: radii.sm,
      backgroundColor: colors.surfaceContainerHigh,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    infoCol: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    name: {
      fontSize: 16,
      color: colors.onSurface,
    },
    bestSet: {
      fontSize: 13,
    },
    rightCol: {
      alignItems: 'flex-end',
      flexShrink: 0,
      gap: 2,
    },
    e1rmText: {
      fontSize: 16,
      fontFamily: fontFamilies.outfitBold,
      color: colors.onSurface,
    },
    deltaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
    },
    deltaText: {
      fontFamily: fontFamilies.outfitSemiBold,
      fontSize: 12,
    },
    deltaPositive: {
      color: colors.successText,
    },
    deltaNegative: {
      color: colors.error,
    },
    deltaZero: {
      color: colors.onSurfaceVariant,
    },
    chevron: {
      flexShrink: 0,
    },
    divider: {
      height: 1,
      backgroundColor: colors.outlineVariant,
    },
  });

const createSheetStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      gap: spacing.sm,
    },
    searchBar: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: colors.surfaceContainerHighest,
      borderRadius: radii.input,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      minHeight: 46,
      paddingHorizontal: spacing.md,
    },
    searchInput: {
      flex: 1,
      fontFamily: fontFamilies.dmSansRegular,
      fontSize: 15,
      color: colors.onSurface,
      paddingVertical: spacing.xs,
    },
    clearSearchButton: {
      padding: 4,
    },
    filterMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    filterPill: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: radii.pill,
      borderWidth: 1,
      minHeight: 36,
      maxWidth: '72%',
      overflow: 'hidden',
    },
    filterPillActive: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryText,
    },
    filterPillInactive: {
      backgroundColor: colors.surfaceContainer,
      borderColor: colors.outlineVariant,
    },
    filterPillTrigger: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.md,
      paddingVertical: 7,
      flexShrink: 1,
    },
    filterPillPressed: {
      opacity: 0.85,
    },
    filterPillText: {
      fontFamily: fontFamilies.dmSansMedium,
      fontSize: 13,
      flexShrink: 1,
    },
    filterPillTextActive: {
      color: colors.primaryText,
    },
    filterPillTextInactive: {
      color: colors.onSurfaceVariant,
    },
    filterPillClearBtn: {
      paddingRight: spacing.sm,
      paddingLeft: 2,
      paddingVertical: 7,
      justifyContent: 'center',
      alignItems: 'center',
    },
    gridScrollContent: {
      paddingTop: spacing.xs,
      paddingBottom: spacing.lg,
      gap: spacing.md,
    },
    gridAllBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: colors.surfaceContainer,
      borderRadius: radii.input,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      paddingHorizontal: spacing.md,
      minHeight: 46,
    },
    gridAllText: {
      fontFamily: fontFamilies.dmSansMedium,
      color: colors.onSurface,
    },
    regionSection: {
      gap: spacing.xs,
    },
    regionTitle: {
      paddingHorizontal: 2,
      fontFamily: fontFamilies.dmSansMedium,
    },
    gridWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    gridCard: {
      width: '48.5%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: colors.surfaceContainer,
      borderRadius: radii.input,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      padding: spacing.sm,
      minHeight: 56,
    },
    gridCardSelected: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryText,
    },
    gridCardPressed: {
      transform: [{ scale: 0.98 }],
    },
    gridIconBox: {
      width: 34,
      height: 34,
      borderRadius: radii.sm,
      backgroundColor: colors.surfaceContainerHigh,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    gridIconBoxSelected: {
      backgroundColor: colors.surfaceContainerHighest,
    },
    gridCardInfo: {
      flex: 1,
      minWidth: 0,
      gap: 1,
    },
    gridCardTitle: {
      fontFamily: fontFamilies.dmSansMedium,
      color: colors.onSurface,
      fontSize: 13,
    },
    gridCardTextSelected: {
      color: colors.primaryText,
    },
    listWrapper: {
      flex: 1,
      minHeight: 160,
    },
    listContent: {
      paddingBottom: spacing.md,
    },
    emptyState: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.xl,
      gap: spacing.sm,
    },
    emptyTitle: {
      textAlign: 'center',
    },
    emptySubtitle: {
      textAlign: 'center',
    },
    clearFiltersButton: {
      marginTop: spacing.xs,
    },
  });
