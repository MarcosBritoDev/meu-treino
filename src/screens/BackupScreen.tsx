import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { RootStackParamList } from '../navigation/types';
import { radii, spacing, withAlpha, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import {
  ScreenHeader,
  Card,
  Text,
  Button,
  ConfirmModal,
  Toast,
  triggerHaptic,
  type ToastType,
} from '../ui';
import { useSettingsStore } from '../store/useSettingsStore';
import {
  exportBackupFile,
  formatLastBackupStatus,
  parseAndValidateBackup,
  restoreBackupPayload,
  type BackupSummary,
  type VoltBackupPayload,
} from '../db/backup';
import { Download, Upload, ShieldCheck, Database, Clock } from 'lucide-react-native';

interface PendingRestore {
  payload: VoltBackupPayload;
  summary: BackupSummary;
}

export const BackupScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const lastBackupAt = useSettingsStore((s) => s.lastBackupAt);

  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<PendingRestore | null>(null);

  const [toastVisible, setToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState<ToastType>('info');

  const showToast = (message: string, type: ToastType) => {
    setToastMessage(message);
    setToastType(type);
    setToastVisible(true);
  };

  const backupStatus = formatLastBackupStatus(lastBackupAt);

  const handleExport = async () => {
    if (isExporting || isImporting) return;
    triggerHaptic('light');
    setIsExporting(true);
    try {
      await exportBackupFile();
      triggerHaptic('success');
      showToast('Backup exportado com sucesso.', 'success');
    } catch (err: any) {
      triggerHaptic('error');
      showToast(
        err?.message || 'Não foi possível exportar o arquivo de backup.',
        'error'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handlePickImportFile = async () => {
    if (isExporting || isImporting) return;
    triggerHaptic('light');
    setIsImporting(true);

    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain', 'application/octet-stream'],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];
      const rawJson = await FileSystem.readAsStringAsync(asset.uri, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      const validation = parseAndValidateBackup(rawJson);
      if (!validation.ok) {
        triggerHaptic('error');
        showToast(validation.error, 'error');
        return;
      }

      triggerHaptic('warning');
      setPendingRestore({
        payload: validation.payload,
        summary: validation.summary,
      });
    } catch (err: any) {
      triggerHaptic('error');
      showToast(
        err?.message || 'Não foi possível ler o arquivo selecionado.',
        'error'
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore || isImporting) return;
    const toRestore = pendingRestore;
    setPendingRestore(null);
    setIsImporting(true);

    try {
      await restoreBackupPayload(toRestore.payload);
      triggerHaptic('success');
      showToast('Backup restaurado com sucesso.', 'success');
    } catch (err: any) {
      triggerHaptic('error');
      showToast(
        err?.message || 'Erro ao restaurar os dados do backup.',
        'error'
      );
    } finally {
      setIsImporting(false);
    }
  };

  const formatSummaryDescription = (summary: BackupSummary): string => {
    const sessLabel = summary.sessionsCount === 1 ? 'sessão' : 'sessões';
    const wkLabel = summary.workoutsCount === 1 ? 'treino' : 'treinos';
    const exLabel = summary.exercisesCount === 1 ? 'exercício' : 'exercícios';
    return `Isso substituirá todos os seus dados atuais por ${summary.sessionsCount} ${sessLabel}, ${summary.workoutsCount} ${wkLabel} e ${summary.exercisesCount} ${exLabel}.`;
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader
        title="Backup e dados"
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Card variant="surface" style={styles.card}>
          <View style={styles.cardHeader}>
            <Database size={22} color={colors.primary} strokeWidth={1.75} />
            <Text variant="headline" style={styles.cardTitle}>
              Armazenamento local
            </Text>
          </View>
          <Text variant="bodyMedium" color="secondary">
            Como o Volt Precision funciona 100% offline e sem conta em nuvem, você pode exportar um arquivo com todos os seus treinos e restaurá-lo em qualquer outro aparelho.
          </Text>

          <View style={styles.statusRow}>
            <Clock
              size={16}
              color={backupStatus.isOverdue ? colors.primary : colors.onSurfaceVariant}
              strokeWidth={1.75}
            />
            <Text
              variant="bodySmall"
              style={[
                styles.statusText,
                backupStatus.isOverdue && { color: colors.primary },
              ]}
              color={backupStatus.isOverdue ? undefined : 'secondary'}
            >
              Último backup: {backupStatus.label}
            </Text>
          </View>
        </Card>

        <Card variant="surface" style={styles.card}>
          <Text variant="headline" style={styles.cardTitle}>
            Exportar dados
          </Text>
          <Text variant="bodyMedium" color="secondary">
            Gera um arquivo JSON com todo o histórico de treinos, rotinas, exercícios personalizados e preferências.
          </Text>
          <Button
            title="Exportar backup"
            variant="secondary"
            loading={isExporting}
            disabled={isExporting || isImporting}
            icon={<Download size={18} color={colors.onSurface} strokeWidth={1.75} />}
            onPress={handleExport}
          />
        </Card>

        <Card variant="surface" style={styles.card}>
          <Text variant="headline" style={styles.cardTitle}>
            Restaurar dados
          </Text>
          <Text variant="bodyMedium" color="secondary">
            Restaure suas rotinas e histórico a partir de um arquivo de backup previamente exportado.
          </Text>
          <Button
            title="Importar backup"
            variant="secondary"
            loading={isImporting}
            disabled={isExporting || isImporting}
            icon={<Upload size={18} color={colors.onSurface} strokeWidth={1.75} />}
            onPress={handlePickImportFile}
          />
        </Card>

        <View style={styles.privacyNote}>
          <ShieldCheck size={18} color={colors.success} strokeWidth={1.75} />
          <Text variant="bodySmall" color="secondary" style={styles.privacyText}>
            Seus arquivos de backup são salvos apenas onde você escolher no seu aparelho.
          </Text>
        </View>
      </ScrollView>

      <ConfirmModal
        visible={pendingRestore !== null}
        title="Restaurar backup?"
        description={
          pendingRestore ? formatSummaryDescription(pendingRestore.summary) : ''
        }
        confirmLabel="Restaurar"
        cancelLabel="Cancelar"
        isDanger
        onConfirm={handleConfirmRestore}
        onCancel={() => {
          triggerHaptic('light');
          setPendingRestore(null);
        }}
      />

      <Toast
        visible={toastVisible}
        message={toastMessage}
        type={toastType}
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
  scrollContent: {
    paddingHorizontal: spacing.margin,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
    gap: spacing.gutter,
  },
  card: {
    gap: spacing.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  cardTitle: {
    fontSize: 18,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.sm,
    backgroundColor: withAlpha(colors.onSurface, 0.04),
  },
  statusText: {
    flex: 1,
  },
  privacyNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
    paddingTop: spacing.xs,
  },
  privacyText: {
    flex: 1,
  },
});
