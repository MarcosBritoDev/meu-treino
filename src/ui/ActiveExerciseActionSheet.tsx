import React from 'react';
import {
  View,
  StyleSheet,
  Pressable,
} from 'react-native';
import {
  Edit3,
  SkipForward,
  RefreshCw,
  Trash2,
  X,
  Info,
  Calculator,
  StickyNote,
} from 'lucide-react-native';
import { radii, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { Text } from './Text';
import { BottomSheet } from './BottomSheet';

export interface ActiveExerciseActionSheetProps {
  visible: boolean;
  onClose: () => void;
  exerciseName?: string;
  hasNote?: boolean;
  onEditNote?: () => void;
  onEditThisSession: () => void;
  onSkipExercise: () => void;
  onReplaceExercise: () => void;
  onRemoveExercise: () => void;
  onOpenPlateCalculator?: () => void;
}

export const ActiveExerciseActionSheet: React.FC<ActiveExerciseActionSheetProps> = ({
  visible,
  onClose,
  exerciseName,
  hasNote = false,
  onEditNote,
  onEditThisSession,
  onSkipExercise,
  onReplaceExercise,
  onRemoveExercise,
  onOpenPlateCalculator,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <View style={styles.container}>
        {/* CABEÇALHO */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text variant="headline" style={styles.title}>
              {exerciseName?.trim() || 'Opções do exercício'}
            </Text>
            <View style={styles.infoBadge}>
              <Info size={13} color={colors.primaryText} strokeWidth={2.2} />
              <Text variant="labelSmall" style={styles.infoBadgeText}>
                Apenas esta sessão em andamento
              </Text>
            </View>
          </View>
          <Pressable
            onPress={onClose}
            style={styles.closeButton}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Fechar menu"
          >
            <X size={20} color={colors.onSurfaceVariant} strokeWidth={2.2} />
          </Pressable>
        </View>

        {/* OPÇÕES DE AÇÃO */}
        <View style={styles.actionsList}>
          {/* 0. Adicionar / Editar nota fixa do exercício */}
          {Boolean(onEditNote) && (
            <Pressable
              onPress={() => {
                onClose();
                onEditNote?.();
              }}
              style={styles.actionItem}
              accessibilityRole="button"
              accessibilityLabel={hasNote ? 'Editar nota do exercício' : 'Adicionar nota do exercício'}
            >
              <View style={styles.actionIconCircle}>
                <StickyNote size={18} color={colors.primaryText} strokeWidth={2} />
              </View>
              <View style={styles.actionTextContainer}>
                <Text variant="bodyLarge" style={styles.actionTitle}>
                  {hasNote ? 'Editar nota' : 'Adicionar nota'}
                </Text>
                <Text variant="bodySmall" color="secondary">
                  Anotações de setup salvas para este e os próximos treinos
                </Text>
              </View>
            </Pressable>
          )}

          {/* 1. Editar metas deste treino */}
          <Pressable
            onPress={() => {
              onClose();
              onEditThisSession();
            }}
            style={styles.actionItem}
            accessibilityRole="button"
            accessibilityLabel="Editar metas deste treino"
          >
            <View style={styles.actionIconCircle}>
              <Edit3 size={18} color={colors.primaryText} strokeWidth={2} />
            </View>
            <View style={styles.actionTextContainer}>
              <Text variant="bodyLarge" style={styles.actionTitle}>
                Editar metas deste treino
              </Text>
              <Text variant="bodySmall" color="secondary">
                Ajustar séries alvo, metas de repetições ou descanso
              </Text>
            </View>
          </Pressable>

          {/* Calculadora de anilhas */}
          {Boolean(onOpenPlateCalculator) && (
            <Pressable
              onPress={() => {
                onClose();
                onOpenPlateCalculator?.();
              }}
              style={styles.actionItem}
              accessibilityRole="button"
              accessibilityLabel="Calculadora de anilhas"
            >
              <View style={styles.actionIconCircle}>
                <Calculator size={18} color={colors.primaryText} strokeWidth={2} />
              </View>
              <View style={styles.actionTextContainer}>
                <Text variant="bodyLarge" style={styles.actionTitle}>
                  Calculadora de anilhas
                </Text>
                <Text variant="bodySmall" color="secondary">
                  Calcular combinação de anilhas na barra para este exercício
                </Text>
              </View>
            </Pressable>
          )}

          {/* 2. Pular exercício hoje */}
          <Pressable
            onPress={() => {
              onClose();
              onSkipExercise();
            }}
            style={styles.actionItem}
            accessibilityRole="button"
            accessibilityLabel="Pular exercício hoje"
          >
            <View style={styles.actionIconCircle}>
              <SkipForward size={18} color={colors.onSurfaceVariant} strokeWidth={2} />
            </View>
            <View style={styles.actionTextContainer}>
              <Text variant="bodyLarge" style={styles.actionTitle}>
                Pular exercício hoje
              </Text>
              <Text variant="bodySmall" color="secondary">
                Avança para o próximo exercício sem registrar séries
              </Text>
            </View>
          </Pressable>

          {/* 3. Substituir por outro */}
          <Pressable
            onPress={() => {
              onClose();
              onReplaceExercise();
            }}
            style={styles.actionItem}
            accessibilityRole="button"
            accessibilityLabel="Substituir por outro exercício"
          >
            <View style={styles.actionIconCircle}>
              <RefreshCw size={18} color={colors.onSurfaceVariant} strokeWidth={2} />
            </View>
            <View style={styles.actionTextContainer}>
              <Text variant="bodyLarge" style={styles.actionTitle}>
                Substituir por outro
              </Text>
              <Text variant="bodySmall" color="secondary">
                Escolher outro exercício na biblioteca para o treino de hoje
              </Text>
            </View>
          </Pressable>

          {/* 4. Remover do treino de hoje */}
          <Pressable
            onPress={() => {
              onClose();
              onRemoveExercise();
            }}
            style={styles.actionItem}
            accessibilityRole="button"
            accessibilityLabel="Remover do treino de hoje"
          >
            <View style={[styles.actionIconCircle, { backgroundColor: colors.errorContainer }]}>
              <Trash2 size={18} color={colors.error} strokeWidth={2} />
            </View>
            <View style={styles.actionTextContainer}>
              <Text variant="bodyLarge" style={[styles.actionTitle, { color: colors.error }]}>
                Remover do treino de hoje
              </Text>
              <Text variant="bodySmall" color="secondary">
                Exclui este bloco desta sessão sem alterar sua rotina fixa
              </Text>
            </View>
          </Pressable>
        </View>
      </View>
    </BottomSheet>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  container: {
    paddingTop: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
    gap: 8,
  },
  headerLeft: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.onSurface,
  },
  infoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  infoBadgeText: {
    fontSize: 11,
    color: colors.primaryText,
    fontWeight: '500',
  },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceContainer,
  },
  actionsList: {
    paddingVertical: 14,
    gap: 12,
  },
  actionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  actionIconCircle: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionTextContainer: {
    flex: 1,
    gap: 2,
  },
  actionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.onSurface,
  },
});
