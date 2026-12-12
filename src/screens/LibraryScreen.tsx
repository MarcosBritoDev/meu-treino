import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  StyleSheet,
  View,
  TextInput,
  Pressable,
  ScrollView,
  I18nManager,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  Search,
  X,
  Plus,
  ChevronRight,
  ChevronDown,
  Trophy,
  AlertCircle,
} from 'lucide-react-native';
import { RootStackParamList } from '../navigation/types';
import { radii, spacing, typography, withAlpha, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import {
  Text,
  triggerHaptic,
  Button,
  ScreenHeader,
  MuscleIcon,
  EmptySearchIllustration,
  MusclePickerSheet,
  EquipmentPickerSheet,
  Toast,
} from '../ui';
import {
  BreakUIToggle,
  getInitialDevFixtureMode,
  persistDevFixtureMode,
} from '../dev/BreakUIToggle';
import type { DevFixtureMode } from '../dev/activeSessionFixtures';
import { getLibraryExercisesFixture } from '../dev/libraryFixtures';
import { useSettingsStore } from '../store/useSettingsStore';
import { tryGetExercisesWithPR } from '../db/library';
import {
  ExerciseItemData,
  filterAndGroupExercises,
  formatGroupHeader,
  formatExercisePR,
  getEmptyStateTitle,
  normalizeSearchText,
} from '../domain/search';
import {
  filterExercisesByMuscle,
  parseSecondaryMuscles,
  normalizeEquipmentName,
} from '../domain/exerciseCatalog';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

const ptBrNumberFormatter = new Intl.NumberFormat('pt-BR');
const formatCount = (value: number): string =>
  Number.isFinite(value) ? ptBrNumberFormatter.format(value) : '0';
const collapseWhitespace = (value?: string | null): string =>
  (value || '').replace(/\s+/g, ' ').trim();

type PreparedExerciseItem = {
  type: 'item';
  id: string;
  exerciseId: string;
  displayName: string;
  primaryMuscle: string;
  cleanEquipment: string;
  muscleMeta: string;
  prText: string | null;
  isSecondary: boolean;
};

type ListItem =
  | { type: 'header'; id: string; title: string; count: number }
  | PreparedExerciseItem;

interface LibraryExerciseCardProps {
  item: PreparedExerciseItem;
  onPress: (exerciseId: string, exerciseName: string) => void;
  styles: ReturnType<typeof createStyles>;
  colors: ThemeColors;
}

const LibraryExerciseCard = React.memo<LibraryExerciseCardProps>(
  ({ item, onPress, styles, colors }) => {
    const {
      exerciseId,
      displayName,
      primaryMuscle,
      cleanEquipment,
      muscleMeta,
      prText,
      isSecondary,
    } = item;

    return (
      <Pressable
        onPress={() => onPress(exerciseId, displayName)}
        accessible={true}
        accessibilityRole="button"
        accessibilityLabel={`${displayName}${primaryMuscle ? `, ${primaryMuscle}` : ''}${
          cleanEquipment ? `, ${cleanEquipment}` : ''
        }${prText ? `, melhor marca ${prText}` : ''}`}
        style={({ pressed }) => [
          styles.card,
          pressed && styles.cardPressed,
        ]}
      >
        {/* Identificador anatômico vetorial com container tonal discreto */}
        <View style={styles.iconBox}>
          <MuscleIcon muscle={primaryMuscle || 'Outro'} size={28} />
        </View>

        <View style={styles.cardContent}>
          {/* Linha 1: Nome do exercício + PR histórico em âmbar */}
          <View style={styles.cardHeaderRow}>
            <Text
              variant="bodyLarge"
              numberOfLines={1}
              style={styles.exerciseName}
            >
              {displayName}
            </Text>

            <View style={styles.cardHeaderRight}>
              {prText ? (
                <View
                  style={styles.prBadge}
                  accessible={true}
                  accessibilityRole="text"
                  accessibilityLabel={`Melhor marca: ${prText}`}
                >
                  <Trophy size={13} color={colors.prText} strokeWidth={2} />
                  <Text variant="labelSmall" tabular numberOfLines={1} style={styles.prValue}>
                    {prText}
                  </Text>
                </View>
              ) : null}
              <ChevronRight
                size={18}
                color={colors.textMuted}
                strokeWidth={1.75}
                style={I18nManager.isRTL ? styles.rtlFlip : undefined}
              />
            </View>
          </View>

          {/* Linha 2: Equipamento em tag neutra + Músculos (somente se houver conteúdo) */}
          {(cleanEquipment || muscleMeta || isSecondary) && (
            <View style={styles.cardMetaRow}>
              {Boolean(cleanEquipment) && (
                <View style={styles.equipmentPill}>
                  <Text numberOfLines={1} ellipsizeMode="tail" style={styles.equipmentPillText}>
                    {cleanEquipment}
                  </Text>
                </View>
              )}

              {Boolean(muscleMeta) && (
                <Text
                  variant="bodySmall"
                  color="secondary"
                  numberOfLines={1}
                  style={styles.muscleMetaText}
                >
                  {muscleMeta}
                </Text>
              )}

              {isSecondary && (
                <View style={styles.secondaryBadge}>
                  <Text numberOfLines={1} style={styles.secondaryBadgeText}>
                    secundário
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>
      </Pressable>
    );
  }
);

function fetchExercisesSync(mode: DevFixtureMode): {
  exercises: ExerciseItemData[];
  error: string | null;
} {
  if (__DEV__ && mode !== 'live') {
    return { exercises: getLibraryExercisesFixture(mode), error: null };
  }
  try {
    return tryGetExercisesWithPR();
  } catch (err) {
    console.warn('Erro ao carregar exercícios:', err);
    return {
      exercises: [],
      error: 'Não foi possível carregar sua biblioteca de exercícios.',
    };
  }
}

export const LibraryScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const insets = useSafeAreaInsets();
  const { unit } = useSettingsStore();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const [devFixtureMode, setDevFixtureMode] = useState<DevFixtureMode>(() =>
    getInitialDevFixtureMode('live')
  );
  const isDevFixtureActive = __DEV__ && devFixtureMode !== 'live';
  const [devToastVisible, setDevToastVisible] = useState(false);
  const [devToastMessage, setDevToastMessage] = useState('');

  const handleChangeDevFixture = useCallback((next: DevFixtureMode) => {
    setDevFixtureMode(next);
    persistDevFixtureMode(next);
  }, []);

  const initialLoadRef = useRef<{
    exercises: ExerciseItemData[];
    error: string | null;
  } | null>(null);
  if (initialLoadRef.current === null) {
    initialLoadRef.current = fetchExercisesSync(devFixtureMode);
  }

  const [exercises, setExercises] = useState<ExerciseItemData[]>(
    () => initialLoadRef.current!.exercises
  );
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(
    () => initialLoadRef.current!.error
  );
  const skipInitialFocusRef = useRef(true);
  const lastFixtureModeRef = useRef(devFixtureMode);
  const [searchText, setSearchText] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  // Estados dos filtros modais
  const [selectedMuscle, setSelectedMuscle] = useState<string | null>(null);
  const [selectedEquipment, setSelectedEquipment] = useState<string | null>(null);
  const [musclePickerVisible, setMusclePickerVisible] = useState(false);
  const [equipmentPickerVisible, setEquipmentPickerVisible] = useState(false);

  // Atualiza a busca com debounce de 150 ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchText);
    }, 150);
    return () => clearTimeout(timer);
  }, [searchText]);

  // Carrega exercícios do banco SQLite local (ou fixture dev-only do Break UI)
  const loadExercises = useCallback(() => {
    const result = fetchExercisesSync(devFixtureMode);
    setExercises(result.exercises);
    setLoadError(result.error);
    setIsLoading(false);
  }, [devFixtureMode]);

  // Pula o primeiro foco (já carregado sincronamente na montagem) e atualiza em focos
  // subsequentes após o frame atual para manter a transição da aba fluida
  useFocusEffect(
    useCallback(() => {
      if (skipInitialFocusRef.current && lastFixtureModeRef.current === devFixtureMode) {
        skipInitialFocusRef.current = false;
        return;
      }
      lastFixtureModeRef.current = devFixtureMode;
      const frameId = requestAnimationFrame(() => {
        loadExercises();
      });
      return () => cancelAnimationFrame(frameId);
    }, [loadExercises, devFixtureMode])
  );

  const isMuscleActive = Boolean(selectedMuscle && selectedMuscle !== 'Todos');
  const isEquipActive = Boolean(selectedEquipment && selectedEquipment !== 'Todos');
  const isSearchActive = debouncedQuery.trim().length > 0 || searchText.trim().length > 0;
  const hasActiveFilters = isMuscleActive || isEquipActive || isSearchActive;

  // Filtra e agrupa conforme busca, equipamento e músculo
  const groupedSections = useMemo<
    Array<{
      group: string;
      data: ExerciseItemData[];
      isSecondarySection?: boolean;
    }>
  >(() => {
    // 1. Filtro base: arquivados + equipamento + busca de texto
    const filteredBase = exercises.filter((ex) => {
      if (ex.archived) return false;

      // Filtro de equipamento
      if (isEquipActive && selectedEquipment) {
        const normExEquip = normalizeEquipmentName(ex.equipment);
        const normSelected = normalizeEquipmentName(selectedEquipment);
        if (normExEquip !== normSelected) {
          return false;
        }
      }

      // Filtro por texto de busca
      if (debouncedQuery.trim().length > 0) {
        const q = normalizeSearchText(debouncedQuery);
        const nameNorm = normalizeSearchText(ex.name);
        const muscleNorm = normalizeSearchText(ex.muscleGroup);
        const equipNorm = normalizeSearchText(ex.equipment);
        const secList = parseSecondaryMuscles(ex.secondaryMuscles);
        const secNorm = secList.map((s) => normalizeSearchText(s)).join(' ');
        if (
          !nameNorm.includes(q) &&
          !muscleNorm.includes(q) &&
          !equipNorm.includes(q) &&
          !secNorm.includes(q)
        ) {
          return false;
        }
      }

      return true;
    });

    // 2. Quando houver filtro de músculo ativo, utiliza filterExercisesByMuscle
    if (isMuscleActive && selectedMuscle) {
      const { primary, secondary } = filterExercisesByMuscle(filteredBase, selectedMuscle);
      primary.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      secondary.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

      const sections: Array<{
        group: string;
        data: ExerciseItemData[];
        isSecondarySection?: boolean;
      }> = [];

      if (primary.length > 0) {
        sections.push({
          group: `Foco principal em ${selectedMuscle}`,
          data: primary,
          isSecondarySection: false,
        });
      }

      if (secondary.length > 0) {
        sections.push({
          group: `Também trabalham ${selectedMuscle} (secundário)`,
          data: secondary,
          isSecondarySection: true,
        });
      }

      return sections;
    }

    // 3. Sem filtro de músculo ativo: agrupa pelos grupos musculares ordenados
    const standard = filterAndGroupExercises(filteredBase, 'Todos', '');
    return standard.map((s) => ({
      ...s,
      isSecondarySection: false,
    }));
  }, [exercises, isMuscleActive, selectedMuscle, isEquipActive, selectedEquipment, debouncedQuery]);

  // Contagem total de exercícios filtrados
  const totalFilteredCount = useMemo(() => {
    return groupedSections.reduce((acc, sec) => acc + sec.data.length, 0);
  }, [groupedSections]);

  // Achata as seções e pré-computa strings/PR para alimentar o FlashList com máxima performance
  const flatListItems = useMemo<ListItem[]>(() => {
    const list: ListItem[] = [];
    for (const section of groupedSections) {
      list.push({
        type: 'header',
        id: `header-${section.group}`,
        title: formatGroupHeader(section.group, section.data.length),
        count: section.data.length,
      });
      for (const ex of section.data) {
        const displayName = collapseWhitespace(ex.name) || 'Exercício sem nome';
        const cleanEquipment = collapseWhitespace(ex.equipment);
        const primaryMuscle = collapseWhitespace(ex.muscleGroup);
        const secondaryList = parseSecondaryMuscles(ex.secondaryMuscles)
          .map((s) => collapseWhitespace(s))
          .filter(Boolean);
        const secondaryJoined = secondaryList.join(', ');
        const muscleMeta =
          primaryMuscle && secondaryJoined
            ? `${primaryMuscle} · ${secondaryJoined}`
            : primaryMuscle || secondaryJoined;
        const prText = formatExercisePR(ex.bestWeight, ex.bestReps, unit);

        list.push({
          type: 'item',
          id: `${section.isSecondarySection ? 'sec-' : 'prim-'}${ex.id}`,
          exerciseId: ex.id,
          displayName,
          primaryMuscle,
          cleanEquipment,
          muscleMeta,
          prText,
          isSecondary: Boolean(section.isSecondarySection),
        });
      }
    }
    return list;
  }, [groupedSections, unit]);

  const handleClearSearch = useCallback(() => {
    triggerHaptic('light');
    setSearchText('');
    setDebouncedQuery('');
  }, []);

  // Reseta apenas os filtros modais (músculo e equipamento), preservando a busca por texto
  const handleResetFilters = useCallback(() => {
    triggerHaptic('light');
    setSelectedMuscle(null);
    setSelectedEquipment(null);
  }, []);

  const handleOpenNewExercise = useCallback((initialName?: string) => {
    triggerHaptic('light');
    navigation.navigate('NewExercise', {
      initialName: initialName && initialName.trim() ? initialName.trim() : undefined,
    });
  }, [navigation]);

  const handleExercisePress = useCallback(
    (exerciseId: string, exerciseName?: string) => {
      triggerHaptic('light');
      if (isDevFixtureActive) {
        setDevToastMessage(`Exercício: ${exerciseName || exerciseId}`);
        setDevToastVisible(true);
        return;
      }
      navigation.navigate('ExerciseDetail', { exerciseId });
    },
    [navigation, isDevFixtureActive]
  );

  const renderItem = useCallback(
    ({ item }: { item: ListItem }) => {
      if (item.type === 'header') {
        return (
          <View style={styles.sectionHeaderContainer}>
            <Text variant="labelSmall" numberOfLines={1} style={styles.sectionHeaderText}>
              {item.title}
            </Text>
          </View>
        );
      }

      return (
        <LibraryExerciseCard
          item={item}
          onPress={handleExercisePress}
          styles={styles}
          colors={colors}
        />
      );
    },
    [handleExercisePress, styles, colors]
  );

  const renderFilterPill = ({
    label,
    active,
    a11yLabel,
    clearA11yLabel,
    onOpen,
    onClear,
  }: {
    label: string;
    active: boolean;
    a11yLabel: string;
    clearA11yLabel: string;
    onOpen: () => void;
    onClear: () => void;
  }) => (
    <View
      style={[
        styles.filterBtn,
        active ? styles.filterBtnActive : styles.filterBtnInactive,
      ]}
    >
      <Pressable
        onPress={onOpen}
        style={styles.filterBtnTrigger}
        accessible={true}
        accessibilityRole="button"
        accessibilityLabel={a11yLabel}
      >
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[
            styles.filterBtnText,
            active ? styles.filterBtnTextActive : styles.filterBtnTextInactive,
          ]}
        >
          {label}
        </Text>

        {!active && (
          <ChevronDown
            size={16}
            color={colors.onSurfaceVariant}
            strokeWidth={2}
          />
        )}
      </Pressable>

      {active && (
        <Pressable
          onPress={onClear}
          hitSlop={{ top: 12, bottom: 12, left: 8, right: 10 }}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel={clearA11yLabel}
          style={styles.filterChipClear}
        >
          <X size={15} color={colors.primaryText} strokeWidth={2.4} />
        </Pressable>
      )}
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      {/* 1. CABEÇALHO PADRONIZADO (ScreenHeader) COM CONTADOR DINÂMICO E BOTÃO NOVO */}
      <ScreenHeader
        title="Biblioteca"
        subtitle={
          <Text variant="bodySmall" color="secondary" tabular style={styles.headerSubtitle}>
            {hasActiveFilters
              ? `${formatCount(totalFilteredCount)} ${totalFilteredCount === 1 ? 'encontrado' : 'encontrados'}`
              : `${formatCount(exercises.length)} ${exercises.length === 1 ? 'exercício' : 'exercícios'}`}
          </Text>
        }
        rightAction={
          <Pressable
            onPress={() => handleOpenNewExercise()}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel="Cadastrar novo exercício"
            hitSlop={{ top: 4, bottom: 4, left: 6, right: 6 }}
            style={({ pressed }) => [
              styles.newButton,
              pressed && styles.newButtonPressed,
            ]}
          >
            <Plus size={16} color={colors.onPrimary} strokeWidth={2.4} />
            <Text variant="bodyMedium" style={styles.newButtonText}>
              Novo
            </Text>
          </Pressable>
        }
      />

      {/* 2. CAMPO DE BUSCA COM TOUCH TARGET >= 48dp */}
      <View style={styles.bodyWrapper}>
      <View style={styles.searchContainer}>
        <View style={styles.searchBar}>
          <View style={styles.searchIconWrapper}>
            <Search size={18} color={colors.textMuted} strokeWidth={1.75} />
          </View>

          <TextInput
            style={styles.searchInput}
            placeholder="Buscar exercício"
            placeholderTextColor={colors.textMuted}
            value={searchText}
            onChangeText={setSearchText}
            maxLength={80}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            maxFontSizeMultiplier={1.3}
            accessible={true}
            accessibilityLabel="Campo de busca de exercícios"
          />

          {searchText.length > 0 && (
            <Pressable
              onPress={handleClearSearch}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel="Limpar busca"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={styles.clearButton}
            >
              <X size={16} color={colors.onSurfaceVariant} strokeWidth={2} />
            </Pressable>
          )}
        </View>
      </View>

      {/* 3. BOTÕES DE FILTRO SIMÉTRICOS COM LIMPEZA INDIVIDUAL RÁPIDA (minHeight: 48) */}
      <View style={styles.filterBar}>
        {renderFilterPill({
          label: isMuscleActive && selectedMuscle ? selectedMuscle : 'Músculo: Todos',
          active: isMuscleActive,
          a11yLabel: `Filtrar por músculo, atualmente ${selectedMuscle || 'Todos'}`,
          clearA11yLabel: 'Remover filtro de músculo',
          onOpen: () => {
            triggerHaptic('light');
            setMusclePickerVisible(true);
          },
          onClear: () => {
            triggerHaptic('light');
            setSelectedMuscle(null);
          },
        })}

        {renderFilterPill({
          label: isEquipActive && selectedEquipment ? selectedEquipment : 'Equipamento: Todos',
          active: isEquipActive,
          a11yLabel: `Filtrar por equipamento, atualmente ${selectedEquipment || 'Todos'}`,
          clearA11yLabel: 'Remover filtro de equipamento',
          onOpen: () => {
            triggerHaptic('light');
            setEquipmentPickerVisible(true);
          },
          onClear: () => {
            triggerHaptic('light');
            setSelectedEquipment(null);
          },
        })}

        {(isMuscleActive || isEquipActive) && (
          <Pressable
            onPress={handleResetFilters}
            style={styles.clearFilterBtn}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel="Limpar filtros de músculo e equipamento"
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <Text style={styles.clearFilterText}>Limpar</Text>
          </Pressable>
        )}
      </View>

      {/* 4. CONTEÚDO PRINCIPAL (LISTA FLASHLIST, ERRO, ESQUELETO OU BUSCA VAZIA) */}
      <View style={styles.listContainer}>
        {isLoading ? (
          <View style={styles.skeletonContainer}>
            {[1, 2, 3, 4].map((key) => (
              <View key={key} style={styles.skeletonCard}>
                <View style={styles.skeletonIcon} />
                <View style={styles.skeletonTexts}>
                  <View style={styles.skeletonTitle} />
                  <View style={styles.skeletonSubtitle} />
                </View>
                <View style={styles.skeletonRight} />
              </View>
            ))}
          </View>
        ) : loadError ? (
          <ScrollView
            contentContainerStyle={[
              styles.emptyContainer,
              { paddingBottom: insets.bottom + spacing.tabBarHeight + spacing.xl },
            ]}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.errorIconBox}>
              <AlertCircle size={32} color={colors.error} strokeWidth={1.75} />
            </View>
            <Text variant="headline" style={styles.emptyTitle}>
              Erro ao carregar biblioteca
            </Text>
            <Text variant="bodyMedium" color="secondary" style={styles.emptySubtitle}>
              {loadError}
            </Text>
            <View style={styles.emptyActions}>
              <Button
                title="Tentar novamente"
                variant="primary"
                onPress={() => {
                  setIsLoading(true);
                  loadExercises();
                }}
                style={styles.emptyPrimaryButton}
              />
            </View>
          </ScrollView>
        ) : flatListItems.length === 0 ? (
          (() => {
            const isLibraryEmpty = exercises.length === 0;
            const currentTerm = (debouncedQuery || searchText).trim();
            const emptyTitle = getEmptyStateTitle(isLibraryEmpty);

            // Descrição contextual precisa mencionando tanto músculo quanto equipamento quando ativos
            let emptyDescription = 'Cadastre seu primeiro exercício para começar a montar seus treinos.';
            if (!isLibraryEmpty) {
              if (currentTerm.length > 0) {
                if (isMuscleActive && isEquipActive) {
                  emptyDescription = `Não encontramos "${currentTerm}" para ${selectedMuscle} com ${selectedEquipment}.`;
                } else if (isMuscleActive) {
                  emptyDescription = `Não encontramos "${currentTerm}" para o grupo ${selectedMuscle}.`;
                } else if (isEquipActive) {
                  emptyDescription = `Não encontramos "${currentTerm}" com equipamento ${selectedEquipment}.`;
                } else {
                  emptyDescription = `Não encontramos "${currentTerm}" na sua biblioteca.`;
                }
              } else if (isMuscleActive && isEquipActive) {
                emptyDescription = `Não encontramos exercícios de ${selectedMuscle} com equipamento ${selectedEquipment}.`;
              } else if (isMuscleActive) {
                emptyDescription = `Não encontramos exercícios para o grupo ${selectedMuscle}.`;
              } else if (isEquipActive) {
                emptyDescription = `Não encontramos exercícios com equipamento ${selectedEquipment}.`;
              } else {
                emptyDescription = 'Não encontramos resultados para os filtros selecionados na sua biblioteca.';
              }
            }

            return (
              <ScrollView
                contentContainerStyle={[
                  styles.emptyContainer,
                  { paddingBottom: insets.bottom + spacing.tabBarHeight + spacing.xl + (__DEV__ ? spacing.xl : 0) },
                ]}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <EmptySearchIllustration size={144} style={styles.emptyIllustration} />
                <Text variant="headline" style={styles.emptyTitle}>
                  {emptyTitle}
                </Text>
                <Text
                  variant="bodyMedium"
                  color="secondary"
                  style={styles.emptySubtitle}
                >
                  {emptyDescription}
                </Text>
                <View style={styles.emptyActions}>
                  <Button
                    title="+ Cadastrar exercício"
                    variant="primary"
                    onPress={() => handleOpenNewExercise(currentTerm)}
                    style={styles.emptyPrimaryButton}
                  />
                  {!isLibraryEmpty && (
                    <Button
                      title="Limpar busca e filtros"
                      variant="text"
                      onPress={() => {
                        handleClearSearch();
                        handleResetFilters();
                      }}
                      style={styles.emptySecondaryButton}
                    />
                  )}
                </View>
              </ScrollView>
            );
          })()
        ) : (
          <FlashList
            data={flatListItems}
            renderItem={renderItem}
            getItemType={(item) => item.type}
            keyExtractor={(item) => item.id}
            drawDistance={250}
            keyboardDismissMode="on-drag"
            contentContainerStyle={[
              styles.flashListContent,
              { paddingBottom: insets.bottom + spacing.tabBarHeight + spacing.xl + (__DEV__ ? spacing.xl : 0) },
            ]}
            showsVerticalScrollIndicator={false}
          />
        )}
      </View>
      </View>

      {/* MODAIS DE FILTRO (montados apenas quando abertos para não pesar na 1ª renderização) */}
      {musclePickerVisible && (
        <MusclePickerSheet
          visible={musclePickerVisible}
          mode="filter"
          selectedValue={selectedMuscle}
          onApply={(muscle) => {
            setSelectedMuscle(muscle || null);
          }}
          onClose={() => setMusclePickerVisible(false)}
        />
      )}

      {equipmentPickerVisible && (
        <EquipmentPickerSheet
          visible={equipmentPickerVisible}
          mode="filter"
          selectedEquipment={selectedEquipment}
          onSelect={(eq) => {
            setSelectedEquipment(eq === 'Todos' ? null : eq);
          }}
          onClose={() => setEquipmentPickerVisible(false)}
        />
      )}

      {__DEV__ && (
        <>
          <Toast
            visible={devToastVisible}
            message={devToastMessage}
            type="info"
            onDismiss={() => setDevToastVisible(false)}
          />
          <BreakUIToggle
            value={devFixtureMode}
            onChange={handleChangeDevFixture}
            includeLive={true}
            bottomOffset={Math.max(insets.bottom, 6) + 4}
          />
        </>
      )}
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    bodyWrapper: {
      flex: 1,
      width: '100%',
      maxWidth: 720,
      alignSelf: 'center',
    },
    headerSubtitle: {
      fontSize: 14,
      lineHeight: 18,
      marginTop: 2,
      fontFamily: typography.bodyMedium.fontFamily,
    },
    newButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      minHeight: spacing.touchTargetMin, // 48px
      paddingHorizontal: 16,
      borderRadius: radii.pill,
      backgroundColor: colors.primary,
      justifyContent: 'center',
    },
    newButtonPressed: {
      backgroundColor: colors.accentPressed,
    },
    newButtonText: {
      fontFamily: typography.headline.fontFamily,
      fontWeight: '600',
      fontSize: 14,
      color: colors.onPrimary,
    },
    searchContainer: {
      paddingHorizontal: spacing.margin,
      paddingTop: spacing.xs,
      paddingBottom: spacing.xs,
    },
    searchBar: {
      flexDirection: 'row',
      alignItems: 'center',
      height: 52,
      backgroundColor: colors.surfaceContainerHighest,
      borderRadius: radii.input,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      paddingHorizontal: spacing.sm,
    },
    searchIconWrapper: {
      width: 32,
      alignItems: 'center',
      justifyContent: 'center',
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      fontFamily: typography.bodyMedium.fontFamily,
      fontSize: 15,
      color: colors.onSurface,
      paddingVertical: 0,
      paddingHorizontal: spacing.xs,
    },
    clearButton: {
      width: 36,
      height: 36,
      borderRadius: radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceContainerHigh,
    },
    filterBar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.margin,
      paddingTop: 4,
      paddingBottom: spacing.xs + 2,
      gap: spacing.xs + 2,
    },
    filterBtn: {
      flex: 1,
      minWidth: 0,
      minHeight: spacing.touchTargetMin, // 48px
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingLeft: 12,
      paddingRight: 8,
      borderRadius: radii.pill,
    },
    filterBtnTrigger: {
      flex: 1,
      minWidth: 0,
      minHeight: spacing.touchTargetMin,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    filterBtnInactive: {
      backgroundColor: colors.surfaceContainer,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
    },
    filterBtnActive: {
      backgroundColor: colors.primaryContainer,
      borderWidth: 1,
      borderColor: colors.primaryText,
    },
    filterBtnText: {
      fontSize: 13,
      flexShrink: 1,
      minWidth: 0,
      marginRight: 4,
    },
    filterBtnTextInactive: {
      fontFamily: typography.bodyMedium.fontFamily,
      fontWeight: '500',
      color: colors.onSurfaceVariant,
    },
    filterBtnTextActive: {
      fontFamily: typography.headline.fontFamily,
      fontWeight: '600',
      color: colors.primaryText,
    },
    filterChipClear: {
      width: 28,
      height: 28,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      marginLeft: 2,
    },
    clearFilterBtn: {
      minHeight: spacing.touchTargetMin, // 48px
      paddingHorizontal: 14,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceContainerHigh,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    clearFilterText: {
      fontSize: 13,
      fontFamily: typography.bodyMedium.fontFamily,
      fontWeight: '500',
      color: colors.onSurfaceVariant,
    },
    listContainer: {
      flex: 1,
    },
    flashListContent: {
      paddingHorizontal: spacing.margin,
    },
    sectionHeaderContainer: {
      paddingTop: spacing.md,
      paddingBottom: spacing.xs,
      paddingHorizontal: 2,
    },
    sectionHeaderText: {
      fontSize: 13,
      lineHeight: 18,
      fontFamily: typography.labelSmall.fontFamily,
      fontWeight: '600',
      color: colors.onSurfaceVariant,
    },
    card: {
      minHeight: 72,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceContainer,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      borderRadius: radii.card,
      paddingHorizontal: 14,
      paddingVertical: 12,
      marginBottom: spacing.xs + 2,
    },
    cardPressed: {
      transform: [{ scale: 0.99 }],
      backgroundColor: colors.surfaceContainerHigh,
    },
    iconBox: {
      width: 44,
      height: 44,
      borderRadius: 12,
      backgroundColor: colors.surfaceContainerHigh,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    cardContent: {
      flex: 1,
      marginLeft: 12,
      justifyContent: 'center',
      minWidth: 0,
    },
    cardHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minWidth: 0,
    },
    exerciseName: {
      flex: 1,
      minWidth: 0,
      fontSize: 15,
      lineHeight: 20,
      fontFamily: typography.headline.fontFamily,
      fontWeight: '600',
      color: colors.onSurface,
      marginRight: 8,
    },
    cardHeaderRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexShrink: 0,
      maxWidth: '52%',
    },
    prBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: withAlpha(colors.prText, 0.12), // Fundo sutil âmbar
      borderWidth: 1,
      borderColor: withAlpha(colors.prText, 0.35),
      borderRadius: radii.pill,
      paddingHorizontal: 7,
      paddingVertical: 2,
      flexShrink: 1,
      minWidth: 0,
    },
    prValue: {
      fontSize: 12,
      lineHeight: 15,
      fontFamily: typography.headline.fontFamily,
      fontWeight: '700',
      color: colors.prText, // âmbar legível sobre a superfície do cartão
      flexShrink: 1,
    },
    rtlFlip: {
      transform: [{ scaleX: -1 }],
    },
    cardMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 6,
      minWidth: 0,
    },
    equipmentPill: {
      backgroundColor: colors.surfaceContainerHighest,
      borderRadius: radii.sm,
      paddingHorizontal: 7,
      paddingVertical: 2,
      marginRight: 6,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      flexShrink: 1,
      maxWidth: '48%',
      minWidth: 0,
    },
    equipmentPillText: {
      fontSize: 11,
      lineHeight: 14,
      fontFamily: typography.labelSmall.fontFamily,
      fontWeight: '500',
      color: colors.onSurfaceVariant,
    },
    muscleMetaText: {
      fontSize: 12,
      lineHeight: 16,
      flexShrink: 1,
      minWidth: 0,
      marginRight: 6,
    },
    secondaryBadge: {
      paddingHorizontal: 6,
      paddingVertical: 1.5,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceContainerHigh,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      flexShrink: 0,
    },
    secondaryBadgeText: {
      fontSize: 11, // At least 11sp (evita 10sp)
      lineHeight: 14,
      fontFamily: typography.labelSmall.fontFamily,
      fontWeight: '500',
      color: colors.onSurfaceVariant,
    },
    emptyContainer: {
      flexGrow: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.xl,
    },
    errorIconBox: {
      width: 64,
      height: 64,
      borderRadius: radii.pill,
      backgroundColor: colors.errorContainer,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.md,
    },
    emptyIllustration: {
      marginBottom: spacing.lg,
    },
    emptyTitle: {
      fontSize: 20,
      lineHeight: 26,
      textAlign: 'center',
      marginBottom: spacing.xs,
    },
    emptySubtitle: {
      fontSize: 15,
      lineHeight: 22,
      textAlign: 'center',
      maxWidth: 320,
      marginBottom: spacing.xl,
    },
    emptyActions: {
      width: '100%',
      maxWidth: 320,
      alignItems: 'center',
      gap: spacing.xs,
    },
    emptyPrimaryButton: {
      width: '100%',
    },
    emptySecondaryButton: {
      width: '100%',
    },
    skeletonContainer: {
      paddingHorizontal: spacing.margin,
      gap: spacing.xs + 2,
      paddingTop: spacing.sm,
    },
    skeletonCard: {
      minHeight: 72,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceContainer,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      borderRadius: radii.card,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    skeletonIcon: {
      width: 44,
      height: 44,
      borderRadius: 12,
      backgroundColor: colors.surfaceContainerHigh,
    },
    skeletonTexts: {
      flex: 1,
      marginLeft: 12,
      gap: 8,
    },
    skeletonTitle: {
      width: '60%',
      height: 14,
      borderRadius: 4,
      backgroundColor: colors.surfaceContainerHigh,
    },
    skeletonSubtitle: {
      width: '35%',
      height: 10,
      borderRadius: 4,
      backgroundColor: colors.surfaceContainerHigh,
    },
    skeletonRight: {
      width: 44,
      height: 20,
      borderRadius: 4,
      backgroundColor: colors.surfaceContainerHigh,
    },
  });
