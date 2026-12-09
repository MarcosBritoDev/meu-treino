import React, { useState, useCallback } from 'react';
import {
  View,
  ScrollView,
  StyleSheet,
  Pressable,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, useFocusEffect, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ArrowLeft,
  Dumbbell,
  Clock,
  Layers,
  CheckCircle,
  Activity,
  Trophy,
  AlertCircle,
  RotateCcw,
  StickyNote,
  MoreVertical,
  Pencil,
  Trash2,
} from 'lucide-react-native';
import { RootStackParamList } from '../navigation/types';
import { radii, fontFamilies, spacing, withAlpha, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { Text } from '../ui/Text';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { BottomSheet } from '../ui/BottomSheet';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Toast } from '../ui/Toast';
import { triggerHaptic } from '../ui/haptics';
import { getExpoDb } from '../db/client';
import { deleteCompletedSession } from '../db/sessions';
import {
  calcularVolume,
  formatDecimalBR,
  formatWeight,
  isSetInVolume,
  getSetDisplayLabel,
  Unit,
} from '../domain/sessionMath';

type RouteParams = RouteProp<RootStackParamList, 'SessionDetail'>;
type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

interface SessionDetailData {
  id: string;
  name: string;
  startedAt: number;
  endedAt: number | null;
  workoutId: string | null;
  note: string | null;
  totalVolume: number;
  totalSets: number;
  durationMin: number;
}

interface CompletedSetDetail {
  id: string;
  sessionExerciseId: string;
  index: number;
  weight: number;
  reps: number;
  rpe: number | null;
  isWarmup: boolean;
  type: string;
  isPrWeight: boolean;
  isPrVolume: boolean;
  completedAt: number | null;
}

interface SessionExerciseDetail {
  id: string;
  exerciseName: string;
  muscleGroup: string;
  equipment: string;
  targetSets: number;
  repMin: number;
  repMax: number;
  note: string | null;
  hasPr: boolean;
  sets: CompletedSetDetail[];
}

/**
 * Formata minutos em padrão fitness compacto (ex: "45 min", "1h", "1h 15min").
 */
const formatDuration = (min: number): string => {
  if (min < 60) {
    return `${min} min`;
  }
  const hours = Math.floor(min / 60);
  const remainingMin = min % 60;
  if (remainingMin === 0) {
    return `${hours}h`;
  }
  return `${hours}h ${remainingMin}min`;
};

export const SessionDetailScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteParams>();
  const insets = useSafeAreaInsets();
  const sessionId = route.params?.sessionId;
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const [session, setSession] = useState<SessionDetailData | null>(null);
  const [exercises, setExercises] = useState<SessionExerciseDetail[]>([]);
  const [averageRpe, setAverageRpe] = useState<number | null>(null);
  const [unit, setUnit] = useState<Unit>('kg');
  const [hasError, setHasError] = useState(false);

  // Estados de menu e exclusão
  const [menuVisible, setMenuVisible] = useState(false);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  const loadSessionData = useCallback(() => {
    if (!sessionId) return;
    setHasError(false);
    try {
      const rawDb = getExpoDb();

      try {
        rawDb.runSync(`ALTER TABLE sessions ADD COLUMN note TEXT;`);
      } catch {}

      // 1. Unidade de medida preferida do usuário (kg ou lb)
      const sRows = rawDb.getAllSync<{ unit: string }>(
        'SELECT unit FROM settings WHERE id = 1 LIMIT 1'
      );
      const currentUnit = (sRows.length > 0 && sRows[0].unit ? sRows[0].unit : 'kg') as Unit;
      setUnit(currentUnit);

      // 2. Metadados da sessão
      const sessRows = rawDb.getAllSync<{
        id: string;
        name_snapshot: string;
        started_at: number;
        ended_at: number | null;
        workout_id: string | null;
        note: string | null;
      }>(
        `SELECT id, name_snapshot, started_at, ended_at, workout_id, note
         FROM sessions
         WHERE id = ?`,
        [sessionId]
      );

      if (sessRows.length === 0) {
        setHasError(true);
        return;
      }

      const s = sessRows[0];
      const durationMs = Math.max(60000, (s.ended_at || Date.now()) - s.started_at);
      const durationMin = Math.max(1, Math.round(durationMs / 60000));

      // 3. Exercícios da sessão (ordenados pela posição)
      const exRows = rawDb.getAllSync<{
        id: string;
        exerciseName: string;
        muscleGroup: string;
        equipment: string;
        targetSets: number;
        repMin: number;
        repMax: number;
        note: string | null;
      }>(
        `SELECT 
          se.id,
          e.name AS exerciseName,
          e.muscle_group AS muscleGroup,
          e.equipment,
          se.target_sets AS targetSets,
          se.rep_min AS repMin,
          se.rep_max AS repMax,
          se.note
         FROM session_exercises se
         JOIN exercises e ON e.id = se.exercise_id
         WHERE se.session_id = ?
         ORDER BY se.position ASC`,
        [sessionId]
      );

      // 4. Séries registradas dos exercícios da sessão
      const allSetRows = rawDb.getAllSync<{
        id: string;
        session_exercise_id: string;
        index: number;
        weight: number;
        reps: number;
        rpe: number | null;
        is_warmup: number;
        type: string;
        is_pr_weight: number;
        is_pr_volume: number;
        completed_at: number | null;
      }>(
        `SELECT 
          st.id,
          st.session_exercise_id,
          st."index",
          st.weight,
          st.reps,
          st.rpe,
          st.is_warmup,
          st.type,
          st.is_pr_weight,
          st.is_pr_volume,
          st.completed_at
         FROM session_exercises se
         JOIN sets st ON st.session_exercise_id = se.id
         WHERE se.session_id = ?
         ORDER BY se.position ASC, st."index" ASC`,
        [sessionId]
      );

      // Agrupar séries por session_exercise_id
      const setsByExId = new Map<string, CompletedSetDetail[]>();
      for (const r of allSetRows) {
        const list = setsByExId.get(r.session_exercise_id) || [];
        list.push({
          id: r.id,
          sessionExerciseId: r.session_exercise_id,
          index: r.index,
          weight: r.weight,
          reps: r.reps,
          rpe: r.rpe !== null && r.rpe > 0 ? r.rpe : null,
          isWarmup: Boolean(r.is_warmup),
          type: r.type || (Boolean(r.is_warmup) ? 'warmup' : 'normal'),
          isPrWeight: Boolean(r.is_pr_weight),
          isPrVolume: Boolean(r.is_pr_volume),
          completedAt: r.completed_at,
        });
        setsByExId.set(r.session_exercise_id, list);
      }

      // 5. Volume total com exclusão de aquecimento e dobro para Halteres (regra oficial de domínio)
      let totalVolume = 0;
      let completedSetsCount = 0;

      const fullExercises: SessionExerciseDetail[] = exRows.map((ex) => {
        const exSets = setsByExId.get(ex.id) || [];
        totalVolume += calcularVolume(
          exSets.map((st) => ({
            weight: st.weight,
            reps: st.reps,
            isWarmup: st.isWarmup,
            type: st.type,
            completedAt: st.completedAt,
          })),
          ex.equipment
        );

        const nonWarmupCompleted = exSets.filter(
          (st) =>
            st.completedAt !== null &&
            isSetInVolume({ type: st.type, isWarmup: st.isWarmup })
        );
        completedSetsCount += nonWarmupCompleted.length;

        // PR válido apenas fora de aquecimento e drop
        const hasPr = exSets.some(
          (st) =>
            (st.isPrWeight || st.isPrVolume) &&
            st.type !== 'warmup' &&
            st.type !== 'drop'
        );

        return {
          ...ex,
          hasPr,
          sets: exSets,
        };
      });

      if (completedSetsCount === 0) {
        completedSetsCount = fullExercises.reduce((sum, ex) => sum + ex.targetSets, 0);
      }

      // 6. Esforço médio (RPE de histórico legado, se houver registros válidos)
      const validRpes = allSetRows
        .filter((r) => r.rpe !== null && r.rpe > 0)
        .map((r) => r.rpe as number);
      const avgRpe =
        validRpes.length > 0
          ? Number((validRpes.reduce((a, b) => a + b, 0) / validRpes.length).toFixed(1))
          : null;
      setAverageRpe(avgRpe);

      setSession({
        id: s.id,
        name: s.name_snapshot,
        startedAt: s.started_at,
        endedAt: s.ended_at,
        workoutId: s.workout_id,
        note: s.note?.trim() || null,
        totalVolume,
        totalSets: completedSetsCount,
        durationMin,
      });

      setExercises(fullExercises);
    } catch (err) {
      console.warn('Erro ao carregar detalhes da sessão:', err);
      setHasError(true);
    }
  }, [sessionId]);

  useFocusEffect(
    useCallback(() => {
      loadSessionData();
    }, [loadSessionData])
  );

  const formatDate = (timestamp?: number) => {
    if (!timestamp) return '';
    return new Date(timestamp).toLocaleDateString('pt-BR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  };

  const handleConfirmDelete = useCallback(() => {
    if (!session) return;
    try {
      deleteCompletedSession(session.id);
      setDeleteModalVisible(false);
      triggerHaptic('success');
      navigation.goBack();
    } catch (err) {
      console.warn('Erro ao excluir sessão:', err);
      setDeleteModalVisible(false);
      triggerHaptic('error');
      setToastMessage('Não foi possível excluir a sessão');
      setToastVisible(true);
    }
  }, [session, navigation]);

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* CABEÇALHO ERGONÔMICO (TOUCH TARGET >= 48DP) */}
      <View style={styles.header}>
        <Pressable
          onPress={() => {
            triggerHaptic('light');
            navigation.goBack();
          }}
          style={({ pressed }) => [styles.backButton, pressed && styles.buttonPressed]}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Voltar"
        >
          <ArrowLeft size={22} color={colors.onSurface} strokeWidth={2} />
        </Pressable>

        <Text variant="headline" style={styles.headerTitle}>
          Detalhes da sessão
        </Text>

        {!hasError && session ? (
          <Pressable
            onPress={() => {
              triggerHaptic('light');
              setMenuVisible(true);
            }}
            style={({ pressed }) => [styles.backButton, pressed && styles.buttonPressed]}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Opções da sessão"
          >
            <MoreVertical size={20} color={colors.onSurface} strokeWidth={2} />
          </Pressable>
        ) : (
          <View style={styles.headerSpacer} pointerEvents="none" />
        )}
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(36, insets.bottom + 24) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* ESTADO DE ERRO AMIGÁVEL COM BOTÃO RECARREGAR */}
        {hasError ? (
          <Card variant="surface" style={styles.errorCard}>
            <AlertCircle size={38} color={colors.error} strokeWidth={2} />
            <View style={styles.errorInfo}>
              <Text variant="headline" style={styles.errorTitle}>
                Não foi possível carregar os dados
              </Text>
              <Text variant="bodySmall" color="secondary" style={styles.errorSubtitle}>
                Ocorreu uma falha ao ler os registros desta sessão no banco de dados local.
              </Text>
            </View>
            <Pressable
              onPress={() => {
                triggerHaptic('light');
                loadSessionData();
              }}
              style={({ pressed }) => [
                styles.retryButton,
                pressed && styles.buttonPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Tentar novamente"
            >
              <RotateCcw size={16} color={colors.onSurface} strokeWidth={2} />
              <Text variant="bodyMedium" style={styles.retryButtonText}>
                Tentar novamente
              </Text>
            </Pressable>
          </Card>
        ) : (
          <>
            {/* HERO SECTION COMPACTA: SEM BLOCO VAZIO DE RPE */}
            <View style={styles.heroSection}>
              <View style={styles.badgeRow}>
                {/* Badge Concluído com Soft Mint Green do DESIGN.md */}
                <View style={styles.statusBadge}>
                  <CheckCircle size={14} color={colors.success} strokeWidth={2.4} />
                  <Text variant="labelSmall" style={styles.statusText}>
                    Sessão concluída
                  </Text>
                </View>

                {/* Chip compacto e neutro de RPE legado (somente quando há dados gravados) */}
                {averageRpe !== null && (
                  <View style={styles.rpeChip}>
                    <Text variant="labelSmall" tabular style={styles.rpeChipText}>
                      RPE médio {formatDecimalBR(averageRpe)}
                    </Text>
                  </View>
                )}
              </View>

              <Text variant="displayMedium" style={styles.sessionName}>
                {session?.name || 'Sessão de treino'}
              </Text>
              <Text variant="bodySmall" color="secondary" tabular style={styles.dateSubtitle}>
                {formatDate(session?.endedAt || session?.startedAt)} · Duração {formatDuration(session?.durationMin ?? 0)}
              </Text>
            </View>

            {/* NOTA GERAL DA SESSÃO (EXIBIDA QUANDO PREENCHIDA) */}
            {Boolean(session?.note) && (
              <Card variant="surface" style={styles.sessionNoteCard}>
                <View style={styles.sessionNoteRow}>
                  <StickyNote
                    size={15}
                    color={colors.onSurfaceVariant}
                    strokeWidth={2}
                    style={styles.sessionNoteIcon}
                  />
                  <Text variant="bodySmall" style={styles.sessionNoteText}>
                    {session?.note}
                  </Text>
                </View>
              </Card>
            )}

            {/* GRADE 2x2 CANÔNICA DE MÉTRICAS (CONSISTÊNCIA COM WORKOUTSUMMARYSCREEN, SEM TRUNCAR EM 360PX) */}
            <View style={styles.metricsGrid}>
              {/* Card 1: Volume total */}
              <Card
                variant="surface"
                style={styles.metricCard}
                accessibilityLabel={`Volume total: ${Math.round(session?.totalVolume ?? 0).toLocaleString('pt-BR')} ${unit}`}
              >
                <View style={styles.metricCardHeader}>
                  <Text variant="labelSmall" color="secondary">
                    Volume total
                  </Text>
                  <Dumbbell size={18} color={colors.onSurfaceVariant} strokeWidth={2} />
                </View>
                <View style={styles.metricCardBottom}>
                  <Text variant="headline" tabular color="coral" style={styles.metricLargeNumber}>
                    {Math.round(session?.totalVolume ?? 0).toLocaleString('pt-BR')}{' '}
                    <Text variant="bodySmall" color="secondary">
                      {unit}
                    </Text>
                  </Text>
                  <Text variant="labelSmall" color="secondary">
                    Volume acumulado
                  </Text>
                </View>
              </Card>

              {/* Card 2: Séries concluídas */}
              <Card
                variant="surface"
                style={styles.metricCard}
                accessibilityLabel={`Séries: ${session?.totalSets ?? 0} concluídas`}
              >
                <View style={styles.metricCardHeader}>
                  <Text variant="labelSmall" color="secondary">
                    Séries
                  </Text>
                  <Layers size={18} color={colors.onSurfaceVariant} strokeWidth={2} />
                </View>
                <View style={styles.metricCardBottom}>
                  <Text variant="headline" tabular style={styles.metricLargeNumber}>
                    {session?.totalSets ?? 0}
                  </Text>
                  <Text variant="labelSmall" color="secondary">
                    séries concluídas
                  </Text>
                </View>
              </Card>

              {/* Card 3: Tempo total */}
              <Card
                variant="surface"
                style={styles.metricCard}
                accessibilityLabel={`Tempo total: ${formatDuration(session?.durationMin ?? 0)}`}
              >
                <View style={styles.metricCardHeader}>
                  <Text variant="labelSmall" color="secondary">
                    Tempo
                  </Text>
                  <Clock size={18} color={colors.onSurfaceVariant} strokeWidth={2} />
                </View>
                <View style={styles.metricCardBottom}>
                  <Text variant="headline" tabular style={styles.metricLargeNumber}>
                    {formatDuration(session?.durationMin ?? 0)}
                  </Text>
                  <Text variant="labelSmall" color="secondary">
                    Duração total
                  </Text>
                </View>
              </Card>

              {/* Card 4: Exercícios */}
              <Card
                variant="surface"
                style={styles.metricCard}
                accessibilityLabel={`Exercícios: ${exercises.length} ${exercises.length === 1 ? 'exercício realizado' : 'exercícios realizados'}`}
              >
                <View style={styles.metricCardHeader}>
                  <Text variant="labelSmall" color="secondary">
                    Exercícios
                  </Text>
                  <Activity size={18} color={colors.onSurfaceVariant} strokeWidth={2} />
                </View>
                <View style={styles.metricCardBottom}>
                  <Text variant="headline" tabular style={styles.metricLargeNumber}>
                    {exercises.length}
                  </Text>
                  <Text variant="labelSmall" color="secondary">
                    {exercises.length === 1 ? 'exercício realizado' : 'exercícios realizados'}
                  </Text>
                </View>
              </Card>
            </View>

            {/* LISTA DE EXERCÍCIOS E SÉRIES REAIS (PADRÃO SETTABLE, SEM CARDCEPTION) */}
            <View style={styles.exercisesSection}>
              <View style={styles.sectionHeaderRow}>
                <Text variant="headline" style={styles.sectionTitle}>
                  Exercícios realizados
                </Text>
                <Text variant="labelSmall" tabular color="secondary">
                  {exercises.length} {exercises.length === 1 ? 'exercício' : 'exercícios'}
                </Text>
              </View>

              {exercises.map((ex, idx) => (
                <Card key={ex.id} variant="surface" style={styles.exerciseCard}>
                  {/* Cabeçalho do exercício */}
                  <View style={styles.exerciseHeader}>
                    <View style={styles.exerciseHeaderLeft}>
                      <View style={styles.exerciseIndexBox}>
                        <Text variant="labelSmall" tabular style={styles.exerciseIndexText}>
                          {String(idx + 1).padStart(2, '0')}
                        </Text>
                      </View>
                      <View style={styles.exerciseTitleCol}>
                        <Text
                          variant="bodyMedium"
                          style={styles.exerciseNameText}
                          numberOfLines={1}
                        >
                          {ex.exerciseName}
                        </Text>
                        <Text variant="bodySmall" color="secondary" numberOfLines={1}>
                          {ex.muscleGroup} • {ex.equipment}
                        </Text>
                      </View>
                    </View>

                    {ex.hasPr && (
                      <View style={styles.exercisePrBadge}>
                        <Trophy size={12} color={colors.pr} strokeWidth={2.4} />
                        <Text variant="labelSmall" style={styles.exercisePrBadgeText}>
                          PR
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Nota do exercício (exibida quando preenchida) */}
                  {Boolean(ex.note?.trim()) && (
                    <View style={styles.exerciseNoteRow}>
                      <StickyNote
                        size={12}
                        color={colors.onSurfaceVariant}
                        strokeWidth={2}
                        style={styles.exerciseNoteIcon}
                      />
                      <Text variant="bodySmall" color="secondary" style={styles.exerciseNoteText}>
                        {ex.note?.trim()}
                      </Text>
                    </View>
                  )}

                  {/* Tabela compacta das séries */}
                  {(() => {
                    const visibleSets = ex.sets;

                    if (visibleSets.length === 0) {
                      return (
                        <View style={styles.emptySetsNotice}>
                          <Text variant="bodySmall" color="secondary">
                            Nenhuma série registrada
                          </Text>
                        </View>
                      );
                    }

                    return (
                      <View style={styles.setsTable}>
                        {/* Cabeçalho tabular */}
                        <View style={styles.tableHeaderRow}>
                          <Text style={[styles.tableColHeader, styles.colSerie]}>Série</Text>
                          <Text style={[styles.tableColHeader, styles.colWeight]}>Carga</Text>
                          <Text style={[styles.tableColHeader, styles.colReps]}>Reps</Text>
                          <Text style={[styles.tableColHeader, styles.colDetail]}>
                            Detalhes
                          </Text>
                        </View>

                        {/* Linhas das séries */}
                        {visibleSets.map((set, sIdx) => {
                          const setBadgeLabel = getSetDisplayLabel(visibleSets, sIdx);
                          const setType = set.type || (set.isWarmup ? 'warmup' : 'normal');
                          const isCompleted = set.completedAt !== null;
                          const isPr =
                            (set.isPrWeight || set.isPrVolume) &&
                            setType !== 'warmup' &&
                            setType !== 'drop';

                          return (
                            <View
                              key={set.id}
                              style={[
                                styles.setRow,
                                !isCompleted && styles.setRowIncomplete,
                                sIdx === visibleSets.length - 1 && styles.setRowLast,
                              ]}
                            >
                              {/* 1. Badge da série */}
                              <View style={styles.colSerie}>
                                <View
                                  style={[
                                    styles.setBadge,
                                    !isCompleted
                                      ? styles.setBadgeIncomplete
                                      : setType === 'warmup'
                                        ? styles.setBadgeWarmup
                                        : setType === 'drop'
                                          ? styles.setBadgeDrop
                                          : setType === 'failure'
                                            ? styles.setBadgeFailure
                                            : styles.setBadgeNormal,
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.setBadgeText,
                                      !isCompleted
                                        ? styles.setBadgeTextIncomplete
                                        : setType === 'warmup'
                                          ? styles.setBadgeTextWarmup
                                          : setType === 'drop'
                                            ? styles.setBadgeTextDrop
                                            : setType === 'failure'
                                              ? styles.setBadgeTextFailure
                                              : styles.setBadgeTextNormal,
                                    ]}
                                  >
                                    {setBadgeLabel}
                                  </Text>
                                </View>
                              </View>

                              {/* 2. Carga */}
                              <View style={styles.colWeight}>
                                <Text
                                  variant="numberSmall"
                                  tabular
                                  style={[styles.cellNumber, !isCompleted && styles.cellMuted]}
                                >
                                  {formatWeight(set.weight, unit)}
                                  <Text variant="labelSmall" color="secondary">
                                    {' '}{unit}
                                  </Text>
                                </Text>
                              </View>

                              {/* 3. Repetições */}
                              <View style={styles.colReps}>
                                <Text
                                  variant="numberSmall"
                                  tabular
                                  style={[styles.cellNumber, !isCompleted && styles.cellMuted]}
                                >
                                  {set.reps}
                                  <Text variant="labelSmall" color="secondary">
                                    {' '}reps
                                  </Text>
                                </Text>
                              </View>

                              {/* 4. Detalhes */}
                              <View style={styles.colDetail}>
                                {!isCompleted ? (
                                  <Text variant="labelSmall" style={styles.incompleteTagText}>
                                    Não concluída
                                  </Text>
                                ) : isPr ? (
                                  <View style={styles.prPill}>
                                    <Trophy size={11} color={colors.pr} strokeWidth={2.4} />
                                    <Text variant="labelSmall" tabular style={styles.prPillText}>
                                      {set.isPrWeight ? 'PR carga' : 'PR volume'}
                                    </Text>
                                  </View>
                                ) : set.rpe !== null ? (
                                  <Text variant="labelSmall" tabular color="secondary">
                                    RPE {formatDecimalBR(set.rpe)}
                                  </Text>
                                ) : setType === 'drop' ? (
                                  <Text variant="labelSmall" style={styles.dropTagText}>
                                    Drop set
                                  </Text>
                                ) : (
                                  <Text variant="bodySmall" color="muted">
                                    —
                                  </Text>
                                )}
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    );
                  })()}
                </Card>
              ))}
            </View>
          </>
        )}
      </ScrollView>

      {/* MENU DISCRETO DA SESSÃO */}
      <BottomSheet
        visible={menuVisible}
        onClose={() => setMenuVisible(false)}
        title="Opções da sessão"
      >
        <View style={styles.sheetMenuList}>
          <Pressable
            onPress={() => {
              if (!session) return;
              triggerHaptic('light');
              setMenuVisible(false);
              navigation.navigate('EditSession', { sessionId: session.id });
            }}
            style={({ pressed }) => [
              styles.sheetMenuItem,
              pressed && styles.sheetMenuItemPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Editar sessão"
          >
            <View style={styles.sheetMenuIconWrap}>
              <Pencil size={18} color={colors.onSurface} strokeWidth={2} />
            </View>
            <View style={styles.sheetMenuTextCol}>
              <Text variant="bodyMedium" style={styles.sheetMenuTitle}>
                Editar sessão
              </Text>
              <Text variant="bodySmall" color="secondary">
                Corrigir duração, nota, cargas ou repetições
              </Text>
            </View>
          </Pressable>

          <Pressable
            onPress={() => {
              triggerHaptic('light');
              setMenuVisible(false);
              setDeleteModalVisible(true);
            }}
            style={({ pressed }) => [
              styles.sheetMenuItem,
              styles.sheetMenuItemDanger,
              pressed && styles.sheetMenuItemPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Excluir sessão"
          >
            <View style={[styles.sheetMenuIconWrap, styles.sheetMenuIconDanger]}>
              <Trash2 size={18} color={colors.error} strokeWidth={2} />
            </View>
            <View style={styles.sheetMenuTextCol}>
              <Text variant="bodyMedium" style={styles.sheetMenuTitleDanger}>
                Excluir sessão
              </Text>
              <Text variant="bodySmall" color="secondary">
                Remover permanentemente do histórico e recalcular recordes
              </Text>
            </View>
          </Pressable>
        </View>
      </BottomSheet>

      {/* CONFIRMAÇÃO DE EXCLUSÃO */}
      <ConfirmModal
        visible={deleteModalVisible}
        title="Excluir sessão?"
        description="Esta ação não pode ser desfeita e atualizará seus gráficos e recordes."
        confirmLabel="Excluir sessão"
        cancelLabel="Cancelar"
        isDanger
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          triggerHaptic('light');
          setDeleteModalVisible(false);
        }}
      />

      <Toast
        visible={toastVisible}
        message={toastMessage}
        type="success"
        onDismiss={() => setToastVisible(false)}
      />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
  },
  backButton: {
    width: 48,
    height: 48,
    minWidth: 48,
    minHeight: 48,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontFamily: fontFamilies.outfitBold,
    color: colors.onSurface,
  },
  headerSpacer: {
    width: 48,
    height: 48,
    minWidth: 48,
    minHeight: 48,
  },
  scrollContent: {
    padding: 16,
    gap: 20,
  },
  heroSection: {
    gap: 6,
    paddingTop: 4,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 2,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: withAlpha(colors.success, 0.15),
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: withAlpha(colors.success, 0.25),
  },
  statusText: {
    color: colors.success,
    fontSize: 12,
    fontFamily: fontFamilies.dmSansMedium,
  },
  rpeChip: {
    backgroundColor: colors.surfaceContainerHigh,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  rpeChipText: {
    color: colors.onSurfaceVariant,
    fontSize: 12,
    fontFamily: fontFamilies.dmSansMedium,
    fontVariant: ['tabular-nums'],
  },
  sessionName: {
    fontSize: 26,
    fontFamily: fontFamilies.outfitBold,
    color: colors.onSurface,
    letterSpacing: -0.3,
  },
  dateSubtitle: {
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.gutter,
  },
  metricCard: {
    flexBasis: '47.5%',
    flexGrow: 1,
    minWidth: 140,
    gap: 10,
    justifyContent: 'space-between',
  },
  metricCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  metricCardBottom: {
    gap: 4,
  },
  metricLargeNumber: {
    fontSize: 22,
    fontFamily: fontFamilies.outfitBold,
    fontVariant: ['tabular-nums'],
  },
  exercisesSection: {
    gap: 12,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  sectionTitle: {
    fontSize: 18,
    fontFamily: fontFamilies.outfitBold,
    color: colors.onSurface,
  },
  exerciseCard: {
    padding: 14,
    borderRadius: radii.card,
    gap: 12,
  },
  exerciseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  exerciseHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
    paddingRight: 8,
  },
  exerciseIndexBox: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surfaceContainerHighest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exerciseIndexText: {
    fontSize: 12,
    fontFamily: fontFamilies.outfitBold,
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  exerciseTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  exerciseNameText: {
    fontSize: 15,
    fontFamily: fontFamilies.outfitSemiBold,
    color: colors.onSurface,
  },
  exercisePrBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: withAlpha(colors.pr, 0.15),
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: withAlpha(colors.pr, 0.3),
  },
  exercisePrBadgeText: {
    color: colors.pr,
    fontSize: 11,
    fontFamily: fontFamilies.dmSansMedium,
  },
  setsTable: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
  },
  tableColHeader: {
    fontSize: 11,
    fontFamily: fontFamilies.dmSansMedium,
    color: colors.textMuted,
  },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: withAlpha(colors.outlineVariant, 0.6),
  },
  setRowIncomplete: {
    opacity: 0.55,
  },
  setRowLast: {
    borderBottomWidth: 0,
  },
  colSerie: {
    width: 38,
    alignItems: 'flex-start',
  },
  colWeight: {
    flex: 1.2,
    alignItems: 'flex-start',
  },
  colReps: {
    flex: 1,
    alignItems: 'flex-start',
  },
  colDetail: {
    flex: 1.4,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  colDetailEdit: {
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colDetailEditHeader: {
    width: 44,
    textAlign: 'center',
  },
  cellNumber: {
    color: colors.onSurface,
  },
  cellMuted: {
    color: colors.textMuted,
  },
  setBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setBadgeNormal: {
    backgroundColor: colors.surfaceContainerHighest,
  },
  setBadgeTextNormal: {
    color: colors.onSurface,
  },
  setBadgeWarmup: {
    backgroundColor: withAlpha(colors.primary, 0.12),
  },
  setBadgeTextWarmup: {
    color: colors.primary,
  },
  setBadgeDrop: {
    backgroundColor: withAlpha(colors.primary, 0.18),
  },
  setBadgeTextDrop: {
    color: colors.primary,
  },
  setBadgeFailure: {
    backgroundColor: withAlpha(colors.error, 0.15),
  },
  setBadgeTextFailure: {
    color: colors.error,
  },
  setBadgeIncomplete: {
    backgroundColor: colors.transparent,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  setBadgeTextIncomplete: {
    color: colors.textMuted,
  },
  setBadgeText: {
    fontSize: 11,
    fontFamily: fontFamilies.outfitBold,
    fontVariant: ['tabular-nums'],
  },
  prPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: withAlpha(colors.pr, 0.15),
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  prPillText: {
    fontSize: 11,
    fontFamily: fontFamilies.dmSansMedium,
    color: colors.pr,
    fontVariant: ['tabular-nums'],
  },
  dropTagText: {
    fontSize: 11,
    fontFamily: fontFamilies.dmSansMedium,
    color: colors.primary,
  },
  incompleteTagText: {
    fontSize: 11,
    fontFamily: fontFamilies.dmSansMedium,
    color: colors.textMuted,
  },
  emptySetsNotice: {
    paddingVertical: 10,
    paddingHorizontal: 4,
    alignItems: 'center',
  },
  errorCard: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 14,
  },
  errorInfo: {
    alignItems: 'center',
    gap: 6,
  },
  errorTitle: {
    fontSize: 18,
    fontFamily: fontFamilies.outfitBold,
    color: colors.onSurface,
    textAlign: 'center',
  },
  errorSubtitle: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  retryButton: {
    height: 48,
    minHeight: 48,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
    marginTop: 4,
  },
  retryButtonText: {
    fontSize: 14,
    fontFamily: fontFamilies.dmSansMedium,
    color: colors.onSurface,
  },
  buttonPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.97 }],
  },
  flexOne: {
    flex: 1,
  },
  editErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: withAlpha(colors.error, 0.4),
    backgroundColor: withAlpha(colors.error, 0.1),
  },
  editErrorText: {
    flex: 1,
    color: colors.error,
    fontSize: 13,
  },
  editMetaCard: {
    padding: 14,
    gap: 14,
  },
  editFieldGroup: {
    gap: 8,
  },
  durationStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  durationStepBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  durationInputBox: {
    flex: 1,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    paddingHorizontal: 12,
  },
  durationInput: {
    minWidth: 48,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
    fontSize: 18,
    fontFamily: fontFamilies.outfitBold,
    fontVariant: ['tabular-nums'],
    color: colors.onSurface,
    paddingVertical: 0,
  },
  noteTextArea: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  setInlineInput: {
    width: '90%',
    height: 40,
    backgroundColor: colors.surfaceContainerHigh,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    paddingHorizontal: 8,
    paddingVertical: 0,
    fontSize: 15,
    lineHeight: 20,
    fontFamily: fontFamilies.outfitBold,
    fontVariant: ['tabular-nums'],
    color: colors.onSurface,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  removeSetBtn: {
    width: 34,
    height: 34,
    borderRadius: radii.pill,
    backgroundColor: withAlpha(colors.error, 0.12),
    alignItems: 'center',
    justifyContent: 'center',
  },
  editFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
    backgroundColor: colors.background,
  },
  editFooterBtn: {
    flex: 1,
  },
  editFooterBtnPrimary: {
    flex: 1.4,
  },
  sheetMenuList: {
    gap: 10,
    paddingBottom: 8,
  },
  sheetMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  sheetMenuItemDanger: {
    borderColor: withAlpha(colors.error, 0.25),
    backgroundColor: withAlpha(colors.error, 0.06),
  },
  sheetMenuItemPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.98 }],
  },
  sheetMenuIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surfaceContainerHighest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetMenuIconDanger: {
    backgroundColor: withAlpha(colors.error, 0.14),
  },
  sheetMenuTextCol: {
    flex: 1,
    gap: 2,
  },
  sheetMenuTitle: {
    fontFamily: fontFamilies.outfitSemiBold,
    color: colors.onSurface,
  },
  sheetMenuTitleDanger: {
    fontFamily: fontFamilies.outfitSemiBold,
    color: colors.error,
  },
  sessionNoteCard: {
    padding: 14,
  },
  sessionNoteRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  sessionNoteIcon: {
    marginTop: 2,
    flexShrink: 0,
  },
  sessionNoteText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: colors.onSurface,
  },
  exerciseNoteRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  exerciseNoteIcon: {
    marginTop: 2,
    flexShrink: 0,
  },
  exerciseNoteText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: colors.onSurfaceVariant,
  },
});
