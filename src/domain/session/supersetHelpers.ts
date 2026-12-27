import type { SkipRestResult, SupersetType } from '../types';

/**
 * Sugere o tipo de agrupamento de dois exercícios.
 * Retorna 'biset' se o músculo principal for igual, ou 'superset' se diferente.
 * Serve apenas como sugestão padrão; o usuário pode escolher/trocar livremente entre os dois tipos.
 */
export function suggestPairType(muscleGroupA: string, muscleGroupB: string): SupersetType {
  const a = (muscleGroupA || '').trim().toLowerCase();
  const b = (muscleGroupB || '').trim().toLowerCase();
  return a && a === b ? 'biset' : 'superset';
}

export interface ExercisePairItemLike {
  id?: string;
  name: string;
  supersetId?: string | null;
  superset_id?: string | null;
  supersetType?: SupersetType | string | null;
  superset_type?: SupersetType | string | null;
  targetSets?: number | null;
  target_sets?: number | null;
  sets?: Array<{ completedAt?: number | boolean | null }>;
}

/**
 * Determina se o descanso deve ser pulado para um exercício que faz par Bi-set ou SuperSet.
 *
 * - Se o exercício atual for o Exercício A (1º do par) e o Exercício B (2º do par, mesmo superset_id)
 *   ainda tiver uma série correspondente pendente no índice currentSetIndex,
 *   retorna { skip: true, nextExerciseName: exerciseB.name }.
 * - Se for o Exercício B (2º do par), ou se o A tiver mais séries que o B e já passou da última série do B,
 *   retorna { skip: false }.
 */
export function shouldSkipRestForPair(
  exercises: ExercisePairItemLike[],
  currentExerciseIndex: number,
  currentSetIndex: number
): SkipRestResult {
  if (!exercises || currentExerciseIndex < 0 || currentExerciseIndex >= exercises.length) {
    return { skip: false };
  }

  const currentEx = exercises[currentExerciseIndex];
  const supersetId = currentEx.supersetId || currentEx.superset_id;
  if (!supersetId) {
    return { skip: false };
  }

  // Encontra os índices de todos os exercícios que compartilham este supersetId
  const pairIndices: number[] = [];
  for (let i = 0; i < exercises.length; i++) {
    const sId = exercises[i].supersetId || exercises[i].superset_id;
    if (sId === supersetId) {
      pairIndices.push(i);
    }
  }

  // Se não houver ao menos 2 exercícios no par, não forma agrupamento válido
  if (pairIndices.length < 2) {
    return { skip: false };
  }

  const isExerciseA = pairIndices[0] === currentExerciseIndex;
  const isExerciseB = pairIndices[1] === currentExerciseIndex;

  // Se for o Exercício B (2º do par), o descanso ocorre normalmente após a execução dele
  if (isExerciseB) {
    return { skip: false };
  }

  // Se não for o 1º do par, não pula descanso
  if (!isExerciseA) {
    return { skip: false };
  }

  const exerciseB = exercises[pairIndices[1]];

  // Determina o total de séries do Exercício B
  const bSets = Array.isArray(exerciseB.sets) ? exerciseB.sets : null;
  const bTotalSets = bSets ? bSets.length : (exerciseB.targetSets ?? exerciseB.target_sets ?? 0);

  // Se o Exercício A tem mais séries que o B e já passou da última série do B
  if (currentSetIndex >= bTotalSets) {
    return { skip: false };
  }

  // Se o Exercício B tem série correspondente e ela já foi concluída
  if (bSets) {
    const setB = bSets[currentSetIndex];
    if (setB && setB.completedAt) {
      return { skip: false };
    }
  }

  return {
    skip: true,
    nextExerciseName: exerciseB.name,
  };
}
