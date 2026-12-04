import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { CheckCircle2, AlertCircle, Info } from 'lucide-react-native';
import { colors, radii, spacing } from '../theme';
import { Text } from './Text';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const ENTER_DURATION = 220;
const EXIT_DURATION = 180;
const ENTER_OFFSET_Y = 16;

export type ToastType = 'success' | 'error' | 'info';

export interface ToastProps {
  message: string;
  type?: ToastType;
  visible: boolean;
  durationMs?: number;
  onDismiss: () => void;
}

export const Toast: React.FC<ToastProps> = ({
  message,
  type = 'success',
  visible,
  durationMs = 4000,
  onDismiss,
}) => {
  const reducedMotion = useReducedMotion();
  const [mounted, setMounted] = useState(visible);

  const opacity = useSharedValue(0);
  const translateY = useSharedValue(reducedMotion ? 0 : ENTER_OFFSET_Y);

  // Ref estável para onDismiss — evita reiniciar o timer quando o pai passa arrow inline.
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (visible) {
      if (!mounted) {
        setMounted(true);
        return;
      }
      cancelAnimation(opacity);
      cancelAnimation(translateY);

      opacity.set(withTiming(1, { duration: ENTER_DURATION, easing: EASE_OUT }));
      if (reducedMotion) {
        translateY.set(0);
      } else {
        translateY.set(withTiming(0, { duration: ENTER_DURATION, easing: EASE_OUT }));
      }

      const timer = setTimeout(() => {
        onDismissRef.current();
      }, durationMs);

      return () => clearTimeout(timer);
    }

    if (mounted) {
      cancelAnimation(opacity);
      cancelAnimation(translateY);

      opacity.set(
        withTiming(0, { duration: EXIT_DURATION, easing: EASE_OUT }, (finished) => {
          if (finished) {
            scheduleOnRN(setMounted, false);
          }
        })
      );
      if (!reducedMotion) {
        translateY.set(withTiming(ENTER_OFFSET_Y, { duration: EXIT_DURATION, easing: EASE_OUT }));
      }
    }
  }, [visible, message, durationMs, reducedMotion, mounted, opacity, translateY]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: translateY.get() }],
  }));

  if (!mounted) return null;

  const IconComponent =
    type === 'success'
      ? CheckCircle2
      : type === 'error'
      ? AlertCircle
      : Info;

  const iconColor =
    type === 'success'
      ? colors.success
      : type === 'error'
      ? colors.error
      : colors.primary;

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.container, animatedStyle]}
      accessible={true}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <View style={styles.toastBox}>
        <IconComponent size={20} color={iconColor} strokeWidth={1.75} />
        <Text variant="bodySmall" style={styles.text}>
          {message}
        </Text>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: spacing.tabBarHeight + spacing.margin,
    left: spacing.margin,
    right: spacing.margin,
    alignItems: 'center',
    zIndex: 9999,
  },
  toastBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerHigh, // #2D2925
    borderRadius: radii.pill,
    paddingVertical: spacing.gutter,
    paddingHorizontal: spacing.lg,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    minHeight: spacing.touchTargetMin,
    gap: spacing.sm,
  },
  text: {
    color: colors.onSurface,
    flexShrink: 1,
  },
});
