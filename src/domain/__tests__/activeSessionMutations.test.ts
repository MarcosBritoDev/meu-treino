import { describe, expect, it } from 'vitest';
import {
  applyQuickConfirmSet,
  applySetPrFlags,
  restoreSetSnapshot,
  toggleAllComplete,
  toggleSetCompletion,
  updateSetWeightWithCascade,
  type ActiveExerciseItem,
  type ActiveSetItem,
} from '../activeSessionMutations';
import { canGeneratePR } from '../pr';

function makeSet(overrides: Partial<ActiveSetItem> = {}): ActiveSetItem {
  return {
    id: overrides.id ?? 'set-1',
    sessionExerciseId: overrides.sessionExerciseId ?? 'se-1',
    index: overrides.index ?? 1,
    weight: overrides.weight ?? 100,
    reps: overrides.reps ?? 10,
    rpe: overrides.rpe ?? null,
    isWarmup: overrides.isWarmup ?? false,
    completedAt: overrides.completedAt ?? null,
    isPrWeight: overrides.isPrWeight ?? false,
    isPrVolume: overrides.isPrVolume ?? false,
    type: overrides.type ?? 'normal',
    repsMode: overrides.repsMode ?? 'reps_range',
    minReps: overrides.minReps ?? 8,
    maxReps: overrides.maxReps ?? 12,
    effortMode: overrides.effortMode ?? 'none',
    effortValue: overrides.effortValue ?? null,
    effortValueMax: overrides.effortValueMax ?? null,
    effortRefExerciseId: overrides.effortRefExerciseId ?? null,
    restS: overrides.restS ?? null,
    is_session_only: overrides.is_session_only ?? false,
    drop_percent: overrides.drop_percent ?? null,
    manual_weight: overrides.manual_weight ?? false,
    technique_config: overrides.technique_config ?? null,
    techniqueConfig: overrides.techniqueConfig ?? null,
    sub_reps: overrides.sub_reps ?? null,
    subReps: overrides.subReps ?? null,
  };
}

function makeExercise(
  overrides: Partial<ActiveExerciseItem> = {}
): ActiveExerciseItem {
  return {
    id: overrides.id ?? 'se-1',
    exerciseId: overrides.exerciseId ?? 'ex-1',
    name: overrides.name ?? 'Supino Reto',
    muscleGroup: overrides.muscleGroup ?? 'Peito',
    equipment: overrides.equipment ?? 'Barra',
    defaultIncrement: overrides.defaultIncrement ?? 2.5,
    targetSets: overrides.targetSets ?? 3,
    repMin: overrides.repMin ?? 8,
    repMax: overrides.repMax ?? 12,
    restS: overrides.restS ?? 90,
    note: overrides.note ?? null,
    previousLog: overrides.previousLog ?? '100 kg × 10',
    previousSets: overrides.previousSets ?? [],
    previousWarmupSets: overrides.previousWarmupSets ?? [],
    sets: overrides.sets ?? [
      makeSet({ id: 'set-1', index: 1, weight: 100, reps: 10 }),
      makeSet({ id: 'set-2', index: 2, weight: 100, reps: 10 }),
    ],
    supersetId: overrides.supersetId ?? null,
    supersetType: overrides.supersetType ?? null,
  };
}

describe('activeSessionMutations', () => {
  describe('toggleSetCompletion & PR/rollback helpers', () => {
    it('marca série como concluída e limpa flags de PR preservando imutabilidade', () => {
      const otherExercise = makeExercise({
        id: 'se-2',
        exerciseId: 'ex-2',
        name: 'Remada Curvada',
        sets: [makeSet({ id: 'set-other', sessionExerciseId: 'se-2', weight: 80, reps: 8 })],
      });
      const targetExercise = makeExercise({
        id: 'se-1',
        sets: [
          makeSet({ id: 'set-1', weight: 100, reps: 10, isPrWeight: true, isPrVolume: true }),
          makeSet({ id: 'set-2', index: 2, weight: 100, reps: 10 }),
        ],
      });
      const initial = [targetExercise, otherExercise];

      const completedAt = 1_700_000_000_000;
      const next = toggleSetCompletion(initial, 'se-1', 'set-1', completedAt);

      // Novo array e novo exercício alvo
      expect(next).not.toBe(initial);
      expect(next[0]).not.toBe(targetExercise);
      expect(next[0].sets[0]).not.toBe(targetExercise.sets[0]);

      // Itens não afetados preservam referência
      expect(next[1]).toBe(otherExercise);
      expect(next[0].sets[1]).toBe(targetExercise.sets[1]);

      // Série marcada e PR zerado até avaliação assíncrona
      expect(next[0].sets[0].completedAt).toBe(completedAt);
      expect(next[0].sets[0].isPrWeight).toBe(false);
      expect(next[0].sets[0].isPrVolume).toBe(false);

      // Original intocado
      expect(initial[0].sets[0].completedAt).toBeNull();
      expect(initial[0].sets[0].isPrWeight).toBe(true);
    });

    it('desmarca série concluída zerando completedAt e PRs', () => {
      const initial = [
        makeExercise({
          id: 'se-1',
          sets: [
            makeSet({
              id: 'set-1',
              completedAt: 1_700_000_000_000,
              isPrWeight: true,
              isPrVolume: true,
            }),
          ],
        }),
      ];

      const next = toggleSetCompletion(initial, 'se-1', 'set-1', null);
      expect(next[0].sets[0].completedAt).toBeNull();
      expect(next[0].sets[0].isPrWeight).toBe(false);
      expect(next[0].sets[0].isPrVolume).toBe(false);
      expect(initial[0].sets[0].completedAt).toBe(1_700_000_000_000);
    });

    it('applySetPrFlags aplica PR apenas se completedAt ainda coincidir', () => {
      const completedAt = 1_700_000_001_000;
      const initial = [
        makeExercise({
          id: 'se-1',
          sets: [makeSet({ id: 'set-1', completedAt })],
        }),
      ];

      const ignored = applySetPrFlags(initial, 'se-1', 'set-1', completedAt + 999, {
        isPrWeight: true,
        isPrVolume: true,
      });
      expect(ignored[0].sets[0].isPrWeight).toBe(false);

      const applied = applySetPrFlags(initial, 'se-1', 'set-1', completedAt, {
        isPrWeight: true,
        isPrVolume: false,
      });
      expect(applied[0].sets[0].isPrWeight).toBe(true);
      expect(applied[0].sets[0].isPrVolume).toBe(false);
      expect(initial[0].sets[0].isPrWeight).toBe(false);
    });

    it('restoreSetSnapshot restaura exatamente o snapshot anterior em caso de erro de escrita', () => {
      const snapshot = makeSet({
        id: 'set-1',
        completedAt: 1_700_000_000_000,
        isPrWeight: true,
      });
      const current = [
        makeExercise({
          id: 'se-1',
          sets: [makeSet({ id: 'set-1', completedAt: null, isPrWeight: false })],
        }),
      ];

      const restored = restoreSetSnapshot(current, 'se-1', snapshot);
      expect(restored[0].sets[0]).toEqual(snapshot);
      expect(current[0].sets[0].completedAt).toBeNull();
    });
  });

  describe('updateSetWeightWithCascade', () => {
    it('propaga cascata de drop sets e recalcula aquecimento percentual ao alterar série de trabalho', () => {
      const initial = [
        makeExercise({
          id: 'se-1',
          defaultIncrement: 2.5,
          sets: [
            makeSet({
              id: 'w-1',
              index: 1,
              type: 'warmup',
              isWarmup: true,
              effortMode: 'percent_1rm',
              effortValue: 50,
              weight: 40,
            }),
            makeSet({
              id: 'work-1',
              index: 2,
              type: 'normal',
              weight: 80,
            }),
            makeSet({
              id: 'drop-1',
              index: 3,
              type: 'drop',
              drop_percent: 20,
              weight: 65,
            }),
            makeSet({
              id: 'drop-2',
              index: 4,
              type: 'drop',
              drop_percent: 20,
              weight: 52.5,
            }),
          ],
        }),
      ];

      const { exercises: next, weightUpdates } = updateSetWeightWithCascade(
        initial,
        'se-1',
        'work-1',
        100,
        false,
        2.5
      );

      // 50% de 100 = 50; drop1 = 80 (-20%); drop2 = 65 (round 64 to 2.5)
      expect(next[0].sets.map((s) => s.weight)).toEqual([50, 100, 80, 65]);
      expect(weightUpdates).toEqual([
        { id: 'w-1', weight: 50 },
        { id: 'work-1', weight: 100 },
        { id: 'drop-1', weight: 80 },
        { id: 'drop-2', weight: 65 },
      ]);

      // Imutabilidade preservada
      expect(initial[0].sets.map((s) => s.weight)).toEqual([40, 80, 65, 52.5]);
    });

    it('interrompe cascata quando drop possui manual_weight = true e libera ao limpar carga', () => {
      const initial = [
        makeExercise({
          id: 'se-1',
          defaultIncrement: 2.5,
          sets: [
            makeSet({ id: 'work-1', index: 1, type: 'normal', weight: 100 }),
            makeSet({
              id: 'drop-1',
              index: 2,
              type: 'drop',
              drop_percent: 20,
              weight: 70,
              manual_weight: true,
            }),
            makeSet({
              id: 'drop-2',
              index: 3,
              type: 'drop',
              drop_percent: 20,
              weight: 55,
              manual_weight: false,
            }),
          ],
        }),
      ];

      // Alterar work-1 não deve sobrescrever drop-1 manual nem drop-2 depois dele
      const blocked = updateSetWeightWithCascade(initial, 'se-1', 'work-1', 120, false, 2.5);
      expect(blocked.exercises[0].sets.map((s) => s.weight)).toEqual([120, 70, 55]);

      // Limpar drop-1 destrava manual_weight e recalcula drop-1 e drop-2 a partir de 120
      const cleared = updateSetWeightWithCascade(blocked.exercises, 'se-1', 'drop-1', null, true, 2.5);
      expect(cleared.exercises[0].sets[1].manual_weight).toBe(false);
      // 120 * 0.8 = 96 -> 95 (múltiplo 2.5); 95 * 0.8 = 76 -> 75
      expect(cleared.exercises[0].sets[1].weight).toBe(95);
      expect(cleared.exercises[0].sets[2].weight).toBe(75);
      expect(cleared.weightUpdates).toEqual([
        { id: 'drop-1', weight: 95 },
        { id: 'drop-2', weight: 75 },
      ]);
    });

    it('ao limpar aquecimento manual, destrava manual_weight e recalcula pela série de trabalho', () => {
      const initial = [
        makeExercise({
          id: 'se-1',
          defaultIncrement: 2.5,
          sets: [
            makeSet({
              id: 'w-1',
              index: 1,
              type: 'warmup',
              isWarmup: true,
              effortMode: 'percent_1rm',
              effortValue: 50,
              weight: 30,
              manual_weight: true,
            }),
            makeSet({ id: 'work-1', index: 2, type: 'normal', weight: 100 }),
          ],
        }),
      ];

      const result = updateSetWeightWithCascade(initial, 'se-1', 'w-1', null, true, 2.5);
      expect(result.exercises[0].sets[0].manual_weight).toBe(false);
      expect(result.exercises[0].sets[0].weight).toBe(50);
      expect(result.weightUpdates).toEqual([{ id: 'w-1', weight: 50 }]);
    });

    it('ao limpar série normal, define peso como 0 sem mutar array original', () => {
      const initial = [
        makeExercise({
          id: 'se-1',
          sets: [makeSet({ id: 's-1', weight: 80 })],
        }),
      ];

      const result = updateSetWeightWithCascade(initial, 'se-1', 's-1', null, true, 2.5);
      expect(result.exercises[0].sets[0].weight).toBe(0);
      expect(result.weightUpdates).toEqual([{ id: 's-1', weight: 0 }]);
      expect(initial[0].sets[0].weight).toBe(80);
    });

    it('applyQuickConfirmSet aplica peso com cascata, reps e campos de conclusão de forma imutável', () => {
      const initial = [
        makeExercise({
          id: 'se-1',
          defaultIncrement: 2.5,
          sets: [
            makeSet({ id: 'work-1', index: 1, type: 'normal', weight: 80, reps: 8 }),
            makeSet({ id: 'drop-1', index: 2, type: 'drop', drop_percent: 20, weight: 65, reps: 10 }),
          ],
        }),
      ];

      const completedAt = 1_700_000_050_000;
      const next = applyQuickConfirmSet(initial, 'se-1', 'work-1', {
        shouldUpdateWeight: true,
        weightKg: 100,
        reps: 10,
        fallbackIncrement: 2.5,
        extraFields: {
          completedAt,
          isPrWeight: false,
          isPrVolume: false,
        },
      });

      expect(next[0].sets[0].weight).toBe(100);
      expect(next[0].sets[0].reps).toBe(10);
      expect(next[0].sets[0].completedAt).toBe(completedAt);
      expect(next[0].sets[1].weight).toBe(80);
      expect(initial[0].sets[0].weight).toBe(80);
      expect(initial[0].sets[0].completedAt).toBeNull();
    });
  });

  describe('toggleAllComplete', () => {
    it('desmarca todas as séries de um exercício em lote mantendo outros exercícios intactos', () => {
      const otherExercise = makeExercise({
        id: 'se-2',
        sets: [makeSet({ id: 'other-1', completedAt: 1000, isPrWeight: true })],
      });
      const initial = [
        makeExercise({
          id: 'se-1',
          sets: [
            makeSet({ id: 's-1', completedAt: 1000, isPrWeight: true }),
            makeSet({ id: 's-2', index: 2, completedAt: 2000, isPrVolume: true }),
          ],
        }),
        otherExercise,
      ];

      const next = toggleAllComplete(initial, 'se-1', { mode: 'uncomplete' });

      expect(next[0].sets[0].completedAt).toBeNull();
      expect(next[0].sets[0].isPrWeight).toBe(false);
      expect(next[0].sets[1].completedAt).toBeNull();
      expect(next[0].sets[1].isPrVolume).toBe(false);
      expect(next[1]).toBe(otherExercise);
      expect(initial[0].sets[0].completedAt).toBe(1000);
    });

    it('marca apenas séries pendentes em lote preservando séries já concluídas e invariante de micro-pausa', () => {
      const alreadyDone = makeSet({
        id: 's-done',
        index: 1,
        completedAt: 1_000,
        isPrWeight: true,
      });
      const pendingNormal = makeSet({
        id: 's-normal',
        index: 2,
        type: 'normal',
        weight: 100,
        reps: 10,
      });
      const pendingMyo = makeSet({
        id: 's-myo',
        index: 3,
        type: 'myo_reps',
        weight: 60,
        reps: 0,
      });

      const initial = [
        makeExercise({
          id: 'se-1',
          sets: [alreadyDone, pendingNormal, pendingMyo],
        }),
      ];

      const completedAt = 2_000;
      const updatesBySetId = new Map([
        [
          's-normal',
          {
            completedAt,
            isPrWeight: true,
            isPrVolume: false,
            reps: 10,
            sub_reps: null,
          },
        ],
        [
          's-myo',
          {
            completedAt,
            // Micro-pausa nunca gera PR (invariante canônica de src/domain/pr.ts)
            isPrWeight: canGeneratePR(pendingMyo),
            isPrVolume: canGeneratePR(pendingMyo),
            reps: 21,
            sub_reps: '[12,3,3,3]',
          },
        ],
      ]);

      const next = toggleAllComplete(initial, 'se-1', {
        mode: 'complete',
        updatesBySetId,
      });

      // Série já concluída permanece igual
      expect(next[0].sets[0]).toBe(alreadyDone);
      // Série normal marcada com PR
      expect(next[0].sets[1].completedAt).toBe(completedAt);
      expect(next[0].sets[1].isPrWeight).toBe(true);
      expect(next[0].sets[1].reps).toBe(10);
      // Série de micro-pausa concluída com sub_reps e SEM PR
      expect(next[0].sets[2].completedAt).toBe(completedAt);
      expect(next[0].sets[2].isPrWeight).toBe(false);
      expect(next[0].sets[2].isPrVolume).toBe(false);
      expect(next[0].sets[2].reps).toBe(21);
      expect(next[0].sets[2].sub_reps).toBe('[12,3,3,3]');
      expect(next[0].sets[2].subReps).toBe('[12,3,3,3]');

      // Imutabilidade preservada
      expect(initial[0].sets[1].completedAt).toBeNull();
      expect(initial[0].sets[2].reps).toBe(0);
    });
  });
});
