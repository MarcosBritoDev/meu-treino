import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Target } from 'lucide-react-native';
import { fontFamilies, radii, spacing, withAlpha, type ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { Text } from './Text';
import { triggerHaptic } from './haptics';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

export interface WeeklyGoalSheetProps {
  visible: boolean;
  currentGoal: number;
  onClose: () => void;
  onSave: (goal: number) => void;
}

function getGoalHint(goal: number): string {
  if (goal <= 2) return 'Ritmo leve para manter o hábito em semanas corridas.';
  if (goal <= 4) return 'Equilíbrio sólido entre estímulo e recuperação.';
  if (goal <= 6) return 'Alta frequência para volume semanal consistente.';
  return 'Compromisso diário — lembre-se de dosar a intensidade.';
}

interface GoalPillProps {
  dayCount: number;
  selected: boolean;
  onSelect: (count: number) => void;
}

const GoalPill: React.FC<GoalPillProps> = ({ dayCount, selected, onSelect }) => {
  const styles = useThemedStyles(createStyles);
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    if (!reducedMotion) {
      scale.value = withTiming(0.94, { duration: 110, easing: EASE_OUT });
    }
  };

  const handlePressOut = () => {
    if (!reducedMotion) {
      scale.value = withTiming(1, { duration: 160, easing: EASE_OUT });
    }
  };

  return (
    <Animated.View style={[styles.pillWrapper, animatedStyle]}>
      <Pressable
        onPress={() => {
          triggerHaptic('selection');
          onSelect(dayCount);
        }}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        accessible={true}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={`${dayCount} ${dayCount === 1 ? 'treino' : 'treinos'} por semana`}
        style={[styles.pill, selected && styles.pillSelected]}
      >
        <Text
          variant="numberMedium"
          tabular
          style={[styles.pillText, selected && styles.pillTextSelected]}
        >
          {dayCount}
        </Text>
      </Pressable>
    </Animated.View>
  );
};

export const WeeklyGoalSheet: React.FC<WeeklyGoalSheetProps> = ({
  visible,
  currentGoal,
  onClose,
  onSave,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [selectedGoal, setSelectedGoal] = useState<number>(
    Math.min(7, Math.max(1, Math.round(currentGoal || 3)))
  );

  useEffect(() => {
    if (visible) {
      setSelectedGoal(Math.min(7, Math.max(1, Math.round(currentGoal || 3))));
    }
  }, [visible, currentGoal]);

  const handleSave = () => {
    triggerHaptic('medium');
    onSave(selectedGoal);
    onClose();
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Meta semanal">
      <View style={styles.content}>
        <View style={styles.headerRow}>
          <View style={styles.iconBadge}>
            <Target size={18} color={colors.primaryText} strokeWidth={2} />
          </View>
          <View style={styles.headerTextCol}>
            <Text variant="bodyLarge" style={styles.headerTitle}>Quantos treinos por semana?</Text>
            <Text variant="bodySmall" color="secondary">
              Semanas que atingirem a meta mantêm sua sequência ativa.
            </Text>
          </View>
        </View>

        <View style={styles.pillsRow}>
          {[1, 2, 3, 4, 5, 6, 7].map((count) => (
            <GoalPill
              key={count}
              dayCount={count}
              selected={selectedGoal === count}
              onSelect={setSelectedGoal}
            />
          ))}
        </View>

        <View style={styles.hintBox}>
          <Text variant="bodySmall" color="secondary">
            {getGoalHint(selectedGoal)}
          </Text>
        </View>

        <Button
          title={`Salvar meta (${selectedGoal}x/sem)`}
          variant="primary"
          onPress={handleSave}
        />
      </View>
    </BottomSheet>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: {
      gap: 16,
      paddingTop: 4,
      paddingBottom: 8,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    iconBadge: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: withAlpha(colors.primary, 0.14),
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerTextCol: {
      flex: 1,
      gap: 2,
    },
    headerTitle: {
      fontFamily: fontFamilies.outfitSemiBold,
    },
    pillsRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 6,
    },
    pillWrapper: {
      flex: 1,
    },
    pill: {
      height: 48,
      borderRadius: radii.input,
      backgroundColor: colors.surfaceContainerHigh,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pillSelected: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    pillText: {
      fontFamily: fontFamilies.outfitBold,
      color: colors.onSurface,
    },
    pillTextSelected: {
      color: colors.onPrimary,
    },
    hintBox: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: radii.input,
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
    },
  });
