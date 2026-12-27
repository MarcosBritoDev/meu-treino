import { describe, expect, it } from 'vitest';
import {
  WORKOUT_TRANSFER_APP_ID,
  WORKOUT_TRANSFER_SCHEMA_VERSION,
  parseWorkoutTransferJson,
} from '../transfer/workoutTransferSchema';

function makeValidWorkoutPayload(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: WORKOUT_TRANSFER_SCHEMA_VERSION,
    app: WORKOUT_TRANSFER_APP_ID,
    type: 'workout',
    workouts: [
      {
        name: 'Treino A — Empurrar',
        exercises: [
          {
            name: 'Supino reto com barra',
            muscleGroup: 'Peito',
            equipment: 'Barra',
            kind: 'composto',
            restS: 120,
            sets: [
              {
                type: 'warmup',
                targetReps: { mode: 'reps', min: 12, max: 12 },
              },
              {
                type: 'normal',
                targetReps: { mode: 'reps_range', min: 6, max: 8 },
                effortMode: 'rir',
                effortValue: 2,
              },
            ],
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe('parseWorkoutTransferJson', () => {
  it('valida payload de treino único válido', () => {
    const raw = JSON.stringify(makeValidWorkoutPayload());
    const result = parseWorkoutTransferJson(raw);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.schemaVersion).toBe(1);
    expect(result.data.app).toBe('volt_precision');
    expect(result.data.type).toBe('workout');
    expect(result.data.workouts).toHaveLength(1);
    expect(result.data.workouts[0].name).toBe('Treino A — Empurrar');
    expect(result.data.workouts[0].exercises[0].sets).toEqual([
      {
        type: 'warmup',
        targetReps: { mode: 'reps', min: 12, max: 12 },
      },
      {
        type: 'normal',
        targetReps: { mode: 'reps_range', min: 6, max: 8 },
        effortMode: 'rir',
        effortValue: 2,
      },
    ]);
  });

  it('valida payload de programa válido com programName', () => {
    const raw = JSON.stringify(
      makeValidWorkoutPayload({
        type: 'program',
        programName: 'PPL Hipertrofia',
      })
    );
    const result = parseWorkoutTransferJson(raw);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.type).toBe('program');
    expect(result.data.programName).toBe('PPL Hipertrofia');
  });

  it('extrai JSON dentro de bloco markdown e texto extra', () => {
    const json = JSON.stringify(makeValidWorkoutPayload(), null, 2);
    const raw = `Segue o seu treino:\n\`\`\`json\n${json}\n\`\`\`\nBons treinos!`;
    const result = parseWorkoutTransferJson(raw);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.workouts[0].name).toBe('Treino A — Empurrar');
  });

  it('normaliza aliases de set type, targetReps e esforço', () => {
    const raw = JSON.stringify({
      schema_version: 1,
      app: 'volt_precision',
      type: 'workout',
      workouts: [
        {
          name: 'Treino Alias',
          exercises: [
            {
              name: 'Elevação lateral',
              sets: [
                { type: 'warm-up', targetReps: 15 },
                { type: 'drop-set', targetReps: '10-12', rpe: 9, drop_percent: 25 },
                { type: 'working', targetReps: 'AMRAP', rir: 0 },
              ],
            },
          ],
        },
      ],
    });

    const result = parseWorkoutTransferJson(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const sets = result.data.workouts[0].exercises[0].sets;
    expect(sets[0]).toEqual({
      type: 'warmup',
      targetReps: { mode: 'reps', min: 15, max: 15 },
    });
    expect(sets[1]).toEqual({
      type: 'drop',
      targetReps: { mode: 'reps_range', min: 10, max: 12 },
      effortMode: 'rpe',
      effortValue: 9,
      technique: { dropPercent: 25 },
    });
    expect(sets[2]).toEqual({
      type: 'normal',
      targetReps: { mode: 'amrap', min: null, max: null },
      effortMode: 'rir',
      effortValue: 0,
    });
  });

  it('rejeita texto vazio, sem objeto JSON ou com sintaxe inválida', () => {
    expect(parseWorkoutTransferJson('   ').ok).toBe(false);
    expect(parseWorkoutTransferJson('apenas texto sem chaves').ok).toBe(false);
    expect(parseWorkoutTransferJson('{ invalido: }').ok).toBe(false);
  });

  it('rejeita versão de schema incompatível e app incorreto', () => {
    const raw = JSON.stringify(
      makeValidWorkoutPayload({
        schemaVersion: 2,
        app: 'other_app',
      })
    );
    const result = parseWorkoutTransferJson(raw);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((e) => e.includes('schemaVersion'))).toBe(true);
    expect(result.errors.some((e) => e.includes('app'))).toBe(true);
  });

  it('exige programName quando type for program', () => {
    const raw = JSON.stringify(
      makeValidWorkoutPayload({
        type: 'program',
      })
    );
    const result = parseWorkoutTransferJson(raw);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((e) => e.includes('programName'))).toBe(true);
  });

  it('rejeita campos obrigatórios ausentes em treino, exercício e série', () => {
    const raw = JSON.stringify({
      schemaVersion: 1,
      app: 'volt_precision',
      type: 'workout',
      workouts: [
        {
          name: '',
          exercises: [
            {
              name: 'Supino',
              sets: [{ type: 'normal', targetReps: { mode: 'reps', min: 10, max: 10 } }],
            },
          ],
        },
        {
          name: 'Treino B',
          exercises: [
            {
              name: 'Supino',
              sets: [],
            },
          ],
        },
      ],
    });
    const result = parseWorkoutTransferJson(raw);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((e) => e.includes('name'))).toBe(true);
    expect(result.errors.some((e) => e.includes('sets'))).toBe(true);
  });

  it('rejeita tipos e faixas inválidas em séries e técnicas', () => {
    const raw = JSON.stringify({
      schemaVersion: 1,
      app: 'volt_precision',
      type: 'workout',
      workouts: [
        {
          name: 'Treino Inválido',
          exercises: [
            {
              name: 'Agachamento',
              sets: [
                {
                  type: 'normal',
                  targetReps: { mode: 'reps_range', min: 12, max: 6 },
                },
                {
                  type: 'normal',
                  targetReps: { mode: 'reps', min: 8, max: 8 },
                  effortMode: 'rpe',
                  effortValue: 11,
                },
                {
                  type: 'drop',
                  targetReps: { mode: 'reps', min: 10, max: 10 },
                  technique: { dropPercent: 100 },
                },
              ],
            },
          ],
        },
      ],
    });

    const result = parseWorkoutTransferJson(raw);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.length).toBeGreaterThanOrEqual(3);
  });
});
