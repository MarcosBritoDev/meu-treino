import React, { useState, useCallback } from 'react';
import {
  View,
  ScrollView,
  StyleSheet,
  Pressable,
  BackHandler,
  TextInput,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  X,
  Check,
  Dumbbell,
  Timer,
  Layers,
  Trophy,
  TrendingUp,
  ClipboardList,
  AlertCircle,
  RotateCcw,
  StickyNote,
} from 'lucide-react-native';
import { RootStackParamList } from '../navigation/types';
import { radii, fontFamilies, spacing, withAlpha, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { Text } from '../ui/Text';
import { Card } from '../ui/Card';
import { triggerHaptic } from '../ui/haptics';
import { getExpoDb } from '../db/client';
import { calcularVolume, canGeneratePR, round2, type Unit } from '../domain/sessionMath';
import { formatarPeso, KG_TO_LB } from '../domain/weight';

export interface PrHistorySetRow {
  sessionId: string;
  sessionEndedAt: number | null;
  weight: number;
  type?: string | null;
  isWarmup?: boolean | null;
  completedAt: number | null;
}

/**
 * Calcula o delta em kg entre a carga recorde atual e a maior carga válida anterior.
 * Ignora aquecimento, drop sets, técnicas de micro-pausa, séries não concluídas,
 * a própria sessão e sessões com `ended_at >= sessionEndedAt`.
 */
export function computePrDiffKg(
  currentWeightKg: number,
  history: PrHistorySetRow[],
  currentSessionId: string,
  sessionEndedAt: number
): number | null {
  let prevMax: number | null = null;
  for (const row of history) {
    if (row.sessionId === currentSessionId) continue;
    if (row.sessionEndedAt === null || row.sessionEndedAt >= sessionEndedAt) continue;
    if (row.completedAt === null || row.completedAt === undefined) continue;
    if (row.isWarmup) continue;
    if (!canGeneratePR({ type: row.type ?? undefined, isWarmup: row.isWarmup })) continue;
    if (!Number.isFinite(row.weight) || row.weight <= 0) continue;
    if (prevMax === null || row.weight > prevMax) {
      prevMax = row.weight;
    }
  }
  if (prevMax === null) return null;
  const delta = currentWeightKg - prevMax;
  return delta > 0 ? round2(delta) : null;
}

/**
 * Formata o selo de delta de PR na unidade ativa ('kg' ou 'lb').
 */
export function formatPrDeltaLabel(
  diffKg: number | null,
  unit: Unit,
  isPrWeight: boolean
): string {
  if (diffKg !== null && diffKg > 0) {
    return `+${formatarPeso(diffKg, unit)} recorde`;
  }
  return isPrWeight ? 'Carga recorde' : 'Volume recorde';
}

/**
 * Converte volume total (armazenado em kg) para a unidade ativa e formata em pt-BR.
 */
export function formatVolumeDisplay(volumeKg: number, unit: Unit): string {
  const safeKg = Number.isFinite(volumeKg) ? volumeKg : 0;
  const value = unit === 'lb' ? safeKg * KG_TO_LB : safeKg;
  return Math.round(value).toLocaleString('pt-BR');
}

type RouteParams = RouteProp<RootStackParamList, 'WorkoutSummary'>;
type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

interface PRRecordItem {
  id: string;
  exerciseName: string;
  weight: number;
  reps: number;
  isPrWeight: boolean;
  isPrVolume: boolean;
  diffKg: number | null;
}

interface ExerciseLoadSummary {
  id: string;
  exerciseName: string;
  setsCount: number;
  maxWeight: number;
  peakReps: number;
  hasPr: boolean;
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

/**
 * Formata minutos para o subtítulo comemorativo (ex: "45 minutos", "1 hora", "1h e 15 min").
 */
const formatDurationProse = (min: number): string => {
  if (min < 60) {
    return `${min} ${min === 1 ? 'minuto' : 'minutos'}`;
  }
  const hours = Math.floor(min / 60);
  const remainingMin = min % 60;
  if (remainingMin === 0) {
    return `${hours} ${hours === 1 ? 'hora' : 'horas'}`;
  }
  return `${hours}h e ${remainingMin} min`;
};

export const WorkoutSummaryScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteParams>();
  const insets = useSafeAreaInsets();
  const sessionId = route.params?.sessionId;
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const [sessionName, setSessionName] = useState('Treino');
  const [durationMin, setDurationMin] = useState(0);
  const [totalVolume, setTotalVolume] = useState(0);
  const [volumeVariation, setVolumeVariation] = useState<number | null>(null);
  const [completedSets, setCompletedSets] = useState(0);
  const [plannedSets, setPlannedSets] = useState(0);
  const [avgRestS, setAvgRestS] = useState(90);
  const [unit, setUnit] = useState<Unit>('kg');
  const [records, setRecords] = useState<PRRecordItem[]>([]);
  const [exerciseLoads, setExerciseLoads] = useState<ExerciseLoadSummary[]>([]);
  const [sessionNote, setSessionNote] = useState('');
  const [hasError, setHasError] = useState(false);

  const persistSessionNote = useCallback(
    (noteText: string) => {
      if (!sessionId) return;
      try {
        const rawDb = getExpoDb();
        const trimmed = noteText.trim();
        rawDb.runSync(`UPDATE sessions SET note = ? WHERE id = ?`, [
          trimmed || null,
          sessionId,
        ]);
      } catch (err) {
        console.warn('Erro ao salvar nota da sessão:', err);
      }
    },
    [sessionId]
  );

  const handleFinish = useCallback(() => {
    persistSessionNote(sessionNote);
    triggerHaptic('medium');
    navigation.reset({
      index: 0,
      routes: [{ name: 'MainTabs' }],
    });
  }, [navigation, persistSessionNote, sessionNote]);

  // Interceptação nativa do botão e gesto de voltar do Android (Predictive Back)
  useFocusEffect(
    useCallback(() => {
      const onBackPress = () => {
        handleFinish();
        return true;
      };

      const subscription = BackHandler.addEventListener(
        'hardwareBackPress',
        onBackPress
      );

      return () => subscription.remove();
    }, [handleFinish])
  );

  const loadSessionData = useCallback(() => {
    if (!sessionId) return;
    setHasError(false);
    try {
      const rawDb = getExpoDb();

      // 1. Unidade de medida
      const sRows = rawDb.getAllSync<{ unit: string }>(
        'SELECT unit FROM settings WHERE id = 1 LIMIT 1'
      );
      const currentUnit: Unit = sRows[0]?.unit === 'lb' ? 'lb' : 'kg';
      setUnit(currentUnit);

      // 2. Informações da sessão
      const sessRows = rawDb.getAllSync<{
        workout_id: string | null;
        name_snapshot: string;
        started_at: number;
        ended_at: number | null;
        note?: string | null;
      }>(
        `SELECT workout_id, name_snapshot, started_at, ended_at, note FROM sessions WHERE id = ?`,
        [sessionId]
      );

      let currentWorkoutId: string | null = null;
      let sessionStartedAt = Date.now();
      let sessionEndedAt = Date.now();

      if (sessRows.length > 0) {
        const s = sessRows[0];
        setSessionName(s.name_snapshot);
        setSessionNote(s.note || '');
        currentWorkoutId = s.workout_id;
        sessionStartedAt = s.started_at;
        sessionEndedAt = s.ended_at || Date.now();
        const durMs = Math.max(60000, sessionEndedAt - sessionStartedAt);
        setDurationMin(Math.max(1, Math.round(durMs / 60000)));
      }

      // 3. Métricas de séries e volume total (em lote, sem N+1)
      const metricsRows = rawDb.getAllSync<{
        setsCount: number;
      }>(
        `SELECT 
          COUNT(st.id) AS setsCount
         FROM session_exercises se
         JOIN sets st ON st.session_exercise_id = se.id
         WHERE se.session_id = ? AND st.completed_at IS NOT NULL`,
        [sessionId]
      );

      // Volume total calculado com exclusão de aquecimento e contagem do par para Halteres
      const exVolRows = rawDb.getAllSync<{
        id: string;
        equipment: string;
      }>(
        `SELECT se.id, e.equipment
         FROM session_exercises se
         JOIN exercises e ON se.exercise_id = e.id
         WHERE se.session_id = ?`,
        [sessionId]
      );

      type SummarySetRow = {
        session_exercise_id: string;
        weight: number;
        reps: number;
        is_warmup: number;
        type?: string | null;
        completed_at: number | null;
      };

      const curSetsBySeId = new Map<string, SummarySetRow[]>();
      if (exVolRows.length > 0) {
        const seIds = exVolRows.map((ex) => ex.id);
        const placeholders = seIds.map(() => '?').join(', ');
        const allCurSetRows = rawDb.getAllSync<SummarySetRow>(
          `SELECT session_exercise_id, weight, reps, is_warmup, type, completed_at
           FROM sets
           WHERE session_exercise_id IN (${placeholders})`,
          seIds
        );
        for (const row of allCurSetRows) {
          const bucket = curSetsBySeId.get(row.session_exercise_id);
          if (bucket) {
            bucket.push(row);
          } else {
            curSetsBySeId.set(row.session_exercise_id, [row]);
          }
        }
      }

      let curVolume = 0;
      for (const ex of exVolRows) {
        const seSets = curSetsBySeId.get(ex.id) ?? [];
        curVolume += calcularVolume(
          seSets.map((r) => ({
            weight: r.weight,
            reps: r.reps,
            isWarmup: Boolean(r.is_warmup),
            type: r.type ?? undefined,
            completedAt: r.completed_at,
          })),
          ex.equipment
        );
      }

      const curSetsCount = metricsRows.length > 0 ? metricsRows[0].setsCount : 0;
      setTotalVolume(curVolume);
      setCompletedSets(curSetsCount);

      // 4. Séries planejadas (alvo) e descanso médio
      const planRows = rawDb.getAllSync<{
        totalPlannedSets: number;
        avgRest: number | null;
      }>(
        `SELECT 
          COALESCE(SUM(target_sets), 0) AS totalPlannedSets,
          AVG(rest_s) AS avgRest
         FROM session_exercises
         WHERE session_id = ?`,
        [sessionId]
      );

      if (planRows.length > 0) {
        setPlannedSets(planRows[0].totalPlannedSets || curSetsCount);
        setAvgRestS(planRows[0].avgRest ? Math.round(planRows[0].avgRest) : 90);
      }

      // 5. Comparativo com sessão anterior do mesmo treino (em lote, sem N+1)
      if (currentWorkoutId) {
        const prevSess = rawDb.getAllSync<{ id: string }>(
          `SELECT s.id
           FROM sessions s
           WHERE s.workout_id = ? AND s.status = 'completed' AND s.id != ? AND s.ended_at < ?
           ORDER BY s.ended_at DESC
           LIMIT 1`,
          [currentWorkoutId, sessionId, sessionEndedAt]
        );

        if (prevSess.length > 0) {
          const prevExRows = rawDb.getAllSync<{ id: string; equipment: string }>(
            `SELECT se.id, e.equipment
             FROM session_exercises se
             JOIN exercises e ON se.exercise_id = e.id
             WHERE se.session_id = ?`,
            [prevSess[0].id]
          );

          const prevSetsBySeId = new Map<string, SummarySetRow[]>();
          if (prevExRows.length > 0) {
            const prevSeIds = prevExRows.map((ex) => ex.id);
            const placeholders = prevSeIds.map(() => '?').join(', ');
            const allPrevSetRows = rawDb.getAllSync<SummarySetRow>(
              `SELECT session_exercise_id, weight, reps, is_warmup, type, completed_at
               FROM sets
               WHERE session_exercise_id IN (${placeholders})`,
              prevSeIds
            );
            for (const row of allPrevSetRows) {
              const bucket = prevSetsBySeId.get(row.session_exercise_id);
              if (bucket) {
                bucket.push(row);
              } else {
                prevSetsBySeId.set(row.session_exercise_id, [row]);
              }
            }
          }

          let prevVol = 0;
          for (const ex of prevExRows) {
            const seSets = prevSetsBySeId.get(ex.id) ?? [];
            prevVol += calcularVolume(
              seSets.map((r) => ({
                weight: r.weight,
                reps: r.reps,
                isWarmup: Boolean(r.is_warmup),
                type: r.type ?? undefined,
                completedAt: r.completed_at,
              })),
              ex.equipment
            );
          }

          if (prevVol > 0) {
            const diffPct = Math.round(((curVolume - prevVol) / prevVol) * 100);
            setVolumeVariation(diffPct);
          } else {
            setVolumeVariation(null);
          }
        } else {
          setVolumeVariation(null);
        }
      } else {
        setVolumeVariation(null);
      }

      // 6. Recordes da sessão (PRs) com busca em lote do histórico válido anterior
      const prRows = rawDb.getAllSync<{
        id: string;
        exercise_id: string;
        exerciseName: string;
        weight: number;
        reps: number;
        isPrWeight: number;
        isPrVolume: number;
      }>(
        `SELECT 
          st.id,
          se.exercise_id,
          e.name AS exerciseName,
          st.weight,
          st.reps,
          st.is_pr_weight AS isPrWeight,
          st.is_pr_volume AS isPrVolume
         FROM session_exercises se
         JOIN sets st ON st.session_exercise_id = se.id
         JOIN exercises e ON se.exercise_id = e.id
         WHERE se.session_id = ? 
           AND (st.is_pr_weight = 1 OR st.is_pr_volume = 1)
           AND st.is_warmup = 0
           AND COALESCE(LOWER(TRIM(st.type)), 'normal') IN ('normal', 'failure')
         ORDER BY st.completed_at ASC`,
        [sessionId]
      );

      const prevMaxByExerciseId = new Map<string, number>();
      const prExerciseIds = Array.from(new Set(prRows.map((r) => r.exercise_id)));
      if (prExerciseIds.length > 0) {
        const placeholders = prExerciseIds.map(() => '?').join(', ');
        const prevMaxRows = rawDb.getAllSync<{
          exercise_id: string;
          prevMax: number | null;
        }>(
          `SELECT se.exercise_id, MAX(st.weight) AS prevMax
           FROM sets st
           JOIN session_exercises se ON st.session_exercise_id = se.id
           JOIN sessions s ON se.session_id = s.id
           WHERE se.exercise_id IN (${placeholders})
             AND s.status = 'completed'
             AND s.id != ?
             AND s.ended_at IS NOT NULL
             AND s.ended_at < ?
             AND st.completed_at IS NOT NULL
             AND st.is_warmup = 0
             AND COALESCE(LOWER(TRIM(st.type)), 'normal') IN ('normal', 'failure')
           GROUP BY se.exercise_id`,
          [...prExerciseIds, sessionId, sessionEndedAt]
        );
        for (const row of prevMaxRows) {
          if (row.prevMax !== null && Number.isFinite(row.prevMax)) {
            prevMaxByExerciseId.set(row.exercise_id, row.prevMax);
          }
        }
      }

      const prList: PRRecordItem[] = prRows.map((r) => {
        const prevMax = prevMaxByExerciseId.get(r.exercise_id);
        let diffKg: number | null = null;
        if (prevMax !== undefined) {
          const delta = r.weight - prevMax;
          if (delta > 0) diffKg = round2(delta);
        }

        return {
          id: r.id,
          exerciseName: r.exerciseName,
          weight: r.weight,
          reps: r.reps,
          isPrWeight: Boolean(r.isPrWeight),
          isPrVolume: Boolean(r.isPrVolume),
          diffKg,
        };
      });
      setRecords(prList);

      // 7. Resumo das cargas por exercício (reaproveita séries carregadas em lote)
      const exGroupRows = rawDb.getAllSync<{
        id: string;
        exerciseName: string;
        setsCount: number;
        maxWeight: number;
        hasPr: number;
      }>(
        `SELECT 
          se.id,
          e.name AS exerciseName,
          COUNT(st.id) AS setsCount,
          COALESCE(MAX(st.weight), 0) AS maxWeight,
          MAX(CASE WHEN st.is_pr_weight = 1 OR st.is_pr_volume = 1 THEN 1 ELSE 0 END) AS hasPr
         FROM session_exercises se
         JOIN exercises e ON se.exercise_id = e.id
         LEFT JOIN sets st ON st.session_exercise_id = se.id AND st.completed_at IS NOT NULL
         WHERE se.session_id = ?
         GROUP BY se.id, se.position, e.name
         ORDER BY se.position ASC`,
        [sessionId]
      );

      const loadSummaries: ExerciseLoadSummary[] = exGroupRows.map((ex) => {
        const seSets = curSetsBySeId.get(ex.id) ?? [];
        let peakReps = 0;
        for (const st of seSets) {
          if (st.completed_at !== null && st.weight === ex.maxWeight && st.reps > peakReps) {
            peakReps = st.reps;
          }
        }

        return {
          id: ex.id,
          exerciseName: ex.exerciseName,
          setsCount: ex.setsCount,
          maxWeight: ex.maxWeight,
          peakReps,
          hasPr: Boolean(ex.hasPr),
        };
      });
      setExerciseLoads(loadSummaries);
    } catch (err) {
      console.warn('Erro ao carregar resumo do treino:', err);
      setHasError(true);
    }
  }, [sessionId]);

  useFocusEffect(
    useCallback(() => {
      loadSessionData();
    }, [loadSessionData])
  );

  const handleViewSessionDetails = () => {
    persistSessionNote(sessionNote);
    triggerHaptic('light');
    if (!sessionId) return;
    navigation.navigate('SessionDetail', { sessionId });
  };

  const plannedPercent =
    plannedSets > 0 ? Math.round((completedSets / plannedSets) * 100) : 100;

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* CABEÇALHO LIMPO E ERGONÔMICO (>= 48dp) */}
      <View style={styles.header}>
        <Pressable
          onPress={handleFinish}
          style={styles.closeButton}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Fechar resumo e voltar ao início"
        >
          <X size={22} color={colors.onSurface} strokeWidth={2} />
        </Pressable>

        <Text variant="headline" style={styles.headerTitle}>
          Resumo do treino
        </Text>

        {/* Espaçador simétrico invisível (substitui adorno falso) */}
        <View style={styles.headerSpacer} pointerEvents="none" />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(36, insets.bottom + 24) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={{ gap: 22 }}>
          {/* ESTADO DE ERRO AMIGÁVEL COM BOTÃO RECARREGAR */}
          {hasError ? (
            <Card variant="surface" style={styles.errorCard}>
              <AlertCircle size={38} color={colors.error} strokeWidth={2} />
              <View style={styles.errorInfo}>
                <Text variant="headline" style={styles.errorTitle}>
                  Não foi possível carregar os dados
                </Text>
                <Text variant="bodySmall" color="secondary" style={styles.errorSubtitle}>
                  Ocorreu uma falha ao ler os registros deste treino no banco de dados local.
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
              {/* TOPO COMEMORATIVO (SEM ADORNO DE ÂMBAR QUE DILUA O PR) */}
              <View style={styles.celebrationSection}>
                <View style={styles.badgeOuter}>
                  <View style={styles.badgeInner}>
                    <Check size={32} color={colors.onPrimary} strokeWidth={3} />
                  </View>
                </View>

                <Text variant="headline" style={styles.congratsTitle}>
                  Treino concluído!
                </Text>
                <Text variant="bodyMedium" style={styles.congratsSubtitle}>
                  {sessionName} finalizado em {formatDurationProse(durationMin)}
                </Text>
              </View>

              {/* GRADE 2x2 DE MÉTRICAS PRINCIPAIS (CONTRATO CANÔNICO DE CARD E LEITURA COESA) */}
              <View style={styles.metricsGrid}>
                {/* Card 1: Volume Total */}
                <Card
                  variant="surface"
                  style={styles.metricCard}
                  accessibilityLabel={`Volume total: ${formatVolumeDisplay(totalVolume, unit)} ${unit}${
                    volumeVariation !== null
                      ? `, ${volumeVariation >= 0 ? `mais ${volumeVariation}%` : `${volumeVariation}%`} em relação ao treino anterior`
                      : ''
                  }`}
                >
                  <View style={styles.metricCardHeader}>
                    <Text variant="labelSmall" color="secondary">
                      Volume total
                    </Text>
                    <Dumbbell size={18} color={colors.onSurfaceVariant} strokeWidth={2} />
                  </View>
                  <View style={styles.metricCardBottom}>
                    <Text variant="headline" tabular style={styles.metricValue}>
                      {formatVolumeDisplay(totalVolume, unit)}{' '}
                      <Text variant="bodySmall" color="secondary">
                        {unit}
                      </Text>
                    </Text>
                    {volumeVariation !== null && (
                      <View
                        style={[
                          styles.variationPill,
                          volumeVariation < 0 && styles.variationPillNegative,
                        ]}
                      >
                        <TrendingUp
                          size={12}
                          color={volumeVariation >= 0 ? colors.success : colors.onSurfaceVariant}
                          strokeWidth={2.4}
                        />
                        <Text
                          variant="labelSmall"
                          style={[
                            styles.variationPillText,
                            volumeVariation < 0 && styles.variationPillTextNegative,
                          ]}
                        >
                          {volumeVariation >= 0
                            ? `+${volumeVariation}% vs treino anterior`
                            : `${volumeVariation}% vs treino anterior`}
                        </Text>
                      </View>
                    )}
                  </View>
                </Card>

                {/* Card 2: Séries */}
                <Card
                  variant="surface"
                  style={styles.metricCard}
                  accessibilityLabel={`Séries: ${completedSets} concluídas, ${plannedPercent}% do planejado`}
                >
                  <View style={styles.metricCardHeader}>
                    <Text variant="labelSmall" color="secondary">
                      Séries
                    </Text>
                    <Layers size={18} color={colors.onSurfaceVariant} strokeWidth={2} />
                  </View>
                  <View style={styles.metricCardBottom}>
                    <Text variant="headline" tabular style={styles.metricValue}>
                      {completedSets}
                    </Text>
                    <Text variant="labelSmall" style={styles.metricSubtitleText}>
                      {plannedPercent}% planejadas
                    </Text>
                  </View>
                </Card>

                {/* Card 3: Tempo */}
                <Card
                  variant="surface"
                  style={styles.metricCard}
                  accessibilityLabel={`Tempo de treino: ${formatDuration(durationMin)}, descanso médio de ${avgRestS} segundos`}
                >
                  <View style={styles.metricCardHeader}>
                    <Text variant="labelSmall" color="secondary">
                      Tempo
                    </Text>
                    <Timer size={18} color={colors.onSurfaceVariant} strokeWidth={2} />
                  </View>
                  <View style={styles.metricCardBottom}>
                    <Text variant="headline" tabular style={styles.metricValue}>
                      {formatDuration(durationMin)}
                    </Text>
                    <Text
                      variant="labelSmall"
                      style={styles.metricSubtitleText}
                      numberOfLines={1}
                    >
                      Descanso médio {avgRestS} s
                    </Text>
                  </View>
                </Card>

                {/* Card 4: Exercícios */}
                <Card
                  variant="surface"
                  style={styles.metricCard}
                  accessibilityLabel={`Exercícios: ${exerciseLoads.length} ${
                    exerciseLoads.length === 1 ? 'exercício concluído' : 'exercícios concluídos'
                  }`}
                >
                  <View style={styles.metricCardHeader}>
                    <Text variant="labelSmall" color="secondary">
                      Exercícios
                    </Text>
                    <Dumbbell
                      size={18}
                      color={colors.onSurfaceVariant}
                      strokeWidth={2}
                    />
                  </View>
                  <View style={styles.metricCardBottom}>
                    <Text variant="headline" tabular style={styles.metricValue}>
                      {exerciseLoads.length}
                    </Text>
                    <Text variant="labelSmall" style={styles.metricSubtitleText}>
                      {exerciseLoads.length === 1 ? '1 concluído' : `${exerciseLoads.length} concluídos`}
                    </Text>
                  </View>
                </Card>
              </View>

              {/* SEÇÃO RECORDES DA SESSÃO (USO SAGRADO DO ÂMBAR EXCLUSIVO PARA PRs) */}
              {records.length > 0 && (
                <View style={styles.sectionContainer}>
                  <View style={styles.sectionHeader}>
                    <Text variant="headline" style={styles.sectionTitle}>
                      Recordes da sessão
                    </Text>
                    <View style={styles.recordsBadge}>
                      <Trophy size={14} color={colors.pr} strokeWidth={2.4} />
                      <Text variant="labelSmall" style={styles.recordsBadgeText}>
                        {records.length} {records.length === 1 ? 'novo PR' : 'novos PRs'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.recordsList}>
                    {records.map((rec) => (
                      <Card key={rec.id} variant="surface" style={styles.recordCard}>
                        <View style={styles.recordLeft}>
                          <View style={styles.trophyIconBox}>
                            <Trophy size={20} color={colors.pr} strokeWidth={2.2} />
                          </View>
                          <View style={styles.recordInfoCol}>
                            <Text
                              variant="bodyMedium"
                              style={styles.recordExerciseName}
                              numberOfLines={1}
                            >
                              {rec.exerciseName}
                            </Text>
                            <Text variant="headline" tabular style={styles.recordWeightText}>
                              {formatarPeso(rec.weight, unit)}{' '}
                              <Text variant="bodySmall" color="secondary">
                                × {rec.reps}
                              </Text>
                            </Text>
                          </View>
                        </View>

                        <View style={styles.prDeltaPill}>
                          <Text variant="labelSmall" tabular style={styles.prDeltaPillText}>
                            {formatPrDeltaLabel(rec.diffKg, unit, rec.isPrWeight)}
                          </Text>
                        </View>
                      </Card>
                    ))}
                  </View>
                </View>
              )}

              {/* SEÇÃO RESUMO DAS CARGAS */}
              {exerciseLoads.length > 0 && (
                <View style={styles.sectionContainer}>
                  <View style={styles.sectionHeader}>
                    <Text variant="headline" style={styles.sectionTitle}>
                      Resumo das cargas
                    </Text>
                    <Text variant="labelSmall" color="secondary">
                      {exerciseLoads.length}{' '}
                      {exerciseLoads.length === 1 ? 'exercício' : 'exercícios'}
                    </Text>
                  </View>

                  <View style={styles.exerciseLoadsList}>
                    {exerciseLoads.map((item, index) => (
                      <Card key={item.id} variant="surface" style={styles.loadItemCard}>
                        <View style={styles.loadItemLeft}>
                          <View
                            style={[
                              styles.indexBadge,
                              item.hasPr && styles.indexBadgePr,
                            ]}
                          >
                            <Text
                              variant="labelSmall"
                              tabular
                              style={[
                                styles.indexBadgeText,
                                item.hasPr && styles.indexBadgeTextPr,
                              ]}
                            >
                              {index + 1}
                            </Text>
                          </View>

                          <View style={styles.loadItemInfoCol}>
                            <Text
                              variant="bodyMedium"
                              style={styles.loadExerciseName}
                              numberOfLines={1}
                            >
                              {item.exerciseName}
                            </Text>
                            {item.hasPr ? (
                              <View style={styles.prRowNotice}>
                                <View style={styles.prDot} />
                                <Text variant="labelSmall" style={styles.prNoticeText}>
                                  Novo recorde
                                </Text>
                              </View>
                            ) : (
                              <Text variant="labelSmall" color="secondary">
                                {item.setsCount}{' '}
                                {item.setsCount === 1 ? 'série registrada' : 'séries registradas'}
                              </Text>
                            )}
                          </View>
                        </View>

                        <View style={styles.loadItemRight}>
                          <Text
                            variant="headline"
                            tabular
                            style={[
                              styles.loadWeightText,
                              item.hasPr && styles.loadWeightTextPr,
                            ]}
                          >
                            {formatarPeso(item.maxWeight, unit)}
                          </Text>
                          <Text variant="labelSmall" tabular color="secondary">
                            pico: {item.peakReps} reps
                          </Text>
                        </View>
                      </Card>
                    ))}
                  </View>
                </View>
              )}

              {/* DIÁRIO / OBSERVAÇÕES OPCIONAIS DA SESSÃO */}
              <View style={styles.sectionContainer}>
                <View style={styles.sectionHeader}>
                  <View style={styles.noteSectionTitleRow}>
                    <StickyNote size={16} color={colors.onSurfaceVariant} strokeWidth={2} />
                    <Text variant="headline" style={styles.sectionTitle}>
                      Observações do treino
                    </Text>
                  </View>
                  <Text variant="labelSmall" color="secondary">
                    Opcional
                  </Text>
                </View>

                <Card variant="surface" style={styles.noteCard}>
                  <TextInput
                    value={sessionNote}
                    onChangeText={setSessionNote}
                    onBlur={() => persistSessionNote(sessionNote)}
                    placeholder="Como foi a sessão de hoje? Ex: Energia alta, foco na excêntrica..."
                    placeholderTextColor={colors.textMuted}
                    multiline
                    maxLength={600}
                    style={styles.noteInput}
                    accessibilityLabel="Observações do treino"
                  />
                </Card>
              </View>
            </>
          )}

          {/* AÇÕES DE RODAPÉ (SEM SOMBRAS ARTIFICIAIS, TOQUE >= 48dp E TEXTO ON-PRIMARY) */}
          <View style={styles.footerActions}>
            {/* Botão Secundário: Ver registros da sessão */}
            <Pressable
              onPress={handleViewSessionDetails}
              style={({ pressed }) => [
                styles.secondaryButton,
                pressed && styles.buttonPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Ver registros da sessão"
            >
              <ClipboardList size={20} color={colors.onSurface} strokeWidth={2} />
              <Text variant="bodyLarge" style={styles.secondaryButtonText}>
                Ver registros da sessão
              </Text>
            </Pressable>

            {/* Botão Primário: Voltar ao início */}
            <Pressable
              onPress={handleFinish}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.buttonPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Voltar ao início"
            >
              <Text variant="bodyLarge" style={styles.primaryButtonText}>
                Voltar ao início
              </Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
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
  closeButton: {
    width: 48,
    height: 48,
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
  },
  scrollContent: {
    padding: 16,
  },
  celebrationSection: {
    alignItems: 'center',
    paddingTop: 8,
    gap: 8,
  },
  badgeOuter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: withAlpha(colors.primary, 0.15),
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  badgeInner: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  congratsTitle: {
    fontSize: 26,
    fontFamily: fontFamilies.outfitBold,
    color: colors.onSurface,
    textAlign: 'center',
  },
  congratsSubtitle: {
    fontSize: 14,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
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
  metricValue: {
    fontSize: 22,
    fontFamily: fontFamilies.outfitBold,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
  },
  metricSubtitleText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  variationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: withAlpha(colors.success, 0.15),
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    alignSelf: 'flex-start',
  },
  variationPillText: {
    fontSize: 11,
    fontFamily: fontFamilies.dmSansMedium,
    color: colors.success,
  },
  variationPillNegative: {
    backgroundColor: withAlpha(colors.onSurfaceVariant, 0.15),
  },
  variationPillTextNegative: {
    color: colors.onSurfaceVariant,
  },
  sectionContainer: {
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 18,
    fontFamily: fontFamilies.outfitBold,
    color: colors.onSurface,
  },
  recordsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: withAlpha(colors.pr, 0.15),
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: withAlpha(colors.pr, 0.3),
  },
  recordsBadgeText: {
    color: colors.pr,
    fontSize: 12,
    fontFamily: fontFamilies.dmSansMedium,
  },
  recordsList: {
    gap: 10,
  },
  recordCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  recordLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    minWidth: 0,
    paddingRight: 8,
  },
  trophyIconBox: {
    width: 44,
    height: 44,
    borderRadius: radii.sm,
    backgroundColor: withAlpha(colors.pr, 0.15),
    borderWidth: 1,
    borderColor: withAlpha(colors.pr, 0.25),
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordInfoCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  recordExerciseName: {
    fontSize: 15,
    fontFamily: fontFamilies.outfitSemiBold,
    color: colors.onSurface,
  },
  recordWeightText: {
    fontSize: 18,
    fontFamily: fontFamilies.outfitBold,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
  },
  prDeltaPill: {
    backgroundColor: withAlpha(colors.pr, 0.15),
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  prDeltaPillText: {
    fontSize: 11,
    fontFamily: fontFamilies.dmSansMedium,
    color: colors.pr,
    fontVariant: ['tabular-nums'],
  },
  exerciseLoadsList: {
    gap: 10,
  },
  loadItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  loadItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    minWidth: 0,
  },
  indexBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surfaceContainerHighest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexBadgePr: {
    backgroundColor: withAlpha(colors.pr, 0.2),
  },
  indexBadgeText: {
    fontSize: 12,
    fontFamily: fontFamilies.dmSansMedium,
    color: colors.onSurfaceVariant,
    fontVariant: ['tabular-nums'],
  },
  indexBadgeTextPr: {
    color: colors.pr,
  },
  loadItemInfoCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  loadExerciseName: {
    fontSize: 15,
    fontFamily: fontFamilies.outfitSemiBold,
    color: colors.onSurface,
  },
  prRowNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  prDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.pr,
  },
  prNoticeText: {
    fontSize: 11,
    fontFamily: fontFamilies.dmSansMedium,
    color: colors.pr,
  },
  loadItemRight: {
    alignItems: 'flex-end',
    gap: 2,
    paddingLeft: 8,
  },
  loadWeightText: {
    fontSize: 18,
    fontFamily: fontFamilies.outfitBold,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
  },
  loadWeightTextPr: {
    color: colors.pr,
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
  footerActions: {
    marginTop: 10,
    gap: 12,
  },
  secondaryButton: {
    height: 52,
    minHeight: 48,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryButtonText: {
    fontSize: 15,
    fontFamily: fontFamilies.dmSansMedium,
    color: colors.onSurface,
  },
  primaryButton: {
    height: spacing.buttonHeight,
    minHeight: 48,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    fontSize: 16,
    fontFamily: fontFamilies.outfitBold,
    color: colors.onPrimary,
  },
  buttonPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.995 }],
  },
  noteSectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  noteCard: {
    padding: 14,
  },
  noteInput: {
    minHeight: 72,
    maxHeight: 160,
    fontSize: 14,
    lineHeight: 20,
    color: colors.onSurface,
    textAlignVertical: 'top',
  },
});
