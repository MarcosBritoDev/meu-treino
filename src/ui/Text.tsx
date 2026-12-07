import React, { useMemo } from 'react';
import {
  Text as RNText,
  TextProps as RNTextProps,
  StyleProp,
  TextStyle,
} from 'react-native';
import { typography } from '../theme';
import type { ThemeColors } from '../theme';
import { useTheme } from '../theme/ThemeContext';

export type TextVariant =
  | 'displayLarge'
  | 'displayMedium'
  | 'headline'
  | 'bodyLarge'
  | 'bodyMedium'
  | 'bodySmall'
  | 'labelSmall'
  | 'numberMedium'
  | 'numberSmall';

export type TextColor =
  | 'primary'
  | 'secondary'
  | 'muted'
  | 'coral'
  | 'pr'
  | 'error'
  | 'success'
  | 'dark';

export interface AppTextProps extends RNTextProps {
  variant?: TextVariant;
  color?: TextColor;
  style?: StyleProp<TextStyle>;
  tabular?: boolean;
}

/**
 * Cores de texto por token. Os acentos usam as variantes `*Text`, que mantêm
 * contraste AA sobre as superfícies de cada tema (no escuro são idênticas aos
 * acentos puros).
 */
const createTextColorMap = (c: ThemeColors): Record<TextColor, string> => ({
  primary: c.onSurface,
  secondary: c.onSurfaceVariant,
  muted: c.textMuted,
  coral: c.primaryText,
  pr: c.prText,
  error: c.error,
  success: c.successText,
  dark: c.onPrimary,
});

export const Text: React.FC<AppTextProps> = ({
  variant = 'bodyMedium',
  color = 'primary',
  style,
  children,
  tabular = false,
  ...props
}) => {
  const { colors } = useTheme();
  const textColorMap = useMemo(() => createTextColorMap(colors), [colors]);

  const fontStyle = typography[variant] || typography.bodyMedium;
  const textColor = textColorMap[color] || colors.onSurface;

  return (
    <RNText
      maxFontSizeMultiplier={1.3}
      style={[
        fontStyle,
        { color: textColor },
        tabular && { fontVariant: ['tabular-nums'] },
        style,
      ]}
      {...props}
    >
      {children}
    </RNText>
  );
};
