import React, { useEffect, useMemo, useRef } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  NavigationContainer,
  DarkTheme,
  DefaultTheme,
  type InitialState,
  type Theme,
} from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useFonts, Outfit_600SemiBold, Outfit_700Bold } from '@expo-google-fonts/outfit';
import { DMSans_400Regular, DMSans_500Medium } from '@expo-google-fonts/dm-sans';
import { AppNavigator } from './src/navigation';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';
import { useSettingsStore } from './src/store/useSettingsStore';
import { getActiveInProgressSession } from './src/db/sessions';
import { initRestNotifications } from './src/utils/restNotifications';

function AppContent() {
  const [fontsLoaded] = useFonts({
    Outfit_600SemiBold,
    Outfit_700Bold,
    DMSans_400Regular,
    DMSans_500Medium,
  });

  const loadSettings = useSettingsStore((s) => s.loadSettings);
  const isReady = useSettingsStore((s) => s.isReady);
  const onboarded = useSettingsStore((s) => s.onboarded);
  const { colors, isDark } = useTheme();
  const bootInitialStateRef = useRef<InitialState | undefined | null>(null);

  useEffect(() => {
    loadSettings();
    void initRestNotifications();
  }, [loadSettings]);

  if (isReady && bootInitialStateRef.current === null) {
    if (onboarded) {
      const active = getActiveInProgressSession();
      bootInitialStateRef.current = active
        ? {
            index: 1,
            routes: [
              { name: 'MainTabs' },
              {
                name: 'ActiveSession',
                params: {
                  sessionId: active.sessionId,
                  ...(active.workoutId ? { workoutId: active.workoutId } : {}),
                },
              },
            ],
          }
        : undefined;
    } else {
      bootInitialStateRef.current = undefined;
    }
  }

  const navigationTheme = useMemo<Theme>(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      dark: isDark,
      colors: {
        ...base.colors,
        background: colors.background,
        card: colors.surfaceContainer,
        text: colors.onSurface,
        border: colors.outlineVariant,
        primary: colors.primary,
        notification: colors.primary,
      },
    };
  }, [colors, isDark]);

  const statusBarStyle = isDark ? 'light' : 'dark';

  if (!fontsLoaded || !isReady) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.background }]}>
        <StatusBar style={statusBarStyle} />
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={[styles.root, { backgroundColor: colors.background }]}>
      <SafeAreaProvider>
        <StatusBar style={statusBarStyle} />
        <NavigationContainer
          theme={navigationTheme}
          initialState={bootInitialStateRef.current ?? undefined}
        >
          <AppNavigator />
        </NavigationContainer>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
