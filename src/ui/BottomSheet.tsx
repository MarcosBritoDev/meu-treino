import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Modal,
  View,
  StyleSheet,
  Pressable,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  interpolate,
  Extrapolation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
} from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { radii, spacing } from '../theme';
import type { ThemeColors } from '../theme';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { Text } from './Text';
import { triggerHaptic } from './haptics';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const DISMISS_RATIO = 0.4;

function project(velocity: number, decelerationRate = 0.998): number {
  'worklet';
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

function rubberband(overshoot: number, dimension: number, constant = 0.55): number {
  'worklet';
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

export interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  heightPercent?: number;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  visible,
  onClose,
  title,
  children,
  heightPercent,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const reducedMotionSV = useSharedValue(reducedMotion);
  const [mounted, setMounted] = useState(visible);

  const initialHeight = Math.max(240, Math.round(windowHeight * 0.45));
  const sheetHeight = useSharedValue(initialHeight);
  const translateY = useSharedValue(reducedMotion ? 0 : initialHeight);
  const backdropProgress = useSharedValue(0);
  const dragStartY = useSharedValue(0);
  const isClosing = useSharedValue(false);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const wasOpenRef = useRef(false);

  useEffect(() => {
    reducedMotionSV.set(reducedMotion);
  }, [reducedMotion, reducedMotionSV]);

  const finishClose = useCallback(() => {
    wasOpenRef.current = false;
    setMounted(false);
    onCloseRef.current();
  }, []);

  const finishCloseWithoutCallback = useCallback(() => {
    wasOpenRef.current = false;
    setMounted(false);
  }, []);

  const animateClose = useCallback(
    (notifyParent: boolean, velocity = 0) => {
      if (isClosing.get()) return;
      isClosing.set(true);
      cancelAnimation(translateY);
      cancelAnimation(backdropProgress);

      const doneCb = notifyParent ? finishClose : finishCloseWithoutCallback;

      if (reducedMotion) {
        backdropProgress.set(
          withTiming(0, { duration: 150, easing: EASE_OUT }, (finished) => {
            isClosing.set(false);
            if (finished) {
              scheduleOnRN(doneCb);
            }
          })
        );
        return;
      }

      const targetY = Math.max(sheetHeight.get(), 240);
      backdropProgress.set(withTiming(0, { duration: 180, easing: EASE_OUT }));
      translateY.set(
        withSpring(
          targetY,
          {
            duration: 280,
            dampingRatio: 1,
            velocity: Math.max(0, velocity),
            overshootClamping: true,
            reduceMotion: ReduceMotion.System,
          },
          (finished) => {
            isClosing.set(false);
            if (finished) {
              scheduleOnRN(doneCb);
            }
          }
        )
      );
    },
    [
      backdropProgress,
      finishClose,
      finishCloseWithoutCallback,
      isClosing,
      reducedMotion,
      sheetHeight,
      translateY,
    ]
  );

  useEffect(() => {
    if (visible) {
      if (!mounted) {
        setMounted(true);
        return;
      }
      if (wasOpenRef.current) return;
      wasOpenRef.current = true;
      isClosing.set(false);
      cancelAnimation(translateY);
      cancelAnimation(backdropProgress);

      if (reducedMotion) {
        translateY.set(0);
        backdropProgress.set(0);
        backdropProgress.set(withTiming(1, { duration: 160, easing: EASE_OUT }));
      } else {
        const startOffset = Math.max(sheetHeight.get(), 240);
        translateY.set(startOffset);
        backdropProgress.set(0);
        backdropProgress.set(withTiming(1, { duration: 180, easing: EASE_OUT }));
        translateY.set(
          withSpring(0, {
            duration: 300,
            dampingRatio: 0.9,
            overshootClamping: true,
            reduceMotion: ReduceMotion.System,
          })
        );
      }
    } else {
      wasOpenRef.current = false;
      if (mounted) {
        animateClose(false);
      }
    }
  }, [visible, mounted, reducedMotion, animateClose, backdropProgress, isClosing, sheetHeight, translateY]);

  const fireSnapHaptic = useCallback(() => {
    triggerHaptic('light');
  }, []);

  const handleCloseAction = useCallback(() => {
    triggerHaptic('light');
    animateClose(true);
  }, [animateClose]);

  const panGesture = usePanGesture({
    activeOffsetY: 6,
    onBegin: () => {
      'worklet';
      cancelAnimation(translateY);
      isClosing.set(false);
      dragStartY.set(translateY.get());
    },
    onUpdate: (e) => {
      'worklet';
      const next = dragStartY.get() + e.translationY;
      const h = Math.max(sheetHeight.get(), 240);
      if (next >= 0) {
        translateY.set(next);
      } else if (reducedMotionSV.get()) {
        translateY.set(0);
      } else {
        translateY.set(rubberband(next, h));
      }
    },
    onDeactivate: (e) => {
      'worklet';
      const h = Math.max(sheetHeight.get(), 240);
      const currentY = translateY.get();
      const projected = currentY + project(e.velocityY);
      const shouldDismiss = !e.canceled && projected > h * DISMISS_RATIO;

      if (shouldDismiss) {
        isClosing.set(true);
        if (reducedMotionSV.get()) {
          backdropProgress.set(
            withTiming(0, { duration: 150, easing: EASE_OUT }, (finished) => {
              isClosing.set(false);
              if (finished) {
                scheduleOnRN(fireSnapHaptic);
                scheduleOnRN(finishClose);
              }
            })
          );
          return;
        }

        scheduleOnRN(fireSnapHaptic);
        backdropProgress.set(withTiming(0, { duration: 180, easing: EASE_OUT }));
        translateY.set(
          withSpring(
            h,
            {
              duration: 280,
              dampingRatio: 1,
              velocity: Math.max(0, e.velocityY),
              overshootClamping: true,
              reduceMotion: ReduceMotion.System,
            },
            (finished) => {
              isClosing.set(false);
              if (finished) {
                scheduleOnRN(finishClose);
              }
            }
          )
        );
        return;
      }

      isClosing.set(false);
      if (reducedMotionSV.get()) {
        translateY.set(0);
      } else {
        translateY.set(
          withSpring(0, {
            duration: 300,
            dampingRatio: 0.9,
            velocity: e.velocityY,
            overshootClamping: true,
            reduceMotion: ReduceMotion.System,
          })
        );
      }
      if (currentY > 12) {
        scheduleOnRN(fireSnapHaptic);
      }
    },
  });

  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.get() }],
  }));

  const backdropAnimatedStyle = useAnimatedStyle(() => {
    const h = Math.max(sheetHeight.get(), 240);
    const dragFade = reducedMotionSV.get()
      ? 1
      : interpolate(translateY.get(), [0, h], [1, 0], Extrapolation.CLAMP);
    return {
      opacity: backdropProgress.get() * dragFade,
    };
  });

  if (!mounted) return null;

  return (
    <Modal
      transparent
      visible={mounted}
      animationType="none"
      onRequestClose={handleCloseAction}
    >
      <GestureHandlerRootView style={styles.overlay}>
        {/* Fundo preto 65% que fecha ao toque */}
        <Animated.View style={[styles.backdrop, backdropAnimatedStyle]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={handleCloseAction}
            accessibilityRole="button"
            accessibilityLabel="Fechar painel"
          />
        </Animated.View>

        {/* Conteúdo do Sheet com raio 28px no topo */}
        <Animated.View
          onLayout={(e) => {
            const h = Math.ceil(e.nativeEvent.layout.height);
            if (h > 0) sheetHeight.set(h);
          }}
          style={[
            styles.sheetContainer,
            { paddingBottom: Math.max(spacing.xl, insets.bottom + 16) },
            heightPercent ? { height: `${heightPercent}%`, maxHeight: `${heightPercent}%` } : undefined,
            sheetAnimatedStyle,
          ]}
        >
          {/* Alça de arrastar (Drag Handle) */}
          <GestureDetector gesture={panGesture}>
            <View style={styles.handleArea}>
              <View style={styles.handle} />
            </View>
          </GestureDetector>

          {/* Cabeçalho do sheet com título e botão fechar (apenas se title fornecido) */}
          {Boolean(title) && (
            <View style={styles.header}>
              <Text variant="headline" style={styles.titleText}>
                {title}
              </Text>
              <Pressable
                onPress={handleCloseAction}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel="Fechar"
                style={styles.closeButton}
              >
                <X size={20} color={colors.onSurfaceVariant} strokeWidth={1.75} />
              </Pressable>
            </View>
          )}

          <View style={[styles.body, heightPercent ? styles.bodyFlex : undefined]}>
            {children}
          </View>
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
  },
  sheetContainer: {
    backgroundColor: colors.surfaceContainer,
    borderTopLeftRadius: radii.sheet, // 28px
    borderTopRightRadius: radii.sheet,
    paddingBottom: spacing.xl,
    paddingHorizontal: spacing.margin,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: colors.outlineVariant,
    maxHeight: '92%',
  },
  handleArea: {
    paddingVertical: spacing.gutter,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.outline,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  titleText: {
    flex: 1,
  },
  headerSpacer: {
    flex: 1,
  },
  closeButton: {
    width: spacing.touchTargetMin,
    height: spacing.touchTargetMin,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
  },
  body: {
    paddingBottom: spacing.sm,
  },
  bodyFlex: {
    flex: 1,
  },
});
