import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Check } from 'lucide-react-native';
import { triggerHaptic } from '../haptics';
import type { ThemeColors } from '../../theme/colors';
import { useTheme, useThemedStyles } from '../../theme/ThemeContext';
import { F } from './tokens';

const CELL_GAP = 8;
const CELL_HEIGHT = 56;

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
  onPressDoneBlock,
}: BlockCellProps) {
  const { colors } = useTheme();
  const s = useThemedStyles(makeStyles);
  const isDone = state === 'done';
  const isCurrent = state === 'current';
  const cellSizeStyle = { width: cellWidth, height: CELL_HEIGHT };

  if (isDone) {
    const shownDoneReps = doneReps ?? targetBlockReps;
    return (
      <View style={[s.cellSlot, cellSizeStyle]}>
        <Pressable
          onPress={() => {
            triggerHaptic('selection');
            onPressDoneBlock(idx, shownDoneReps);
          }}
          hitSlop={4}
          pressRetentionOffset={16}
          style={({ pressed }) => [
            s.layerFill,
            s.blockBox,
            s.blockBoxDone,
            pressed && { opacity: 0.78 },
          ]}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel={`Bloco ${idx + 1} concluído com ${shownDoneReps} repetições. Tocar para editar ou resetar`}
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
        </Pressable>
      </View>
    );
  }

  if (isCurrent) {
    return (
      <View
        style={[s.cellSlot, cellSizeStyle, s.blockBox, s.blockBoxCurrent]}
        accessible={true}
        accessibilityLabel={`Bloco ${idx + 1} em execução agora, ${currentDisplayReps} repetições, meta ${targetBlockReps}`}
      >
        <Text allowFontScaling={true} style={s.blockBoxIndexCurrent}>
          {`B${idx + 1}`}
        </Text>
        <Text allowFontScaling={true} style={s.blockBoxValCurrent}>
          {currentDisplayReps}
        </Text>
        <Text allowFontScaling={true} style={s.blockBoxNowLabel}>
          {isRestingNow ? 'Próximo' : 'Agora'}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={[s.cellSlot, cellSizeStyle, s.blockBox, s.blockBoxPending]}
      accessible={true}
      accessibilityLabel={`Bloco ${idx + 1} pendente, meta ${targetBlockReps} repetições`}
    >
      <Text allowFontScaling={true} style={s.blockBoxIndexPending}>
        {`B${idx + 1}`}
      </Text>
      <Text allowFontScaling={true} style={s.blockBoxMetaPending}>
        {`meta ${targetBlockReps}`}
      </Text>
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
                onPressDoneBlock={onPressDoneBlock}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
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
