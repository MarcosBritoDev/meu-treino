import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { css, cubicBezier, useReducedMotion } from 'react-native-reanimated';
import { Check } from 'lucide-react-native';
import { triggerHaptic } from '../haptics';
import type { ThemeColors } from '../../theme/colors';
import { useTheme, useThemedStyles } from '../../theme/ThemeContext';
import { F } from './tokens';

const CELL_GAP = 8;
const CELL_HEIGHT = 56;
const STATE_DURATION = '180ms';
const PRESS_DURATION = '120ms';
const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);

type BlockState = 'pending' | 'current' | 'done';

export interface BlockGridProps {
  totalBlocks: number;
  subReps: number[];
  targetBlockReps: number;
  currentBlockDisplayReps: number;
  isRestingNow: boolean;
  onPressDoneBlock: (index: number, reps: number) => void;
}

interface BlockCellProps {
  idx: number;
  state: BlockState;
  cellWidth: number;
  doneReps: number | undefined;
  currentDisplayReps: number;
  targetBlockReps: number;
  isRestingNow: boolean;
  reducedMotion: boolean;
  onPressDoneBlock: (index: number, reps: number) => void;
}

const BlockCell = React.memo(function BlockCell({
  idx,
  state,
  cellWidth,
  doneReps,
  currentDisplayReps,
  targetBlockReps,
  isRestingNow,
  reducedMotion,
  onPressDoneBlock,
}: BlockCellProps) {
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);
  const isDone = state === 'done';
  const isCurrent = state === 'current';
  const isPending = state === 'pending';

  // Preserva o último valor exibido durante o fade-out para evitar salto numérico ao sair de ativo/concluído.
  const lastDoneRepsRef = useRef<number>(doneReps ?? targetBlockReps);
  const lastCurrentRepsRef = useRef<number>(currentDisplayReps);
  useEffect(() => {
    if (isDone && doneReps !== undefined) {
      lastDoneRepsRef.current = doneReps;
    }
  }, [isDone, doneReps]);
  useEffect(() => {
    if (isCurrent) {
      lastCurrentRepsRef.current = currentDisplayReps;
    }
  }, [isCurrent, currentDisplayReps]);

  const shownDoneReps = isDone && doneReps !== undefined ? doneReps : lastDoneRepsRef.current;
  const shownCurrentReps = isCurrent ? currentDisplayReps : lastCurrentRepsRef.current;
  const cellSizeStyle = { width: cellWidth, height: CELL_HEIGHT };

  return (
    <View style={[s.cellSlot, cellSizeStyle]}>
      <Animated.View
        pointerEvents="none"
        style={[
          animStyles.layerBase,
          s.blockBox,
          s.blockBoxPending,
          reducedMotion ? animStyles.transitionOpacity : animStyles.transitionState,
          isPending
            ? animStyles.stateVisible
            : reducedMotion
              ? animStyles.stateHiddenOpacityOnly
              : animStyles.stateHiddenPending,
        ]}
        accessible={isPending}
        accessibilityElementsHidden={!isPending}
        importantForAccessibility={isPending ? 'yes' : 'no-hide-descendants'}
        accessibilityLabel={`Bloco ${idx + 1} pendente, meta ${targetBlockReps} repetições`}
      >
        <Text allowFontScaling={true} style={s.blockBoxIndexPending}>
          {`B${idx + 1}`}
        </Text>
        <Text allowFontScaling={true} style={s.blockBoxMetaPending}>
          {`meta ${targetBlockReps}`}
        </Text>
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[
          animStyles.layerBase,
          s.blockBox,
          s.blockBoxCurrent,
          reducedMotion ? animStyles.transitionOpacity : animStyles.transitionState,
          isCurrent
            ? animStyles.stateVisible
            : reducedMotion
              ? animStyles.stateHiddenOpacityOnly
              : animStyles.stateHiddenCurrent,
        ]}
        accessible={isCurrent}
        accessibilityElementsHidden={!isCurrent}
        importantForAccessibility={isCurrent ? 'yes' : 'no-hide-descendants'}
        accessibilityLabel={`Bloco ${idx + 1} em execução agora, ${shownCurrentReps} repetições, meta ${targetBlockReps}`}
      >
        <Text allowFontScaling={true} style={s.blockBoxIndexCurrent}>
          {`B${idx + 1}`}
        </Text>
        <Text allowFontScaling={true} style={s.blockBoxValCurrent}>
          {shownCurrentReps}
        </Text>
        <Text allowFontScaling={true} style={s.blockBoxNowLabel}>
          {isRestingNow ? 'Próximo' : 'Agora'}
        </Text>
      </Animated.View>

      <View
        style={s.layerFill}
        pointerEvents={isDone ? 'auto' : 'none'}
        accessibilityElementsHidden={!isDone}
        importantForAccessibility={isDone ? 'yes' : 'no-hide-descendants'}
      >
        <Pressable
          disabled={!isDone}
          onPress={() => {
            if (!isDone) return;
            triggerHaptic('selection');
            onPressDoneBlock(idx, shownDoneReps);
          }}
          hitSlop={4}
          pressRetentionOffset={16}
          style={s.layerFill}
          accessible={isDone}
          accessibilityRole="button"
          accessibilityLabel={`Bloco ${idx + 1} concluído com ${shownDoneReps} repetições. Tocar para editar ou resetar`}
        >
          {({ pressed }) => (
            <Animated.View
              style={[
                animStyles.layerBase,
                s.blockBox,
                s.blockBoxDone,
                reducedMotion
                  ? animStyles.transitionOpacity
                  : pressed && isDone
                    ? animStyles.transitionPress
                    : animStyles.transitionState,
                isDone
                  ? pressed
                    ? reducedMotion
                      ? animStyles.stateDonePressedOpacityOnly
                      : animStyles.stateDonePressed
                    : animStyles.stateVisible
                  : reducedMotion
                    ? animStyles.stateHiddenOpacityOnly
                    : animStyles.stateHiddenDone,
              ]}
            >
              <View style={s.blockBoxTopRow}>
                <Text allowFontScaling={true} style={s.blockBoxIndexDone}>
                  {`B${idx + 1}`}
                </Text>
                <Check size={12} color={colors.onSuccess} strokeWidth={3} />
              </View>
              <Text allowFontScaling={true} style={s.blockBoxValDone}>
                {shownDoneReps}
              </Text>
            </Animated.View>
          )}
        </Pressable>
      </View>
    </View>
  );
});

export const BlockGrid = React.memo(function BlockGrid({
  totalBlocks,
  subReps,
  targetBlockReps,
  currentBlockDisplayReps,
  isRestingNow,
  onPressDoneBlock,
}: BlockGridProps) {
  const s = useThemedStyles(makeStyles);
  const { width: windowWidth } = useWindowDimensions();
  const [containerWidth, setContainerWidth] = useState<number>(0);
  const reducedMotion = useReducedMotion();

  const cols = totalBlocks <= 4 ? Math.max(1, totalBlocks) : 4;
  const effectiveWidth =
    containerWidth > 0 ? containerWidth : Math.max(240, windowWidth - 32);
  const cellWidth = Math.max(
    48,
    Math.floor((effectiveWidth - CELL_GAP * (cols - 1)) / cols)
  );

  const rows = useMemo(() => {
    const result: number[][] = [];
    for (let start = 0; start < totalBlocks; start += cols) {
      const row: number[] = [];
      for (let i = start; i < Math.min(totalBlocks, start + cols); i++) {
        row.push(i);
      }
      result.push(row);
    }
    return result;
  }, [totalBlocks, cols]);

  return (
    <View
      style={s.gridContainer}
      onLayout={(e) => {
        const w = Math.floor(e.nativeEvent.layout.width);
        if (w > 0 && w !== containerWidth) {
          setContainerWidth(w);
        }
      }}
    >
      {rows.map((rowIndices, rowIdx) => (
        <View key={`row_${rowIdx}`} style={s.row}>
          {rowIndices.map((idx) => {
            const state: BlockState =
              idx < subReps.length ? 'done' : idx === subReps.length ? 'current' : 'pending';

            return (
              <BlockCell
                key={`fixed_${idx}`}
                idx={idx}
                state={state}
                cellWidth={cellWidth}
                doneReps={state === 'done' ? subReps[idx] : undefined}
                currentDisplayReps={state === 'current' ? currentBlockDisplayReps : targetBlockReps}
                targetBlockReps={targetBlockReps}
                isRestingNow={state === 'current' ? isRestingNow : false}
                reducedMotion={reducedMotion}
                onPressDoneBlock={onPressDoneBlock}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
});

const animStyles = css.create({
  layerBase: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  transitionState: {
    transitionProperty: ['opacity', 'transform'],
    transitionDuration: STATE_DURATION,
    transitionTimingFunction: EASE_OUT,
  },
  transitionPress: {
    transitionProperty: ['opacity', 'transform'],
    transitionDuration: PRESS_DURATION,
    transitionTimingFunction: EASE_OUT,
  },
  transitionOpacity: {
    transitionProperty: 'opacity',
    transitionDuration: STATE_DURATION,
    transitionTimingFunction: EASE_OUT,
  },
  stateVisible: {
    opacity: 1,
    transform: [{ scale: 1 }],
  },
  stateHiddenPending: {
    opacity: 0,
    transform: [{ scale: 0.97 }],
  },
  stateHiddenCurrent: {
    opacity: 0,
    transform: [{ scale: 0.95 }],
  },
  stateHiddenDone: {
    opacity: 0,
    transform: [{ scale: 0.94 }],
  },
  stateHiddenOpacityOnly: {
    opacity: 0,
    transform: [{ scale: 1 }],
  },
  stateDonePressed: {
    opacity: 0.85,
    transform: [{ scale: 0.97 }],
  },
  stateDonePressedOpacityOnly: {
    opacity: 0.85,
    transform: [{ scale: 1 }],
  },
});

const makeStyles = (colors: ThemeColors) => ({
  gridContainer: {
    width: '100%' as const,
    gap: CELL_GAP,
  },
  row: {
    flexDirection: 'row' as const,
    justifyContent: 'flex-start' as const,
    gap: CELL_GAP,
  },
  cellSlot: {
    position: 'relative' as const,
  },
  layerFill: {
    position: 'absolute' as const,
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  blockBox: {
    borderRadius: 12,
    paddingHorizontal: 4,
    paddingVertical: 2,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 1,
  },
  blockBoxTopRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
  },
  blockBoxDone: {
    backgroundColor: colors.success,
    borderWidth: 1,
    borderColor: colors.success,
  },
  blockBoxIndexDone: {
    fontFamily: F.numberBold,
    fontSize: 10.5,
    lineHeight: 12,
    color: colors.onSuccess,
    fontVariant: ['tabular-nums' as const],
  },
  blockBoxValDone: {
    fontFamily: F.numberBold,
    fontSize: 18,
    lineHeight: 21,
    color: colors.onSuccess,
    fontVariant: ['tabular-nums' as const],
  },
  blockBoxCurrent: {
    backgroundColor: colors.primaryContainer,
    borderWidth: 2.5,
    borderColor: colors.primary,
    paddingVertical: 1,
    gap: 0,
  },
  blockBoxIndexCurrent: {
    fontFamily: F.numberBold,
    fontSize: 10.5,
    lineHeight: 12,
    color: colors.onPrimaryContainer,
    fontVariant: ['tabular-nums' as const],
  },
  blockBoxValCurrent: {
    fontFamily: F.numberBold,
    fontSize: 17,
    lineHeight: 19,
    color: colors.onSurface,
    fontVariant: ['tabular-nums' as const],
  },
  blockBoxNowLabel: {
    fontFamily: F.bodyMedium,
    fontSize: 10,
    lineHeight: 11,
    color: colors.onPrimaryContainer,
  },
  blockBoxPending: {
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  blockBoxIndexPending: {
    fontFamily: F.body,
    fontSize: 10.5,
    lineHeight: 12,
    color: colors.textMuted,
    fontVariant: ['tabular-nums' as const],
  },
  blockBoxMetaPending: {
    fontFamily: F.body,
    fontSize: 10.5,
    lineHeight: 12,
    color: colors.onSurfaceVariant,
    fontVariant: ['tabular-nums' as const],
  },
});
