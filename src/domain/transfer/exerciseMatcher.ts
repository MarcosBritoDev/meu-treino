export interface ImportedExerciseInput {
  name: string;
  muscleGroup?: string;
  equipment?: string;
}

export interface LibraryExerciseCandidate {
  id: string;
  name: string;
  muscleGroup?: string;
  equipment?: string;
}

export interface ExerciseMatchSuggestion {
  exerciseId: string;
  name: string;
  score: number;
  muscleGroup?: string;
  equipment?: string;
}

export type ExerciseMatchResult =
  | {
      importedName: string;
      normalizedName: string;
      status: 'matched';
      matchedExerciseId: string;
      matchedExerciseName: string;
    }
  | {
      importedName: string;
      normalizedName: string;
      status: 'unmatched';
      suggestions: ExerciseMatchSuggestion[];
    };

const STOP_WORDS = new Set([
  'de',
  'da',
  'do',
  'das',
  'dos',
  'com',
  'na',
  'no',
  'nas',
  'nos',
  'em',
  'e',
  'a',
  'o',
  'para',
  'por',
  'the',
  'with',
  'on',
  'in',
  'of',
  'and',
]);

/**
 * Normaliza o nome de um exercício para comparação:
 * lowercase, remoção de acentos via NFD, remoção de pontuação extra e espaços duplicados.
 */
export function normalizeExerciseName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(normalized: string): string[] {
  if (!normalized) return [];
  const rawTokens = normalized.split(' ').filter(Boolean);
  const meaningful = rawTokens.filter((token) => !STOP_WORDS.has(token));
  return meaningful.length > 0 ? meaningful : rawTokens;
}

function computeWordSimilarity(
  importedNorm: string,
  importedTokens: string[],
  candidateNorm: string,
  candidateTokens: string[]
): number {
  if (!importedNorm || !candidateNorm) return 0;
  if (importedNorm === candidateNorm) return 1;

  const importedSet = new Set(importedTokens);
  const candidateSet = new Set(candidateTokens);

  let exactMatches = 0;
  let partialMatches = 0;

  for (const token of importedSet) {
    if (candidateSet.has(token)) {
      exactMatches += 1;
      continue;
    }
    // Bônus parcial para radicais/prefixos em comum (ex.: "supino" vs "supin")
    if (token.length >= 4) {
      for (const candToken of candidateSet) {
        if (
          candToken.length >= 4 &&
          (candToken.startsWith(token) || token.startsWith(candToken))
        ) {
          partialMatches += 0.5;
          break;
        }
      }
    }
  }

  const totalUnique = new Set([...importedSet, ...candidateSet]).size;
  if (totalUnique === 0) return 0;

  let score = (exactMatches + partialMatches) / totalUnique;

  // Bônus leve quando uma string contém a outra por inteiro
  if (
    importedNorm.includes(candidateNorm) ||
    candidateNorm.includes(importedNorm)
  ) {
    score = Math.min(1, score + 0.15);
  }

  return Number(score.toFixed(4));
}

/**
 * Faz o matching de exercícios importados contra a biblioteca local.
 * - Match exato normalizado -> `status: 'matched'` com `matchedExerciseId`
 * - Sem match exato -> `status: 'unmatched'` com até 3 sugestões por similaridade de palavras.
 */
export function matchImportedExercises(
  importedExercises: readonly ImportedExerciseInput[],
  libraryExercises: readonly LibraryExerciseCandidate[]
): ExerciseMatchResult[] {
  const indexedLibrary = libraryExercises.map((exercise) => {
    const normalized = normalizeExerciseName(exercise.name);
    return {
      exercise,
      normalized,
      tokens: tokenize(normalized),
    };
  });

  const exactMap = new Map<string, LibraryExerciseCandidate>();
  for (const entry of indexedLibrary) {
    if (entry.normalized && !exactMap.has(entry.normalized)) {
      exactMap.set(entry.normalized, entry.exercise);
    }
  }

  return importedExercises.map((imported) => {
    const normalizedName = normalizeExerciseName(imported.name);
    const exactMatch = exactMap.get(normalizedName);

    if (exactMatch) {
      return {
        importedName: imported.name,
        normalizedName,
        status: 'matched',
        matchedExerciseId: exactMatch.id,
        matchedExerciseName: exactMatch.name,
      };
    }

    const importedTokens = tokenize(normalizedName);

    const suggestions: ExerciseMatchSuggestion[] = indexedLibrary
      .map((entry) => ({
        exerciseId: entry.exercise.id,
        name: entry.exercise.name,
        muscleGroup: entry.exercise.muscleGroup,
        equipment: entry.exercise.equipment,
        score: computeWordSimilarity(
          normalizedName,
          importedTokens,
          entry.normalized,
          entry.tokens
        ),
      }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
      .slice(0, 3);

    return {
      importedName: imported.name,
      normalizedName,
      status: 'unmatched',
      suggestions,
    };
  });
}
