import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Check } from 'lucide-react-native';
import { triggerHaptic } from '../haptics';
import { colors } from '../../theme/colors';
import { F } from './tokens';

const CELL_GAP = 8;
const CELL_HEIGHT = 56;

export interface BlockGridProps {
  totalBlocks: number;
  subReps: number[];
  targetBlockReps: number;
  currentBlockDisplayReps: number;
  isRestingNow: boolean;
  onPressDoneBlock: (index: number, reps: number) => void;
}

export const BlockGrid = React.memo(function BlockGrid({
  totalBlocks,
  subReps,
  targetBlockReps,
  currentBlockDisplayReps,
  isRestingNow,
  onPressDoneBlock,
}: BlockGridProps) {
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
            const isDone = idx < subReps.length;
            const isCurrent = idx === subReps.length;
            const cellSizeStyle = { width: cellWidth, height: CELL_HEIGHT };

            if (isDone) {
              return (
                <Pressable
                  key={`fixed_${idx}`}
                  onPress={() => {
                    triggerHaptic('selection');
                    onPressDoneBlock(idx, subReps[idx]);
                  }}
                  style={({ pressed }) => [
                    s.blockBox,
                    cellSizeStyle,
                    s.blockBoxDone,
                    pressed && { opacity: 0.85 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Bloco ${idx + 1} concluído com ${subReps[idx]} repetições. Tocar para editar ou resetar`}
                >
                  <View style={s.blockBoxTopRow}>
                    <Text allowFontScaling={true} style={s.blockBoxIndexDone}>
                      {`B${idx + 1}`}
                    </Text>
                    <Check size={12} color={colors.onSuccess} strokeWidth={3} />
                  </View>
                  <Text allowFontScaling={true} style={s.blockBoxValDone}>
                    {subReps[idx]}
                  </Text>
                </Pressable>
              );
            }

            if (isCurrent) {
              return (
                <View
                  key={`fixed_${idx}`}
                  style={[s.blockBox, cellSizeStyle, s.blockBoxCurrent]}
                  accessible={true}
                  accessibilityLabel={`Bloco ${idx + 1} em execução agora, ${currentBlockDisplayReps} repetições, meta ${targetBlockReps}`}
                >
                  <Text allowFontScaling={true} style={s.blockBoxIndexCurrent}>
                    {`B${idx + 1}`}
                  </Text>
                  <Text allowFontScaling={true} style={s.blockBoxValCurrent}>
                    {currentBlockDisplayReps}
                  </Text>
                  <Text allowFontScaling={true} style={s.blockBoxNowLabel}>
                    {isRestingNow ? 'Próximo' : 'Agora'}
                  </Text>
                </View>
              );
            }

            return (
              <View
                key={`fixed_${idx}`}
                style={[s.blockBox, cellSizeStyle, s.blockBoxPending]}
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
          })}
        </View>
      ))}
    </View>
  );
});

const s = StyleSheet.create({
  gridContainer: {
    width: '100%',
    gap: CELL_GAP,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    gap: CELL_GAP,
  },
  blockBox: {
    borderRadius: 12,
    paddingHorizontal: 4,
    paddingVertical: 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  blockBoxTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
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
    fontVariant: ['tabular-nums'],
  },
  blockBoxValDone: {
    fontFamily: F.numberBold,
    fontSize: 18,
    lineHeight: 21,
    color: colors.onSuccess,
    fontVariant: ['tabular-nums'],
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
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  blockBoxValCurrent: {
    fontFamily: F.numberBold,
    fontSize: 17,
    lineHeight: 19,
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
  },
  blockBoxNowLabel: {
    fontFamily: F.bodyMedium,
    fontSize: 10,
    lineHeight: 11,
    color: colors.primary,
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
  },
  blockBoxMetaPending: {
    fontFamily: F.body,
    fontSize: 10.5,
    lineHeight: 12,
    color: colors.onSurfaceVariant,
    fontVariant: ['tabular-nums'],
  },
});
