import type { SetType } from '../types';
import { isMicroPauseTechnique } from '../techniqueMath';
import { round2 } from './constants';
import {
  readSetWeight,
  writeSetWeight,
  type SetWithWeightFields,
} from './setNormalization';

/**
 * Sugere carga para Drop (-20% da última série não-aquecimento com peso definido).
 * Arredonda para o incremento configurado (ex: 2.5 kg).
 */
export function suggestDropWeightKg(
  sessionSets: Array<{
    type?: SetType | string;
    isWarmup?: boolean;
    weight?: number | null;
    actual_weight_kg?: number | null;
  }>,
  incrementKg = 2.5
): number | null {
  for (let i = sessionSets.length - 1; i >= 0; i--) {
    const s = sessionSets[i];
    const isWarmup = s.type === 'warmup' || s.isWarmup === true;
    const w = s.weight ?? s.actual_weight_kg;
    if (!isWarmup && w !== null && w !== undefined && w > 0) {
      const reduced = w * 0.8;
      const rounded = Math.max(incrementKg, Math.round(reduced / incrementKg) * incrementKg);
      return Math.round(rounded * 100) / 100;
    }
  }
  return null;
}

/**
 * Calcula a carga sugerida com base na % de 1RM estimada do exercício.
 * Arredonda para o incremento configurado (ex: 2.5 kg).
 */
export function suggest1RmWeightKg(
  oneRmKg: number | null | undefined,
  percent: number | null | undefined,
  incrementKg = 2.5
): number | null {
  if (oneRmKg === null || oneRmKg === undefined || percent === null || percent === undefined) {
    return null;
  }
  if (oneRmKg <= 0 || percent <= 0) {
    return null;
  }
  const raw = (oneRmKg * percent) / 100;
  const rounded = Math.max(incrementKg, Math.round(raw / incrementKg) * incrementKg);
  return Math.round(rounded * 100) / 100;
}

/**
 * Calcula a carga sugerida para uma série Drop a partir de um peso base.
 * - Se baseKg == null ou baseKg <= 0, retorna null.
 * - Limita dropPercent entre 1 e 90 (padrão 20%).
 * - Calcula baseKg * (1 - dropPercent / 100) e arredonda para o múltiplo mais próximo de incrementKg (mínimo incrementKg).
 */
export function calcDropFromWeightKg(
  baseKg: number | null | undefined,
  dropPercent = 20,
  incrementKg = 2.5
): number | null {
  if (baseKg === null || baseKg === undefined || Number.isNaN(baseKg) || baseKg <= 0) {
    return null;
  }
  const inc = Number.isFinite(incrementKg) && incrementKg > 0 ? incrementKg : 2.5;
  const rawPercent = Number.isFinite(dropPercent) ? dropPercent : 20;
  const clampedPercent = Math.min(90, Math.max(1, rawPercent));

  const reduced = baseKg * (1 - clampedPercent / 100);
  const rounded = Math.max(inc, Math.round(reduced / inc) * inc);
  return round2(rounded);
}

/**
 * Recalcula em cascata o peso das séries drop consecutivas após changedIndex.
 * - Percorre os itens consecutivos após changedIndex enquanto sets[i].type === 'drop'.
 * - Se o item tiver manual_weight === true (ou manualWeight === true), para a cascata.
 * - Caso contrário, recalcula o peso desse drop a partir do peso da série imediatamente acima usando calcDropFromWeightKg.
 */
export function recalculateDropCascade<T extends SetWithWeightFields>(
  sets: T[],
  changedIndex: number,
  incrementKg = 2.5
): T[] {
  if (!sets || changedIndex < 0 || changedIndex >= sets.length) {
    return sets ? sets.map((s) => ({ ...s })) : [];
  }

  const result = sets.map((s) => ({ ...s }));

  for (let i = changedIndex + 1; i < result.length; i++) {
    const current = result[i];
    const currentType = current.type || (current.isWarmup ? 'warmup' : 'normal');
    if (currentType !== 'drop') {
      break;
    }

    const isManual = current.manual_weight === true || current.manualWeight === true;
    if (isManual) {
      break;
    }

    const prevWeight = readSetWeight(result[i - 1]);
    const dropPercent = current.drop_percent ?? current.dropPercent ?? 20;

    const newWeight = calcDropFromWeightKg(prevWeight, dropPercent, incrementKg);
    writeSetWeight(current as Record<string, unknown>, newWeight);
  }

  return result;
}

/**
 * Calcula a carga de aquecimento com base na primeira série de trabalho e no percentual.
 */
export function calcWarmupLoad(
  workWeightKg: number | null | undefined,
  warmupPercent: number | null | undefined,
  incrementKg = 2.5
): number | null {
  if (
    workWeightKg === null ||
    workWeightKg === undefined ||
    !Number.isFinite(workWeightKg) ||
    workWeightKg <= 0
  ) {
    return null;
  }
  if (
    warmupPercent === null ||
    warmupPercent === undefined ||
    !Number.isFinite(warmupPercent) ||
    warmupPercent <= 0
  ) {
    return null;
  }
  const inc = Number.isFinite(incrementKg) && incrementKg > 0 ? incrementKg : 2.5;
  const raw = (workWeightKg * warmupPercent) / 100;
  const rounded = Math.max(inc, Math.round(raw / inc) * inc);
  return round2(rounded);
}

/**
 * Recalcula séries de aquecimento com percentual que ainda não foram concluídas
 * nem editadas manualmente, com base na primeira série de trabalho.
 */
export function recalculateWarmupLoads<T extends SetWithWeightFields>(
  sets: T[],
  incrementKg = 2.5
): T[] {
  if (!sets || sets.length === 0) return [];

  const firstWorkSet = sets.find((s) => {
    const t = s.type || (s.isWarmup ? 'warmup' : 'normal');
    return t !== 'warmup' && t !== 'drop' && !isMicroPauseTechnique(t);
  });
  const firstWorkWeight = readSetWeight(firstWorkSet);

  if (firstWorkWeight === null || !Number.isFinite(firstWorkWeight) || firstWorkWeight <= 0) {
    return sets.map((s) => ({ ...s }));
  }

  return sets.map((s) => {
    const current = { ...s };
    const t = current.type || (current.isWarmup ? 'warmup' : 'normal');
    if (t !== 'warmup') {
      return current;
    }

    const isCompleted =
      (current.completedAt !== null &&
        current.completedAt !== undefined &&
        current.completedAt !== false) ||
      (current.completed_at !== null && current.completed_at !== undefined) ||
      current.completed === true;
    if (isCompleted) {
      return current;
    }

    const isManual = current.manual_weight === true || current.manualWeight === true;
    if (isManual) {
      return current;
    }

    const effortMode = current.effortMode ?? current.effort_mode;
    const rawPercent =
      current.warmup_percent ??
      current.warmupPercent ??
      (effortMode === 'percent_1rm' ? (current.effortValue ?? current.effort_value) : null);

    const newWeight = calcWarmupLoad(firstWorkWeight, rawPercent, incrementKg);
    if (newWeight === null) {
      return current;
    }

    writeSetWeight(current as Record<string, unknown>, newWeight);
    return current;
  });
}

/**
 * Retorna true apenas se existir pelo menos uma série com type !== 'warmup' na lista.
 */
export function canAddDropAtEnd(
  sets: Array<{ type?: SetType | string; isWarmup?: boolean }>
): boolean {
  if (!sets || sets.length === 0) return false;
  return sets.some((s) => {
    const type = s.type || (s.isWarmup ? 'warmup' : 'normal');
    return type !== 'warmup';
  });
}

/**
 * Retorna true apenas se index > 0 e existir pelo menos uma série com type !== 'warmup' antes de index.
 */
export function canSetBeDrop(
  sets: Array<{ type?: SetType | string; isWarmup?: boolean }>,
  index: number
): boolean {
  if (!sets || index <= 0 || index >= sets.length) return false;
  for (let i = 0; i < index; i++) {
    const s = sets[i];
    const type = s.type || (s.isWarmup ? 'warmup' : 'normal');
    if (type !== 'warmup') {
      return true;
    }
  }
  return false;
}

/**
 * Verifica se uma lista de séries é válida com relação às regras de Drop:
 * Nenhum drop pode violar canSetBeDrop(sets, index).
 */
export function areSetsDropValid(
  sets: Array<{ type?: SetType | string; isWarmup?: boolean }>
): boolean {
  if (!sets || sets.length === 0) return true;
  for (let i = 0; i < sets.length; i++) {
    const s = sets[i];
    const type = s.type || (s.isWarmup ? 'warmup' : 'normal');
    if (type === 'drop') {
      if (!canSetBeDrop(sets, i)) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Verifica se uma ação de reordenação ('up', 'down') ou remoção ('remove') é permitida
 * sem violar as regras de Drop sets subsequentes.
 */
export function canPerformSetAction(
  sets: Array<{ type?: SetType | string; isWarmup?: boolean }>,
  action: 'up' | 'down' | 'remove' | 'duplicate',
  index: number
): boolean {
  if (!sets || index < 0 || index >= sets.length) return false;

  if (action === 'duplicate') {
    const candidate = [...sets];
    candidate.splice(index + 1, 0, { ...sets[index] });
    return areSetsDropValid(candidate);
  }

  if (action === 'up') {
    if (index <= 0) return false;
    const candidate = [...sets];
    const temp = candidate[index];
    candidate[index] = candidate[index - 1];
    candidate[index - 1] = temp;
    return areSetsDropValid(candidate);
  }

  if (action === 'down') {
    if (index >= sets.length - 1) return false;
    const candidate = [...sets];
    const temp = candidate[index];
    candidate[index] = candidate[index + 1];
    candidate[index + 1] = temp;
    return areSetsDropValid(candidate);
  }

  if (action === 'remove') {
    const candidate = sets.filter((_, i) => i !== index);
    return areSetsDropValid(candidate);
  }

  return true;
}
