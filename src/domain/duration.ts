import { WorkoutEstimateInput } from './types';

// Duração média estimada para a execução ativa de uma série (em segundos)
export const AVG_SET_DURATION_S = 45;

/**
 * Estima a duração total de um treino em segundos.
 * 
 * Cada série tem ~45s de execução ativa + o tempo de descanso configurado (`restS`).
 * Quando o exercício A fizer par com o B (Bi-set / SuperSet), o descanso das séries do A
 * que têm série correspondente no B é descontado (o descanso ocorre apenas após o B).
 * O último descanso após a série final do treino é desconsiderado.
 * 
 * @param workout Treino contendo lista de exercícios com targetSets, restS e opcionalmente supersetId
 * @returns Duração total estimada em segundos
 */
export function estimarDuracao(workout: WorkoutEstimateInput): number {
  if (!workout || !workout.exercises || workout.exercises.length === 0) {
    return 0;
  }

  let totalSets = 0;
  let totalRestS = 0;
  let lastRestS = 0;

  const exercises = workout.exercises;
  for (let i = 0; i < exercises.length; i++) {
    const ex = exercises[i];
    const sets = Math.max(0, Number(ex.targetSets) || 0);
    const rest = Math.max(0, Number(ex.restS) || 0);

    if (sets <= 0) continue;

    totalSets += sets;

    const supersetId = ex.supersetId || (ex as any).superset_id;
    let isFirstOfPair = false;
    let pairedSets = 0;

    if (supersetId) {
      // Procura o outro exercício do par com o mesmo supersetId
      const pairIndex = exercises.findIndex(
        (other, oIdx) => oIdx !== i && (other.supersetId || (other as any).superset_id) === supersetId
      );
      if (pairIndex > i) {
        // ex é o Exercício A (1º do par), exercises[pairIndex] é o Exercício B (2º do par)
        isFirstOfPair = true;
        const nextEx = exercises[pairIndex];
        const nextSets = Math.max(0, Number(nextEx.targetSets) || 0);
        pairedSets = Math.min(sets, nextSets);
      }
    }

    if (isFirstOfPair) {
      // Desconta o descanso das séries de A que têm correspondente no B
      const remainingRestSets = Math.max(0, sets - pairedSets);
      totalRestS += remainingRestSets * rest;
      if (remainingRestSets > 0) {
        lastRestS = rest;
      }
    } else {
      totalRestS += sets * rest;
      if (supersetId) {
        const firstIdx = exercises.findIndex(
          (other, oIdx) => oIdx < i && (other.supersetId || (other as any).superset_id) === supersetId
        );
        if (firstIdx >= 0) {
          const firstEx = exercises[firstIdx];
          const firstSets = Math.max(0, Number(firstEx.targetSets) || 0);
          const firstRest = Math.max(0, Number(firstEx.restS) || 0);
          if (firstSets > sets) {
            lastRestS = firstRest;
          } else {
            lastRestS = rest;
          }
        } else {
          lastRestS = rest;
        }
      } else {
        lastRestS = rest;
      }
    }
  }

  if (totalSets === 0) {
    return 0;
  }

  const workTime = totalSets * AVG_SET_DURATION_S;
  // Desconta o descanso após a última série do treino
  const adjustedRest = Math.max(0, totalRestS - lastRestS);

  return workTime + adjustedRest;
}

/**
 * Formata duração em segundos para texto legível em português.
 * Sentence case: "45 min", "1 h 15 min", "< 1 min".
 */
export function formatarDuracao(segundos: number): string {
  if (segundos <= 0) return '0 min';
  const minutos = Math.round(segundos / 60);

  if (minutos < 1) {
    return '1 min';
  }

  if (minutos < 60) {
    return `${minutos} min`;
  }

  const horas = Math.floor(minutos / 60);
  const minRestantes = minutos % 60;

  if (minRestantes === 0) {
    return `${horas} h`;
  }

  return `${horas} h ${minRestantes} min`;
}
