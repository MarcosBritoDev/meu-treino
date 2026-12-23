import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  ScrollView,
  StyleSheet,
  Pressable,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  Settings,
  Play,
  Check,
  Dumbbell,
  Clock,
  Repeat,
  ChevronRight,
  PlusCircle,
  ShieldCheck,
  Weight,
  Zap,
  Moon,
  FolderArchive,
  X,
  Footprints,
} from 'lucide-react-native';
import { RootStackParamList } from '../navigation/types';
import { radii, fontFamilies, withAlpha, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { Text } from '../ui/Text';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { triggerHaptic } from '../ui/haptics';
import { EmptyHomeIllustration } from '../ui/illustrations/EmptyHomeIllustration';
import { ConfirmModal } from '../ui/ConfirmModal';
import { getHomeScreenData, HomeScreenData } from '../db/home';
import {
  startWorkoutSession,
  createWorkoutFromPopularTemplate,
} from '../db/workouts';
import { getExpoDb } from '../db/client';
import {
  BreakUIToggle,
  getInitialDevFixtureMode,
  persistDevFixtureMode,
} from '../dev/BreakUIToggle';
import type { DevFixtureMode } from '../dev/activeSessionFixtures';
import { getHomeFixture } from '../dev/homeFixtures';
import { useSettingsStore } from '../store/useSettingsStore';
import { shouldRemindBackup } from '../db/backup';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

const ActiveSessionElapsedText = React.memo(function ActiveSessionElapsedText({
  initialSeconds,
  style,
}: {
  initialSeconds: number;
  style: StyleProp<TextStyle>;
}) {
  const [elapsedSeconds, setElapsedSeconds] = useState(initialSeconds);

  useEffect(() => {
    setElapsedSeconds(initialSeconds);
  }, [initialSeconds]);

  useEffect(() => {
    const interval = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const mins = Math.floor(elapsedSeconds / 60);
  const secs = elapsedSeconds % 60;
  const formatted =
    mins >= 60
      ? `${Math.floor(mins / 60)}h ${mins % 60}m`
      : `${mins}m ${String(secs).padStart(2, '0')}s`;

  return (
    <Text variant="headline" style={style} tabular>
      {formatted}
    </Text>
  );
});

export const HomeScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const [devFixtureMode, setDevFixtureMode] = useState<DevFixtureMode>(() =>
    getInitialDevFixtureMode('live')
  );
  const [data, setData] = useState<HomeScreenData | null>(null);
  const [discardModalVisible, setDiscardModalVisible] = useState(false);
  const [backupReminderDismissed, setBackupReminderDismissed] = useState(false);
  const lastBackupAt = useSettingsStore((s) => s.lastBackupAt);

  const handleChangeDevFixture = useCallback((next: DevFixtureMode) => {
    setDevFixtureMode(next);
    persistDevFixtureMode(next);
  }, []);

  // Recarrega os dados da tela sempre que ganha foco (ao voltar de outra tela)
  const loadData = useCallback(() => {
    try {
      const homeData =
        __DEV__ && devFixtureMode !== 'live'
          ? getHomeFixture(devFixtureMode)
          : getHomeScreenData();
      setData(homeData);
    } catch (err) {
      console.warn('Erro ao carregar dados do Início:', err);
    }
  }, [devFixtureMode]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  // Linha compacta de exercícios para prévia discreta no card herói (máx. 1 linha)
  const exercisesSummaryLine = useMemo(() => {
    const exercises = data?.recommendedWorkout?.exercises;
    if (!exercises || exercises.length === 0) return null;
    const names = exercises.map((e) => e.name);
    if (names.length <= 2) {
      return names.join(' e ');
    }
    return `${names.slice(0, 2).join(', ')} e +${names.length - 2}`;
  }, [data?.recommendedWorkout?.exercises]);

  // Iniciar treino recomendado
  const handleStartRecommendedWorkout = () => {
    if (!data?.recommendedWorkout) return;
    triggerHaptic('medium');
    const sessionId = startWorkoutSession(
      data.recommendedWorkout.id,
      data.recommendedWorkout.name
    );
    navigation.navigate('ActiveSession', {
      sessionId,
      workoutId: data.recommendedWorkout.id,
    });
  };

  // Iniciar sessão livre avulsa (Estado 4.2: abre treino em andamento vazio)
  const handleStartFreeWorkout = () => {
    triggerHaptic('medium');
    const sessionId = startWorkoutSession(undefined, 'Treino avulso');
    navigation.navigate('ActiveSession', {
      sessionId,
    });
  };

  // Criar treino a partir de modelo popular (Estado 4.2)
  const handleSelectPopularTemplate = (type: 'superior_a' | 'pernas_core') => {
    triggerHaptic('medium');
    const workoutId = createWorkoutFromPopularTemplate(type);
    navigation.navigate('EditWorkout', {
      workoutId,
    });
  };

  // Continuar treino ativo
  const handleContinueActiveSession = () => {
    if (!data?.activeSession) return;
    triggerHaptic('light');
    navigation.navigate('ActiveSession', {
      sessionId: data.activeSession.id,
      workoutId: data.activeSession.workoutId || undefined,
    });
  };

  // Descartar treino em andamento
  const handleConfirmDiscardSession = () => {
    if (!data?.activeSession) return;
    try {
      const rawDb = getExpoDb();
      rawDb.runSync(
        `UPDATE sessions SET status = 'discarded', ended_at = ? WHERE id = ?`,
        [Date.now(), data.activeSession.id]
      );
      triggerHaptic('medium');
      setDiscardModalVisible(false);
      loadData();
    } catch (err) {
      console.warn('Erro ao descartar sessão ativa:', err);
    }
  };

  const displayName = data?.userName || 'Atleta';
  const showEmptyState =
    !data?.activeSession && (!data?.hasActiveGroup || !data?.recommendedWorkout);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      {/* 1. CABEÇALHO */}
      <View style={styles.header}>
        <Text variant="labelSmall" style={styles.headerBrand}>
          Início
        </Text>
        <Pressable
          onPress={() => {
            triggerHaptic('light');
            navigation.navigate('Ajustes');
          }}
          style={styles.settingsButton}
          accessibilityRole="button"
          accessibilityLabel="Abrir Ajustes"
        >
          <Settings size={22} color={colors.onSurfaceVariant} strokeWidth={2} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(48, insets.bottom + 28) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* DATA E SAUDAÇÃO REAL */}
        <View style={styles.greetingContainer}>
          <Text variant="bodySmall" style={styles.dateText}>
            {data?.formattedDate || 'Hoje'}
          </Text>
          <Text variant="headline" style={styles.greetingTitle}>
            {data?.greeting || 'Olá'}, {displayName}
          </Text>
        </View>

        {showEmptyState ? (
          /* ================================================================
             ESTADO 4.2: INÍCIO SEM TREINO (QUANDO NÃO HÁ GRUPO COM TREINOS)
             ================================================================ */
          <>
            {/* CARTÃO GRANDE COM EMPTY STATE */}
            <Card variant="surface" style={styles.emptyCard}>
              <View style={styles.emptyGlow} pointerEvents="none" />

              {/* ILUSTRAÇÃO COM SELO "PAUSA" (Tonal plano sem sombra / sem cor âmbar PR) */}
              <View style={styles.emptyIllustrationWrapper}>
                <EmptyHomeIllustration size={130} />
                <View style={styles.pauseBadge}>
                  <Moon size={13} color={colors.onSurfaceVariant} strokeWidth={2} fill={colors.onSurfaceVariant} />
                  <Text variant="labelSmall" style={styles.pauseBadgeText}>
                    Pausa
                  </Text>
                </View>
              </View>

              <Text variant="headline" style={styles.emptyTitle}>
                Nenhum treino para hoje
              </Text>
              <Text variant="bodyMedium" style={styles.emptySubtitle}>
                Monte sua rotina semanal ou inicie uma sessão rápida avulsa.
              </Text>

              {/* BOTÕES DE AÇÃO */}
              <View style={styles.emptyActions}>
                <Button
                  title="Montar primeiro treino"
                  variant="primary"
                  icon={<PlusCircle size={20} color={colors.onPrimary} strokeWidth={2.2} />}
                  onPress={() => {
                    triggerHaptic('medium');
                    navigation.navigate('MainTabs', { screen: 'Treinos' });
                  }}
                  style={styles.emptyPrimaryButton}
                />

                <Pressable
                  onPress={handleStartFreeWorkout}
                  style={styles.emptyFreeButton}
                  accessibilityRole="button"
                  accessibilityLabel="Iniciar sessão livre avulsa"
                >
                  <Play size={17} color={colors.onSurfaceVariant} fill={colors.onSurfaceVariant} />
                  <Text variant="bodyMedium" style={styles.emptyFreeText}>
                    Iniciar sessão livre avulsa
                  </Text>
                </Pressable>
              </View>
            </Card>

            {/* CARTÃO DE DICA: DICA VOLT · PRIVACIDADE TOTAL */}
            <View style={styles.dicaVoltCard}>
              <View style={styles.dicaVoltIconCircle}>
                <ShieldCheck size={20} color={colors.primary} strokeWidth={2} />
              </View>
              <View style={styles.dicaVoltContent}>
                <View style={styles.dicaVoltHeader}>
                  <Text variant="labelSmall" style={styles.dicaVoltTag}>
                    Dica Volt
                  </Text>
                  <View style={styles.dicaVoltDot} />
                  <Text variant="labelSmall" style={styles.dicaVoltTitle}>
                    Privacidade total
                  </Text>
                </View>
                <Text variant="bodySmall" style={styles.dicaVoltDescription}>
                  Seus registros e cargas são salvos 100% offline no dispositivo. Sem necessidade de sinal de academia para progredir.
                </Text>
              </View>
            </View>

            {/* SEÇÃO: IDEIAS POPULARES PARA INICIAR */}
            <View style={styles.popularSection}>
              <View style={styles.popularHeaderRow}>
                <Text variant="labelSmall" style={styles.popularSectionTitle}>
                  Ideias populares para iniciar
                </Text>
                <Pressable
                  onPress={() => {
                    triggerHaptic('light');
                    navigation.navigate('MainTabs', { screen: 'Treinos' });
                  }}
                  style={styles.headerLinkButton}
                  accessibilityRole="button"
                  accessibilityLabel="Ver modelos de treino"
                >
                  <Text variant="labelSmall" style={styles.viewTemplatesLink}>
                    Ver modelos
                  </Text>
                </Pressable>
              </View>

              <View style={styles.popularGrid}>
                {/* MODELO 1: SUPERIOR A */}
                <Pressable
                  onPress={() => handleSelectPopularTemplate('superior_a')}
                  style={({ pressed }) => [
                    styles.popularCard,
                    pressed && styles.popularCardPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Criar modelo Superior A: Peito, ombros e tríceps"
                >
                  <View style={styles.popularCardTop}>
                    <Text variant="bodyLarge" style={styles.popularCardTitle}>
                      Superior A
                    </Text>
                    <Dumbbell size={20} color={colors.primary} strokeWidth={2} />
                  </View>
                  <Text variant="labelSmall" style={styles.popularCardSubtitle}>
                    Peito, ombros e tríceps
                  </Text>
                  <View style={styles.popularCardDecoration} pointerEvents="none" />
                </Pressable>

                {/* MODELO 2: PERNAS E CORE (Ícone em Coral vivo, preservando âmbar apenas para PR) */}
                <Pressable
                  onPress={() => handleSelectPopularTemplate('pernas_core')}
                  style={({ pressed }) => [
                    styles.popularCard,
                    pressed && styles.popularCardPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Criar modelo Pernas e core: Quadríceps e panturrilha"
                >
                  <View style={styles.popularCardTop}>
                    <Text variant="bodyLarge" style={styles.popularCardTitle}>
                      Pernas e core
                    </Text>
                    <Zap size={20} color={colors.primary} strokeWidth={2} />
                  </View>
                  <Text variant="labelSmall" style={styles.popularCardSubtitle}>
                    Quadríceps e panturrilha
                  </Text>
                  <View style={styles.popularCardDecoration} pointerEvents="none" />
                </Pressable>
              </View>
            </View>
          </>
        ) : (
          /* ================================================================
             ESTADO 4.1: INÍCIO COM TREINO RECOMENDADO OU EM ANDAMENTO
             ================================================================ */
          <>
            {data?.activeSession ? (
              /* CARTÃO: TREINO EM ANDAMENTO */
              <Card variant="highlight" style={styles.heroCard}>
                <View style={styles.heroGlow} pointerEvents="none" />
                <View style={styles.heroContent}>
                  <View style={styles.activeSessionChip}>
                    <View style={styles.pulsingDot} />
                    <Text variant="labelSmall" style={styles.activeSessionChipText}>
                      Treino em andamento
                    </Text>
                  </View>

                  <Text variant="headline" style={styles.heroTitle} numberOfLines={2}>
                    {data.activeSession.name}
                  </Text>

                  <View style={styles.activeTimerRow}>
                    <Clock size={16} color={colors.primary} strokeWidth={2} />
                    <Text variant="bodyMedium" style={styles.activeTimerLabel}>
                      Tempo decorrido:
                    </Text>
                    <ActiveSessionElapsedText
                      initialSeconds={data.activeSession.elapsedSeconds}
                      style={styles.activeTimerValue}
                    />
                  </View>

                  <Button
                    title="Continuar treino"
                    variant="primary"
                    icon={<Play size={22} color={colors.onPrimary} fill={colors.onPrimary} />}
                    onPress={handleContinueActiveSession}
                    style={styles.heroPrimaryButton}
                  />

                  <Pressable
                    onPress={() => setDiscardModalVisible(true)}
                    style={styles.heroSecondaryLink}
                    accessibilityRole="button"
                    accessibilityLabel="Descartar treino em andamento"
                  >
                    <Text variant="bodySmall" style={styles.heroSecondaryLinkText}>
                      Descartar este treino
                    </Text>
                  </Pressable>
                </View>
              </Card>
            ) : data?.recommendedWorkout ? (
              /* CARTÃO: RECOMENDADO PARA HOJE (Compacto <= 340dp, Zero Cardception) */
              <Card variant="surface" style={styles.heroCard}>
                <View style={styles.heroGlow} pointerEvents="none" />
                <View style={styles.heroContent}>
                  {/* Linha Superior: Chip Recomendado + Indicador de Ciclo Tabular */}
                  <View style={styles.heroTopRow}>
                    <View style={styles.recommendedChip}>
                      <View style={styles.pulsingDot} />
                      <Text variant="labelSmall" style={styles.recommendedChipText}>
                        Recomendado para hoje
                      </Text>
                    </View>

                    <Text variant="labelSmall" style={styles.cycleText} tabular>
                      {data.recommendedWorkout.cycleIndex} de {data.recommendedWorkout.cycleTotal} no ciclo
                    </Text>
                  </View>

                  {/* Barra Slim de Segmentos de Ciclo */}
                  <View style={styles.cycleBarRow}>
                    {Array.from({ length: data.recommendedWorkout.cycleTotal }).map((_, idx) => (
                      <View
                        key={idx}
                        style={[
                          styles.cycleBarSegment,
                          idx < data.recommendedWorkout!.cycleIndex
                            ? styles.cycleBarSegmentActive
                            : styles.cycleBarSegmentInactive,
                        ]}
                      />
                    ))}
                  </View>

                  {/* Título & Músculos Alvo (Sem badge redundante) */}
                  <Pressable
                    onPress={() => {
                      triggerHaptic('light');
                      navigation.navigate('EditWorkout', {
                        workoutId: data.recommendedWorkout!.id,
                      });
                    }}
                    style={styles.heroTitlesBlock}
                    accessibilityRole="button"
                    accessibilityLabel={`Abrir prévia de ${data.recommendedWorkout.name}`}
                  >
                    <Text variant="headline" style={styles.heroTitle} numberOfLines={1}>
                      {data.recommendedWorkout.name}
                    </Text>
                    <Text variant="bodySmall" style={styles.heroSubtitle}>
                      {data.recommendedWorkout.targetMuscles} · Grupo {data.recommendedWorkout.groupName}
                    </Text>
                  </Pressable>

                  {/* Trio de Métricas em Outfit Tabular SEM CARDCEPTION (sem borda/fundo aninhado) */}
                  <View style={styles.metricsRow}>
                    <View style={styles.metricColumn}>
                      <Text variant="headline" style={styles.metricBigNumber} tabular>
                        {data.recommendedWorkout.exerciseCount}
                      </Text>
                      <Text variant="labelSmall" style={styles.metricSmallLabel}>
                        exercícios
                      </Text>
                    </View>

                    <View style={styles.metricDivider} />

                    <View style={styles.metricColumn}>
                      <Text variant="headline" style={styles.metricBigNumber} tabular>
                        {data.recommendedWorkout.totalSets}
                      </Text>
                      <Text variant="labelSmall" style={styles.metricSmallLabel}>
                        séries
                      </Text>
                    </View>

                    <View style={styles.metricDivider} />

                    <View style={styles.metricColumn}>
                      <View style={styles.metricUnitRow}>
                        <Text variant="headline" style={styles.metricBigNumber} tabular>
                          {data.recommendedWorkout.estimatedDurationMin}
                        </Text>
                        <Text variant="labelSmall" style={styles.metricUnitText}>
                          min
                        </Text>
                      </View>
                      <Text variant="labelSmall" style={styles.metricSmallLabel}>
                        duração
                      </Text>
                    </View>
                  </View>

                  {/* Prévia de Exercícios em No Máximo 1 Linha Discreta */}
                  {exercisesSummaryLine && (
                    <Pressable
                      onPress={() => {
                        triggerHaptic('light');
                        navigation.navigate('EditWorkout', {
                          workoutId: data.recommendedWorkout!.id,
                        });
                      }}
                      style={styles.heroExerciseLine}
                      accessibilityRole="button"
                      accessibilityLabel={`Exercícios: ${exercisesSummaryLine}. Toque para abrir prévia.`}
                    >
                      <Dumbbell size={14} color={colors.onSurfaceVariant} strokeWidth={1.75} />
                      <Text variant="bodySmall" color="secondary" numberOfLines={1} style={styles.heroExerciseLineText}>
                        {exercisesSummaryLine}
                      </Text>
                      <ChevronRight size={14} color={colors.onSurfaceVariant} strokeWidth={1.75} />
                    </Pressable>
                  )}

                  {/* Botão Primário 56px Iniciar treino (Garantidamente visível acima da dobra) */}
                  <Button
                    title="Iniciar treino"
                    variant="primary"
                    icon={<Play size={22} color={colors.onPrimary} fill={colors.onPrimary} />}
                    onPress={handleStartRecommendedWorkout}
                    style={styles.heroPrimaryButton}
                  />

                  {/* Link Secundário: Ver ou alterar exercícios com touch target >= 48dp */}
                  <Pressable
                    onPress={() => {
                      triggerHaptic('light');
                      navigation.navigate('EditWorkout', {
                        workoutId: data.recommendedWorkout!.id,
                      });
                    }}
                    style={styles.heroSecondaryLink}
                    accessibilityRole="button"
                    accessibilityLabel="Ver ou alterar exercícios"
                  >
                    <Text variant="bodyMedium" style={styles.heroSecondaryLinkText}>
                      Ver ou alterar exercícios
                    </Text>
                  </Pressable>
                </View>
              </Card>
            ) : null}

            {/* SEÇÃO "SUA SEMANA" (Sem aperto em 360px: círculos 34dp e respiro generoso) */}
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <Text variant="headline" style={styles.sectionTitle}>
                  Sua semana
                </Text>
                <Pressable
                  onPress={() => {
                    triggerHaptic('light');
                    navigation.navigate('MainTabs', { screen: 'Progresso' });
                  }}
                  hitSlop={6}
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel="Ver calendário mensal e consistência em Progresso"
                  style={({ pressed }) => [
                    styles.weekBadge,
                    pressed && { transform: [{ scale: 0.96 }], opacity: 0.85 },
                  ]}
                >
                  <Text variant="labelSmall" style={styles.weekBadgeText} tabular>
                    {data?.weekStatus
                      ? `${data.weekStatus.completedCount} de ${data.weekStatus.frequencyGoal} treinos`
                      : '0 de 5 treinos'}
                  </Text>
                  <ChevronRight size={13} color={colors.primaryText} strokeWidth={2.2} />
                </Pressable>
              </View>

              {/* 7 CÍRCULOS SEG A DOM */}
              <View style={styles.weekCirclesContainer}>
                {data?.weekStatus?.days.map((day) => {
                  const isCompleted = day.hasCompletedWorkout;
                  const isToday = day.isToday;

                  return (
                    <View key={day.index} style={styles.dayColumn}>
                      <View
                        style={[
                          styles.dayCircle,
                          isCompleted && styles.dayCircleCompleted,
                          !isCompleted && isToday && styles.dayCircleToday,
                          !isCompleted && !isToday && styles.dayCircleDefault,
                        ]}
                      >
                        {isCompleted ? (
                          <Check size={18} color={colors.onPrimary} strokeWidth={3} />
                        ) : (
                          <Text
                            variant="labelSmall"
                            tabular
                            style={[
                              styles.dayNumberText,
                              isToday && styles.dayNumberTextToday,
                            ]}
                          >
                            {day.dayOfMonth}
                          </Text>
                        )}
                      </View>
                      <Text
                        variant="labelSmall"
                        style={[
                          styles.dayLabelText,
                          isToday && styles.dayLabelTextToday,
                        ]}
                      >
                        {day.label}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>

            {/* SEÇÃO "ÚLTIMO TREINO" */}
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <Text variant="headline" style={styles.sectionTitle}>
                  Último treino
                </Text>
                {data?.lastCompletedSession && (
                  <Pressable
                    onPress={() => {
                      triggerHaptic('light');
                      navigation.navigate('SessionDetail', {
                        sessionId: data.lastCompletedSession!.id,
                      });
                    }}
                    style={styles.headerLinkButton}
                    accessibilityRole="button"
                    accessibilityLabel="Ver detalhes do último treino"
                  >
                    <Text variant="labelSmall" style={styles.detailsLinkText}>
                      Detalhes
                    </Text>
                  </Pressable>
                )}
              </View>

              {data?.lastCompletedSession ? (
                <Pressable
                  onPress={() => {
                    triggerHaptic('light');
                    navigation.navigate('SessionDetail', {
                      sessionId: data.lastCompletedSession!.id,
                    });
                  }}
                  style={({ pressed }) => [
                    styles.lastSessionCard,
                    pressed && { opacity: 0.9, transform: [{ scale: 0.99 }] },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Último treino: ${data.lastCompletedSession.name}`}
                >
                  <View style={styles.lastSessionLeft}>
                    <View style={styles.lastSessionIconCircle}>
                      <Dumbbell size={22} color={colors.primary} strokeWidth={2} />
                    </View>
                    <View style={styles.lastSessionInfo}>
                      <View style={styles.lastSessionTitleRow}>
                        <Text variant="bodyLarge" style={styles.lastSessionTitle} numberOfLines={1}>
                          {data.lastCompletedSession.name}
                        </Text>
                        <View style={styles.lastSessionDot} />
                        <Text variant="labelSmall" style={styles.lastSessionDate}>
                          {data.lastCompletedSession.relativeDate}
                        </Text>
                      </View>

                      <View style={styles.lastSessionMetricsRow}>
                        <View style={styles.lastSessionMetricItem}>
                          <Weight size={13} color={colors.onSurfaceVariant} strokeWidth={2} />
                          <Text variant="labelSmall" style={styles.lastSessionMetricText} tabular>
                            {data.lastCompletedSession.totalVolumeText}
                          </Text>
                        </View>
                        <View style={styles.lastSessionMetricItem}>
                          <Clock size={13} color={colors.onSurfaceVariant} strokeWidth={2} />
                          <Text variant="labelSmall" style={styles.lastSessionMetricText} tabular>
                            {data.lastCompletedSession.durationMin} min
                          </Text>
                        </View>
                        <View style={styles.lastSessionMetricItem}>
                          <Repeat size={13} color={colors.onSurfaceVariant} strokeWidth={2} />
                          <Text variant="labelSmall" style={styles.lastSessionMetricText} tabular>
                            {data.lastCompletedSession.totalSets} séries
                          </Text>
                        </View>
                      </View>
                    </View>
                  </View>

                  <View style={styles.lastSessionChevron}>
                    <ChevronRight size={18} color={colors.onSurfaceVariant} strokeWidth={2} />
                  </View>
                </Pressable>
              ) : (
                <Card variant="surface" style={styles.noLastSessionCard}>
                  <Text variant="bodySmall" style={styles.noLastSessionText}>
                    Nenhum treino concluído ainda. Inicie seu primeiro treino acima!
                  </Text>
                </Card>
              )}
            </View>

            {!backupReminderDismissed &&
              shouldRemindBackup(lastBackupAt, data?.completedSessionsCount ?? 0) && (
                <Pressable
                  onPress={() => {
                    triggerHaptic('light');
                    navigation.navigate('Backup');
                  }}
                  style={({ pressed }) => [
                    styles.backupBanner,
                    pressed && { opacity: 0.85 },
                  ]}
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel="Lembrete de backup: toque para exportar seus treinos"
                >
                  <View style={styles.backupBannerIcon}>
                    <FolderArchive size={16} color={colors.primary} strokeWidth={1.85} />
                  </View>
                  <View style={styles.backupBannerTexts}>
                    <Text variant="bodyMedium" style={styles.backupBannerTitle}>
                      Faça um backup dos seus treinos
                    </Text>
                    <Text variant="bodySmall" color="secondary" numberOfLines={1}>
                      {lastBackupAt === null
                        ? 'Você ainda não exportou seus dados locais.'
                        : 'Seu último backup tem mais de 15 dias.'}
                    </Text>
                  </View>
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      triggerHaptic('light');
                      setBackupReminderDismissed(true);
                    }}
                    hitSlop={8}
                    style={styles.backupBannerDismiss}
                    accessibilityRole="button"
                    accessibilityLabel="Dispensar lembrete de backup"
                  >
                    <X size={16} color={colors.onSurfaceVariant} strokeWidth={2} />
                  </Pressable>
                </Pressable>
              )}
          </>
        )}

        <Card
          variant="surface"
          style={styles.cardioCard}
          onPress={() => {
            triggerHaptic('light');
            navigation.navigate('CardioTracker', {
              workoutSessionId: data?.activeSession?.id,
            });
          }}
          accessibilityLabel="Registrar cardio por sensores"
        >
          <View style={styles.cardioRow}>
            <View style={styles.cardioIconBox}>
              <Footprints size={20} color={colors.primaryText} strokeWidth={2} />
            </View>
            <View style={styles.cardioTexts}>
              <Text variant="bodyLarge" style={styles.cardioTitle}>
                Registrar cardio
              </Text>
              <Text variant="bodySmall" color="muted">
                Esteira, escada ou bike por sensores
              </Text>
            </View>
            <ChevronRight size={18} color={colors.onSurfaceVariant} strokeWidth={2} />
          </View>
        </Card>
      </ScrollView>

      {/* MODAL DE CONFIRMAÇÃO PARA DESCARTAR TREINO EM ANDAMENTO */}
      <ConfirmModal
        visible={discardModalVisible}
        title="Descartar treino em andamento?"
        description="O progresso desta sessão não será salvo no histórico."
        confirmLabel="Descartar"
        cancelLabel="Continuar treinando"
        isDanger={true}
        onConfirm={handleConfirmDiscardSession}
        onCancel={() => setDiscardModalVisible(false)}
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
  header: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: withAlpha(colors.onSurface, 0.05),
  },
  headerBrand: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onSurfaceVariant,
    letterSpacing: 0.5,
  },
  settingsButton: {
    minWidth: 48,
    minHeight: 48,
    width: 48,
    height: 48,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerLinkButton: {
    minHeight: 48,
    minWidth: 48,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 16,
  },
  greetingContainer: {
    gap: 2,
  },
  dateText: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
    fontWeight: '500',
  },
  greetingTitle: {
    fontSize: 26,
    fontFamily: fontFamilies.outfitBold,
    fontWeight: '700',
    color: colors.onSurface,
    letterSpacing: -0.5,
  },
  heroCard: {
    backgroundColor: colors.surfaceContainer,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: 18,
    overflow: 'hidden',
    position: 'relative',
  },
  heroGlow: {
    position: 'absolute',
    top: -60,
    right: -60,
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: withAlpha(colors.primary, 0.1),
  },
  heroContent: {
    gap: 12,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  recommendedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: withAlpha(colors.primary, 0.14),
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  recommendedChipText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '600',
  },
  activeSessionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: withAlpha(colors.primary, 0.18),
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  activeSessionChipText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  activeTimerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  activeTimerLabel: {
    fontSize: 14,
    color: colors.onSurfaceVariant,
  },
  activeTimerValue: {
    fontSize: 18,
    fontFamily: fontFamilies.outfitBold,
    fontWeight: '700',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  pulsingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary,
  },
  heroTitlesBlock: {
    gap: 2,
  },
  heroTitle: {
    fontSize: 24,
    fontFamily: fontFamilies.outfitBold,
    fontWeight: '700',
    color: colors.onSurface,
    letterSpacing: -0.4,
  },
  heroSubtitle: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
  },
  cycleText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    fontFamily: fontFamilies.outfitSemiBold,
    fontVariant: ['tabular-nums'],
  },
  cycleBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 4,
    width: '100%',
  },
  cycleBarSegment: {
    flex: 1,
    height: '100%',
    borderRadius: 2,
  },
  cycleBarSegmentActive: {
    backgroundColor: colors.primary,
  },
  cycleBarSegmentInactive: {
    backgroundColor: colors.surfaceContainerHigh,
  },
  /* Métricas em linha pura (Zero Cardception) */
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  metricColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricBigNumber: {
    fontSize: 22,
    fontFamily: fontFamilies.outfitBold,
    fontWeight: '700',
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
  },
  metricUnitRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 2,
  },
  metricUnitText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.onSurfaceVariant,
  },
  metricSmallLabel: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  metricDivider: {
    width: 1,
    height: 20,
    backgroundColor: colors.outlineVariant,
  },
  /* Prévia discreta de exercícios em 1 linha */
  heroExerciseLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  heroExerciseLineText: {
    flex: 1,
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  heroPrimaryButton: {
    height: 56,
    borderRadius: radii.pill,
    marginTop: 2,
  },
  heroSecondaryLink: {
    alignSelf: 'center',
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  heroSecondaryLinkText: {
    fontSize: 14,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },

  /* ESTADO 4.2: EMPTY STATE */
  emptyCard: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    paddingVertical: 28,
    paddingHorizontal: 20,
    alignItems: 'center',
    textAlign: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  emptyGlow: {
    position: 'absolute',
    top: -40,
    left: '50%',
    marginLeft: -90,
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: withAlpha(colors.primary, 0.06),
  },
  emptyIllustrationWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  pauseBadge: {
    position: 'absolute',
    bottom: 2,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.surfaceContainerHigh,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  pauseBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurface,
  },
  emptyTitle: {
    fontSize: 20,
    fontFamily: fontFamilies.outfitBold,
    fontWeight: '700',
    color: colors.onSurface,
    textAlign: 'center',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 14,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
    maxWidth: 280,
    marginBottom: 20,
    lineHeight: 20,
  },
  emptyActions: {
    width: '100%',
    alignItems: 'center',
    gap: 8,
  },
  emptyPrimaryButton: {
    width: '100%',
    maxWidth: 320,
    height: 52,
    borderRadius: radii.pill,
  },
  emptyFreeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  emptyFreeText: {
    fontSize: 14,
    color: colors.onSurfaceVariant,
    fontWeight: '500',
  },

  /* DICA VOLT */
  dicaVoltCard: {
    backgroundColor: colors.surfaceContainer,
    borderRadius: 18,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  dicaVoltIconCircle: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: withAlpha(colors.primary, 0.12),
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  dicaVoltContent: {
    flex: 1,
    gap: 4,
  },
  dicaVoltHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dicaVoltTag: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  dicaVoltDot: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.outlineVariant,
  },
  dicaVoltTitle: {
    color: colors.onSurfaceVariant,
    fontSize: 12,
    fontWeight: '500',
  },
  dicaVoltDescription: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
    lineHeight: 18,
  },

  /* IDEIAS POPULARES PARA INICIAR */
  popularSection: {
    gap: 8,
  },
  popularHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  popularSectionTitle: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.onSurfaceVariant,
  },
  viewTemplatesLink: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
  },
  popularGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  popularCard: {
    flex: 1,
    height: 112,
    backgroundColor: colors.surfaceContainer,
    borderRadius: 18,
    padding: 14,
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    overflow: 'hidden',
    position: 'relative',
  },
  popularCardPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
  },
  popularCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 1,
  },
  popularCardTitle: {
    fontSize: 15,
    fontFamily: fontFamilies.outfitBold,
    fontWeight: '700',
    color: colors.onSurface,
  },
  popularCardSubtitle: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    zIndex: 1,
    lineHeight: 16,
  },
  popularCardDecoration: {
    position: 'absolute',
    bottom: -16,
    right: -16,
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: withAlpha(colors.onSurface, 0.03),
  },

  /* SEÇÕES DO ESTADO 4.1 */
  sectionBlock: {
    gap: 12,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 19,
    fontFamily: fontFamilies.outfitBold,
    fontWeight: '700',
    color: colors.onSurface,
    letterSpacing: -0.3,
  },
  weekBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: withAlpha(colors.primary, 0.12),
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  weekBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
  },
  weekCirclesContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceContainerLow,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  dayColumn: {
    alignItems: 'center',
    gap: 6,
  },
  dayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircleCompleted: {
    backgroundColor: colors.primary,
  },
  dayCircleToday: {
    backgroundColor: colors.background,
    borderWidth: 2,
    borderColor: colors.primary,
  },
  dayCircleDefault: {
    backgroundColor: colors.surfaceContainerHigh,
  },
  dayNumberText: {
    fontSize: 12,
    fontFamily: fontFamilies.outfitSemiBold,
    color: colors.onSurfaceVariant,
    fontVariant: ['tabular-nums'],
  },
  dayNumberTextToday: {
    color: colors.primary,
    fontFamily: fontFamilies.outfitBold,
  },
  dayLabelText: {
    fontSize: 11,
    fontFamily: fontFamilies.dmSansMedium,
    color: colors.onSurfaceVariant,
  },
  dayLabelTextToday: {
    color: colors.primary,
    fontWeight: '700',
  },
  detailsLinkText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  lastSessionCard: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radii.card,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  lastSessionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    minWidth: 0,
  },
  lastSessionIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  lastSessionInfo: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  lastSessionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  lastSessionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.onSurface,
    flexShrink: 1,
  },
  lastSessionDot: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.outlineVariant,
  },
  lastSessionDate: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  lastSessionMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  lastSessionMetricItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  lastSessionMetricText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  lastSessionChevron: {
    width: 28,
    height: 28,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginLeft: 8,
  },
  noLastSessionCard: {
    padding: 16,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noLastSessionText: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
  backupBanner: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: withAlpha(colors.primary, 0.22),
  },
  backupBannerIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: withAlpha(colors.primary, 0.12),
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  backupBannerTexts: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  backupBannerTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurface,
  },
  backupBannerDismiss: {
    padding: 4,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  cardioCard: {
    marginTop: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  cardioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cardioIconBox: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    backgroundColor: withAlpha(colors.primary, 0.12),
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  cardioTexts: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  cardioTitle: {
    color: colors.onSurface,
    fontFamily: fontFamilies.dmSansMedium,
  },
});
