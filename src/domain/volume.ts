import { SetData } from './types';
import { isDumbbellEquipment } from './exerciseCatalog';
import { sumSubReps } from './techniqueMath';

/**
 * Verifica se a série conta para o volume de treino:
 * - warmup: NÃO conta
 * - drop, failure, normal e micro-pausas: CONTAM
 */
export function isSetInVolume(set: {
  type?: string | null;
  isWarmup?: boolean | null;
}): boolean {
  if (set.type) {
    return set.type.trim().toLowerCase() !== 'warmup';
  }
  return !set.isWarmup;
}

/**
 * Calcula o volume total de uma lista de séries.
 *
 * Regra:
 * Volume = soma de (carga x reps) das séries concluídas sem aquecimento,
 * com carga x 2 quando o equipamento for 'Halteres' (inclui alias legado 'halter').
 * Quando reps é 0/ausente, usa a soma de sub_reps/subReps (técnicas de micro-pausa).
 *
 * @param sets Lista de séries
 * @param equipment Tipo de equipamento utilizado
 * @returns Volume total em kg arredondado a 2 casas decimais
 */
export function calcularVolume(
  sets: SetData[],
  equipment?: string
): number {
  if (!sets || sets.length === 0) {
    return 0;
  }

  const multiplier = isDumbbellEquipment(equipment) ? 2 : 1;
  let totalVolume = 0;

  for (const set of sets) {
    if (!isSetInVolume(set)) {
      continue;
    }

    // Se completedAt foi fornecido explicitamente como nulo ou falso, ignora
    if (set.completedAt === null || set.completedAt === false) {
      continue;
    }

    const weight = Number(set.weight) || 0;
    const rawSub = set.sub_reps ?? set.subReps;
    const reps = Number(set.reps) || (rawSub ? sumSubReps(rawSub) : 0);

    if (weight > 0 && reps > 0) {
      totalVolume += weight * multiplier * reps;
    }
  }

  return Math.round(totalVolume * 100) / 100;
}
