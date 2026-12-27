import { describe, expect, it } from 'vitest';
import { buildAiWorkoutPrompt } from '../transfer/aiPromptTemplate';
import {
  VALID_SET_TYPES,
  WORKOUT_TRANSFER_APP_ID,
  WORKOUT_TRANSFER_SCHEMA_VERSION,
  parseWorkoutTransferJson,
} from '../transfer/workoutTransferSchema';

describe('buildAiWorkoutPrompt', () => {
  it('inclui regras de schemaVersion, app e todos os tipos de série aceitos', () => {
    const prompt = buildAiWorkoutPrompt();

    expect(prompt).toContain(`"schemaVersion": ${WORKOUT_TRANSFER_SCHEMA_VERSION}`);
    expect(prompt).toContain(`"app": "${WORKOUT_TRANSFER_APP_ID}"`);
    for (const setType of VALID_SET_TYPES) {
      expect(prompt).toContain(`"${setType}"`);
    }
  });

  it('contém um exemplo JSON que é aceito pelo parseWorkoutTransferJson', () => {
    const prompt = buildAiWorkoutPrompt();
    const exampleMarker = 'EXEMPLO VÁLIDO:';
    const markerIndex = prompt.indexOf(exampleMarker);

    expect(markerIndex).toBeGreaterThan(-1);
    const jsonSection = prompt.slice(markerIndex + exampleMarker.length);
    const parsed = parseWorkoutTransferJson(jsonSection);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.schemaVersion).toBe(1);
    expect(parsed.data.app).toBe('volt_precision');
    expect(parsed.data.workouts.length).toBeGreaterThan(0);
  });
});
