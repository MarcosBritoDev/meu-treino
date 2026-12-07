import React from 'react';
import { View, StyleSheet, Pressable } from 'react-native';
import { Layers, Flame, Unlink } from 'lucide-react-native';
import { BottomSheet } from './BottomSheet';
import { Text } from './Text';
import { radii, spacing } from '../theme';
import type { ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { triggerHaptic } from './haptics';
import { suggestPairType, SupersetType } from '../domain';

export interface CombinePairSheetProps {
  visible: boolean;
  exerciseA: { name: string; muscleGroup?: string } | null;
  exerciseB: { name: string; muscleGroup?: string } | null;
  currentType?: SupersetType | null;
  onSelectType: (type: SupersetType) => void;
  onUnlink?: () => void;
  onClose: () => void;
}

export const CombinePairSheet: React.FC<CombinePairSheetProps> = ({
  visible,
  exerciseA,
  exerciseB,
  currentType,
  onSelectType,
  onUnlink,
  onClose,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  if (!visible || !exerciseA || !exerciseB) return null;

  const suggestedType = suggestPairType(
    exerciseA.muscleGroup || '',
    exerciseB.muscleGroup || ''
  );

  const isAlreadyPaired = Boolean(currentType);

  // Bi-set usa o par pêssego (container da primária); SuperSet usa o coral puro.
  const biAccent = colors.onPrimaryContainer;
  const biTint = colors.primaryContainer;

  const handleSelect = (type: SupersetType) => {
    triggerHaptic('medium');
    onSelectType(type);
    onClose();
  };

  const handleUnlink = () => {
    triggerHaptic('light');
    onUnlink?.();
    onClose();
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={isAlreadyPaired ? 'Agrupamento do par' : 'Combinar exercícios'}
    >
      <View style={styles.container}>
        {/* Subtítulo indicando os dois exercícios que serão combinados */}
        <View style={styles.exercisesBanner}>
          <Text variant="bodyMedium" style={styles.bannerText} numberOfLines={2}>
            {exerciseA.name} + {exerciseB.name}
          </Text>
          <Text variant="labelSmall" style={styles.bannerSubtitle}>
            {exerciseA.muscleGroup && exerciseB.muscleGroup
              ? `${exerciseA.muscleGroup} e ${exerciseB.muscleGroup}`
              : 'Execução consecutiva sem descanso'}
          </Text>
        </View>

        {/* OPÇÃO 1: BI-SET */}
        <Pressable
          onPress={() => handleSelect('biset')}
          style={({ pressed }) => [
            styles.optionCard,
            suggestedType === 'biset' && styles.optionCardSuggestedBi,
            currentType === 'biset' && styles.optionCardActiveBi,
            pressed && styles.optionCardPressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Selecionar Bi-set"
        >
          <View style={styles.optionHeader}>
            <View style={styles.optionTitleRow}>
              <View style={[styles.iconWrap, { backgroundColor: biTint }]}>
                <Flame size={18} color={biAccent} strokeWidth={2} />
              </View>
              <Text variant="headline" style={[styles.optionTitle, { color: biAccent }]}>
                Bi-set
              </Text>
            </View>

            <View style={styles.badgesRow}>
              {suggestedType === 'biset' && (
                <View style={[styles.tagBadge, { backgroundColor: biTint }]}>
                  <Text style={[styles.tagBadgeText, { color: biAccent }]}>
                    Sugerido (mesmo músculo)
                  </Text>
                </View>
              )}
              {currentType === 'biset' && (
                <View style={[styles.tagBadge, { backgroundColor: colors.surfaceContainerHigh }]}>
                  <Text style={[styles.tagBadgeText, { color: colors.onSurface }]}>
                    Atual
                  </Text>
                </View>
              )}
            </View>
          </View>

          <Text variant="bodyMedium" style={styles.optionDescription}>
            Dois exercícios seguidos para o mesmo músculo, sem pausa entre eles. Economiza tempo e concentra fadiga local.
          </Text>
        </Pressable>

        {/* OPÇÃO 2: SUPERSET */}
        <Pressable
          onPress={() => handleSelect('superset')}
          style={({ pressed }) => [
            styles.optionCard,
            suggestedType === 'superset' && styles.optionCardSuggestedSuper,
            currentType === 'superset' && styles.optionCardActiveSuper,
            pressed && styles.optionCardPressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Selecionar SuperSet"
        >
          <View style={styles.optionHeader}>
            <View style={styles.optionTitleRow}>
              <View style={[styles.iconWrap, { backgroundColor: colors.primaryContainer }]}>
                <Layers size={18} color={colors.primary} strokeWidth={2} />
              </View>
              <Text variant="headline" style={[styles.optionTitle, { color: colors.primaryText }]}>
                SuperSet
              </Text>
            </View>

            <View style={styles.badgesRow}>
              {suggestedType === 'superset' && (
                <View style={[styles.tagBadge, { backgroundColor: colors.primaryContainer }]}>
                  <Text style={[styles.tagBadgeText, { color: colors.primaryText }]}>
                    Sugerido (músculos opostos)
                  </Text>
                </View>
              )}
              {currentType === 'superset' && (
                <View style={[styles.tagBadge, { backgroundColor: colors.surfaceContainerHigh }]}>
                  <Text style={[styles.tagBadgeText, { color: colors.onSurface }]}>
                    Atual
                  </Text>
                </View>
              )}
            </View>
          </View>

          <Text variant="bodyMedium" style={styles.optionDescription}>
            Dois exercícios seguidos para músculos opostos (antagonistas), sem pausa entre eles. Mantém o rendimento e reduz o tempo total do treino.
          </Text>
        </Pressable>

        {/* BOTÃO DE DESVINCULAR (Se já estiver combinado) */}
        {isAlreadyPaired && Boolean(onUnlink) && (
          <Pressable
            onPress={handleUnlink}
            style={({ pressed }) => [
              styles.unlinkButton,
              pressed && { opacity: 0.75 },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Desvincular par de exercícios"
          >
            <Unlink size={16} color={colors.error} strokeWidth={2} />
            <Text variant="bodyMedium" style={styles.unlinkButtonText}>
              Desvincular par
            </Text>
          </Pressable>
        )}
      </View>
    </BottomSheet>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: {
    gap: spacing.md,
    paddingTop: spacing.xs,
  },
  exercisesBanner: {
    backgroundColor: colors.surfaceContainer,
    borderRadius: radii.input,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  bannerText: {
    color: colors.onSurface,
    fontWeight: '600',
    fontSize: 16,
    lineHeight: 22,
  },
  bannerSubtitle: {
    color: colors.onSurfaceVariant,
    marginTop: 2,
    fontSize: 13,
  },
  optionCard: {
    backgroundColor: colors.surfaceContainer,
    borderRadius: radii.card,
    padding: spacing.md,
    minHeight: 56,
    borderWidth: 1.5,
    borderColor: colors.outlineVariant,
  },
  optionCardSuggestedBi: {
    borderColor: colors.onPrimaryContainer,
    backgroundColor: colors.surfaceContainer,
  },
  optionCardActiveBi: {
    borderColor: colors.onPrimaryContainer,
    backgroundColor: colors.surfaceContainerActive,
  },
  optionCardSuggestedSuper: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceContainer,
  },
  optionCardActiveSuper: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceContainerActive,
  },
  optionCardPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.995 }],
  },
  optionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  optionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  tagBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  tagBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  optionDescription: {
    color: colors.onSurfaceVariant,
    fontSize: 13.5,
    lineHeight: 19,
  },
  unlinkButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    minHeight: 48,
    borderRadius: radii.pill,
    backgroundColor: colors.transparent,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    marginTop: spacing.xs,
  },
  unlinkButtonText: {
    color: colors.error,
    fontWeight: '600',
    fontSize: 15,
  },
});
