import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Copy, Share2 } from 'lucide-react-native';
import { BottomSheet } from './BottomSheet';
import { Text } from './Text';
import { triggerHaptic } from './haptics';
import { radii, spacing, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';

export interface ExportTransferSheetProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  onCopyJson: () => void | Promise<void>;
  onShareFile: () => void | Promise<void>;
}

export const ExportTransferSheet: React.FC<ExportTransferSheetProps> = ({
  visible,
  title,
  subtitle,
  onClose,
  onCopyJson,
  onShareFile,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <BottomSheet visible={visible} onClose={onClose} title={title} heightPercent={38}>
      <View style={styles.container}>
        {subtitle ? (
          <Text variant="bodySmall" color="secondary" style={styles.subtitle}>
            {subtitle}
          </Text>
        ) : null}

        <Pressable
          onPress={() => {
            triggerHaptic('light');
            onClose();
            void onCopyJson();
          }}
          style={({ pressed }) => [
            styles.optionCard,
            pressed && styles.optionCardPressed,
          ]}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel="Copiar JSON"
        >
          <View style={styles.iconBox}>
            <Copy size={20} color={colors.primary} strokeWidth={1.9} />
          </View>
          <View style={styles.optionTextWrap}>
            <Text variant="bodyLarge" style={styles.optionTitle}>
              Copiar JSON
            </Text>
            <Text variant="bodySmall" color="secondary">
              Copia o conteúdo formatado para colar em outra conversa ou app.
            </Text>
          </View>
        </Pressable>

        <Pressable
          onPress={() => {
            triggerHaptic('light');
            onClose();
            void onShareFile();
          }}
          style={({ pressed }) => [
            styles.optionCard,
            pressed && styles.optionCardPressed,
          ]}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel="Compartilhar arquivo .json"
        >
          <View style={styles.iconBox}>
            <Share2 size={20} color={colors.primary} strokeWidth={1.9} />
          </View>
          <View style={styles.optionTextWrap}>
            <Text variant="bodyLarge" style={styles.optionTitle}>
              Compartilhar arquivo .json
            </Text>
            <Text variant="bodySmall" color="secondary">
              Envia um arquivo .json pelo menu de compartilhamento do sistema.
            </Text>
          </View>
        </Pressable>
      </View>
    </BottomSheet>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  container: {
    gap: spacing.sm,
    paddingBottom: spacing.md,
  },
  subtitle: {
    marginBottom: spacing.xs,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surfaceContainer,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  optionCardPressed: {
    backgroundColor: colors.surfaceContainerHigh,
    transform: [{ scale: 0.99 }],
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: radii.sm,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionTextWrap: {
    flex: 1,
    gap: 2,
  },
    optionTitle: {
      color: colors.onSurface,
      fontWeight: '600',
    },
  });
