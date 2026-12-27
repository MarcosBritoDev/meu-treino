import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  FileJson,
  Link2,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { radii, spacing, type ThemeColors } from '../../theme';
import { useTheme, useThemedStyles } from '../../theme/ThemeContext';
import {
  BottomSheet,
  Button,
  ScreenHeader,
  Text,
  Toast,
  triggerHaptic,
} from '..';
import { getExercisesWithPR } from '../../db/library';
import { buildAiWorkoutPrompt } from '../../domain/transfer/aiPromptTemplate';
import {
  matchImportedExercises,
  normalizeExerciseName,
  type ExerciseMatchResult,
  type LibraryExerciseCandidate,
} from '../../domain/transfer/exerciseMatcher';
import {
  commitImportedWorkouts,
  createExerciseFromImport,
  createExercisesBatchFromImport,
  findExistingWorkoutConflicts,
  type ExerciseResolution,
  type WorkoutConflictStrategy,
} from '../../services/transfer/importWorkout';
import {
  parseWorkoutTransferJson,
  type TransferExercise,
  type WorkoutTransferPayload,
} from '../../domain/transfer/workoutTransferSchema';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

interface UniqueExerciseEntry {
  normalizedName: string;
  exercise: TransferExercise;
  match: ExerciseMatchResult;
}

export const ImportWorkoutScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const navigation = useNavigation<NavigationProp>();

  // Passo 1 vs Passo 2
  const [step, setStep] = useState<1 | 2>(1);
  const [rawJson, setRawJson] = useState('');
  const [parseErrors, setParseErrors] = useState<string[]>([]);

  // Passo 2 estado
  const [payload, setPayload] = useState<WorkoutTransferPayload | null>(null);
  const [conflicts, setConflicts] = useState<string[]>([]);
  const [conflictStrategy, setConflictStrategy] =
    useState<WorkoutConflictStrategy>('copy');
  const [uniqueExercises, setUniqueExercises] = useState<UniqueExerciseEntry[]>(
    []
  );
  const [resolutions, setResolutions] = useState<
    Record<string, ExerciseResolution>
  >({});
  const [isCommitting, setIsCommitting] = useState(false);
  const [creatingExerciseKey, setCreatingExerciseKey] = useState<string | null>(
    null
  );
  const [isCreatingAll, setIsCreatingAll] = useState(false);

  // Sheet de vínculo para exercício não encontrado
  const [linkingTarget, setLinkingTarget] = useState<UniqueExerciseEntry | null>(
    null
  );
  const [librarySearch, setLibrarySearch] = useState('');

  // Toast
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState<'success' | 'error' | 'info'>(
    'success'
  );

  const [libraryExercises, setLibraryExercises] = useState<
    LibraryExerciseCandidate[]
  >(() =>
    getExercisesWithPR().map((ex) => ({
      id: ex.id,
      name: ex.name,
      muscleGroup: ex.muscleGroup,
      equipment: ex.equipment,
    }))
  );

  const libraryById = useMemo(() => {
    const map = new Map<string, LibraryExerciseCandidate>();
    for (const item of libraryExercises) {
      map.set(item.id, item);
    }
    return map;
  }, [libraryExercises]);

  const showToast = (
    message: string,
    type: 'success' | 'error' | 'info' = 'success'
  ) => {
    setToastMessage(message);
    setToastType(type);
    setToastVisible(true);
  };

  const handleCopyAiPrompt = async () => {
    triggerHaptic('light');
    try {
      await Clipboard.setStringAsync(buildAiWorkoutPrompt());
      showToast('Prompt copiado', 'success');
    } catch {
      showToast('Não foi possível copiar o prompt.', 'error');
    }
  };

  const handlePasteFromClipboard = async () => {
    triggerHaptic('light');
    try {
      const content = await Clipboard.getStringAsync();
      if (!content || !content.trim()) {
        showToast('Área de transferência vazia.', 'info');
        return;
      }
      setRawJson(content);
      setParseErrors([]);
    } catch {
      showToast('Não foi possível ler a área de transferência.', 'error');
    }
  };

  const handlePickJsonFile = async () => {
    triggerHaptic('light');
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
      });

      if (res.canceled || !res.assets || res.assets.length === 0) {
        return;
      }

      const fileUri = res.assets[0].uri;
      const content = await FileSystem.readAsStringAsync(fileUri, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      setRawJson(content);
      setParseErrors([]);
      showToast('Arquivo carregado. Toque em Analisar treino.', 'info');
    } catch {
      showToast('Erro ao ler o arquivo selecionado.', 'error');
    }
  };

  const handleAnalyze = () => {
    triggerHaptic('medium');
    const parsed = parseWorkoutTransferJson(rawJson);

    if (!parsed.ok) {
      setParseErrors(parsed.errors);
      return;
    }

    setParseErrors([]);
    const data = parsed.data;

    // Deduplica exercícios pelo nome normalizado para resolução única
    const seen = new Map<string, TransferExercise>();
    for (const w of data.workouts) {
      for (const ex of w.exercises) {
        const norm = normalizeExerciseName(ex.name);
        if (!seen.has(norm)) {
          seen.set(norm, ex);
        }
      }
    }

    const dedupList = Array.from(seen.values());
    const matchResults = matchImportedExercises(dedupList, libraryExercises);

    const entries: UniqueExerciseEntry[] = dedupList.map((exercise, idx) => ({
      normalizedName: matchResults[idx].normalizedName,
      exercise,
      match: matchResults[idx],
    }));

    const initialResolutions: Record<string, ExerciseResolution> = {};
    for (const entry of entries) {
      if (entry.match.status === 'matched') {
        initialResolutions[entry.normalizedName] = {
          action: 'link',
          matchedExerciseId: entry.match.matchedExerciseId,
        };
      }
    }

    setPayload(data);
    setConflicts(findExistingWorkoutConflicts(data));
    setConflictStrategy('copy');
    setUniqueExercises(entries);
    setResolutions(initialResolutions);
    setStep(2);
  };

  const handleCreateSingleExercise = (entry: UniqueExerciseEntry) => {
    if (creatingExerciseKey || isCreatingAll || isCommitting) return;
    triggerHaptic('light');
    setCreatingExerciseKey(entry.normalizedName);
    try {
      const created = createExerciseFromImport(entry.exercise);

      setLibraryExercises((prev) => {
        if (prev.some((item) => item.id === created.id)) return prev;
        return [...prev, created].sort((a, b) => a.name.localeCompare(b.name));
      });

      setResolutions((prev) => ({
        ...prev,
        [entry.normalizedName]: {
          action: 'link',
          matchedExerciseId: created.id,
        },
      }));

      setUniqueExercises((prev) =>
        prev.map((item) =>
          item.normalizedName === entry.normalizedName
            ? {
                ...item,
                match: {
                  importedName: item.exercise.name,
                  normalizedName: item.normalizedName,
                  status: 'matched',
                  matchedExerciseId: created.id,
                  matchedExerciseName: created.name,
                },
              }
            : item
        )
      );

      triggerHaptic('success');
      showToast(`Exercício "${created.name}" criado`, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erro ao criar exercício.',
        'error'
      );
    } finally {
      setCreatingExerciseKey(null);
    }
  };

  const handleCreateAllPending = async () => {
    if (isCreatingAll || creatingExerciseKey || isCommitting) return;
    const pendingEntries = uniqueExercises.filter(
      (e) => e.match.status === 'unmatched'
    );
    if (pendingEntries.length === 0) return;

    triggerHaptic('medium');
    setIsCreatingAll(true);
    try {
      const createdMap = await createExercisesBatchFromImport(
        pendingEntries.map((e) => e.exercise)
      );

      const createdList = Object.values(createdMap);
      setLibraryExercises((prev) => {
        const existingIds = new Set(prev.map((p) => p.id));
        const additions = createdList.filter((c) => !existingIds.has(c.id));
        if (additions.length === 0) return prev;
        return [...prev, ...additions].sort((a, b) =>
          a.name.localeCompare(b.name)
        );
      });

      setResolutions((prev) => {
        const next = { ...prev };
        for (const [normKey, created] of Object.entries(createdMap)) {
          next[normKey] = {
            action: 'link',
            matchedExerciseId: created.id,
          };
        }
        return next;
      });

      setUniqueExercises((prev) =>
        prev.map((item) => {
          const created = createdMap[item.normalizedName];
          if (!created) return item;
          return {
            ...item,
            match: {
              importedName: item.exercise.name,
              normalizedName: item.normalizedName,
              status: 'matched',
              matchedExerciseId: created.id,
              matchedExerciseName: created.name,
            },
          };
        })
      );

      triggerHaptic('success');
      showToast(
        createdList.length === 1
          ? '1 exercício criado e vinculado'
          : `${createdList.length} exercícios criados e vinculados`,
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erro ao criar exercícios em lote.',
        'error'
      );
    } finally {
      setIsCreatingAll(false);
    }
  };

  const handleLinkExistingExercise = (
    target: UniqueExerciseEntry,
    exerciseId: string,
    exerciseName: string
  ) => {
    triggerHaptic('light');
    setResolutions((prev) => ({
      ...prev,
      [target.normalizedName]: {
        action: 'link',
        matchedExerciseId: exerciseId,
      },
    }));
    setUniqueExercises((prev) =>
      prev.map((item) =>
        item.normalizedName === target.normalizedName
          ? {
              ...item,
              match: {
                importedName: item.exercise.name,
                normalizedName: item.normalizedName,
                status: 'matched',
                matchedExerciseId: exerciseId,
                matchedExerciseName: exerciseName,
              },
            }
          : item
      )
    );
    setLinkingTarget(null);
  };

  const handleCommitImport = async () => {
    if (!payload || isCommitting) return;
    triggerHaptic('medium');
    setIsCommitting(true);
    try {
      const result = await commitImportedWorkouts(
        payload,
        resolutions,
        conflictStrategy
      );
      triggerHaptic('success');
      navigation.navigate('MainTabs', {
        screen: 'Treinos',
        params: { importedCount: result.importedCount },
      });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erro ao importar treinos.',
        'error'
      );
      setIsCommitting(false);
    }
  };

  const filteredLibraryForSheet = useMemo(() => {
    const query = normalizeExerciseName(librarySearch);
    if (!query) return libraryExercises.slice(0, 25);
    return libraryExercises
      .filter((ex) => normalizeExerciseName(ex.name).includes(query))
      .slice(0, 30);
  }, [libraryExercises, librarySearch]);

  const summaryText = useMemo(() => {
    if (!payload) return '';
    const countLabel =
      payload.workouts.length === 1
        ? '1 treino'
        : `${payload.workouts.length} treinos`;
    const names = payload.workouts.map((w) => w.name).join(' / ');
    if (payload.type === 'program' && payload.programName) {
      return `${countLabel} · ${payload.programName} (${names})`;
    }
    return `${countLabel} · ${names}`;
  }, [payload]);

  const unmatchedCount = useMemo(
    () => uniqueExercises.filter((e) => e.match.status === 'unmatched').length,
    [uniqueExercises]
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader
        title={step === 1 ? 'Importar treino' : 'Revisar importação'}
        onBack={() => {
          if (step === 2) {
            setStep(1);
          } else {
            navigation.goBack();
          }
        }}
      />

      {step === 1 ? (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Card Prompt para IA */}
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <View style={styles.iconBadge}>
                <Sparkles size={18} color={colors.primary} strokeWidth={2} />
              </View>
              <View style={styles.cardHeaderText}>
                <Text variant="headline" style={styles.cardTitle}>
                  Criar com inteligência artificial
                </Text>
                <Text variant="bodySmall" color="secondary">
                  Copie o modelo de prompt e cole no ChatGPT, Claude ou Gemini para gerar um JSON compatível.
                </Text>
              </View>
            </View>

            <Pressable
              onPress={handleCopyAiPrompt}
              style={({ pressed }) => [
                styles.secondaryActionButton,
                pressed && styles.buttonPressed,
              ]}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel="Copiar prompt para IA"
            >
              <Copy size={17} color={colors.primary} strokeWidth={2} />
              <Text variant="bodyLarge" style={styles.secondaryActionText}>
                Copiar prompt para IA
              </Text>
            </Pressable>
          </View>

          {/* Entrada JSON */}
          <View style={styles.card}>
            <View style={styles.inputLabelRow}>
              <Text variant="headline" style={styles.cardTitle}>
                Colar JSON
              </Text>
              <Pressable
                onPress={handlePasteFromClipboard}
                style={({ pressed }) => [
                  styles.inlinePillButton,
                  pressed && styles.buttonPressed,
                ]}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel="Colar da área de transferência"
              >
                <ClipboardPaste
                  size={15}
                  color={colors.primary}
                  strokeWidth={2}
                />
                <Text variant="labelSmall" style={styles.inlinePillText}>
                  Colar da área de transferência
                </Text>
              </Pressable>
            </View>

            <TextInput
              value={rawJson}
              onChangeText={(text) => {
                setRawJson(text);
                if (parseErrors.length > 0) setParseErrors([]);
              }}
              placeholder='Cole aqui o JSON gerado pela IA ou exportado do Volt Precision...'
              placeholderTextColor={colors.textMuted}
              multiline
              textAlignVertical="top"
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.jsonInput}
              accessible={true}
              accessibilityLabel="Campo para colar JSON do treino"
            />

            <Pressable
              onPress={handlePickJsonFile}
              style={({ pressed }) => [
                styles.secondaryActionButton,
                pressed && styles.buttonPressed,
              ]}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel="Importar arquivo .json"
            >
              <FileJson size={17} color={colors.primary} strokeWidth={2} />
              <Text variant="bodyLarge" style={styles.secondaryActionText}>
                Importar arquivo .json
              </Text>
            </Pressable>
          </View>

          {/* Lista de erros do parser */}
          {parseErrors.length > 0 && (
            <View style={styles.errorCard}>
              <View style={styles.errorHeader}>
                <AlertCircle size={18} color={colors.error} strokeWidth={2} />
                <Text variant="bodyLarge" style={styles.errorTitle}>
                  Encontramos problemas no JSON
                </Text>
              </View>
              {parseErrors.map((err, idx) => (
                <Text key={idx} variant="bodySmall" style={styles.errorItem}>
                  • {err}
                </Text>
              ))}
            </View>
          )}

          <Button
            title="Analisar treino"
            variant="primary"
            disabled={!rawJson.trim()}
            onPress={handleAnalyze}
            style={styles.primaryFullButton}
          />
        </ScrollView>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Resumo */}
          <View style={styles.card}>
            <Text variant="labelSmall" color="secondary">
              Resumo da importação
            </Text>
            <Text variant="headline" style={styles.summaryText}>
              {summaryText}
            </Text>
            <Text variant="bodySmall" color="secondary">
              {uniqueExercises.length}{' '}
              {uniqueExercises.length === 1
                ? 'exercício único'
                : 'exercícios únicos'}
              {unmatchedCount > 0
                ? ` · ${unmatchedCount} sem vínculo automático`
                : ' · todos reconhecidos na biblioteca'}
            </Text>
          </View>

          {/* Conflito de nome */}
          {conflicts.length > 0 && (
            <View style={styles.conflictCard}>
              <Text variant="bodyLarge" style={styles.conflictTitle}>
                Conflito de nome encontrado
              </Text>
              <Text variant="bodySmall" color="secondary">
                Já existe treino ativo com o nome: {conflicts.join(', ')}.
              </Text>

              <View style={styles.segmentRow}>
                <Pressable
                  onPress={() => {
                    triggerHaptic('light');
                    setConflictStrategy('copy');
                  }}
                  style={[
                    styles.segmentButton,
                    conflictStrategy === 'copy' && styles.segmentButtonActive,
                  ]}
                  accessible={true}
                  accessibilityRole="button"
                >
                  <Text
                    variant="bodyMedium"
                    style={[
                      styles.segmentText,
                      conflictStrategy === 'copy' && styles.segmentTextActive,
                    ]}
                  >
                    Criar cópia
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    triggerHaptic('light');
                    setConflictStrategy('replace');
                  }}
                  style={[
                    styles.segmentButton,
                    conflictStrategy === 'replace' &&
                      styles.segmentButtonActive,
                  ]}
                  accessible={true}
                  accessibilityRole="button"
                >
                  <Text
                    variant="bodyMedium"
                    style={[
                      styles.segmentText,
                      conflictStrategy === 'replace' &&
                        styles.segmentTextActive,
                    ]}
                  >
                    Substituir existente
                  </Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* Mapeamento de exercícios */}
          <View style={styles.sectionHeaderRow}>
            <Text variant="headline" style={styles.cardTitle}>
              Mapeamento de exercícios
            </Text>

            {unmatchedCount > 0 && (
              <Pressable
                onPress={handleCreateAllPending}
                disabled={isCreatingAll || Boolean(creatingExerciseKey)}
                style={({ pressed }) => [
                  styles.createAllButton,
                  (isCreatingAll || Boolean(creatingExerciseKey)) &&
                    styles.buttonDisabled,
                  pressed && styles.buttonPressed,
                ]}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={`Criar todos os ${unmatchedCount} exercícios pendentes`}
              >
                {isCreatingAll ? (
                  <ActivityIndicator size="small" color={colors.onPrimary} />
                ) : (
                  <Plus size={15} color={colors.onPrimary} strokeWidth={2.4} />
                )}
                <Text variant="labelSmall" style={styles.createAllButtonText}>
                  {isCreatingAll
                    ? 'Criando...'
                    : `Criar todos (${unmatchedCount})`}
                </Text>
              </Pressable>
            )}
          </View>

          <View style={styles.exerciseList}>
            {uniqueExercises.map((entry) => {
              const res = resolutions[entry.normalizedName];

              if (entry.match.status === 'matched') {
                return (
                  <View key={entry.normalizedName} style={styles.matchedRow}>
                    <View style={styles.matchedBadge}>
                      <CheckCircle2
                        size={15}
                        color={colors.success}
                        strokeWidth={2.2}
                      />
                      <Text variant="labelSmall" style={styles.matchedBadgeText}>
                        Vinculado
                      </Text>
                    </View>
                    <Text
                      variant="bodyMedium"
                      style={styles.matchedName}
                      numberOfLines={1}
                    >
                      {entry.match.matchedExerciseName}
                    </Text>
                  </View>
                );
              }

              const linkedExercise =
                res?.action === 'link'
                  ? libraryById.get(res.matchedExerciseId)
                  : undefined;

              return (
                <View key={entry.normalizedName} style={styles.unmatchedCard}>
                  <View style={styles.unmatchedTopRow}>
                    <View style={styles.unmatchedBadge}>
                      <Text
                        variant="labelSmall"
                        style={styles.unmatchedBadgeText}
                      >
                        Não encontrado
                      </Text>
                    </View>
                    <Text variant="bodyLarge" style={styles.unmatchedName}>
                      {entry.exercise.name}
                    </Text>
                    {entry.exercise.muscleGroup || entry.exercise.equipment ? (
                      <Text variant="bodySmall" color="secondary">
                        {[
                          entry.exercise.muscleGroup,
                          entry.exercise.equipment,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.resolutionRow}>
                    <Pressable
                      onPress={() => handleCreateSingleExercise(entry)}
                      disabled={
                        isCreatingAll ||
                        creatingExerciseKey === entry.normalizedName
                      }
                      style={({ pressed }) => [
                        styles.resolutionButton,
                        styles.resolutionButtonPrimary,
                        (isCreatingAll ||
                          creatingExerciseKey === entry.normalizedName) &&
                          styles.buttonDisabled,
                        pressed && styles.buttonPressed,
                      ]}
                      accessible={true}
                      accessibilityRole="button"
                    >
                      {creatingExerciseKey === entry.normalizedName ? (
                        <ActivityIndicator
                          size="small"
                          color={colors.onPrimary}
                        />
                      ) : (
                        <Plus
                          size={15}
                          color={colors.onPrimary}
                          strokeWidth={2.2}
                        />
                      )}
                      <Text
                        variant="bodyMedium"
                        style={styles.resolutionButtonTextActive}
                      >
                        {creatingExerciseKey === entry.normalizedName
                          ? 'Criando...'
                          : 'Criar novo'}
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        triggerHaptic('light');
                        setLibrarySearch('');
                        setLinkingTarget(entry);
                      }}
                      disabled={
                        isCreatingAll ||
                        creatingExerciseKey === entry.normalizedName
                      }
                      style={[
                        styles.resolutionButton,
                        res?.action === 'link' && styles.resolutionButtonActive,
                      ]}
                      accessible={true}
                      accessibilityRole="button"
                    >
                      <Link2
                        size={15}
                        color={
                          res?.action === 'link'
                            ? colors.onPrimary
                            : colors.onSurface
                        }
                        strokeWidth={2}
                      />
                      <Text
                        variant="bodyMedium"
                        style={[
                          styles.resolutionButtonText,
                          res?.action === 'link' &&
                            styles.resolutionButtonTextActive,
                        ]}
                        numberOfLines={1}
                      >
                        {linkedExercise
                          ? linkedExercise.name
                          : 'Vincular a existente'}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>

          <Button
            title={
              isCommitting
                ? 'Importando...'
                : unmatchedCount > 0
                ? `Resolva ${unmatchedCount} ${
                    unmatchedCount === 1
                      ? 'exercício pendente'
                      : 'exercícios pendentes'
                  }`
                : 'Importar agora'
            }
            variant="primary"
            disabled={
              isCommitting ||
              isCreatingAll ||
              Boolean(creatingExerciseKey) ||
              unmatchedCount > 0
            }
            onPress={handleCommitImport}
            style={styles.primaryFullButton}
          />
        </ScrollView>
      )}

      {/* Sheet de vínculo com sugestões + busca rápida */}
      <BottomSheet
        visible={Boolean(linkingTarget)}
        onClose={() => setLinkingTarget(null)}
        title={`Vincular "${linkingTarget?.exercise.name ?? ''}"`}
        heightPercent={72}
      >
        <View style={styles.sheetBody}>
          <View style={styles.searchBox}>
            <Search size={16} color={colors.textMuted} strokeWidth={2} />
            <TextInput
              value={librarySearch}
              onChangeText={setLibrarySearch}
              placeholder="Buscar na biblioteca..."
              placeholderTextColor={colors.textMuted}
              style={styles.searchInput}
              autoCorrect={false}
            />
          </View>

          <ScrollView
            style={styles.sheetList}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {linkingTarget?.match.status === 'unmatched' &&
              linkingTarget.match.suggestions.length > 0 &&
              !librarySearch.trim() && (
                <View style={styles.suggestionsGroup}>
                  <Text
                    variant="labelSmall"
                    color="secondary"
                    style={styles.sheetSectionLabel}
                  >
                    Sugestões parecidas
                  </Text>
                  {linkingTarget.match.suggestions.map((sug) => (
                    <Pressable
                      key={sug.exerciseId}
                      onPress={() =>
                        handleLinkExistingExercise(
                          linkingTarget,
                          sug.exerciseId,
                          sug.name
                        )
                      }
                      style={({ pressed }) => [
                        styles.libraryOption,
                        pressed && styles.buttonPressed,
                      ]}
                      accessible={true}
                      accessibilityRole="button"
                    >
                      <View style={styles.libraryOptionText}>
                        <Text variant="bodyMedium" style={styles.optionName}>
                          {sug.name}
                        </Text>
                        {sug.muscleGroup ? (
                          <Text variant="bodySmall" color="secondary">
                            {sug.muscleGroup}
                            {sug.equipment ? ` · ${sug.equipment}` : ''}
                          </Text>
                        ) : null}
                      </View>
                      <Check
                        size={16}
                        color={colors.primary}
                        strokeWidth={2}
                      />
                    </Pressable>
                  ))}
                </View>
              )}

            <Text
              variant="labelSmall"
              color="secondary"
              style={styles.sheetSectionLabel}
            >
              Biblioteca de exercícios
            </Text>
            {filteredLibraryForSheet.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => {
                  if (!linkingTarget) return;
                  handleLinkExistingExercise(linkingTarget, item.id, item.name);
                }}
                style={({ pressed }) => [
                  styles.libraryOption,
                  pressed && styles.buttonPressed,
                ]}
                accessible={true}
                accessibilityRole="button"
              >
                <View style={styles.libraryOptionText}>
                  <Text variant="bodyMedium" style={styles.optionName}>
                    {item.name}
                  </Text>
                  {item.muscleGroup ? (
                    <Text variant="bodySmall" color="secondary">
                      {item.muscleGroup}
                      {item.equipment ? ` · ${item.equipment}` : ''}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </BottomSheet>

      <Toast
        visible={toastVisible}
        message={toastMessage}
        type={toastType}
        onDismiss={() => setToastVisible(false)}
      />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    paddingHorizontal: spacing.margin,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl * 2,
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.surfaceContainer,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing.md,
    gap: spacing.md,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: radii.sm,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardHeaderText: {
    flex: 1,
    gap: 4,
  },
  cardTitle: {
    color: colors.onSurface,
    fontWeight: '600',
  },
  secondaryActionButton: {
    minHeight: 48,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceContainerHigh,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  secondaryActionText: {
    color: colors.primary,
    fontWeight: '600',
  },
  buttonPressed: {
    opacity: 0.85,
  },
  inputLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  inlinePillButton: {
    minHeight: 36,
    paddingHorizontal: spacing.sm + 4,
    borderRadius: radii.pill,
    backgroundColor: colors.primaryContainer,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  inlinePillText: {
    color: colors.primary,
    fontWeight: '600',
  },
  jsonInput: {
    minHeight: 168,
    maxHeight: 260,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceContainerLow,
    color: colors.onSurface,
    padding: spacing.md,
    fontSize: 13,
    lineHeight: 19,
  },
  errorCard: {
    backgroundColor: colors.surfaceContainer,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.error,
    padding: spacing.md,
    gap: 6,
  },
  errorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: 2,
  },
  errorTitle: {
    color: colors.error,
    fontWeight: '600',
  },
  errorItem: {
    color: colors.onSurface,
  },
  primaryFullButton: {
    minHeight: 50,
    width: '100%',
  },
  summaryText: {
    color: colors.onSurface,
    fontWeight: '700',
  },
  conflictCard: {
    backgroundColor: colors.surfaceContainer,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.primary,
    padding: spacing.md,
    gap: spacing.sm,
  },
  conflictTitle: {
    color: colors.primary,
    fontWeight: '700',
  },
  segmentRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  segmentButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  segmentButtonActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  segmentText: {
    color: colors.onSurface,
    fontWeight: '600',
  },
  segmentTextActive: {
    color: colors.onPrimary,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.xs,
    flexWrap: 'wrap',
  },
  createAllButton: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  createAllButtonText: {
    color: colors.onPrimary,
    fontWeight: '700',
    fontSize: 13,
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  resolutionButtonPrimary: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  exerciseList: {
    gap: spacing.sm,
  },
  matchedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceContainer,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
  },
  matchedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceContainerHigh,
  },
  matchedBadgeText: {
    color: colors.success,
    fontWeight: '600',
  },
  matchedName: {
    flex: 1,
    color: colors.onSurface,
    fontWeight: '500',
  },
  unmatchedCard: {
    backgroundColor: colors.surfaceContainer,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.primary,
    padding: spacing.md,
    gap: spacing.md,
  },
  unmatchedTopRow: {
    gap: 4,
  },
  unmatchedBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    backgroundColor: colors.primaryContainer,
    marginBottom: 2,
  },
  unmatchedBadgeText: {
    color: colors.primary,
    fontWeight: '600',
  },
  unmatchedName: {
    color: colors.onSurface,
    fontWeight: '600',
  },
  resolutionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  resolutionButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceContainerHigh,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
  },
  resolutionButtonActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  resolutionButtonText: {
    color: colors.onSurface,
    fontWeight: '600',
    flexShrink: 1,
  },
  resolutionButtonTextActive: {
    color: colors.onPrimary,
  },
  sheetBody: {
    gap: spacing.md,
    maxHeight: 440,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceContainerLow,
    paddingHorizontal: spacing.md,
  },
  searchInput: {
    flex: 1,
    color: colors.onSurface,
    fontSize: 15,
  },
  sheetList: {
    maxHeight: 340,
  },
  suggestionsGroup: {
    marginBottom: spacing.md,
    gap: spacing.xs,
  },
  sheetSectionLabel: {
    marginBottom: spacing.xs,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  libraryOption: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
  },
  libraryOptionText: {
    flex: 1,
    gap: 2,
  },
    optionName: {
      color: colors.onSurface,
      fontWeight: '500',
    },
  });
