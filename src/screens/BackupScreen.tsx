import React, { useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Switch,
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
  TextField,
  ConfirmModal,
  Toast,
  triggerHaptic,
  type ToastType,
} from '../ui';
import { useSettingsStore } from '../store/useSettingsStore';
import {
  buildBackupPayload,
  exportBackupFile,
  formatLastBackupStatus,
  parseAndValidateBackup,
  restoreBackupPayload,
  type BackupSummary,
  type VoltBackupPayload,
} from '../db/backup';
import {
  fetchBackupFromGist,
  isBackupPayloadEmpty,
  loadGitHubBackupConfig,
  saveGitHubBackupConfig,
  uploadBackupToGist,
} from '../db/githubBackup';
import {
  Download,
  Upload,
  ShieldCheck,
  Database,
  Clock,
  Cloud,
  CloudUpload,
  CloudDownload,
  AlertTriangle,
} from 'lucide-react-native';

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
  const [isCloudUploading, setIsCloudUploading] = useState(false);
  const [isCloudRestoring, setIsCloudRestoring] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<PendingRestore | null>(null);
  const [pendingEmptyUploadPayload, setPendingEmptyUploadPayload] =
    useState<VoltBackupPayload | null>(null);

  const [githubToken, setGithubToken] = useState('');
  const [githubGistId, setGithubGistId] = useState('');
  const [autoBackupEnabled, setAutoBackupEnabled] = useState(true);
  const [lastAutoBackupError, setLastAutoBackupError] = useState<string | null>(null);

  const [toastVisible, setToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState<ToastType>('info');

  useEffect(() => {
    let active = true;
    loadGitHubBackupConfig()
      .then((cfg) => {
        if (!active) return;
        setGithubToken(cfg.token);
        setGithubGistId(cfg.gistId);
        setAutoBackupEnabled(cfg.autoBackupEnabled);
        setLastAutoBackupError(cfg.lastBackupError);
      })
      .catch(() => {
        // Ignora erro ao carregar configuração segura
      });
    return () => {
      active = false;
    };
  }, []);

  const isBusy = isExporting || isImporting || isCloudUploading || isCloudRestoring;

  const showToast = (message: string, type: ToastType) => {
    setToastMessage(message);
    setToastType(type);
    setToastVisible(true);
  };

  const backupStatus = formatLastBackupStatus(lastBackupAt);

  const handleExport = async () => {
    if (isBusy) return;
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
    if (isBusy) return;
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

  const executeCloudUpload = async (payload: VoltBackupPayload) => {
    setIsCloudUploading(true);
    try {
      await saveGitHubBackupConfig({ token: githubToken, gistId: githubGistId });
      const result = await uploadBackupToGist({
        token: githubToken,
        gistId: githubGistId,
        payload,
      });
      setGithubGistId(result.gistId);
      setLastAutoBackupError(null);
      triggerHaptic('success');
      showToast(
        result.created
          ? 'Backup salvo em um novo Gist privado.'
          : 'Backup atualizado no GitHub Gist.',
        'success'
      );
    } catch (err: any) {
      triggerHaptic('error');
      showToast(
        err?.message || 'Não foi possível enviar o backup para o GitHub.',
        'error'
      );
    } finally {
      setIsCloudUploading(false);
    }
  };

  const handleCloudUpload = async () => {
    if (isBusy) return;
    if (!githubToken.trim()) {
      triggerHaptic('error');
      showToast('Informe o Personal Access Token (Classic) do GitHub.', 'error');
      return;
    }

    triggerHaptic('light');
    const payload = buildBackupPayload();
    if (isBackupPayloadEmpty(payload)) {
      triggerHaptic('warning');
      setPendingEmptyUploadPayload(payload);
      return;
    }

    await executeCloudUpload(payload);
  };

  const handleConfirmEmptyCloudUpload = async () => {
    if (!pendingEmptyUploadPayload || isBusy) return;
    const payload = pendingEmptyUploadPayload;
    setPendingEmptyUploadPayload(null);
    await executeCloudUpload(payload);
  };

  const handleCloudRestore = async () => {
    if (isBusy) return;
    if (!githubToken.trim()) {
      triggerHaptic('error');
      showToast('Informe o Personal Access Token (Classic) do GitHub.', 'error');
      return;
    }

    triggerHaptic('light');
    setIsCloudRestoring(true);
    try {
      await saveGitHubBackupConfig({ token: githubToken, gistId: githubGistId });
      const result = await fetchBackupFromGist({
        token: githubToken,
        gistId: githubGistId,
      });
      setGithubGistId(result.gistId);
      triggerHaptic('warning');
      setPendingRestore({
        payload: result.payload,
        summary: result.summary,
      });
    } catch (err: any) {
      triggerHaptic('error');
      showToast(
        err?.message || 'Não foi possível buscar o backup no GitHub.',
        'error'
      );
    } finally {
      setIsCloudRestoring(false);
    }
  };

  const handleToggleAutoBackup = async (enabled: boolean) => {
    triggerHaptic('light');
    setAutoBackupEnabled(enabled);
    try {
      await saveGitHubBackupConfig({ autoBackupEnabled: enabled });
    } catch {
      // Ignora erro ao salvar preferência local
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
            disabled={isBusy}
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
            disabled={isBusy}
            icon={<Upload size={18} color={colors.onSurface} strokeWidth={1.75} />}
            onPress={handlePickImportFile}
          />
        </Card>

        <Card variant="surface" style={styles.card}>
          <View style={styles.cardHeader}>
            <Cloud size={22} color={colors.primary} strokeWidth={1.75} />
            <Text variant="headline" style={styles.cardTitle}>
              Backup no GitHub (Gist)
            </Text>
          </View>
          <Text variant="bodyMedium" color="secondary">
            Salve e sobrescreva um único backup privado no seu GitHub usando um Token Classic com escopo "gist".
          </Text>

          {lastAutoBackupError && (
            <View style={styles.cloudErrorBanner}>
              <AlertTriangle size={16} color={colors.error} strokeWidth={1.75} />
              <Text variant="bodySmall" style={styles.cloudErrorText}>
                Último backup automático falhou: {lastAutoBackupError}
              </Text>
            </View>
          )}

          <TextField
            label="Token Classic do GitHub"
            placeholder="ghp_..."
            value={githubToken}
            onChangeText={setGithubToken}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
          />

          <TextField
            label="Gist ID (opcional)"
            placeholder="Detectado automaticamente"
            value={githubGistId}
            onChangeText={setGithubGistId}
            autoCapitalize="none"
            autoCorrect={false}
            helperText="Deixe em branco para detectar automaticamente ao salvar ou restaurar."
          />

          <View style={styles.autoBackupRow}>
            <View style={styles.autoBackupInfo}>
              <Text variant="bodyMedium">Backup automático ao concluir treino</Text>
              <Text variant="bodySmall" color="secondary">
                Envia em segundo plano ao finalizar um treino (quando houver token).
              </Text>
            </View>
            <Switch
              value={autoBackupEnabled}
              onValueChange={handleToggleAutoBackup}
              trackColor={{ false: colors.surfaceContainerHighest, true: colors.primary }}
              thumbColor={colors.onPrimary}
            />
          </View>

          <View style={styles.cloudActions}>
            <Button
              title="Salvar na nuvem"
              variant="secondary"
              loading={isCloudUploading}
              disabled={isBusy}
              icon={<CloudUpload size={18} color={colors.onSurface} strokeWidth={1.75} />}
              onPress={handleCloudUpload}
            />
            <Button
              title="Restaurar da nuvem"
              variant="secondary"
              loading={isCloudRestoring}
              disabled={isBusy}
              icon={<CloudDownload size={18} color={colors.onSurface} strokeWidth={1.75} />}
              onPress={handleCloudRestore}
            />
          </View>
        </Card>

        <View style={styles.privacyNote}>
          <ShieldCheck size={18} color={colors.success} strokeWidth={1.75} />
          <Text variant="bodySmall" color="secondary" style={styles.privacyText}>
            Seus arquivos de backup são salvos apenas onde você escolher no seu aparelho.
          </Text>
        </View>
      </ScrollView>

      <ConfirmModal
        visible={pendingEmptyUploadPayload !== null}
        title="Banco local vazio"
        description="Você ainda não tem treinos ou sessões neste aparelho. Enviar agora pode sobrescrever um backup existente no GitHub. Deseja continuar mesmo assim?"
        confirmLabel="Enviar mesmo assim"
        cancelLabel="Cancelar"
        isDanger
        onConfirm={handleConfirmEmptyCloudUpload}
        onCancel={() => {
          triggerHaptic('light');
          setPendingEmptyUploadPayload(null);
        }}
      />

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
  cloudActions: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  autoBackupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.xs,
  },
  autoBackupInfo: {
    flex: 1,
    gap: 2,
  },
  cloudErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.sm,
    backgroundColor: withAlpha(colors.error, 0.1),
  },
  cloudErrorText: {
    flex: 1,
    color: colors.error,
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
