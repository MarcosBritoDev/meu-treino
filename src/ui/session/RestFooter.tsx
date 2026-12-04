import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { C, F } from './tokens';
import { formatClock } from '../../domain/sessionMath';

interface Props {
  remainingS: number;
  totalS: number;
  onAdjust: (deltaS: number) => void;
  onSkip: () => void;
  /** Distância da borda inferior (safe area + TabBar, se houver). */
  bottomOffset?: number;
  label?: string;
  onHeightChange?: (height: number) => void;
}

/** Rodapé fixo do descanso: −15 s · 01:22 · +30 s · Pular. Renderize só enquanto houver descanso. */
export function RestFooter({ remainingS, totalS, onAdjust, onSkip, bottomOffset = 12, label = 'Descanso', onHeightChange }: Props) {
  const { width: windowWidth } = useWindowDimensions();
  const isNarrow = windowWidth <= 360;
  const reducedMotion = useReducedMotion();
  const trackWidth = useSharedValue(0);
  const progressSV = useSharedValue(
    totalS > 0 ? Math.min(1, Math.max(0, (totalS - remainingS) / totalS)) : 0
  );
  const lastSyncRef = useRef<{ totalS: number; expectedRemainingS: number; atMs: number } | null>(null);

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

  const fillAnimatedStyle = useAnimatedStyle(() => {
    const trackW = trackWidth.get();
    if (trackW <= 0) {
      return { width: 0, opacity: 0 };
    }
    return {
      width: Math.max(0, Math.min(trackW, progressSV.get() * trackW)),
      opacity: 1,
    };
  });

  return (
    <View
      style={[s.wrap, isNarrow && s.wrapNarrow, { bottom: bottomOffset }]}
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
          style={[s.adj, isNarrow && s.adjNarrow]}
          onPress={() => onAdjust(-15)}
          accessibilityRole="button"
          accessibilityLabel="Menos 15 segundos"
        >
          <Text style={s.adjText} numberOfLines={1}>−15 s</Text>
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
          style={[s.adj, isNarrow && s.adjNarrow]}
          onPress={() => onAdjust(30)}
          accessibilityRole="button"
          accessibilityLabel="Mais 30 segundos"
        >
          <Text style={s.adjText} numberOfLines={1}>+30 s</Text>
        </Pressable>

        <Pressable
          style={[s.skip, isNarrow && s.skipNarrow]}
          onPress={onSkip}
          accessibilityRole="button"
          accessibilityLabel="Pular descanso"
        >
          <Text style={s.skipText} numberOfLines={1}>Pular</Text>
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
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    position: 'absolute', left: 20, right: 20,
    backgroundColor: '#3A251F', borderRadius: 24, borderWidth: 1, borderColor: C.primary,
    paddingTop: 8, paddingBottom: 12, paddingHorizontal: 12,
    shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8,
  },
  wrapNarrow: {
    left: 12,
    right: 12,
    paddingHorizontal: 10,
  },
  labelText: {
    fontFamily: F.bodyMedium,
    fontSize: 11,
    color: '#B7ADA3',
    textAlign: 'center',
    marginBottom: 4,
  },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'nowrap', gap: 8 },
  rowNarrow: { gap: 6 },
  adj: { minWidth: 56, height: 48, borderRadius: 24, backgroundColor: C.card2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, flexShrink: 0 },
  adjNarrow: { minWidth: 50, paddingHorizontal: 6 },
  adjText: { fontFamily: F.number, fontSize: 13, color: C.text, fontVariant: ['tabular-nums'] },
  time: { flex: 1, flexShrink: 1, minWidth: 0, textAlign: 'center', fontFamily: F.numberBold, fontSize: 28, lineHeight: 34, color: C.text, fontVariant: ['tabular-nums'] },
  skip: { minWidth: 70, height: 48, borderRadius: 24, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, flexShrink: 0 },
  skipNarrow: { minWidth: 62, paddingHorizontal: 10 },
  skipText: { fontFamily: F.bodyMedium, fontSize: 14, color: C.onPrimary },
  track: { position: 'relative', height: 4, borderRadius: 2, backgroundColor: C.border, marginTop: 10, overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, left: 0, bottom: 0, borderRadius: 2, backgroundColor: C.primary },
});
