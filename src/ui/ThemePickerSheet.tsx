import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Check, Monitor } from 'lucide-react-native';
import {
  DARK_THEMES,
  LIGHT_THEMES,
  radii,
  spacing,
  withAlpha,
  type ThemeColors,
  type ThemeDefinition,
  type ThemePalettePreview,
  type ThemePreference,
} from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { BottomSheet } from './BottomSheet';
import { Text } from './Text';
import { triggerHaptic } from './haptics';

const SWATCH_KEYS: (keyof ThemePalettePreview)[] = [
  'background',
  'surface',
  'border',
  'text',
  'accent',
  'bold',
  'italic',
  'code',
  'success',
  'warning',
  'error',
];

export interface ThemePaletteDotsProps {
  palette: ThemePalettePreview;
  size?: number;
}

export const ThemePaletteDots: React.FC<ThemePaletteDotsProps> = ({
  palette,
  size = 14,
}) => {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.dotsRow}>
      {SWATCH_KEYS.map((key) => (
        <View
          key={key}
          style={[
            styles.dot,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: palette[key],
            },
          ]}
        />
      ))}
    </View>
  );
};

interface ThemeOptionCardProps {
  themeDef: ThemeDefinition;
  selected: boolean;
  onSelect: () => void;
}

const ThemeOptionCard: React.FC<ThemeOptionCardProps> = ({
  themeDef,
  selected,
  onSelect,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { palette } = themeDef;

  return (
    <Pressable
      onPress={() => {
        triggerHaptic('selection');
        onSelect();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`Tema ${themeDef.name}`}
      style={({ pressed }) => [
        styles.optionCard,
        selected && styles.optionCardSelected,
        pressed && styles.optionCardPressed,
      ]}
    >
      <View style={styles.optionHeader}>
        <View style={styles.optionTitleRow}>
          <Text variant="bodyLarge" style={styles.optionName}>
            {themeDef.name}
          </Text>
          <View style={styles.toneBadge}>
            <Text variant="labelSmall" color="secondary">
              {themeDef.isDark ? 'Escuro' : 'Claro'}
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.checkCircle,
            selected ? styles.checkCircleActive : styles.checkCircleInactive,
          ]}
        >
          {selected && <Check size={14} color={colors.onPrimary} strokeWidth={2.5} />}
        </View>
      </View>

      {/* Mini pré-visualização da interface com as cores reais do tema */}
      <View
        style={[
          styles.miniPreview,
          {
            backgroundColor: palette.background,
            borderColor: palette.border,
          },
        ]}
      >
        <View
          style={[
            styles.miniSurface,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
            },
          ]}
        >
          <View style={styles.miniTextCol}>
            <View style={[styles.miniLinePrimary, { backgroundColor: palette.text }]} />
            <View style={[styles.miniLineMuted, { backgroundColor: palette.textMuted }]} />
          </View>
          <View style={[styles.miniAccentPill, { backgroundColor: palette.accent }]} />
        </View>
      </View>

      {/* Paleta completa de cores do tema */}
      <ThemePaletteDots palette={palette} size={15} />
    </Pressable>
  );
};

export interface ThemePickerSheetProps {
  visible: boolean;
  value: ThemePreference;
  onSelect: (preference: ThemePreference) => void;
  onClose: () => void;
}

export const ThemePickerSheet: React.FC<ThemePickerSheetProps> = ({
  visible,
  value,
  onSelect,
  onClose,
}) => {
  const { colors, theme: activeResolvedTheme } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const isSystemSelected = value === 'system';

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Escolher tema"
      heightPercent={84}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Automático (Sistema) */}
        <Text variant="labelSmall" color="secondary" style={styles.sectionTitle}>
          Automático
        </Text>
        <Pressable
          onPress={() => {
            triggerHaptic('selection');
            onSelect('system');
          }}
          accessibilityRole="button"
          accessibilityState={{ selected: isSystemSelected }}
          accessibilityLabel="Seguir tema do sistema"
          style={({ pressed }) => [
            styles.systemCard,
            isSystemSelected && styles.optionCardSelected,
            pressed && styles.optionCardPressed,
          ]}
        >
          <View style={styles.systemLeft}>
            <View style={styles.systemIconBox}>
              <Monitor size={18} color={colors.primaryText} />
            </View>
            <View style={styles.systemTexts}>
              <Text variant="bodyLarge" style={styles.optionName}>
                Sistema
              </Text>
              <Text variant="bodySmall" color="secondary">
                Acompanha o aparelho ({activeResolvedTheme.isDark ? 'Escuro' : 'Claro'})
              </Text>
            </View>
          </View>
          <View
            style={[
              styles.checkCircle,
              isSystemSelected ? styles.checkCircleActive : styles.checkCircleInactive,
            ]}
          >
            {isSystemSelected && (
              <Check size={14} color={colors.onPrimary} strokeWidth={2.5} />
            )}
          </View>
        </Pressable>

        {/* Escuros */}
        <Text variant="labelSmall" color="secondary" style={styles.sectionTitle}>
          Escuros ({DARK_THEMES.length})
        </Text>
        <View style={styles.listGroup}>
          {DARK_THEMES.map((themeDef) => (
            <ThemeOptionCard
              key={themeDef.id}
              themeDef={themeDef}
              selected={value === themeDef.id}
              onSelect={() => onSelect(themeDef.id)}
            />
          ))}
        </View>

        {/* Claros */}
        <Text variant="labelSmall" color="secondary" style={styles.sectionTitle}>
          Claros ({LIGHT_THEMES.length})
        </Text>
        <View style={styles.listGroup}>
          {LIGHT_THEMES.map((themeDef) => (
            <ThemeOptionCard
              key={themeDef.id}
              themeDef={themeDef}
              selected={value === themeDef.id}
              onSelect={() => onSelect(themeDef.id)}
            />
          ))}
        </View>
      </ScrollView>
    </BottomSheet>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    scrollContent: {
      paddingBottom: spacing.xl,
      gap: spacing.sm,
    },
    sectionTitle: {
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginTop: spacing.sm,
      marginBottom: 2,
      paddingHorizontal: 2,
    },
    listGroup: {
      gap: spacing.sm,
    },
    systemCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: spacing.md,
      borderRadius: radii.card,
      backgroundColor: colors.surfaceContainerHigh,
      borderWidth: 1.5,
      borderColor: colors.outlineVariant,
    },
    systemLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      flex: 1,
    },
    systemIconBox: {
      width: 36,
      height: 36,
      borderRadius: radii.pill,
      backgroundColor: colors.primaryContainer,
      alignItems: 'center',
      justifyContent: 'center',
    },
    systemTexts: {
      flex: 1,
      gap: 2,
    },
    optionCard: {
      padding: spacing.md,
      borderRadius: radii.card,
      backgroundColor: colors.surfaceContainerHigh,
      borderWidth: 1.5,
      borderColor: colors.outlineVariant,
      gap: spacing.sm,
    },
    optionCardSelected: {
      borderColor: colors.primary,
      backgroundColor: withAlpha(colors.primary, 0.1),
    },
    optionCardPressed: {
      transform: [{ scale: 0.985 }],
    },
    optionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    optionTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      flex: 1,
    },
    optionName: {
      fontSize: 16,
      fontWeight: '600',
    },
    toneBadge: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceContainerHighest,
    },
    checkCircle: {
      width: 24,
      height: 24,
      borderRadius: radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkCircleActive: {
      backgroundColor: colors.primary,
    },
    checkCircleInactive: {
      borderWidth: 1.5,
      borderColor: colors.outline,
      backgroundColor: 'transparent',
    },
    miniPreview: {
      padding: 8,
      borderRadius: radii.input,
      borderWidth: 1,
    },
    miniSurface: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: 10,
      borderWidth: 1,
      gap: 10,
    },
    miniTextCol: {
      flex: 1,
      gap: 5,
    },
    miniLinePrimary: {
      height: 6,
      width: '55%',
      borderRadius: 3,
    },
    miniLineMuted: {
      height: 5,
      width: '80%',
      borderRadius: 3,
    },
    miniAccentPill: {
      width: 26,
      height: 12,
      borderRadius: 6,
    },
    dotsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
    },
    dot: {
      borderWidth: 1,
      borderColor: 'rgba(128, 128, 128, 0.32)',
    },
  });
