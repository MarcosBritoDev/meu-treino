import { normalizeMuscleName, parseSecondaryMuscles, sanitizeSecondaryMuscles } from './exerciseCatalog';
import { isMicroPauseTechnique } from './techniqueMath';
import { toLocalDateKey } from './consistency';

/**
 * Interface de entrada para apuração de séries por grupo muscular.
 * Suporta tanto as propriedades em camelCase quanto snake_case do SQLite.
 */
export interface MuscleDistributionInputSet {
  completedAt?: number | null | boolean;
  completed_at?: number | null;
  type?: string | null;
  isWarmup?: boolean | null;
  is_warmup?: boolean | number | null;
  muscleGroup?: string | null;
  muscle_group?: string | null;
  secondaryMuscles?: string[] | string | null;
  secondary_muscles?: string[] | string | null;
}

/**
 * Item resultante da distribuição de séries por músculo.
 */
export interface MuscleDistributionItem {
  muscle: string;
  sets: number;
  primarySets: number;
  secondarySets: number;
}

export type OneRMFormula = 'epley' | 'brzycki';

export const DEFAULT_MAX_1RM_REPS = 12;
export const MIN_ALLOWED_MAX_REPS = 8;
export const MAX_ALLOWED_MAX_REPS = 30; // Brzycki quebra em 37 reps

/**
 * Limita o teto de repetições configurado para estimativa de 1RM entre
 * `MIN_ALLOWED_MAX_REPS` (8) e `MAX_ALLOWED_MAX_REPS` (30).
 * Valores nulos/NaN retornam `DEFAULT_MAX_1RM_REPS` (12).
 */
export function clampMaxReps(value: number | null | undefined): number {
  if (value == null) return DEFAULT_MAX_1RM_REPS;
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return DEFAULT_MAX_1RM_REPS;
  return Math.min(MAX_ALLOWED_MAX_REPS, Math.max(MIN_ALLOWED_MAX_REPS, n));
}

/**
 * Retorna `true` se o tipo de série deve ser excluído da estimativa de 1RM
 * (`warmup`, `drop` e técnicas de micro-pausa como `cluster`, `rest_pause`, etc.).
 */
export function isExcludedFrom1RM(type: string | null | undefined): boolean {
  const normalizedType = type ? type.trim().toLowerCase() : '';
  if (!normalizedType) return false;
  return (
    normalizedType === 'warmup' ||
    normalizedType === 'drop' ||
    isMicroPauseTechnique(normalizedType)
  );
}

/**
 * Valida e normaliza entradas para cálculo de 1RM estimado.
 *
 * Regras:
 * - `weightKg` deve estar sempre em quilogramas (unidade canônica do banco); a conversão
 *   para `lb` ocorre apenas na camada de exibição.
 * - Exclui séries `warmup`, `drop` e técnicas de micro-pausa via `isExcludedFrom1RM`.
 * - Aceita séries `normal` e `failure`, desde que `1 <= reps <= clampMaxReps(maxReps)`.
 */
function parseValid1RMInput(
  weightKg: number | null | undefined,
  reps: number | null | undefined,
  type?: string | null,
  maxReps: number = DEFAULT_MAX_1RM_REPS
): { weightKg: number; reps: number } | null {
  if (isExcludedFrom1RM(type)) {
    return null;
  }
  if (weightKg == null || reps == null) return null;
  const w = Number(weightKg);
  const r = Number(reps);
  if (!Number.isFinite(w) || !Number.isFinite(r) || w <= 0 || r <= 0) {
    return null;
  }
  const limit = clampMaxReps(maxReps);
  if (r > limit) {
    return null;
  }
  return { weightKg: w, reps: r };
}

/**
 * Calcula o 1RM estimado pela fórmula clássica de Epley:
 * 1RM = Carga × (1 + Reps / 30)
 *
 * Regras:
 * - `weightKg` deve ser passado em kg (canônico).
 * - Se inválido, tipo excluído ou `reps > clampMaxReps(maxReps)` (padrão 12), retorna 0.
 * - Se `reps === 1`, retorna `weightKg` arredondado a 1 casa decimal.
 */
export function calcEpley1RM(
  weightKg: number | null | undefined,
  reps: number | null | undefined,
  type?: string | null,
  maxReps: number = DEFAULT_MAX_1RM_REPS
): number {
  const parsed = parseValid1RMInput(weightKg, reps, type, maxReps);
  if (!parsed) return 0;

  if (parsed.reps === 1) {
    return Math.round(parsed.weightKg * 10) / 10;
  }

  const raw1RM = parsed.weightKg * (1 + parsed.reps / 30);
  return Math.round(raw1RM * 10) / 10;
}

/**
 * Calcula o 1RM estimado pela fórmula de Brzycki:
 * 1RM = Carga × (36 / (37 - Reps))
 *
 * Regras:
 * - `weightKg` deve ser passado em kg (canônico).
 * - Se inválido, tipo excluído ou `reps > clampMaxReps(maxReps)` (padrão 12), retorna 0.
 * - Se `reps === 1`, retorna `weightKg` arredondado a 1 casa decimal (consistente com Epley).
 */
export function calcBrzycki1RM(
  weightKg: number | null | undefined,
  reps: number | null | undefined,
  type?: string | null,
  maxReps: number = DEFAULT_MAX_1RM_REPS
): number {
  const parsed = parseValid1RMInput(weightKg, reps, type, maxReps);
  if (!parsed) return 0;

  if (parsed.reps === 1) {
    return Math.round(parsed.weightKg * 10) / 10;
  }

  const raw1RM = parsed.weightKg * (36 / (37 - parsed.reps));
  return Math.round(raw1RM * 10) / 10;
}

/**
 * Calcula o 1RM estimado usando a fórmula escolhida ('epley' ou 'brzycki').
 */
export function calcEstimated1RM(
  weightKg: number | null | undefined,
  reps: number | null | undefined,
  formula: OneRMFormula = 'epley',
  type?: string | null,
  maxReps: number = DEFAULT_MAX_1RM_REPS
): number {
  return formula === 'brzycki'
    ? calcBrzycki1RM(weightKg, reps, type, maxReps)
    : calcEpley1RM(weightKg, reps, type, maxReps);
}

/**
 * Retorna `true` se a série possui marcação de conclusão (`completedAt` ou `completed_at`).
 */
export function isSetCompleted(set: {
  completedAt?: number | null | boolean;
  completed_at?: number | null;
}): boolean {
  if (!set) return false;
  return (
    (set.completedAt !== null &&
      set.completedAt !== undefined &&
      set.completedAt !== false) ||
    (set.completed_at !== null && set.completed_at !== undefined)
  );
}

/**
 * Verifica se uma série é elegível para cálculo de 1RM estimado.
 * Regra: ignora séries 'warmup', 'drop' e micro-pausas (aceita apenas 'normal' e 'failure' concluídas
 * com `1 <= reps <= clampMaxReps(maxReps)`).
 */
export function isSetEligibleForE1RM(
  set: {
    completedAt?: number | null | boolean;
    completed_at?: number | null;
    type?: string | null;
    isWarmup?: boolean | null;
    is_warmup?: boolean | number | null;
    weight?: number | null;
    reps?: number | null;
  },
  maxReps: number = DEFAULT_MAX_1RM_REPS
): boolean {
  if (!set) return false;

  // Série deve estar concluída
  if (!isSetCompleted(set)) return false;

  // Ignora aquecimento
  if (set.isWarmup || set.is_warmup === 1 || set.is_warmup === true) {
    return false;
  }

  if (isExcludedFrom1RM(set.type)) {
    return false;
  }

  const w = Number(set.weight) || 0;
  const r = Number(set.reps) || 0;
  const limit = clampMaxReps(maxReps);
  return w > 0 && r >= 1 && r <= limit;
}

export const MIN_PREVIOUS_SESSIONS_FOR_DELTA = 2;

/**
 * Determina se o chip de variação do volume deve ser exibido.
 * Só exibe quando há variação numérica válida e o período anterior possui
 * pelo menos `MIN_PREVIOUS_SESSIONS_FOR_DELTA` sessões.
 */
export function shouldShowVolumeDelta(
  deltaPercent: number | null | undefined,
  previousCount: number | null | undefined
): boolean {
  if (deltaPercent === null || deltaPercent === undefined || !Number.isFinite(deltaPercent)) {
    return false;
  }
  if (previousCount === null || previousCount === undefined || !Number.isFinite(previousCount)) {
    return false;
  }
  return previousCount >= MIN_PREVIOUS_SESSIONS_FOR_DELTA;
}

/**
 * Calcula a variação percentual entre dois volumes:
 * Δ% = Math.round(((currentVol - previousVol) / previousVol) * 100)
 *
 * Regras:
 * - Se previousVol <= 0 (ou nulo/NaN), retorna null (nunca Infinity ou NaN).
 * - Caso contrário, retorna a porcentagem arredondada para número inteiro.
 */
export function calcVolumeDeltaPercent(
  currentVol: number | null | undefined,
  previousVol: number | null | undefined
): number | null {
  if (previousVol == null) return null;
  const prev = Number(previousVol);
  if (isNaN(prev) || prev <= 0) return null;

  const cur = currentVol == null ? 0 : Number(currentVol);
  if (isNaN(cur)) return null;

  const delta = ((cur - prev) / prev) * 100;
  return Math.round(delta);
}

/**
 * Calcula a distribuição de séries por músculo.
 *
 * Regras:
 * - Considera apenas séries concluídas (completed_at != null).
 * - Ignora aquecimento (type !== 'warmup' e !isWarmup). Séries 'normal', 'failure' e 'drop' entram.
 * - Soma +1.0 série para o músculo principal (muscle_group).
 * - Soma +0.5 série para cada músculo secundário seguro (secondary_muscles).
 * - Retorna array ordenado do maior para o menor número de séries.
 */
export function calcMuscleSetsDistribution(
  setsWithExercise: MuscleDistributionInputSet[]
): MuscleDistributionItem[] {
  if (!setsWithExercise || !Array.isArray(setsWithExercise)) {
    return [];
  }

  // Mapa de agrupamento: muscle -> { sets, primarySets, secondarySets }
  const muscleMap = new Map<
    string,
    { sets: number; primarySets: number; secondarySets: number }
  >();

  for (const set of setsWithExercise) {
    // 1. Checa se está concluída
    const isCompleted =
      (set.completedAt !== null && set.completedAt !== undefined && set.completedAt !== false) ||
      (set.completed_at !== null && set.completed_at !== undefined);
    if (!isCompleted) continue;

    // 2. Checa se é aquecimento
    const isWarmup =
      set.isWarmup === true ||
      set.is_warmup === 1 ||
      set.is_warmup === true ||
      (set.type && set.type.trim().toLowerCase() === 'warmup');
    if (isWarmup) continue;

    // 3. Músculo principal (+1.0 série)
    const rawPrimary = set.muscleGroup || set.muscle_group;
    if (!rawPrimary || typeof rawPrimary !== 'string' || !rawPrimary.trim()) {
      continue;
    }
    const primaryNorm = normalizeMuscleName(rawPrimary);

    const primaryEntry = muscleMap.get(primaryNorm) || {
      sets: 0,
      primarySets: 0,
      secondarySets: 0,
    };
    primaryEntry.sets += 1.0;
    primaryEntry.primarySets += 1.0;
    muscleMap.set(primaryNorm, primaryEntry);

    // 4. Músculos secundários (+0.5 série cada)
    const rawSecondary = set.secondaryMuscles ?? set.secondary_muscles;
    const rawParsed = parseSecondaryMuscles(rawSecondary);
    const sanitizedSecs = sanitizeSecondaryMuscles(primaryNorm, rawParsed);

    for (const sec of sanitizedSecs) {
      const secNorm = normalizeMuscleName(sec);
      // Garante que não é o mesmo que o principal
      if (secNorm === primaryNorm) continue;

      const secEntry = muscleMap.get(secNorm) || {
        sets: 0,
        primarySets: 0,
        secondarySets: 0,
      };
      secEntry.sets += 0.5;
      secEntry.secondarySets += 0.5;
      muscleMap.set(secNorm, secEntry);
    }
  }

  // Converter para array e ordenar do maior para o menor total de séries
  const result: MuscleDistributionItem[] = Array.from(muscleMap.entries()).map(
    ([muscle, data]) => ({
      muscle,
      sets: Math.round(data.sets * 10) / 10,
      primarySets: Math.round(data.primarySets * 10) / 10,
      secondarySets: Math.round(data.secondarySets * 10) / 10,
    })
  );

  result.sort((a, b) => {
    if (b.sets !== a.sets) {
      return b.sets - a.sets;
    }
    if (b.primarySets !== a.primarySets) {
      return b.primarySets - a.primarySets;
    }
    return a.muscle.localeCompare(b.muscle, 'pt-BR');
  });

  return result;
}

/**
 * Retorna os limites timestamp [start, end] de uma semana (Segunda a Domingo)
 * com deslocamento de semanas em relação a uma data base.
 * weekOffset = 0: semana atual
 * weekOffset = -1: semana anterior
 */
function getWeekRange(
  referenceDate: Date,
  weekOffset: number = 0
): { start: number; end: number } {
  const current = new Date(referenceDate);
  const currentDayOfWeek = current.getDay(); // 0 = Dom, 1 = Seg, ..., 6 = Sab
  // Segunda-feira é o dia 1. Se Domingo (0), distância é -6.
  const distanceToMonday = currentDayOfWeek === 0 ? -6 : 1 - currentDayOfWeek;

  const monday = new Date(
    current.getFullYear(),
    current.getMonth(),
    current.getDate() + distanceToMonday + weekOffset * 7,
    0,
    0,
    0,
    0
  );
  const sunday = new Date(
    monday.getFullYear(),
    monday.getMonth(),
    monday.getDate() + 6,
    23,
    59,
    59,
    999
  );

  return { start: monday.getTime(), end: sunday.getTime() };
}

/**
 * Calcula quantas semanas consecutivas (Segunda a Domingo) o usuário atingiu
 * pelo menos targetDaysPerWeek treinos concluídos.
 *
 * Regras:
 * - Se targetDaysPerWeek <= 0 ou nulo, adota padrão 3.
 * - Semana atual em andamento:
 *   - Se a semana atual ainda NÃO bateu a meta, NÃO zera o streak prematuramente.
 *     Conta a sequência a partir da última semana fechada (semana -1).
 *   - Se a semana atual JÁ bateu a meta, inclui a semana atual na contagem.
 * - Conta consecutivamente semanas anteriores até encontrar uma semana abaixo da meta.
 *
 * @param completedSessionDates Lista de timestamps ou objetos Date de sessões concluídas
 * @param targetDaysPerWeek Meta de treinos por semana (padrão frequency_days ou 3)
 * @param now Data de referência (padrão new Date())
 * @returns Número de semanas consecutivas na meta
 */
export function calcWeeklyStreak(
  completedSessionDates: (number | Date | string | null | undefined)[],
  targetDaysPerWeek: number = 3,
  now: Date = new Date()
): number {
  const target =
    typeof targetDaysPerWeek === 'number' && targetDaysPerWeek > 0
      ? Math.floor(targetDaysPerWeek)
      : 3;

  if (!completedSessionDates || completedSessionDates.length === 0) {
    return 0;
  }

  // Normaliza timestamps válidos
  const timestamps: number[] = [];
  for (const item of completedSessionDates) {
    if (item == null) continue;
    let t: number;
    if (item instanceof Date) {
      t = item.getTime();
    } else if (typeof item === 'number') {
      t = item;
    } else {
      t = new Date(item).getTime();
    }
    if (!isNaN(t) && t > 0) {
      timestamps.push(t);
    }
  }

  if (timestamps.length === 0) {
    return 0;
  }

  // Pré-agrupa dias locais distintos por chave de semana (timestamp da segunda-feira local às 00:00)
  const weekDaysMap = new Map<number, Set<string>>();
  for (const t of timestamps) {
    const mondayStart = getWeekRange(new Date(t), 0).start;
    let daySet = weekDaysMap.get(mondayStart);
    if (!daySet) {
      daySet = new Set<string>();
      weekDaysMap.set(mondayStart, daySet);
    }
    daySet.add(toLocalDateKey(t));
  }

  const countInWeek = (range: { start: number; end: number }) =>
    weekDaysMap.get(range.start)?.size ?? 0;

  // Semana 0 (atual)
  const currentWeekRange = getWeekRange(now, 0);
  const currentWeekCount = countInWeek(currentWeekRange);

  let streak = 0;
  let startOffset = -1;

  if (currentWeekCount >= target) {
    // Semana atual já bateu a meta: inclui na contagem
    streak = 1;
    startOffset = -1;
  } else {
    // Semana atual ainda não bateu a meta: avalia a partir da semana fechada anterior (-1)
    const prevWeekRange = getWeekRange(now, -1);
    const prevWeekCount = countInWeek(prevWeekRange);
    if (prevWeekCount < target) {
      return 0;
    }
    streak = 1;
    startOffset = -2;
  }

  // Avalia semanas anteriores consecutivas (até 520 semanas = ~10 anos)
  for (let offset = startOffset; offset >= -520; offset--) {
    const range = getWeekRange(now, offset);
    const count = countInWeek(range);
    if (count >= target) {
      streak++;
    } else {
      break;
    }
  }

  return streak;
}

const ptBrMuscleSeriesFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

function roundTo1Decimal(value: number): number {
  const safe = Number.isFinite(value) ? value : 0;
  const rounded = Math.round(safe * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Converte a distribuição total de séries por músculo em média semanal,
 * dividindo por `Math.max(1, periodDays / 7)` e arredondando para 1 casa decimal.
 */
export function calcWeeklyAverageSets(
  distribution: MuscleDistributionItem[],
  periodDays: number
): MuscleDistributionItem[] {
  if (!distribution || !Array.isArray(distribution) || distribution.length === 0) {
    return [];
  }

  const safePeriodDays = Number.isFinite(periodDays) && periodDays > 0 ? periodDays : 7;
  const weeks = Math.max(1, safePeriodDays / 7);

  const averaged: MuscleDistributionItem[] = distribution.map((item) => ({
    muscle: item.muscle,
    sets: roundTo1Decimal(item.sets / weeks),
    primarySets: roundTo1Decimal(item.primarySets / weeks),
    secondarySets: roundTo1Decimal(item.secondarySets / weeks),
  }));

  averaged.sort((a, b) => {
    if (b.sets !== a.sets) {
      return b.sets - a.sets;
    }
    if (b.primarySets !== a.primarySets) {
      return b.primarySets - a.primarySets;
    }
    return a.muscle.localeCompare(b.muscle, 'pt-BR');
  });

  return averaged;
}

/**
 * Formata quantidade de séries para exibição (ex.: "14 séries", "0,5 série", "1 série", "1,5 séries", "1.284,5 séries")
 * Quando `isWeeklyAverage` é true, acrescenta "/sem" (ex.: "9,5 séries/sem").
 */
export function formatMuscleSeriesCount(
  sets: number,
  isWeeklyAverage: boolean = false
): string {
  const suffix = isWeeklyAverage ? '/sem' : '';
  if (!Number.isFinite(sets) || sets <= 0) return `0 séries${suffix}`;
  const rounded = Math.round(sets * 10) / 10;
  if (rounded <= 0) return `0 séries${suffix}`;
  const numStr = ptBrMuscleSeriesFormatter.format(rounded);
  return `${numStr} ${rounded > 0 && rounded <= 1 ? 'série' : 'séries'}${suffix}`;
}
