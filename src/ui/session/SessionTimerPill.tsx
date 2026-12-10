import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Pressable } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  css,
  cubicBezier,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Pause, Play } from 'lucide-react-native';
import { fontFamilies, withAlpha, type ThemeColors } from '../../theme';
import { useTheme, useThemedStyles } from '../../theme/ThemeContext';
import { Text } from '../Text';
import { getSessionTokens } from './tokens';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_OUT_CSS = cubicBezier(0.23, 1, 0.32, 1);

interface Props {
  startedAt: number;
  totalPausedS: number;
  isPaused: boolean;
  pausedAt: number | null;
  isNarrow: boolean;
  reducedMotion: boolean;
  onTogglePause: () => void;
}

function computeElapsedSeconds(
  startedAt: number,
  totalPausedS: number,
  isPaused: boolean,
  pausedAt: number | null
): number {
  const referenceMs = isPaused && pausedAt ? pausedAt : Date.now();
  return Math.max(0, Math.floor((referenceMs - startedAt - totalPausedS * 1000) / 1000));
}

export const SessionTimerPill = React.memo(function SessionTimerPill({
  startedAt,
  totalPausedS,
  isPaused,
  pausedAt,
  isNarrow,
  reducedMotion,
  onTogglePause,
}: Props) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);

  const [elapsedSeconds, setElapsedSeconds] = useState(() =>
    computeElapsedSeconds(startedAt, totalPausedS, isPaused, pausedAt)
  );

  useEffect(() => {
    const updateTimer = () => {
      setElapsedSeconds(computeElapsedSeconds(startedAt, totalPausedS, isPaused, pausedAt));
    };

    updateTimer();
    if (isPaused) return;

    const interval = setInterval(updateTimer, 1000);
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        updateTimer();
      }
    });
    return () => {
      clearInterval(interval);
      appStateSub.remove();
    };
  }, [startedAt, totalPausedS, isPaused, pausedAt]);

  const formattedTimer = useMemo(() => {
    const mins = Math.floor(elapsedSeconds / 60);
    const secs = elapsedSeconds % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    if (mins >= 60) {
      const hours = Math.floor(mins / 60);
      if (hours >= 24) {
        const days = Math.floor(hours / 24);
        const remHours = hours % 24;
        return `${days}d ${remHours}h`;
      }
      const remMins = mins % 60;
      return `${pad(hours)}:${pad(remMins)}:${pad(secs)}`;
    }
    return `${pad(mins)}:${pad(secs)}`;
  }, [elapsedSeconds]);

  const pausedProgressSV = useSharedValue(isPaused ? 1 : 0);

  useEffect(() => {
    cancelAnimation(pausedProgressSV);
    pausedProgressSV.set(
      withTiming(isPaused ? 1 : 0, {
        duration: 160,
        easing: EASE_OUT,
      })
    );
  }, [isPaused, pausedProgressSV]);

  const pausedBorderIdle = withAlpha(colors.primary, 0);
  const pausedBorderActive = withAlpha(colors.primary, 0.35);

  const pausedPillAnimatedStyle = useAnimatedStyle(
    () => ({
      borderColor: interpolateColor(
        pausedProgressSV.get(),
        [0, 1],
        [pausedBorderIdle, pausedBorderActive]
      ),
    }),
    [pausedBorderIdle, pausedBorderActive]
  );

  const pausedTimerTextAnimatedStyle = useAnimatedStyle(() => ({
    opacity: 1 - pausedProgressSV.get() * 0.28,
  }));

  const handlePress = useCallback(() => {
    onTogglePause();
  }, [onTogglePause]);

  return (
    <Pressable
      onPress={handlePress}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      pressRetentionOffset={16}
      accessibilityRole="button"
      accessibilityLabel={isPaused ? 'Retomar treino' : 'Pausar treino'}
    >
      {({ pressed }) => (
        <Animated.View
          style={[
            reducedMotion ? pressStyles.transitionOpacity : pressStyles.transitionPress,
            pressed
              ? reducedMotion
                ? pressStyles.pressedOpacityOnly
                : pressStyles.pressed
              : pressStyles.idle,
          ]}
        >
          <Animated.View
            style={[
              styles.liveTimerPill,
              isNarrow && styles.liveTimerPillNarrow,
              pausedPillAnimatedStyle,
            ]}
          >
            {isPaused ? (
              <Play size={13} color={colors.primaryText} fill={colors.primaryText} />
            ) : (
              <Pause size={13} color={colors.onSurface} strokeWidth={2.4} />
            )}
            <Animated.View style={pausedTimerTextAnimatedStyle}>
              <Text numberOfLines={1} style={styles.liveTimerText}>
                {formattedTimer}
              </Text>
            </Animated.View>
          </Animated.View>
        </Animated.View>
      )}
    </Pressable>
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
  const T = getSessionTokens(colors);
  return {
    liveTimerPill: {
      minHeight: 44,
      minWidth: 78,
      flexShrink: 1,
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      gap: 6,
      backgroundColor: T.timerBg,
      borderWidth: 1,
      borderColor: withAlpha(colors.primary, 0),
      paddingHorizontal: 14,
      paddingVertical: 6,
      borderRadius: 22,
    },
    liveTimerPillNarrow: {
      paddingHorizontal: 10,
      minWidth: 68,
      gap: 4,
    },
    liveTimerText: {
      fontSize: 13,
      fontFamily: fontFamilies.outfitSemiBold,
      fontWeight: '600' as const,
      color: T.text,
      fontVariant: ['tabular-nums' as const],
    },
  };
};
