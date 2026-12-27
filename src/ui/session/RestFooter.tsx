import React, { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  css,
  cubicBezier,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { F, getSessionTokens } from './tokens';
import { formatClock } from '../../domain/sessionMath';
import { createRestFinishGuard, type RestFinishGuard } from '../../hooks/useRestTimerController';
import { useThemedStyles } from '../../theme/ThemeContext';
import type { ThemeColors } from '../../theme/colors';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_OUT_CSS = cubicBezier(0.23, 1, 0.32, 1);
const ENTER_DURATION = 220;
const EXIT_DURATION = 180;
const ENTER_OFFSET_Y = 20;

interface Props {
  visible?: boolean;
  restEndsAt: number | null;
  totalS: number;
  onAdjust: (deltaS: number) => void;
  onSkip: () => void;
  onRestFinished: () => void;
  /** Distância da borda inferior (safe area + TabBar, se houver). */
  bottomOffset?: number;
  label?: string;
  onHeightChange?: (height: number) => void;
}

function computeRemainingSeconds(restEndsAt: number | null): number {
  if (restEndsAt === null || !Number.isFinite(restEndsAt)) return 0;
  return Math.max(0, Math.ceil((restEndsAt - Date.now()) / 1000));
}

export { createRestFinishGuard, type RestFinishGuard };

/** Rodapé fixo do descanso: −15 s · 01:22 · +30 s · Pular. */
export const RestFooter = React.memo(function RestFooter({
  visible = true,
  restEndsAt,
  totalS,
  onAdjust,
  onSkip,
  onRestFinished,
  bottomOffset = 12,
  label = 'Descanso',
  onHeightChange,
}: Props) {
  const s = useThemedStyles(makeStyles);
  const { width: windowWidth } = useWindowDimensions();
  const isNarrow = windowWidth <= 360;
  const reducedMotion = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  const [remainingS, setRemainingS] = useState(() => computeRemainingSeconds(restEndsAt));
  const prevRemainingRef = useRef<number>(remainingS);
  const finishGuardRef = useRef<RestFinishGuard>(createRestFinishGuard());
  const wasVisibleRef = useRef(visible);
  const onRestFinishedRef = useRef(onRestFinished);
  onRestFinishedRef.current = onRestFinished;

  useEffect(() => {
    if (restEndsAt === null) {
      finishGuardRef.current.reset();
      if (prevRemainingRef.current !== 0) {
        prevRemainingRef.current = 0;
        setRemainingS(0);
      }
      return;
    }

    const syncRemaining = () => {
      const remaining = Math.ceil((restEndsAt - Date.now()) / 1000);
      if (remaining <= 0) {
        if (prevRemainingRef.current !== 0) {
          prevRemainingRef.current = 0;
          setRemainingS(0);
        }
        if (finishGuardRef.current.shouldFire(restEndsAt)) {
          onRestFinishedRef.current();
        }
        return false;
      }
      if (remaining !== prevRemainingRef.current) {
        prevRemainingRef.current = remaining;
        setRemainingS(remaining);
      }
      return true;
    };

    if (!syncRemaining()) return;

    const interval = setInterval(() => {
      if (!syncRemaining()) {
        clearInterval(interval);
      }
    }, 500);

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        syncRemaining();
      }
    });

    return () => {
      clearInterval(interval);
      appStateSub.remove();
    };
  }, [restEndsAt]);

  const containerOpacity = useSharedValue(visible ? 1 : 0);
  const containerTranslateY = useSharedValue(visible || reducedMotion ? 0 : ENTER_OFFSET_Y);

  const trackWidth = useSharedValue(0);
  const progressSV = useSharedValue(
    totalS > 0 ? Math.min(1, Math.max(0, (totalS - remainingS) / totalS)) : 0
  );
  const lastSyncRef = useRef<{ totalS: number; expectedRemainingS: number; atMs: number } | null>(null);

  useEffect(() => {
    if (visible) {
      if (!mounted) {
        setMounted(true);
        return;
      }
      if (wasVisibleRef.current) return;
      wasVisibleRef.current = true;
      cancelAnimation(containerOpacity);
      cancelAnimation(containerTranslateY);

      containerOpacity.set(0);
      containerOpacity.set(withTiming(1, { duration: ENTER_DURATION, easing: EASE_OUT }));
      if (reducedMotion) {
        containerTranslateY.set(0);
      } else {
        containerTranslateY.set(ENTER_OFFSET_Y);
        containerTranslateY.set(withTiming(0, { duration: ENTER_DURATION, easing: EASE_OUT }));
      }
    } else {
      wasVisibleRef.current = false;
      if (mounted) {
        cancelAnimation(containerOpacity);
        cancelAnimation(containerTranslateY);

        containerOpacity.set(
          withTiming(0, { duration: EXIT_DURATION, easing: EASE_OUT }, (finished) => {
            if (finished) {
              scheduleOnRN(setMounted, false);
            }
          })
        );
        if (!reducedMotion) {
          containerTranslateY.set(
            withTiming(ENTER_OFFSET_Y, { duration: EXIT_DURATION, easing: EASE_OUT })
          );
        }
      }
    }
  }, [visible, mounted, reducedMotion, containerOpacity, containerTranslateY]);

  useEffect(() => {
    const targetProgress =
      totalS > 0 ? Math.min(1, Math.max(0, (totalS - remainingS) / totalS)) : 0;

    if (reducedMotion || totalS <= 0 || remainingS <= 0) {
      cancelAnimation(progressSV);
      progressSV.set(targetProgress);
      lastSyncRef.current = { totalS, expectedRemainingS: remainingS, atMs: Date.now() };
      return;
    }

    const prev = lastSyncRef.current;
    const elapsedSinceSyncS = prev ? (Date.now() - prev.atMs) / 1000 : 0;
    const predictedRemainingS = prev
      ? Math.max(0, prev.expectedRemainingS - elapsedSinceSyncS)
      : remainingS;
    const hasExternalJump =
      !prev ||
      prev.totalS !== totalS ||
      Math.abs(remainingS - predictedRemainingS) > 1.5;

    if (hasExternalJump) {
      cancelAnimation(progressSV);
      progressSV.set(targetProgress);
      progressSV.set(
        withTiming(1, {
          duration: Math.max(100, remainingS * 1000),
          easing: Easing.linear,
        })
      );
      lastSyncRef.current = { totalS, expectedRemainingS: remainingS, atMs: Date.now() };
    }
  }, [remainingS, totalS, reducedMotion, progressSV]);

  const containerAnimatedStyle = useAnimatedStyle(() => ({
    opacity: containerOpacity.get(),
    transform: [{ translateY: containerTranslateY.get() }],
  }));

  const fillAnimatedStyle = useAnimatedStyle(() => {
    const trackW = trackWidth.get();
    const p = Math.min(1, Math.max(0, progressSV.get()));
    if (trackW <= 0) {
      return {
        opacity: 0,
        transform: [{ translateX: 0 }, { scaleX: 0 }],
      };
    }
    return {
      opacity: p > 0 ? 1 : 0,
      transform: [{ translateX: ((p - 1) * trackW) / 2 }, { scaleX: p }],
    };
  });

  if (!mounted) return null;

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[s.wrap, isNarrow && s.wrapNarrow, { bottom: bottomOffset }, containerAnimatedStyle]}
      accessibilityLiveRegion="polite"
      onLayout={(e) => {
        const h = Math.ceil(e.nativeEvent.layout.height);
        if (h > 0) onHeightChange?.(h);
      }}
    >
      {Boolean(label) && (
        <Text style={s.labelText} numberOfLines={1}>
          {label}
        </Text>
      )}
      <View style={[s.row, isNarrow && s.rowNarrow]}>
        <Pressable
          onPress={() => onAdjust(-15)}
          pressRetentionOffset={16}
          accessibilityRole="button"
          accessibilityLabel="Menos 15 segundos"
        >
          {({ pressed }) => (
            <Animated.View
              style={[
                s.adj,
                isNarrow && s.adjNarrow,
                reducedMotion ? pressStyles.transitionOpacity : pressStyles.transitionPress,
                pressed
                  ? reducedMotion
                    ? pressStyles.pressedOpacityOnly
                    : pressStyles.pressed
                  : pressStyles.idle,
              ]}
            >
              <Text style={s.adjText} numberOfLines={1}>−15 s</Text>
            </Animated.View>
          )}
        </Pressable>

        <Text
          style={s.time}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.65}
          accessibilityLabel={`${label}, faltam ${remainingS} segundos`}
        >
          {formatClock(remainingS)}
        </Text>

        <Pressable
          onPress={() => onAdjust(30)}
          pressRetentionOffset={16}
          accessibilityRole="button"
          accessibilityLabel="Mais 30 segundos"
        >
          {({ pressed }) => (
            <Animated.View
              style={[
                s.adj,
                isNarrow && s.adjNarrow,
                reducedMotion ? pressStyles.transitionOpacity : pressStyles.transitionPress,
                pressed
                  ? reducedMotion
                    ? pressStyles.pressedOpacityOnly
                    : pressStyles.pressed
                  : pressStyles.idle,
              ]}
            >
              <Text style={s.adjText} numberOfLines={1}>+30 s</Text>
            </Animated.View>
          )}
        </Pressable>

        <Pressable
          onPress={onSkip}
          pressRetentionOffset={16}
          accessibilityRole="button"
          accessibilityLabel="Pular descanso"
        >
          {({ pressed }) => (
            <Animated.View
              style={[
                s.skip,
                isNarrow && s.skipNarrow,
                reducedMotion ? pressStyles.transitionOpacity : pressStyles.transitionPress,
                pressed
                  ? reducedMotion
                    ? pressStyles.pressedOpacityOnly
                    : pressStyles.pressed
                  : pressStyles.idle,
              ]}
            >
              <Text style={s.skipText} numberOfLines={1}>Pular</Text>
            </Animated.View>
          )}
        </Pressable>
      </View>
      <View
        style={s.track}
        accessibilityElementsHidden={true}
        importantForAccessibility="no-hide-descendants"
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0) trackWidth.set(w);
        }}
      >
        <Animated.View style={[s.fill, fillAnimatedStyle]} />
      </View>
    </Animated.View>
  );
});

const pressStyles = css.create({
  transitionPress: {
    transitionProperty: ['transform', 'opacity'],
    transitionDuration: '120ms',
    transitionTimingFunction: EASE_OUT_CSS,
  },
  transitionOpacity: {
    transitionProperty: 'opacity',
    transitionDuration: '120ms',
    transitionTimingFunction: EASE_OUT_CSS,
  },
  idle: {
    opacity: 1,
    transform: [{ scale: 1 }],
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.97 }],
  },
  pressedOpacityOnly: {
    opacity: 0.82,
    transform: [{ scale: 1 }],
  },
});

const makeStyles = (colors: ThemeColors) => {
  const C = getSessionTokens(colors);
  return {
    wrap: {
      position: 'absolute' as const, left: 20, right: 20,
      backgroundColor: colors.primaryContainer, borderRadius: 24, borderWidth: 1, borderColor: C.primary,
      paddingTop: 8, paddingBottom: 12, paddingHorizontal: 12,
    },
    wrapNarrow: {
      left: 12,
      right: 12,
      paddingHorizontal: 10,
    },
    labelText: {
      fontFamily: F.bodyMedium,
      fontSize: 11,
      color: colors.onSurfaceVariant,
      textAlign: 'center' as const,
      marginBottom: 4,
    },
    row: { flexDirection: 'row' as const, alignItems: 'center' as const, flexWrap: 'nowrap' as const, gap: 8 },
    rowNarrow: { gap: 6 },
    adj: { minWidth: 56, height: 48, borderRadius: 24, backgroundColor: C.card2, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 8, flexShrink: 0 },
    adjNarrow: { minWidth: 50, paddingHorizontal: 6 },
    adjText: { fontFamily: F.number, fontSize: 13, color: C.text, fontVariant: ['tabular-nums' as const] },
    time: { flex: 1, flexShrink: 1, minWidth: 0, textAlign: 'center' as const, fontFamily: F.numberBold, fontSize: 28, lineHeight: 34, color: C.text, fontVariant: ['tabular-nums' as const] },
    skip: { minWidth: 70, height: 48, borderRadius: 24, backgroundColor: C.primary, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 12, flexShrink: 0 },
    skipNarrow: { minWidth: 62, paddingHorizontal: 10 },
    skipText: { fontFamily: F.bodyMedium, fontSize: 14, color: C.onPrimary },
    track: { position: 'relative' as const, height: 4, borderRadius: 2, backgroundColor: C.border, marginTop: 10, overflow: 'hidden' as const },
    fill: { position: 'absolute' as const, top: 0, left: 0, bottom: 0, width: '100%' as const, borderRadius: 2, backgroundColor: C.primary },
  };
};
