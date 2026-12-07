import React, { createContext, useContext, useMemo } from 'react';
import {
  StyleSheet,
  useColorScheme,
  type ImageStyle,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import {
  THEMES,
  DEFAULT_THEME_ID,
  DEFAULT_THEME_PREFERENCE,
  resolveThemeId,
  type ThemeColors,
  type ThemeDefinition,
  type ThemeId,
  type ThemePreference,
} from './colors';
import { useSettingsStore } from '../store/useSettingsStore';

export interface ThemeContextValue {
  theme: ThemeDefinition;
  themeId: ThemeId;
  colors: ThemeColors;
  preference: ThemePreference;
  isDark: boolean;
  setThemePreference: (preference: ThemePreference) => Promise<void>;
}

const defaultTheme = THEMES[DEFAULT_THEME_ID];

/**
 * Valor de fallback (fora do Provider): Warm Dark, sem persistência.
 * Evita crash em testes/telas renderizadas isoladamente.
 */
const fallbackValue: ThemeContextValue = {
  theme: defaultTheme,
  themeId: defaultTheme.id,
  colors: defaultTheme.colors,
  preference: DEFAULT_THEME_PREFERENCE,
  isDark: defaultTheme.isDark,
  setThemePreference: async () => {},
};

const ThemeContext = createContext<ThemeContextValue>(fallbackValue);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const preference = useSettingsStore((s) => s.themeMode);
  const setThemeMode = useSettingsStore((s) => s.setThemeMode);
  const systemScheme = useColorScheme();

  const value = useMemo<ThemeContextValue>(() => {
    const themeId = resolveThemeId(preference, systemScheme);
    const theme = THEMES[themeId];
    return {
      theme,
      themeId,
      colors: theme.colors,
      preference,
      isDark: theme.isDark,
      setThemePreference: setThemeMode,
    };
  }, [preference, systemScheme, setThemeMode]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

/**
 * Cria estilos dependentes do tema, recalculando apenas quando o tema muda.
 *
 * Declare a factory no escopo do módulo (fora do componente) para que a
 * referência seja estável:
 *
 *   const makeStyles = (c: ThemeColors) => ({ root: { backgroundColor: c.background } });
 *   const styles = useThemedStyles(makeStyles);
 */
export function useThemedStyles<T extends NamedStyles<T>>(
  factory: (colors: ThemeColors, theme: ThemeDefinition) => T
): T {
  const { theme } = useTheme();
  return useMemo(() => StyleSheet.create(factory(theme.colors, theme)), [factory, theme]);
}
