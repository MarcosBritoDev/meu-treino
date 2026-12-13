import type { StyleProp, ViewStyle } from 'react-native';

export interface EquipmentIconProps {
  /** Destaca o ícone sobre fundo primário (usa tinta `onPrimary`). */
  active?: boolean;
  /** Atenua o ícone para estados secundários/desabilitados (usa `textMuted`). */
  muted?: boolean;
  /** Largura e altura do ícone em dp (padrão: 28, igual ao MuscleIcon). */
  size?: number;
  /** Estilo opcional repassado ao elemento Svg. */
  style?: StyleProp<ViewStyle>;
}
