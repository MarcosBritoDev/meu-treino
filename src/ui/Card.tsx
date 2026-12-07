import React from 'react';
import {
  View,
  ViewStyle,
  Pressable,
  StyleSheet,
} from 'react-native';
import { radii, spacing } from '../theme';
import type { ThemeColors } from '../theme';
import { useThemedStyles } from '../theme/ThemeContext';

export type CardVariant = 'surface' | 'high' | 'highlight';

export interface CardProps {
  children: React.ReactNode;
  variant?: CardVariant;
  style?: ViewStyle;
  onPress?: () => void;
  accessibilityLabel?: string;
}

export const Card: React.FC<CardProps> = ({
  children,
  variant = 'surface',
  style,
  onPress,
  accessibilityLabel,
}) => {
  const styles = useThemedStyles(createStyles);

  const containerStyle = [
    styles.card,
    styles[variant],
    style,
  ];

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessible={true}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={({ pressed }) => [
          containerStyle,
          pressed && styles.pressed,
        ]}
      >
        {children}
      </Pressable>
    );
  }

  return (
    <View
      accessible={Boolean(accessibilityLabel)}
      accessibilityLabel={accessibilityLabel}
      style={containerStyle}
    >
      {children}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    borderRadius: radii.card, // 24px
    padding: spacing.cardPadding, // 16 a 20px (18px)
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  surface: {
    backgroundColor: colors.surfaceContainer,
  },
  high: {
    backgroundColor: colors.surfaceContainerHigh,
  },
  highlight: {
    backgroundColor: colors.primaryContainer, // destaque coral
    borderColor: colors.primary,
  },
  pressed: {
    opacity: 0.9,
    transform: [{ scale: 0.995 }],
  },
});
