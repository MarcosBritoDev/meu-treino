import type {
  EffortMode,
  ExerciseKind,
  MuscleGroup,
  RepsMode,
  SetType,
  SupersetType,
} from '../types';
import {
  TECHNIQUE_PRESETS,
  type ClusterConfig,
  type MuscleRoundConfig,
  type MyoRepsConfig,
  type RestPauseConfig,
} from '../techniqueMath';
import type { Equipment } from '../exerciseCatalog';

export const WORKOUT_TRANSFER_SCHEMA_VERSION = 1 as const;
export const WORKOUT_TRANSFER_APP_ID = 'volt_precision' as const;

export const VALID_SET_TYPES: readonly SetType[] = [
  'warmup',
  'normal',
  'failure',
  'drop',
  'cluster',
  'muscle_round',
  'myo_reps',
  'rest_pause',
] as const;

export const VALID_REPS_MODES: readonly RepsMode[] = [
  'reps',
  'reps_range',
  'reps_max',
  'amrap',
  'time',
  'time_range',
] as const;

export const VALID_EFFORT_MODES: readonly EffortMode[] = [
  'none',
  'rpe',
  'rpe_range',
  'rir',
  'percent_1rm',
  'percent_1rm_exercise',
  'last_week_plus',
  'last_session_plus',
] as const;

export interface TransferDropTechnique {
  dropPercent: number;
}

export type TransferTechnique =
  | TransferDropTechnique
  | ClusterConfig
  | MuscleRoundConfig
  | MyoRepsConfig
  | RestPauseConfig;

export interface TransferTargetReps {
  mode: RepsMode;
  min?: number | null;
  max?: number | null;
}

export interface TransferSet {
  type: SetType;
  targetReps: TransferTargetReps;
  effortMode?: EffortMode;
  effortValue?: number | null;
  effortValueMax?: number | null;
  restS?: number | null;
  technique?: TransferTechnique | null;
}

export interface TransferExercise {
  name: string;
  muscleGroup?: MuscleGroup | string;
  equipment?: Equipment | string;
  kind?: ExerciseKind;
  restS?: number | null;
  note?: string | null;
  supersetId?: string | null;
  supersetType?: SupersetType | null;
  sets: TransferSet[];
}

export interface TransferWorkout {
  name: string;
  exercises: TransferExercise[];
}

export type TransferPayloadType = 'workout' | 'program';

export interface WorkoutTransferPayload {
  schemaVersion: 1;
  app: 'volt_precision';
  type: TransferPayloadType;
  programName?: string;
  workouts: TransferWorkout[];
}

export type ParseWorkoutTransferResult =
  | { ok: true; data: WorkoutTransferPayload }
  | { ok: false; errors: string[] };

const SET_TYPE_ALIASES: Record<string, SetType> = {
  warmup: 'warmup',
  warm_up: 'warmup',
  'warm-up': 'warmup',
  aquecimento: 'warmup',
  normal: 'normal',
  normal_set: 'normal',
  working: 'normal',
  work: 'normal',
  regular: 'normal',
  standard: 'normal',
  failure: 'failure',
  failure_set: 'failure',
  to_failure: 'failure',
  falha: 'failure',
  drop: 'drop',
  drop_set: 'drop',
  dropset: 'drop',
  'drop-set': 'drop',
  cluster: 'cluster',
  cluster_set: 'cluster',
  clusterset: 'cluster',
  'cluster-set': 'cluster',
  muscle_round: 'muscle_round',
  muscle_rounds: 'muscle_round',
  muscleround: 'muscle_round',
  'muscle-round': 'muscle_round',
  myo_reps: 'myo_reps',
  myoreps: 'myo_reps',
  'myo-reps': 'myo_reps',
  myo: 'myo_reps',
  rest_pause: 'rest_pause',
  restpause: 'rest_pause',
  'rest-pause': 'rest_pause',
};

const REPS_MODE_ALIASES: Record<string, RepsMode> = {
  reps: 'reps',
  fixed: 'reps',
  exact: 'reps',
  reps_range: 'reps_range',
  range: 'reps_range',
  rep_range: 'reps_range',
  reps_max: 'reps_max',
  max: 'reps_max',
  max_reps: 'reps_max',
  amrap: 'amrap',
  time: 'time',
  seconds: 'time',
  timed: 'time',
  duration: 'time',
  time_range: 'time_range',
  duration_range: 'time_range',
};

const EFFORT_MODE_ALIASES: Record<string, EffortMode> = {
  none: 'none',
  rpe: 'rpe',
  rpe_range: 'rpe_range',
  'rpe-range': 'rpe_range',
  rir: 'rir',
  percent_1rm: 'percent_1rm',
  percent1rm: 'percent_1rm',
  '%1rm': 'percent_1rm',
  percent_1rm_exercise: 'percent_1rm_exercise',
  last_week_plus: 'last_week_plus',
  last_session_plus: 'last_session_plus',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function asPositiveInt(value: unknown): number | null {
  const num = asFiniteNumber(value);
  if (num === null) return null;
  const rounded = Math.round(num);
  return rounded > 0 ? rounded : null;
}

/**
 * Extrai o objeto JSON principal de uma string que pode conter
 * blocos markdown (```json ... ```) ou texto solto antes/depois.
 */
function extractJsonObjectString(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 1. Tenta extrair de bloco markdown ```json ... ``` ou ``` ... ```
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(trimmed)) !== null) {
    const inner = match[1]?.trim();
    if (inner && inner.includes('{')) {
      const extracted = sliceBalancedJsonObject(inner);
      if (extracted) return extracted;
    }
  }

  // 2. Procura o primeiro objeto JSON balanceado no texto solto
  return sliceBalancedJsonObject(trimmed);
}

function sliceBalancedJsonObject(text: string): string | null {
  const start = text.indexOf('{');
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return text.slice(start, i + 1);
      }
    }
  }

  // Fallback para o último '}' se houver truncamento parcial
  const lastBrace = text.lastIndexOf('}');
  if (lastBrace > start) {
    return text.slice(start, lastBrace + 1);
  }
  return null;
}

function normalizeSetType(raw: unknown): SetType | null {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase().replace(/\s+/g, '_');
  return SET_TYPE_ALIASES[key] ?? null;
}

function normalizeRepsMode(raw: unknown): RepsMode | null {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return REPS_MODE_ALIASES[key] ?? null;
}

function normalizeEffortMode(raw: unknown): EffortMode | null {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase().replace(/\s+/g, '_');
  return EFFORT_MODE_ALIASES[key] ?? null;
}

function parseTargetReps(
  raw: unknown,
  path: string,
  errors: string[]
): TransferTargetReps | null {
  if (raw === undefined || raw === null) {
    errors.push(`${path}: "targetReps" é obrigatório.`);
    return null;
  }

  // Atalho numérico: targetReps: 10
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const val = Math.round(raw);
    if (val <= 0) {
      errors.push(`${path}: "targetReps" deve ser maior que 0.`);
      return null;
    }
    return { mode: 'reps', min: val, max: val };
  }

  // Atalho string: "8-12", "10", "AMRAP"
  if (typeof raw === 'string') {
    const s = raw.trim().toLowerCase();
    if (s === 'amrap') {
      return { mode: 'amrap', min: null, max: null };
    }
    const rangeMatch = s.match(/^(\d+)\s*[-–a]\s*(\d+)$/);
    if (rangeMatch) {
      const min = Number(rangeMatch[1]);
      const max = Number(rangeMatch[2]);
      if (min <= 0 || max < min) {
        errors.push(`${path}: faixa de repetições inválida em "targetReps" (${raw}).`);
        return null;
      }
      return { mode: 'reps_range', min, max };
    }
    const single = asPositiveInt(s);
    if (single !== null) {
      return { mode: 'reps', min: single, max: single };
    }
    errors.push(`${path}: formato de "targetReps" não reconhecido (${raw}).`);
    return null;
  }

  if (!isRecord(raw)) {
    errors.push(`${path}: "targetReps" deve ser um objeto, número ou string.`);
    return null;
  }

  const minRaw = raw.min ?? raw.minReps ?? raw.min_reps;
  const maxRaw = raw.max ?? raw.maxReps ?? raw.max_reps;
  const min = minRaw !== undefined && minRaw !== null ? asFiniteNumber(minRaw) : null;
  const max = maxRaw !== undefined && maxRaw !== null ? asFiniteNumber(maxRaw) : null;

  let mode: RepsMode | null = null;
  if (raw.mode !== undefined && raw.mode !== null) {
    mode = normalizeRepsMode(raw.mode);
    if (!mode) {
      errors.push(
        `${path}: "targetReps.mode" inválido ("${String(raw.mode)}"). Valores aceitos: ${VALID_REPS_MODES.join(', ')}.`
      );
      return null;
    }
  } else if (min !== null && max !== null && min !== max) {
    mode = 'reps_range';
  } else if (min !== null || max !== null) {
    mode = 'reps';
  } else {
    errors.push(`${path}: "targetReps.mode" é obrigatório.`);
    return null;
  }

  if (mode === 'amrap') {
    return { mode: 'amrap', min: null, max: null };
  }

  if (mode === 'reps' || mode === 'reps_max' || mode === 'time') {
    const val = min ?? max;
    if (val === null || Math.round(val) <= 0) {
      errors.push(`${path}: "targetReps.min" deve ser um número positivo para mode "${mode}".`);
      return null;
    }
    const rounded = Math.round(val);
    return { mode, min: rounded, max: rounded };
  }

  // reps_range ou time_range
  if (min === null || max === null) {
    errors.push(`${path}: "targetReps.min" e "targetReps.max" são obrigatórios para mode "${mode}".`);
    return null;
  }
  const minInt = Math.round(min);
  const maxInt = Math.round(max);
  if (minInt <= 0 || maxInt <= 0) {
    errors.push(`${path}: "targetReps.min" e "targetReps.max" devem ser maiores que 0.`);
    return null;
  }
  if (maxInt < minInt) {
    errors.push(`${path}: "targetReps.max" (${maxInt}) não pode ser menor que "targetReps.min" (${minInt}).`);
    return null;
  }

  return { mode, min: minInt, max: maxInt };
}

function parseTechnique(
  setType: SetType,
  rawTechnique: unknown,
  rawSet: Record<string, unknown>,
  path: string,
  errors: string[]
): TransferTechnique | null | undefined {
  if (setType === 'warmup' || setType === 'normal' || setType === 'failure') {
    return undefined;
  }

  const techObj = isRecord(rawTechnique) ? rawTechnique : {};

  if (setType === 'drop') {
    const rawDrop =
      techObj.dropPercent ??
      techObj.drop_percent ??
      rawSet.dropPercent ??
      rawSet.drop_percent;

    if (rawDrop === undefined || rawDrop === null) {
      return { dropPercent: 20 };
    }
    const dropPercent = asFiniteNumber(rawDrop);
    if (dropPercent === null || dropPercent <= 0 || dropPercent >= 100) {
      errors.push(`${path}: "technique.dropPercent" deve estar entre 1 e 99.`);
      return null;
    }
    return { dropPercent };
  }

  if (setType === 'cluster' || setType === 'muscle_round') {
    const preset = TECHNIQUE_PRESETS[setType];
    const blocks = asPositiveInt(techObj.blocks ?? preset.blocks);
    const blockReps = asPositiveInt(
      techObj.block_reps ?? techObj.blockReps ?? preset.block_reps
    );
    const intraRest = asPositiveInt(
      techObj.intra_rest_s ?? techObj.intraRestS ?? preset.intra_rest_s
    );

    if (blocks === null || blockReps === null || intraRest === null) {
      errors.push(
        `${path}: parâmetros inválidos para "${setType}" (blocks, block_reps e intra_rest_s devem ser inteiros positivos).`
      );
      return null;
    }
    return {
      blocks,
      block_reps: blockReps,
      intra_rest_s: intraRest,
    };
  }

  if (setType === 'myo_reps') {
    const preset = TECHNIQUE_PRESETS.myo_reps;
    const activationMin = asPositiveInt(
      techObj.activation_min ?? techObj.activationMin ?? preset.activation_min
    );
    const activationMax = asPositiveInt(
      techObj.activation_max ?? techObj.activationMax ?? preset.activation_max
    );
    const miniTargetReps = asPositiveInt(
      techObj.mini_target_reps ?? techObj.miniTargetReps ?? preset.mini_target_reps
    );
    const maxMiniSets = asPositiveInt(
      techObj.max_mini_sets ?? techObj.maxMiniSets ?? preset.max_mini_sets
    );
    const intraRest = asPositiveInt(
      techObj.intra_rest_s ?? techObj.intraRestS ?? preset.intra_rest_s
    );

    if (
      activationMin === null ||
      activationMax === null ||
      miniTargetReps === null ||
      maxMiniSets === null ||
      intraRest === null
    ) {
      errors.push(
        `${path}: parâmetros inválidos para "myo_reps" (todos os valores devem ser inteiros positivos).`
      );
      return null;
    }
    if (activationMax < activationMin) {
      errors.push(
        `${path}: "technique.activation_max" não pode ser menor que "activation_min".`
      );
      return null;
    }
    return {
      activation_min: activationMin,
      activation_max: activationMax,
      mini_target_reps: miniTargetReps,
      max_mini_sets: maxMiniSets,
      intra_rest_s: intraRest,
    };
  }

  if (setType === 'rest_pause') {
    const preset = TECHNIQUE_PRESETS.rest_pause;
    const pauses = asPositiveInt(techObj.pauses ?? preset.pauses);
    const intraRest = asPositiveInt(
      techObj.intra_rest_s ?? techObj.intraRestS ?? preset.intra_rest_s
    );

    if (pauses === null || intraRest === null) {
      errors.push(
        `${path}: parâmetros inválidos para "rest_pause" (pauses e intra_rest_s devem ser inteiros positivos).`
      );
      return null;
    }
    return {
      pauses,
      intra_rest_s: intraRest,
    };
  }

  return undefined;
}

function parseSet(
  raw: unknown,
  path: string,
  errors: string[]
): TransferSet | null {
  if (!isRecord(raw)) {
    errors.push(`${path}: cada série deve ser um objeto.`);
    return null;
  }

  const rawType = raw.type ?? 'normal';
  const type = normalizeSetType(rawType);
  if (!type) {
    errors.push(
      `${path}: tipo de série inválido ("${String(rawType)}"). Valores aceitos: ${VALID_SET_TYPES.join(', ')}.`
    );
    return null;
  }

  const targetReps = parseTargetReps(
    raw.targetReps ?? raw.target_reps ?? raw.reps,
    path,
    errors
  );
  if (!targetReps) return null;

  // Esforço: aceita effortMode / effort_mode / rpe / rir
  let effortMode: EffortMode = 'none';
  let effortValue: number | null = null;
  let effortValueMax: number | null = null;

  const rawEffortMode = raw.effortMode ?? raw.effort_mode;
  if (rawEffortMode !== undefined && rawEffortMode !== null) {
    const normalizedEffort = normalizeEffortMode(rawEffortMode);
    if (!normalizedEffort) {
      errors.push(
        `${path}: "effortMode" inválido ("${String(rawEffortMode)}"). Valores aceitos: ${VALID_EFFORT_MODES.join(', ')}.`
      );
      return null;
    }
    effortMode = normalizedEffort;
    const val = raw.effortValue ?? raw.effort_value;
    const valMax = raw.effortValueMax ?? raw.effort_value_max;
    effortValue = val !== undefined && val !== null ? asFiniteNumber(val) : null;
    effortValueMax = valMax !== undefined && valMax !== null ? asFiniteNumber(valMax) : null;
  } else if (raw.rpe !== undefined && raw.rpe !== null) {
    const rpeVal = asFiniteNumber(raw.rpe);
    if (rpeVal !== null) {
      effortMode = 'rpe';
      effortValue = rpeVal;
    }
  } else if (raw.rir !== undefined && raw.rir !== null) {
    const rirVal = asFiniteNumber(raw.rir);
    if (rirVal !== null) {
      effortMode = 'rir';
      effortValue = rirVal;
    }
  }

  if (
    effortMode === 'rpe' &&
    effortValue !== null &&
    (effortValue < 1 || effortValue > 10)
  ) {
    errors.push(`${path}: "effortValue" para RPE deve estar entre 1 e 10.`);
    return null;
  }

  if (
    effortMode === 'rir' &&
    effortValue !== null &&
    (effortValue < 0 || effortValue > 10)
  ) {
    errors.push(`${path}: "effortValue" para RIR deve estar entre 0 e 10.`);
    return null;
  }

  const rawRestS = raw.restS ?? raw.rest_s;
  let restS: number | null | undefined = undefined;
  if (rawRestS !== undefined && rawRestS !== null) {
    const parsedRest = asFiniteNumber(rawRestS);
    if (parsedRest === null || parsedRest < 0) {
      errors.push(`${path}: "restS" deve ser um número >= 0.`);
      return null;
    }
    restS = Math.round(parsedRest);
  }

  const technique = parseTechnique(type, raw.technique, raw, path, errors);
  if (technique === null) return null;

  const result: TransferSet = {
    type,
    targetReps,
  };

  if (effortMode !== 'none') {
    result.effortMode = effortMode;
    if (effortValue !== null) result.effortValue = effortValue;
    if (effortValueMax !== null) result.effortValueMax = effortValueMax;
  }
  if (restS !== undefined) result.restS = restS;
  if (technique !== undefined) result.technique = technique;

  return result;
}

function parseExercise(
  raw: unknown,
  path: string,
  errors: string[]
): TransferExercise | null {
  if (!isRecord(raw)) {
    errors.push(`${path}: cada exercício deve ser um objeto.`);
    return null;
  }

  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) {
    errors.push(`${path}: "name" do exercício é obrigatório.`);
    return null;
  }

  if (!Array.isArray(raw.sets) || raw.sets.length === 0) {
    errors.push(`${path} ("${name}"): "sets" deve ser uma lista com pelo menos 1 série.`);
    return null;
  }

  const sets: TransferSet[] = [];
  raw.sets.forEach((rawSet, idx) => {
    const parsed = parseSet(rawSet, `${path}.sets[${idx}]`, errors);
    if (parsed) sets.push(parsed);
  });

  if (sets.length !== raw.sets.length) {
    return null;
  }

  const rawRestS = raw.restS ?? raw.rest_s;
  let restS: number | undefined;
  if (rawRestS !== undefined && rawRestS !== null) {
    const parsedRest = asFiniteNumber(rawRestS);
    if (parsedRest === null || parsedRest < 0) {
      errors.push(`${path} ("${name}"): "restS" deve ser um número >= 0.`);
      return null;
    }
    restS = Math.round(parsedRest);
  }

  const rawMuscleGroup = raw.muscleGroup ?? raw.muscle_group;
  const rawSupersetId = raw.supersetId ?? raw.superset_id;
  const rawSupersetType = raw.supersetType ?? raw.superset_type;

  const exercise: TransferExercise = {
    name,
    sets,
  };

  if (typeof rawMuscleGroup === 'string' && rawMuscleGroup.trim()) {
    exercise.muscleGroup = rawMuscleGroup.trim();
  }
  if (typeof raw.equipment === 'string' && raw.equipment.trim()) {
    exercise.equipment = raw.equipment.trim();
  }
  if (raw.kind === 'composto' || raw.kind === 'isolamento') {
    exercise.kind = raw.kind;
  }
  if (restS !== undefined) {
    exercise.restS = restS;
  }
  if (typeof raw.note === 'string' && raw.note.trim()) {
    exercise.note = raw.note.trim();
  }
  if (typeof rawSupersetId === 'string' && rawSupersetId.trim()) {
    exercise.supersetId = rawSupersetId.trim();
  }
  if (rawSupersetType === 'biset' || rawSupersetType === 'superset') {
    exercise.supersetType = rawSupersetType;
  }

  return exercise;
}

function parseWorkout(
  raw: unknown,
  path: string,
  errors: string[]
): TransferWorkout | null {
  if (!isRecord(raw)) {
    errors.push(`${path}: cada treino deve ser um objeto.`);
    return null;
  }

  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) {
    errors.push(`${path}: "name" do treino é obrigatório.`);
    return null;
  }

  if (!Array.isArray(raw.exercises) || raw.exercises.length === 0) {
    errors.push(`${path} ("${name}"): "exercises" deve conter pelo menos 1 exercício.`);
    return null;
  }

  const exercises: TransferExercise[] = [];
  raw.exercises.forEach((rawEx, idx) => {
    const parsed = parseExercise(rawEx, `${path}.exercises[${idx}]`, errors);
    if (parsed) exercises.push(parsed);
  });

  if (exercises.length !== raw.exercises.length) {
    return null;
  }

  return { name, exercises };
}

/**
 * Faz o parse tolerante e a validação completa de um JSON de transferência
 * de treino/programa do Volt Precision.
 */
export function parseWorkoutTransferJson(raw: string): ParseWorkoutTransferResult {
  if (typeof raw !== 'string' || !raw.trim()) {
    return {
      ok: false,
      errors: ['O conteúdo está vazio. Cole um JSON válido de treino ou programa.'],
    };
  }

  const jsonString = extractJsonObjectString(raw);
  if (!jsonString) {
    return {
      ok: false,
      errors: [
        'Não foi possível encontrar um objeto JSON válido no texto informado.',
      ],
    };
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(jsonString);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'erro de sintaxe';
    return {
      ok: false,
      errors: [`JSON inválido: ${message}.`],
    };
  }

  if (!isRecord(parsedRaw)) {
    return {
      ok: false,
      errors: ['A raiz do arquivo deve ser um objeto JSON.'],
    };
  }

  const errors: string[] = [];

  const schemaVersion = parsedRaw.schemaVersion ?? parsedRaw.schema_version;
  if (schemaVersion !== WORKOUT_TRANSFER_SCHEMA_VERSION) {
    errors.push(
      `"schemaVersion" inválido (${String(schemaVersion)}). Esperado: ${WORKOUT_TRANSFER_SCHEMA_VERSION}.`
    );
  }

  const app = parsedRaw.app;
  if (app !== WORKOUT_TRANSFER_APP_ID) {
    errors.push(
      `"app" inválido (${String(app)}). Esperado: "${WORKOUT_TRANSFER_APP_ID}".`
    );
  }

  const rawType = typeof parsedRaw.type === 'string' ? parsedRaw.type.trim().toLowerCase() : '';
  if (rawType !== 'workout' && rawType !== 'program') {
    errors.push('"type" deve ser "workout" ou "program".');
  }

  const rawProgramName = parsedRaw.programName ?? parsedRaw.program_name;
  const programName =
    typeof rawProgramName === 'string' ? rawProgramName.trim() : undefined;

  if (rawType === 'program' && !programName) {
    errors.push('"programName" é obrigatório quando "type" for "program".');
  }

  if (!Array.isArray(parsedRaw.workouts) || parsedRaw.workouts.length === 0) {
    errors.push('"workouts" deve ser uma lista com pelo menos 1 treino.');
  }

  const workouts: TransferWorkout[] = [];
  if (Array.isArray(parsedRaw.workouts)) {
    parsedRaw.workouts.forEach((rawWorkout, idx) => {
      const parsedWorkout = parseWorkout(rawWorkout, `workouts[${idx}]`, errors);
      if (parsedWorkout) workouts.push(parsedWorkout);
    });
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const payload: WorkoutTransferPayload = {
    schemaVersion: WORKOUT_TRANSFER_SCHEMA_VERSION,
    app: WORKOUT_TRANSFER_APP_ID,
    type: rawType as TransferPayloadType,
    workouts,
  };

  if (programName) {
    payload.programName = programName;
  }

  return { ok: true, data: payload };
}
