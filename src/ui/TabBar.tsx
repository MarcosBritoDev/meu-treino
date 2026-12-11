import React from 'react';
import {
  View,
  Pressable,
  StyleSheet,
} from 'react-native';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Home,
  Dumbbell,
  BookOpen,
  TrendingUp,
} from 'lucide-react-native';
import { spacing, typography } from '../theme';
import type { ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { Text } from './Text';
import { triggerHaptic } from './haptics';

/**
 * TabBar — 72px de altura
 * 4 abas na ordem exata: Início, Treinos, Biblioteca, Progresso
 * Ícone preenchido + rótulo coral na ativa; mudo na inativa.
 */
export const TabBar: React.FC<BottomTabBarProps> = ({
  state,
  descriptors,
  navigation,
  insets,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const safeInsets = useSafeAreaInsets();
  const bottomInset = insets?.bottom ?? safeInsets.bottom;

  const tabIcons: Record<string, React.ElementType> = {
    Inicio: Home,
    Treinos: Dumbbell,
    Biblioteca: BookOpen,
    Progresso: TrendingUp,
  };

  const tabLabels: Record<string, string> = {
    Inicio: 'Início',
    Treinos: 'Treinos',
    Biblioteca: 'Biblioteca',
    Progresso: 'Progresso',
  };

  return (
    <View
      style={[
        styles.container,
        {
          height: spacing.tabBarHeight + bottomInset,
          paddingBottom: bottomInset,
        },
      ]}
    >
      {state.routes.map((route, index) => {
        const { options } = descriptors[route.key];
        const isFocused = state.index === index;

        const onPress = () => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });

          if (!isFocused && !event.defaultPrevented) {
            triggerHaptic('selection');
            navigation.navigate(route.name);
          }
        };

        const IconComponent = tabIcons[route.name] || Home;
        const label = tabLabels[route.name] || route.name;
        // `primaryText` mantém o coral legível sobre o fundo claro.
        const color = isFocused ? colors.primaryText : colors.textMuted;

        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: isFocused }}
            accessibilityLabel={options.tabBarAccessibilityLabel || label}
            onPress={onPress}
            style={styles.tabItem}
          >
            <View style={styles.iconContainer}>
              <IconComponent
                size={22}
                color={color}
                strokeWidth={isFocused ? 2.2 : 1.75}
                fill={isFocused ? color : 'none'}
              />
            </View>
            <Text
              variant="labelSmall"
              style={[
                styles.label,
                { color },
                isFocused ? styles.activeLabel : undefined,
              ]}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: {
    height: spacing.tabBarHeight, // 72px
    flexDirection: 'row',
    backgroundColor: colors.surfaceContainer,
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: spacing.sm,
  },
  tabItem: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: spacing.touchTargetMin,
  },
  iconContainer: {
    marginBottom: 4,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: typography.labelSmall.fontFamily,
    fontSize: 12,
  },
  activeLabel: {
    fontWeight: '600',
  },
});
