import React from 'react';
import { View, StyleSheet, ViewStyle } from 'react-native';
import Svg, { Rect, G, Path, Circle } from 'react-native-svg';
import { withAlpha } from '../../theme';
import { useTheme } from '../../theme/ThemeContext';

interface EmptyHomeIllustrationProps {
  size?: number;
  style?: ViewStyle;
}

/**
 * Ilustração vetorial minimalista para a tela de Início sem treino (Estado 4.2):
 * Calendário com halter em repouso e raio de energia característico do Volt Precision.
 * Cores derivadas do tema ativo (claro/escuro).
 */
export const EmptyHomeIllustration: React.FC<EmptyHomeIllustrationProps> = ({
  size = 144,
  style,
}) => {
  const { colors, isDark } = useTheme();

  const plate = colors.surfaceContainerHigh;
  const plateHeader = colors.surfaceContainerHighest;
  // Elementos neutros (anilhas, dias): no claro, outlineVariant some sobre a placa.
  const neutral = isDark ? colors.outlineVariant : colors.outline;
  const neutralSoft = withAlpha(colors.onPrimaryContainer, isDark ? 0.35 : 0.45);
  const bar = colors.onSurfaceVariant;
  const accentSoft = isDark ? colors.onPrimaryContainer : colors.primary;
  const accent = colors.primary;
  const haloColor = withAlpha(colors.primary, isDark ? 0.08 : 0.12);

  return (
    <View style={[styles.container, style]}>
      {/* Halo de iluminação ambiente suave */}
      <View
        style={[
          styles.halo,
          { width: size * 0.9, height: size * 0.9, backgroundColor: haloColor },
        ]}
      />

      <Svg width={size} height={size} viewBox="0 0 144 144" fill="none">
        {/* Placa traseira do calendário */}
        <Rect x="26" y="24" width="92" height="96" rx="20" fill={plate} />
        <Rect x="26" y="24" width="92" height="32" rx="20" fill={plateHeader} />
        <Rect x="26" y="44" width="92" height="12" fill={plateHeader} />

        {/* Anéis de suspensão do calendário */}
        <Rect x="44" y="16" width="6" height="16" rx="3" fill={accentSoft} />
        <Rect x="94" y="16" width="6" height="16" rx="3" fill={accentSoft} />

        {/* Silhueta do halter em descanso */}
        <G opacity={0.95}>
          {/* Anilha esquerda */}
          <Rect x="46" y="68" width="6" height="26" rx="3" fill={neutral} />
          <Rect x="53" y="73" width="4" height="16" rx="2" fill={neutralSoft} />
          {/* Barra central */}
          <Rect x="56" y="79" width="32" height="4" rx="2" fill={bar} />
          {/* Anilha direita */}
          <Rect x="87" y="73" width="4" height="16" rx="2" fill={neutralSoft} />
          <Rect x="92" y="68" width="6" height="26" rx="3" fill={neutral} />
        </G>

        {/* Raio Volt Coral característico */}
        <Path
          d="M74.5 48L68 62H75L71.5 76L82 60H75.5L78.5 48H74.5Z"
          fill={accent}
        />

        {/* Indicadores de dias em descanso */}
        <Circle cx="50" cy="104" r="2.5" fill={neutral} />
        <Circle cx="64" cy="104" r="2.5" fill={neutral} />
        <Circle cx="78" cy="104" r="2.5" fill={accent} fillOpacity={isDark ? 0.6 : 0.85} />
        <Circle cx="92" cy="104" r="2.5" fill={neutral} />
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  halo: {
    position: 'absolute',
    borderRadius: 999,
  },
});
