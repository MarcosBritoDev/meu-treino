import React, { useMemo } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  LinearTransition,
  useReducedMotion,
} from 'react-native-reanimated';
import { fontFamilies, withAlpha, type ThemeColors } from '../theme';
import { useThemedStyles } from '../theme/ThemeContext';
import { Text } from './Text';
import { getPlateVisualSpec, type PlateCount } from '../domain/plates';

export interface BarbellVisualizerProps {
  targetWeight: number;
  barWeight: number;
  weightPerSide: number;
  platesPerSide: PlateCount[];
  remainder: number;
  unit: 'kg' | 'lb';
}

const MAX_PLATE_HEIGHT = 132;

function formatWeightLabel(val: number): string {
  return String(Number(val.toFixed(2))).replace('.', ',');
}

export const BarbellVisualizer: React.FC<BarbellVisualizerProps> = ({
  targetWeight,
  barWeight,
  weightPerSide,
  platesPerSide,
  remainder,
  unit,
}) => {
  const styles = useThemedStyles(makeStyles);
  const reducedMotion = useReducedMotion();

  const expandedPlates = useMemo(() => {
    const list: { key: string; weight: number }[] = [];
    for (const item of platesPerSide) {
      for (let i = 0; i < item.count; i += 1) {
        list.push({
          key: `${item.plate}-${i}`,
          weight: item.plate,
        });
      }
    }
    return list;
  }, [platesPerSide]);

  const summaryText = useMemo(() => {
    if (platesPerSide.length === 0) return '';
    const parts = platesPerSide.map((item) =>
      item.count > 1
        ? `${item.count}×${formatWeightLabel(item.plate)}`
        : formatWeightLabel(item.plate)
    );
    return `${formatWeightLabel(weightPerSide)} ${unit}/lado • ${parts.join(' + ')}`;
  }, [platesPerSide, weightPerSide, unit]);

  const statusCaption = useMemo(() => {
    if (targetWeight <= 0) {
      return 'Informe a carga alvo';
    }
    if (expandedPlates.length === 0) {
      if (barWeight > 0 && targetWeight <= barWeight) {
        return 'Apenas o peso da barra';
      }
      return 'Nenhuma anilha selecionada';
    }
    return 'Coloque estas anilhas de cada lado';
  }, [targetWeight, expandedPlates.length, barWeight]);

  return (
    <View style={styles.card}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.barbellRow}>
          {/* Haste esquerda com peso da barra (oculto se Sem barra = 0) */}
          <View style={styles.shaftWrapper}>
            <View style={styles.shaft}>
              {barWeight > 0 ? (
                <Text variant="labelSmall" style={styles.barWeightText}>
                  {formatWeightLabel(barWeight)}
                </Text>
              ) : null}
            </View>
            <View style={styles.collar} />
          </View>

          {/* Área da manga + anilhas */}
          <View style={styles.sleeveSection}>
            {/* Linha contínua da manga atrás das anilhas */}
            <View style={styles.sleeveBar} pointerEvents="none" />

            {expandedPlates.length > 0 ? (
              <View style={styles.platesRow}>
                {expandedPlates.map((plate) => {
                  const spec = getPlateVisualSpec(plate.weight, unit);
                  const plateHeight = Math.round(MAX_PLATE_HEIGHT * spec.heightRatio);
                  return (
                    <Animated.View
                      key={plate.key}
                      entering={reducedMotion ? undefined : FadeIn.duration(180)}
                      exiting={reducedMotion ? undefined : FadeOut.duration(130)}
                      layout={reducedMotion ? undefined : LinearTransition.duration(180)}
                      style={styles.plateColumn}
                    >
                      <View style={styles.plateSlot}>
                        <View
                          style={[
                            styles.plateBody,
                            {
                              width: spec.width,
                              height: plateHeight,
                              backgroundColor: spec.color,
                            },
                          ]}
                        />
                      </View>
                      <Text
                        variant="labelSmall"
                        style={styles.plateLabel}
                        numberOfLines={1}
                      >
                        {formatWeightLabel(plate.weight)}
                      </Text>
                    </Animated.View>
                  );
                })}
                <View style={styles.sleeveTip} />
              </View>
            ) : (
              <View style={styles.emptySleeveSpacer} />
            )}
          </View>
        </View>
      </ScrollView>

      <View style={styles.footerTextContainer}>
        <Text variant="bodySmall" color="secondary" style={styles.captionText}>
          {statusCaption}
        </Text>
        {summaryText ? (
          <Text variant="labelSmall" style={styles.summaryText}>
            {summaryText}
          </Text>
        ) : null}
      </View>

      {remainder > 0 && targetWeight > barWeight ? (
        <View style={styles.remainderNotice}>
          <Text variant="labelSmall" style={styles.remainderText}>
            Restam {formatWeightLabel(remainder)} {unit} sem combinação exata de anilhas.
          </Text>
        </View>
      ) : null}
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: 18,
      paddingVertical: 16,
      paddingHorizontal: 12,
      gap: 10,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
    },
    scrollContent: {
      flexGrow: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 8,
      minHeight: MAX_PLATE_HEIGHT + 24,
    },
    barbellRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    shaftWrapper: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 20, // compensa a altura da linha de labels abaixo das anilhas
    },
    shaft: {
      width: 52,
      height: 16,
      backgroundColor: colors.outline,
      borderTopLeftRadius: 3,
      borderBottomLeftRadius: 3,
      alignItems: 'center',
      justifyContent: 'center',
    },
    barWeightText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.onSurface,
      fontVariant: ['tabular-nums'],
    },
    collar: {
      width: 14,
      height: 36,
      borderRadius: 3,
      backgroundColor: colors.surfaceBright,
    },
    sleeveSection: {
      position: 'relative',
      justifyContent: 'center',
      minWidth: 110,
    },
    sleeveBar: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: MAX_PLATE_HEIGHT / 2 - 7,
      height: 14,
      borderTopRightRadius: 3,
      borderBottomRightRadius: 3,
      backgroundColor: withAlpha(colors.outline, 0.7),
    },
    platesRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 5,
      paddingLeft: 4,
      paddingRight: 16,
    },
    plateColumn: {
      alignItems: 'center',
      gap: 4,
    },
    plateSlot: {
      height: MAX_PLATE_HEIGHT,
      justifyContent: 'center',
      alignItems: 'center',
    },
    plateBody: {
      borderRadius: 4,
      borderWidth: 1,
      borderColor: withAlpha(colors.background, 0.25),
    },
    plateLabel: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.onSurfaceVariant,
      fontVariant: ['tabular-nums'],
      height: 16,
      lineHeight: 16,
    },
    sleeveTip: {
      width: 12,
      height: MAX_PLATE_HEIGHT,
    },
    emptySleeveSpacer: {
      height: MAX_PLATE_HEIGHT + 20,
      width: 110,
    },
    footerTextContainer: {
      alignItems: 'center',
      gap: 3,
    },
    captionText: {
      textAlign: 'center',
      fontSize: 12,
    },
    summaryText: {
      textAlign: 'center',
      fontSize: 12,
      fontWeight: '700',
      fontFamily: fontFamilies.outfitBold,
      color: colors.primaryText,
      fontVariant: ['tabular-nums'],
    },
    remainderNotice: {
      backgroundColor: colors.prContainer,
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: 10,
      marginHorizontal: 4,
    },
    remainderText: {
      color: colors.prText,
      fontSize: 12,
      textAlign: 'center',
    },
  });
