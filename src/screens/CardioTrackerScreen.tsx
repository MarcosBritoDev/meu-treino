import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  type RouteProp,
  useFocusEffect,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  AlertTriangle,
  Bike,
  Check,
  Footprints,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Square,
  Trash2,
} from 'lucide-react-native';
import type { RootStackParamList } from '../navigation/types';
import {
  deleteCardioLog,
  formatCardioDetails,
  getRecentCardioLogs,
  insertCardioLog,
  type CardioLog,
  type CardioSource,
  type CardioType,
} from '../db';
import { useCardioTracker } from '../hooks/useCardioTracker';
import { parseOptionalDecimal } from '../domain/cardioDetector';
import { fontFamilies, radii, spacing, withAlpha, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import {
  Button,
  Card,
  ScreenHeader,
  SegmentedControl,
  Text,
  TextField,
  Toast,
  triggerHaptic,
  type SegmentOption,
} from '../ui';

type CardioRouteProp = RouteProp<RootStackParamList, 'CardioTracker'>;
type CardioNavProp = NativeStackNavigationProp<RootStackParamList>;

interface ModalityMeta {
  label: string;
  countLabel: string;
  rateUnit: string;
  sensorLabel: string;
}

const MODALITY_META: Record<CardioType, ModalityMeta> = {
  treadmill: {
    label: 'Esteira',
    countLabel: 'Passos',
    rateUnit: 'passos/min',
    sensorLabel: 'Pedômetro',
  },
  stairs: {
    label: 'Escada',
    countLabel: 'Degraus',
    rateUnit: 'degraus/min',
    sensorLabel: 'Pedômetro',
  },
  bike: {
    label: 'Bike',
    countLabel: 'Pedaladas',
    rateUnit: 'RPM',
    sensorLabel: 'Acelerômetro 20 Hz',
  },
};

const MODALITY_OPTIONS: SegmentOption<CardioType>[] = [
  { label: 'Esteira', value: 'treadmill', accessibilityLabel: 'Esteira' },
  { label: 'Escada', value: 'stairs', accessibilityLabel: 'Escada' },
  { label: 'Bike', value: 'bike', accessibilityLabel: 'Bicicleta ergométrica' },
];

const SOURCE_LABELS: Record<CardioSource, string> = {
  pedometer: 'Pedômetro',
  accelerometer: 'Acelerômetro',
  manual: 'Manual',
};

const integerFormatter = new Intl.NumberFormat('pt-BR');

function formatClock(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function formatLogDate(timestamp: number): string {
  const date = new Date(timestamp);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  return `${day}/${month} · ${hour}:${minute}`;
}

function parseNonNegativeInt(raw: string): number | null {
  const digitsOnly = raw.replace(/\D/g, '');
  if (digitsOnly.length === 0) return null;
  const parsed = Number.parseInt(digitsOnly, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

export const CardioTrackerScreen: React.FC = () => {
  const navigation = useNavigation<CardioNavProp>();
  const route = useRoute<CardioRouteProp>();
  const workoutSessionId = route.params?.workoutSessionId ?? null;

  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const tracker = useCardioTracker('treadmill');
  const [recentLogs, setRecentLogs] = useState<CardioLog[]>([]);
  const [editedCountText, setEditedCountText] = useState('');
  const [speedText, setSpeedText] = useState('');
  const [inclineText, setInclineText] = useState('');
  const [resistanceText, setResistanceText] = useState('');
  const [notesText, setNotesText] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);

  const meta = MODALITY_META[tracker.modality];
  const isTrackingLocked =
    tracker.status === 'running' || tracker.status === 'paused';

  const loadRecentLogs = useCallback(() => {
    try {
      setRecentLogs(getRecentCardioLogs(5));
    } catch {
      setRecentLogs([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadRecentLogs();
    }, [loadRecentLogs])
  );

  // Preenche o campo de edição manual com o valor capturado ao finalizar
  useEffect(() => {
    if (tracker.status === 'finished') {
      setEditedCountText(String(tracker.count));
      setEditError(null);
    }
  }, [tracker.status, tracker.count]);

  const parsedEditedCount = useMemo(
    () => parseNonNegativeInt(editedCountText),
    [editedCountText]
  );

  const isManuallyEdited =
    tracker.status === 'finished' &&
    parsedEditedCount !== null &&
    parsedEditedCount !== tracker.count;

  const effectiveSaveSource: CardioSource = isManuallyEdited
    ? 'manual'
    : tracker.source;

  const statusMeta = useMemo(() => {
    switch (tracker.status) {
      case 'running':
        return { label: 'Gravando', dotColor: colors.success };
      case 'paused':
        return { label: 'Pausado', dotColor: colors.pr };
      case 'finished':
        return { label: 'Finalizado', dotColor: colors.primary };
      default:
        return { label: 'Pronto', dotColor: colors.textMuted };
    }
  }, [colors.pr, colors.primary, colors.success, colors.textMuted, tracker.status]);

  const handleOpenSettings = useCallback(() => {
    void Linking.openSettings();
  }, []);

  const handleSave = useCallback(() => {
    if (isSavingRef.current) return;

    if (parsedEditedCount === null) {
      setEditError(`Informe um número válido de ${meta.countLabel.toLowerCase()}.`);
      triggerHaptic('warning');
      return;
    }

    isSavingRef.current = true;
    setIsSaving(true);

    try {
      insertCardioLog({
        workoutSessionId,
        type: tracker.modality,
        durationSeconds: tracker.durationSeconds,
        stepsOrReps: parsedEditedCount,
        source: effectiveSaveSource,
        speedKmh:
          tracker.modality === 'treadmill'
            ? parseOptionalDecimal(speedText)
            : null,
        inclinePercent:
          tracker.modality === 'treadmill'
            ? parseOptionalDecimal(inclineText)
            : null,
        resistanceLevel:
          tracker.modality === 'treadmill'
            ? null
            : parseNonNegativeInt(resistanceText),
        notes: notesText.trim().length > 0 ? notesText.trim() : null,
      });

      triggerHaptic('success');
      setToastMessage('Cardio salvo no histórico');
      loadRecentLogs();
      tracker.reset();
      setEditedCountText('');
      setSpeedText('');
      setInclineText('');
      setResistanceText('');
      setNotesText('');
      setEditError(null);
    } catch {
      triggerHaptic('warning');
      setEditError('Não foi possível salvar o registro agora.');
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  }, [
    effectiveSaveSource,
    inclineText,
    loadRecentLogs,
    meta.countLabel,
    notesText,
    parsedEditedCount,
    resistanceText,
    speedText,
    tracker,
    workoutSessionId,
  ]);

  const handleDeleteLog = useCallback(
    (id: string) => {
      try {
        const removed = deleteCardioLog(id);
        if (removed) {
          triggerHaptic('light');
          loadRecentLogs();
          setToastMessage('Registro removido');
        }
      } catch {
        setToastMessage('Erro ao remover registro');
      }
    },
    [loadRecentLogs]
  );

  const renderModalityIcon = (type: CardioType, size: number, color: string) => {
    if (type === 'bike') {
      return <Bike size={size} color={color} strokeWidth={1.9} />;
    }
    return <Footprints size={size} color={color} strokeWidth={1.9} />;
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title="Cardio"
        subtitle={
          workoutSessionId ? 'Vinculado ao treino do dia' : 'Sensores do celular'
        }
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View
          pointerEvents={isTrackingLocked ? 'none' : 'auto'}
          style={[isTrackingLocked && styles.selectorLocked]}
        >
          <SegmentedControl<CardioType>
            options={MODALITY_OPTIONS}
            value={tracker.modality}
            onChange={tracker.setModality}
          />
        </View>

        {tracker.error ? (
          <Card variant="surface" style={styles.errorCard}>
            <View style={styles.errorHeader}>
              <AlertTriangle size={18} color={colors.error} strokeWidth={2} />
              <Text variant="bodySmall" style={styles.errorText}>
                {tracker.error.message}
              </Text>
            </View>
            <View style={styles.errorActions}>
              {tracker.error.code === 'permission_denied' ? (
                <Pressable
                  onPress={handleOpenSettings}
                  style={styles.inlineActionBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Abrir ajustes do sistema"
                >
                  <Settings size={14} color={colors.primaryText} strokeWidth={2} />
                  <Text variant="labelSmall" style={styles.inlineActionText}>
                    Abrir ajustes
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={tracker.clearError}
                style={styles.inlineActionBtn}
                accessibilityRole="button"
                accessibilityLabel="Fechar aviso"
              >
                <Text variant="labelSmall" color="muted">
                  Fechar
                </Text>
              </Pressable>
            </View>
          </Card>
        ) : null}

        <Card variant="surface" style={styles.trackerCard}>
          <View style={styles.statusRow}>
            <View style={styles.statusBadge}>
              <View
                style={[styles.statusDot, { backgroundColor: statusMeta.dotColor }]}
              />
              <Text variant="labelSmall" color="secondary">
                {statusMeta.label}
              </Text>
            </View>
            <View style={styles.sensorPill}>
              {renderModalityIcon(tracker.modality, 14, colors.onSurfaceVariant)}
              <Text variant="labelSmall" color="muted">
                {meta.sensorLabel}
              </Text>
            </View>
          </View>

          <Text
            variant="displayLarge"
            tabular
            style={styles.timerText}
            accessibilityLabel={`Tempo decorrido ${formatClock(tracker.durationSeconds)}`}
          >
            {formatClock(tracker.durationSeconds)}
          </Text>

          <View style={styles.metricsRow}>
            <View style={styles.metricCell}>
              <Text variant="labelSmall" color="muted">
                {meta.countLabel}
              </Text>
              <Text variant="headline" tabular style={styles.metricValue}>
                {integerFormatter.format(tracker.count)}
              </Text>
            </View>

            <View style={styles.metricDivider} />

            <View style={styles.metricCell}>
              <Text variant="labelSmall" color="muted">
                Taxa média
              </Text>
              <View style={styles.rateValueRow}>
                <Text variant="headline" tabular style={styles.metricValue}>
                  {integerFormatter.format(tracker.ratePerMin)}
                </Text>
                <Text variant="labelSmall" color="muted">
                  {meta.rateUnit}
                </Text>
              </View>
            </View>
          </View>
        </Card>

        {tracker.modality === 'bike' && tracker.status === 'idle' ? (
          <Text variant="bodySmall" color="muted" style={styles.hintText}>
            Coloque o celular no bolso ou preso à perna para estimar melhor as pedaladas.
          </Text>
        ) : null}

        {tracker.status === 'idle' ? (
          <Button
            title="Iniciar"
            variant="large"
            loading={tracker.isBusy}
            onPress={() => {
              void tracker.start();
            }}
            icon={<Play size={20} color={colors.onPrimary} fill={colors.onPrimary} />}
          />
        ) : null}

        {tracker.status === 'running' ? (
          <View style={styles.controlsRow}>
            <Button
              title="Pausar"
              variant="secondary"
              onPress={tracker.pause}
              style={styles.controlFlex}
              icon={<Pause size={18} color={colors.onSurface} />}
            />
            <Button
              title="Finalizar"
              variant="primary"
              onPress={tracker.finish}
              style={styles.controlFlex}
              icon={<Square size={16} color={colors.onPrimary} fill={colors.onPrimary} />}
            />
          </View>
        ) : null}

        {tracker.status === 'paused' ? (
          <View style={styles.controlsStack}>
            <View style={styles.controlsRow}>
              <Button
                title="Retomar"
                variant="primary"
                loading={tracker.isBusy}
                onPress={() => {
                  void tracker.resume();
                }}
                style={styles.controlFlex}
                icon={<Play size={18} color={colors.onPrimary} fill={colors.onPrimary} />}
              />
              <Button
                title="Finalizar"
                variant="secondary"
                onPress={tracker.finish}
                style={styles.controlFlex}
                icon={<Square size={16} color={colors.onSurface} />}
              />
            </View>
            <Button
              title="Descartar sessão"
              variant="text"
              onPress={tracker.reset}
              icon={<RotateCcw size={16} color={colors.primaryText} />}
            />
          </View>
        ) : null}

        {tracker.status === 'finished' ? (
          <Card variant="high" style={styles.finishCard}>
            <Text variant="headline" style={styles.finishTitle}>
              Revisar antes de salvar
            </Text>
            <Text variant="bodySmall" color="secondary" style={styles.finishSubtitle}>
              Ajuste o total se quiser corrigir a leitura do sensor.
            </Text>

            <TextField
              label={`Total de ${meta.countLabel.toLowerCase()}`}
              value={editedCountText}
              onChangeText={(value) => {
                setEditedCountText(value.replace(/[^0-9]/g, ''));
                if (editError) setEditError(null);
              }}
              keyboardType="number-pad"
              placeholder="0"
              error={editError ?? undefined}
              helperText={
                isManuallyEdited
                  ? 'Valor alterado: será salvo com origem manual.'
                  : `Origem: ${SOURCE_LABELS[tracker.source]}.`
              }
            />

            {tracker.modality === 'treadmill' ? (
              <View style={styles.optionalRow}>
                <View style={styles.optionalField}>
                  <TextField
                    label="Velocidade (km/h)"
                    value={speedText}
                    onChangeText={(value) =>
                      setSpeedText(value.replace(/[^0-9.,]/g, ''))
                    }
                    keyboardType="decimal-pad"
                    placeholder="Opcional"
                  />
                </View>
                <View style={styles.optionalField}>
                  <TextField
                    label="Inclinação (%)"
                    value={inclineText}
                    onChangeText={(value) =>
                      setInclineText(value.replace(/[^0-9.,]/g, ''))
                    }
                    keyboardType="decimal-pad"
                    placeholder="Opcional"
                  />
                </View>
              </View>
            ) : (
              <TextField
                label={
                  tracker.modality === 'stairs'
                    ? 'Nível / velocidade (opcional)'
                    : 'Resistência / carga (opcional)'
                }
                value={resistanceText}
                onChangeText={(value) =>
                  setResistanceText(value.replace(/[^0-9]/g, ''))
                }
                keyboardType="number-pad"
                placeholder="Ex.: 8"
              />
            )}

            <TextField
              label="Observação (opcional)"
              value={notesText}
              onChangeText={setNotesText}
              placeholder="Ex.: Zona 2, HIIT, pós-treino..."
              maxLength={80}
            />

            <View style={styles.finishButtons}>
              <Button
                title="Salvar cardio"
                variant="primary"
                loading={isSaving}
                disabled={isSaving}
                onPress={handleSave}
                icon={<Check size={18} color={colors.onPrimary} strokeWidth={2.2} />}
              />
              <Button
                title="Descartar"
                variant="text"
                disabled={isSaving}
                onPress={tracker.reset}
              />
            </View>
          </Card>
        ) : null}

        <View style={styles.historySection}>
          <Text variant="bodyLarge" style={styles.historyTitle}>
            Registros recentes
          </Text>

          {recentLogs.length === 0 ? (
            <Card variant="surface" style={styles.emptyHistoryCard}>
              <Text variant="bodySmall" color="muted" style={styles.centeredText}>
                Nenhuma sessão de cardio registrada ainda.
              </Text>
            </Card>
          ) : (
            <Card variant="surface" style={styles.historyCard}>
              {recentLogs.map((log, index) => {
                const logMeta = MODALITY_META[log.type];
                const isLast = index === recentLogs.length - 1;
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
                          {logMeta.label}
                        </Text>
                        <Text variant="labelSmall" color="muted">
                          {SOURCE_LABELS[log.source]}
                        </Text>
                      </View>
                      <Text variant="bodySmall" color="muted" tabular>
                        {formatClock(log.durationSeconds)} ·{' '}
                        {integerFormatter.format(log.stepsOrReps)}{' '}
                        {logMeta.countLabel.toLowerCase()} · {formatLogDate(log.createdAt)}
                      </Text>
                      {formatCardioDetails(log) ? (
                        <Text variant="labelSmall" color="secondary" numberOfLines={1}>
                          {formatCardioDetails(log)}
                        </Text>
                      ) : null}
                    </View>

                    <Pressable
                      onPress={() => handleDeleteLog(log.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Remover registro de ${logMeta.label}`}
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

      <Toast
        visible={Boolean(toastMessage)}
        message={toastMessage ?? ''}
        onDismiss={() => setToastMessage(null)}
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
    scroll: {
      flex: 1,
    },
    content: {
      paddingHorizontal: spacing.margin,
      paddingTop: spacing.xs,
      paddingBottom: spacing.xl,
      gap: spacing.gutter,
    },
    selectorLocked: {
      opacity: 0.6,
    },
    errorCard: {
      padding: spacing.md,
      borderColor: withAlpha(colors.error, 0.45),
      backgroundColor: colors.errorContainer,
      gap: spacing.sm,
    },
    errorHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
    },
    errorText: {
      flex: 1,
      color: colors.onErrorContainer,
    },
    errorActions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: spacing.md,
    },
    inlineActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: 32,
      paddingHorizontal: spacing.xs,
    },
    inlineActionText: {
      color: colors.primaryText,
      fontFamily: fontFamilies.dmSansMedium,
    },
    trackerCard: {
      paddingVertical: spacing.lg,
      paddingHorizontal: spacing.md,
      gap: spacing.md,
    },
    statusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    statusBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.surfaceContainerHigh,
      paddingHorizontal: spacing.sm,
      paddingVertical: 4,
      borderRadius: radii.pill,
    },
    statusDot: {
      width: 8,
      height: 8,
      borderRadius: radii.pill,
    },
    sensorPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    timerText: {
      fontSize: 54,
      lineHeight: 60,
      letterSpacing: -0.5,
      color: colors.onSurface,
      textAlign: 'center',
    },
    metricsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceContainerHigh,
      borderRadius: radii.input,
      paddingVertical: spacing.sm + 2,
      paddingHorizontal: spacing.sm,
    },
    metricCell: {
      flex: 1,
      alignItems: 'center',
      gap: 2,
    },
    metricDivider: {
      width: 1,
      height: 32,
      backgroundColor: colors.outlineVariant,
    },
    metricValue: {
      color: colors.onSurface,
    },
    rateValueRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 4,
    },
    hintText: {
      paddingHorizontal: spacing.sm,
      textAlign: 'center',
    },
    centeredText: {
      textAlign: 'center',
    },
    controlsRow: {
      flexDirection: 'row',
      gap: spacing.gutter,
    },
    controlsStack: {
      gap: spacing.xs,
    },
    controlFlex: {
      flex: 1,
    },
    finishCard: {
      padding: spacing.md,
      gap: spacing.sm,
    },
    finishTitle: {
      color: colors.onSurface,
    },
    finishSubtitle: {
      marginBottom: spacing.xs,
    },
    finishButtons: {
      marginTop: spacing.xs,
      gap: spacing.xs,
    },
    optionalRow: {
      flexDirection: 'row',
      gap: spacing.gutter,
    },
    optionalField: {
      flex: 1,
    },
    historySection: {
      marginTop: spacing.sm,
      gap: spacing.sm,
    },
    historyTitle: {
      color: colors.onSurface,
    },
    emptyHistoryCard: {
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.md,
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
