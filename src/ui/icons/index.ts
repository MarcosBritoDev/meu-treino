import React from 'react';
import { normalizeEquipmentName, type Equipment } from '../../domain/exerciseCatalog';
import {
  BarbellIcon,
  BodyweightIcon,
  CableIcon,
  CardioIcon,
  DumbbellIcon,
  KettlebellIcon,
  MachineIcon,
  OtherEquipmentIcon,
  SafetyBarIcon,
  SmithMachineIcon,
} from './EquipmentIcons';
import type { EquipmentIconProps } from './types';

export type { EquipmentIconProps } from './types';
export {
  BarbellIcon,
  BodyweightIcon,
  CableIcon,
  CardioIcon,
  DumbbellIcon,
  KettlebellIcon,
  MachineIcon,
  OtherEquipmentIcon,
  SafetyBarIcon,
  SmithMachineIcon,
};

export const EQUIPMENT_ICON_MAP: Record<Equipment, React.FC<EquipmentIconProps>> = {
  'Barra': BarbellIcon,
  'Halteres': DumbbellIcon,
  'Máquina': MachineIcon,
  'Cabo / Polia': CableIcon,
  'Cabo': CableIcon,
  'Peso corporal': BodyweightIcon,
  'Smith': SmithMachineIcon,
  'Kettlebell': KettlebellIcon,
  'Barra de segurança': SafetyBarIcon,
  'Cardio': CardioIcon,
  'Outro': OtherEquipmentIcon,
};

interface EquipmentIconByTypeProps extends EquipmentIconProps {
  equipment: Equipment | string;
}

/**
 * EquipmentIcon — Componente vetorial duotone alinhado ao MuscleIcon.
 * Cores derivadas do tema ativo (claro/escuro) e dos estados `active` / `muted`.
 */
export const EquipmentIcon: React.FC<EquipmentIconByTypeProps> = React.memo(
  ({ equipment, ...props }) => {
    const normEquipment = normalizeEquipmentName(equipment);
    const Icon = EQUIPMENT_ICON_MAP[normEquipment] ?? OtherEquipmentIcon;
    return React.createElement(Icon, props);
  }
);
