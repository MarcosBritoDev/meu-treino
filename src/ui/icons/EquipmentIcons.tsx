import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { withAlpha } from '../../theme';
import { useTheme } from '../../theme/ThemeContext';
import type { EquipmentIconProps } from './types';

function useEquipmentColors(active = false, muted = false) {
  const { colors, isDark } = useTheme();

  // Espelha exatamente a paleta semântica do MuscleIcon:
  // baseColor = estrutura/barra; highlightColor = carga/elemento principal.
  const baseColor = active
    ? withAlpha(colors.onPrimary, 0.28)
    : withAlpha(colors.outline, isDark ? 0.75 : 0.45);

  const highlightColor = muted
    ? colors.textMuted
    : active
      ? colors.onPrimary
      : colors.primaryText;

  return { baseColor, highlightColor };
}

interface DuotoneCanvasProps {
  size?: number;
  style?: EquipmentIconProps['style'];
  children: React.ReactNode;
}

const DuotoneCanvas: React.FC<DuotoneCanvasProps> = ({
  size = 28,
  style,
  children,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    {children}
  </Svg>
);

export const DumbbellIcon: React.FC<EquipmentIconProps> = React.memo(
  ({ active = false, muted = false, size = 28, style }) => {
    const { baseColor, highlightColor } = useEquipmentColors(active, muted);
    return (
      <DuotoneCanvas size={size} style={style}>
        <Rect x={2} y={10.8} width={20} height={2.4} rx={1.2} fill={baseColor} />
        <Rect x={3.2} y={7.5} width={2.6} height={9} rx={1.3} fill={highlightColor} />
        <Rect x={6.4} y={5.2} width={3} height={13.6} rx={1.5} fill={highlightColor} />
        <Rect x={14.6} y={5.2} width={3} height={13.6} rx={1.5} fill={highlightColor} />
        <Rect x={18.2} y={7.5} width={2.6} height={9} rx={1.3} fill={highlightColor} />
      </DuotoneCanvas>
    );
  }
);

export const BarbellIcon: React.FC<EquipmentIconProps> = React.memo(
  ({ active = false, muted = false, size = 28, style }) => {
    const { baseColor, highlightColor } = useEquipmentColors(active, muted);
    return (
      <DuotoneCanvas size={size} style={style}>
        <Rect x={1.5} y={10.8} width={21} height={2.4} rx={1.2} fill={baseColor} />
        <Rect x={8} y={9} width={1.6} height={6} rx={0.8} fill={baseColor} />
        <Rect x={14.4} y={9} width={1.6} height={6} rx={0.8} fill={baseColor} />
        <Rect x={4.2} y={4} width={3.2} height={16} rx={1.6} fill={highlightColor} />
        <Rect x={16.6} y={4} width={3.2} height={16} rx={1.6} fill={highlightColor} />
      </DuotoneCanvas>
    );
  }
);

export const MachineIcon: React.FC<EquipmentIconProps> = React.memo(
  ({ active = false, muted = false, size = 28, style }) => {
    const { baseColor, highlightColor } = useEquipmentColors(active, muted);
    return (
      <DuotoneCanvas size={size} style={style}>
        <Rect x={3} y={19} width={18} height={2.2} rx={1.1} fill={baseColor} />
        <Rect x={4.2} y={3.5} width={7.2} height={16} rx={1.8} fill={baseColor} />
        <Path
          d="M11.4 4.5 H17.5 A2 2 0 0 1 19.5 6.5 V11.5 H17.5 V6.5 H11.4 Z"
          fill={baseColor}
        />
        <Rect x={11.4} y={14.5} width={6.2} height={2.2} rx={1.1} fill={baseColor} />
        <Rect x={15.4} y={15.5} width={2.2} height={4.2} rx={1.1} fill={baseColor} />
        <Rect x={5.4} y={5.2} width={4.8} height={2.6} rx={1} fill={highlightColor} />
        <Rect x={5.4} y={8.6} width={4.8} height={2.6} rx={1} fill={highlightColor} />
        <Rect x={5.4} y={12} width={4.8} height={2.6} rx={1} fill={highlightColor} />
        <Rect x={16.2} y={10.4} width={4.6} height={2.2} rx={1.1} fill={highlightColor} />
      </DuotoneCanvas>
    );
  }
);

export const CableIcon: React.FC<EquipmentIconProps> = React.memo(
  ({ active = false, muted = false, size = 28, style }) => {
    const { baseColor, highlightColor } = useEquipmentColors(active, muted);
    return (
      <DuotoneCanvas size={size} style={style}>
        <Rect x={4} y={2.8} width={16} height={2.2} rx={1.1} fill={baseColor} />
        <Rect x={11} y={4.5} width={2} height={2} fill={baseColor} />
        <Rect x={11.1} y={10.2} width={1.8} height={4.2} rx={0.9} fill={baseColor} />
        <Circle cx={12} cy={8} r={2.8} fill={highlightColor} />
        <Path
          d="M11 13.6 H13 C13 16.2 11.4 18.4 8.6 19.8 L7.6 18 C9.8 17 11 15.4 11 13.6 Z"
          fill={highlightColor}
        />
        <Path
          d="M13 13.6 H11 C11 16.2 12.6 18.4 15.4 19.8 L16.4 18 C14.2 17 13 15.4 13 13.6 Z"
          fill={highlightColor}
        />
        <Circle cx={7.4} cy={19.4} r={1.6} fill={highlightColor} />
        <Circle cx={16.6} cy={19.4} r={1.6} fill={highlightColor} />
      </DuotoneCanvas>
    );
  }
);

export const BodyweightIcon: React.FC<EquipmentIconProps> = React.memo(
  ({ active = false, muted = false, size = 28, style }) => {
    const { highlightColor } = useEquipmentColors(active, muted);
    return (
      <DuotoneCanvas size={size} style={style}>
        <Circle cx={12} cy={4.6} r={2.3} fill={highlightColor} />
        <Path
          d="M10.1 14.6 H12.1 L10.3 21.2 A1 1 0 0 1 8.4 20.6 Z"
          fill={highlightColor}
        />
        <Path
          d="M11.9 14.6 H13.9 L15.6 20.6 A1 1 0 0 1 13.7 21.2 Z"
          fill={highlightColor}
        />
        <Rect x={9.6} y={8.2} width={4.8} height={6.6} rx={1.8} fill={highlightColor} />
        <Path
          d="M4.6 8.2 A1.1 1.1 0 0 1 6 7.4 L9.8 9.2 V11.4 L5.4 9.6 A1.1 1.1 0 0 1 4.6 8.2 Z"
          fill={highlightColor}
        />
        <Path
          d="M19.4 8.2 A1.1 1.1 0 0 0 18 7.4 L14.2 9.2 V11.4 L18.6 9.6 A1.1 1.1 0 0 0 19.4 8.2 Z"
          fill={highlightColor}
        />
      </DuotoneCanvas>
    );
  }
);

export const SmithMachineIcon: React.FC<EquipmentIconProps> = React.memo(
  ({ active = false, muted = false, size = 28, style }) => {
    const { baseColor, highlightColor } = useEquipmentColors(active, muted);
    return (
      <DuotoneCanvas size={size} style={style}>
        <Rect x={4.8} y={3.5} width={2.4} height={17} rx={1.2} fill={baseColor} />
        <Rect x={16.8} y={3.5} width={2.4} height={17} rx={1.2} fill={baseColor} />
        <Rect x={4.8} y={3.5} width={14.4} height={2.4} rx={1.2} fill={baseColor} />
        <Rect x={3.2} y={18.6} width={5.6} height={2} rx={1} fill={baseColor} />
        <Rect x={15.2} y={18.6} width={5.6} height={2} rx={1} fill={baseColor} />
        <Rect x={2} y={10.8} width={20} height={2.4} rx={1.2} fill={highlightColor} />
        <Rect x={2.4} y={7.8} width={2.4} height={8.4} rx={1.2} fill={highlightColor} />
        <Rect x={19.2} y={7.8} width={2.4} height={8.4} rx={1.2} fill={highlightColor} />
      </DuotoneCanvas>
    );
  }
);

export const KettlebellIcon: React.FC<EquipmentIconProps> = React.memo(
  ({ active = false, muted = false, size = 28, style }) => {
    const { baseColor, highlightColor } = useEquipmentColors(active, muted);
    return (
      <DuotoneCanvas size={size} style={style}>
        <Path
          d="M8.2 9.8 V6.8 A3.8 3.8 0 0 1 15.8 6.8 V9.8 H13.6 V6.8 A1.6 1.6 0 0 0 10.4 6.8 V9.8 Z"
          fill={baseColor}
        />
        <Path
          d="M7.2 9.2 H16.8 C19.4 9.2 21 11.2 21 13.8 C21 16.4 19.4 19.2 17.8 20.4 C17.3 20.8 16.7 21 16 21 H8 C7.3 21 6.7 20.8 6.2 20.4 C4.6 19.2 3 16.4 3 13.8 C3 11.2 4.6 9.2 7.2 9.2 Z"
          fill={highlightColor}
        />
      </DuotoneCanvas>
    );
  }
);

export const SafetyBarIcon: React.FC<EquipmentIconProps> = React.memo(
  ({ active = false, muted = false, size = 28, style }) => {
    const { baseColor, highlightColor } = useEquipmentColors(active, muted);
    return (
      <DuotoneCanvas size={size} style={style}>
        <Path
          d="M2 10.8 H5.2 V7.4 A1.2 1.2 0 0 1 6.4 6.2 H17.6 A1.2 1.2 0 0 1 18.8 7.4 V10.8 H22 V13.2 H17.6 A1.2 1.2 0 0 1 16.4 12 V8.6 H7.6 V12 A1.2 1.2 0 0 1 6.4 13.2 H2 Z"
          fill={baseColor}
        />
        <Rect x={8.8} y={8.4} width={2.2} height={8.6} rx={1.1} fill={baseColor} />
        <Rect x={13} y={8.4} width={2.2} height={8.6} rx={1.1} fill={baseColor} />
        <Rect x={8.2} y={5.8} width={7.6} height={3.2} rx={1.6} fill={highlightColor} />
        <Rect x={2.2} y={7.8} width={2.6} height={8.4} rx={1.3} fill={highlightColor} />
        <Rect x={19.2} y={7.8} width={2.6} height={8.4} rx={1.3} fill={highlightColor} />
      </DuotoneCanvas>
    );
  }
);

export const CardioIcon: React.FC<EquipmentIconProps> = React.memo(
  ({ active = false, muted = false, size = 28, style }) => {
    const { baseColor, highlightColor } = useEquipmentColors(active, muted);
    return (
      <DuotoneCanvas size={size} style={style}>
        <Path
          d="M12 21 C12 21 3 15.2 3 8.8 C3 5.7 5.4 3.5 8.2 3.5 C10 3.5 11.2 4.4 12 5.6 C12.8 4.4 14 3.5 15.8 3.5 C18.6 3.5 21 5.7 21 8.8 C21 15.2 12 21 12 21 Z"
          fill={baseColor}
        />
        <Path
          d="M5.5 11.5 H8.2 L10.2 7.8 L13.2 15.2 L15.2 11.5 H18.5"
          stroke={highlightColor}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </DuotoneCanvas>
    );
  }
);

export const OtherEquipmentIcon: React.FC<EquipmentIconProps> = React.memo(
  ({ active = false, muted = false, size = 28, style }) => {
    const { baseColor, highlightColor } = useEquipmentColors(active, muted);
    return (
      <DuotoneCanvas size={size} style={style}>
        <Rect x={3.5} y={13.5} width={7} height={7} rx={2} fill={baseColor} />
        <Circle cx={17} cy={17} r={3.6} fill={baseColor} />
        <Path
          d="M11.1 3.6 C11.5 2.9 12.5 2.9 12.9 3.6 L16.5 9.8 C16.9 10.5 16.4 11.4 15.6 11.4 H8.4 C7.6 11.4 7.1 10.5 7.5 9.8 Z"
          fill={highlightColor}
        />
      </DuotoneCanvas>
    );
  }
);
