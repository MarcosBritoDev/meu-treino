import { describe, expect, it } from 'vitest';
import {
  matchImportedExercises,
  normalizeExerciseName,
  type LibraryExerciseCandidate,
} from '../transfer/exerciseMatcher';

const LIBRARY: LibraryExerciseCandidate[] = [
  { id: 'ex-1', name: 'Supino reto com barra', muscleGroup: 'Peito', equipment: 'Barra' },
  { id: 'ex-2', name: 'Supino inclinado com halteres', muscleGroup: 'Peito', equipment: 'Halteres' },
  { id: 'ex-3', name: 'Elevação lateral com halteres', muscleGroup: 'Ombro lateral', equipment: 'Halteres' },
  { id: 'ex-4', name: 'Agachamento livre', muscleGroup: 'Quadríceps', equipment: 'Barra' },
  { id: 'ex-5', name: 'Remada curvada com barra', muscleGroup: 'Dorsais', equipment: 'Barra' },
];

describe('normalizeExerciseName', () => {
  it('remove acentos, pontuação e espaços duplicados em lowercase', () => {
    expect(normalizeExerciseName('  Elevação   Lateral — (Halteres)! ')).toBe(
      'elevacao lateral halteres'
    );
  });
});

describe('matchImportedExercises', () => {
  it('encontra match exato independente de maiúsculas, acentos e pontuação', () => {
    const results = matchImportedExercises(
      [
        { name: 'Supino reto com barra' },
        { name: 'ELEVAÇÃO LATERAL COM HALTERES!' },
        { name: '  agachamento   livre ' },
      ],
      LIBRARY
    );

    expect(results).toEqual([
      {
        importedName: 'Supino reto com barra',
        normalizedName: 'supino reto com barra',
        status: 'matched',
        matchedExerciseId: 'ex-1',
        matchedExerciseName: 'Supino reto com barra',
      },
      {
        importedName: 'ELEVAÇÃO LATERAL COM HALTERES!',
        normalizedName: 'elevacao lateral com halteres',
        status: 'matched',
        matchedExerciseId: 'ex-3',
        matchedExerciseName: 'Elevação lateral com halteres',
      },
      {
        importedName: '  agachamento   livre ',
        normalizedName: 'agachamento livre',
        status: 'matched',
        matchedExerciseId: 'ex-4',
        matchedExerciseName: 'Agachamento livre',
      },
    ]);
  });

  it('retorna unmatched com sugestões ordenadas quando não há match exato', () => {
    const [result] = matchImportedExercises(
      [{ name: 'Supino reto barra livre' }],
      LIBRARY
    );

    expect(result.status).toBe('unmatched');
    if (result.status !== 'unmatched') return;

    expect(result.suggestions.length).toBeGreaterThan(0);
    expect(result.suggestions.length).toBeLessThanOrEqual(3);
    expect(result.suggestions[0].exerciseId).toBe('ex-1');
    expect(result.suggestions[0].score).toBeGreaterThanOrEqual(
      result.suggestions[1]?.score ?? 0
    );
  });

  it('desempata sugestões de mesmo score em ordem alfabética', () => {
    const [result] = matchImportedExercises(
      [{ name: 'Supino reto halteres' }],
      LIBRARY
    );

    expect(result.status).toBe('unmatched');
    if (result.status !== 'unmatched') return;

    expect(result.suggestions[0].score).toBe(result.suggestions[1].score);
    expect(result.suggestions.map((s) => s.exerciseId).slice(0, 2)).toEqual([
      'ex-2',
      'ex-1',
    ]);
  });

  it('retorna suggestions vazio quando nenhum token coincide', () => {
    const [result] = matchImportedExercises(
      [{ name: 'XYZQ Movimento Inexistente' }],
      LIBRARY
    );

    expect(result).toEqual({
      importedName: 'XYZQ Movimento Inexistente',
      normalizedName: 'xyzq movimento inexistente',
      status: 'unmatched',
      suggestions: [],
    });
  });
});
