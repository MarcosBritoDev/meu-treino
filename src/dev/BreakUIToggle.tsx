import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { BreakUIDatasetKey, DevFixtureMode } from './activeSessionFixtures';

const VALID_KEYS: DevFixtureMode[] = ['live', 'demo', 'worst', 'empty', 'one', 'huge'];

let persistedNativeMode: DevFixtureMode | null = null;

export function getInitialDevFixtureMode(defaultMode: DevFixtureMode): DevFixtureMode {
  if (!__DEV__) return 'live';
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      const param = new URLSearchParams(window.location.search).get('data');
      if (param && (VALID_KEYS as string[]).includes(param)) {
        return param as DevFixtureMode;
      }
    } catch {}
  }
  return persistedNativeMode ?? defaultMode;
}

export function persistDevFixtureMode(mode: DevFixtureMode): void {
  if (!__DEV__) return;
  persistedNativeMode = mode;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('data', mode);
      window.history.replaceState({}, '', url.toString());
    } catch {}
  }
}

export interface BreakUIToggleProps<T extends string = DevFixtureMode> {
  value: T;
  onChange: (next: T) => void;
  includeLive?: boolean;
  bottomOffset?: number;
}

const BASE_SEGMENTS: Array<{ key: BreakUIDatasetKey; label: string }> = [
  { key: 'demo', label: 'Demo data' },
  { key: 'worst', label: 'Worst case' },
  { key: 'empty', label: 'Empty' },
  { key: 'one', label: 'One' },
  { key: 'huge', label: '1,000 rows' },
];

export function BreakUIToggle<T extends string = DevFixtureMode>({
  value,
  onChange,
  includeLive = false,
  bottomOffset = 10,
}: BreakUIToggleProps<T>) {
  if (!__DEV__) return null;

  const segments: Array<{ key: string; label: string }> = includeLive
    ? [{ key: 'live', label: 'Live' }, ...BASE_SEGMENTS]
    : BASE_SEGMENTS;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.overlayWrap, { bottom: bottomOffset }]}
    >
      <View
        style={styles.track}
        accessibilityRole="tablist"
        accessibilityLabel="Break UI dataset switcher"
      >
        {segments.map((seg) => {
          const active = value === seg.key;
          return (
            <Pressable
              key={seg.key}
              onPress={() => {
                if (!active) onChange(seg.key as T);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={[styles.segment, active && styles.segmentActive]}
            >
              <Text
                numberOfLines={1}
                style={[styles.label, active && styles.labelActive]}
              >
                {seg.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const SYSTEM_FONT = Platform.select({
  ios: 'System',
  android: 'sans-serif',
  default: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
});

const styles = StyleSheet.create({
  overlayWrap: {
    position: 'absolute',
    left: 8,
    right: 8,
    alignItems: 'center',
    zIndex: 9999,
  },
  track: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#E5E7EB',
    borderRadius: 999,
    padding: 2,
    gap: 2,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 8,
  },
  segment: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  segmentActive: {
    backgroundColor: '#FFFFFF',
  },
  label: {
    fontFamily: SYSTEM_FONT,
    fontSize: 11,
    fontWeight: '500',
    color: '#4B5563',
  },
  labelActive: {
    color: '#111827',
    fontWeight: '700',
  },
});
