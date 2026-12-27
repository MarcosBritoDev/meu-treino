import type { PRResult, SetType } from '../types';
import { isSetInVolume, calcularVolume as calcularVolumeBase } from '../volume';
import { canGeneratePR, evaluatePR } from '../pr';
import { REST_PRESETS } from './constants';

export { isSetInVolume, canGeneratePR };

export interface SetLike {
  weight: number; // kg
  reps: number;
  isWarmup?: boolean;
  type?: SetType | string;
  completedAt?: number | null | boolean; // epoch ms
  sub_reps?: string | null;
  subReps?: string | null;
}

/**
 * Carga total: carga × reps das séries concluídas, sem aquecimento.
 * Halteres contam o par. Drop e falha entram normalmente no volume.
 * Delega para a implementação canônica em `src/domain/volume.ts`.
 */
export function calcularVolume(sets: SetLike[], equipment?: string): number {
  return calcularVolumeBase(sets as Parameters<typeof calcularVolumeBase>[0], equipment);
}

/**
 * PR de carga: maior carga já feita (empate de carga vence quem tem mais reps).
 * PR de volume: maior carga × reps de uma série.
 * - Aquecimento, Drop e micro-pausas NUNCA geram PR.
 * - Falha e Normal contam no PR.
 * - Sem histórico válido não há PR (linha de base para ActiveSessionScreen).
 * Delega para a implementação canônica em `src/domain/pr.ts`.
 */
export function detectarPR(
  history: Array<{ weight: number; reps: number; type?: SetType | string; isWarmup?: boolean }>,
  set: { weight: number; reps: number; type?: SetType | string; isWarmup?: boolean },
): PRResult {
  return evaluatePR(history, set, { firstSetIsPr: false });
}

export type RowState = 'done' | 'current' | 'pending';

/** "current" é a primeira série ainda não concluída. */
export function rowStates(sets: Pick<SetLike, 'completedAt'>[]): RowState[] {
  const firstOpen = sets.findIndex(
    (s) => s.completedAt === null || s.completedAt === false
  );
  return sets.map((s, i) =>
    s.completedAt !== null && s.completedAt !== false
      ? 'done'
      : i === firstOpen
      ? 'current'
      : 'pending'
  );
}

/** "Anterior" por série: a série de mesmo índice da sessão anterior. */
export function previousForSet<T>(prevSets: T[], index: number): T | null {
  return prevSets[index] ?? null;
}

/** Próximo preset; se o valor atual não for um preset, o primeiro maior que ele. */
export function cycleRest(current: number): number {
  const i = REST_PRESETS.indexOf(current as (typeof REST_PRESETS)[number]);
  if (i >= 0) return REST_PRESETS[(i + 1) % REST_PRESETS.length];
  return REST_PRESETS.find((p) => p > current) ?? REST_PRESETS[0];
}

export const adjustRest = (remainingS: number, deltaS: number): number =>
  Math.max(0, remainingS + deltaS);

/**
 * Retorna o descanso padrão conforme o tipo da série:
 * warmup: 60s, failure: 120s, drop: 30s, normal: 90s.
 */
export function defaultRestFor(type?: string): number {
  switch (type) {
    case 'warmup':
      return 60;
    case 'failure':
      return 120;
    case 'drop':
      return 30;
    case 'normal':
    default:
      return 90;
  }
}

export interface DirtyCheckSetLike {
  type?: string | null;
  repsMode?: string | null;
  reps_mode?: string | null;
  minReps?: number | null;
  min_reps?: number | null;
  maxReps?: number | null;
  max_reps?: number | null;
  effortMode?: string | null;
  effort_mode?: string | null;
  effortValue?: number | null;
  effort_value?: number | null;
  effortValueMax?: number | null;
  effort_value_max?: number | null;
  effortRefExerciseId?: string | null;
  effort_ref_exercise_id?: string | null;
  restS?: number | null;
  rest_s?: number | null;
}

/**
 * Serializa a lista de exercícios e séries para verificação de alterações (dirty check)
 * na tela de edição/prévia de treino.
 */
export function serializeExercisesForDirtyCheck(
  exercises: Array<{
    exerciseId?: string;
    name?: string;
    restS?: number | null;
    note?: string | null;
    sets?: DirtyCheckSetLike[];
    supersetId?: string | null;
    superset_id?: string | null;
    supersetType?: string | null;
    superset_type?: string | null;
  }>
): string {
  return JSON.stringify(
    exercises.map((e) => ({
      id: e.exerciseId,
      name: e.name,
      restS: e.restS,
      note: e.note || '',
      supersetId: e.supersetId ?? e.superset_id ?? null,
      supersetType: e.supersetType ?? e.superset_type ?? null,
      sets: (e.sets || []).map((s) => ({
        type: s.type || 'normal',
        repsMode: s.repsMode || s.reps_mode || 'reps_range',
        minReps: s.minReps ?? s.min_reps ?? null,
        maxReps: s.maxReps ?? s.max_reps ?? null,
        effortMode: s.effortMode || s.effort_mode || 'none',
        effortValue: s.effortValue ?? s.effort_value ?? null,
        effortValueMax: s.effortValueMax ?? s.effort_value_max ?? null,
        effortRefExerciseId: s.effortRefExerciseId ?? s.effort_ref_exercise_id ?? null,
        restS: s.restS ?? s.rest_s ?? null,
      })),
    }))
  );
}
