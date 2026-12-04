import { EffortMode, RepsMode, SetType, SupersetType } from '../domain/sessionMath';
import type { SetVM } from '../ui/session/SetTable';

export type BreakUIDatasetKey = 'demo' | 'worst' | 'empty' | 'one' | 'huge';
export type DevFixtureMode = 'live' | BreakUIDatasetKey;

export interface DevSetItem {
  id: string;
  sessionExerciseId: string;
  index: number;
  weight: number;
  reps: number;
  rpe: number | null;
  isWarmup: boolean;
  completedAt: number | null;
  isPrWeight: boolean;
  isPrVolume: boolean;
  type: SetType;
  repsMode: RepsMode;
  minReps?: number | null;
  maxReps?: number | null;
  effortMode: EffortMode;
  effortValue?: number | null;
  effortValueMax?: number | null;
  effortRefExerciseId?: string | null;
  restS?: number | null;
  is_session_only: boolean;
  drop_percent?: number | null;
  manual_weight?: boolean;
  technique_config?: string | null;
  techniqueConfig?: string | null;
  sub_reps?: string | null;
  subReps?: string | null;
}

export interface DevActiveExerciseItem {
  id: string;
  exerciseId: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  defaultIncrement?: number;
  targetSets: number;
  repMin: number;
  repMax: number;
  restS: number;
  note: string | null;
  previousLog: string;
  previousSets: { weight: number; reps: number }[];
  sets: DevSetItem[];
  supersetId?: string | null;
  supersetType?: SupersetType | null;
}

export interface ActiveSessionFixture {
  sessionName: string;
  groupName: string | null;
  sessionNote: string;
  startedAt: number;
  totalPausedS: number;
  exercises: DevActiveExerciseItem[];
  refExerciseNames?: Record<string, string>;
}

const FIXED_NOW = 1796340000000;

export const DEV_REF_EXERCISE_NAMES: Record<string, string> = {
  ref_short: 'Supino',
  ref_long: 'Desenvolvimento militar com barra em pé por trás da nuca',
  ref_unbreakable: 'BrustdrückenLanghantelübungen',
};

function makeDemoFixture(): ActiveSessionFixture {
  return {
    sessionName: 'Treino A — Peito e Tríceps',
    groupName: 'Push / Pull / Legs',
    sessionNote: 'Foco em progressão de carga com controle excêntrico.',
    startedAt: Date.now() - 32 * 60 * 1000,
    totalPausedS: 0,
    exercises: [
      {
        id: 'demo_ex_1',
        exerciseId: 'ex_peito_01',
        name: 'Supino reto com barra',
        muscleGroup: 'Peito',
        equipment: 'Barra',
        defaultIncrement: 2.5,
        targetSets: 4,
        repMin: 8,
        repMax: 10,
        restS: 120,
        note: 'Banco plano, escápulas retraídas',
        previousLog: '80 kg × 8',
        previousSets: [
          { weight: 40, reps: 10 },
          { weight: 80, reps: 8 },
          { weight: 80, reps: 8 },
          { weight: 80, reps: 7 },
        ],
        sets: [
          {
            id: 'demo_s_1',
            sessionExerciseId: 'demo_ex_1',
            index: 1,
            weight: 40,
            reps: 10,
            rpe: null,
            isWarmup: true,
            completedAt: FIXED_NOW - 900000,
            isPrWeight: false,
            isPrVolume: false,
            type: 'warmup',
            repsMode: 'reps_range',
            minReps: 8,
            maxReps: 12,
            effortMode: 'none',
            is_session_only: false,
          },
          {
            id: 'demo_s_2',
            sessionExerciseId: 'demo_ex_1',
            index: 2,
            weight: 82.5,
            reps: 8,
            rpe: 8,
            isWarmup: false,
            completedAt: FIXED_NOW - 600000,
            isPrWeight: true,
            isPrVolume: false,
            type: 'normal',
            repsMode: 'reps_range',
            minReps: 8,
            maxReps: 10,
            effortMode: 'rpe',
            effortValue: 8,
            is_session_only: false,
          },
          {
            id: 'demo_s_3',
            sessionExerciseId: 'demo_ex_1',
            index: 3,
            weight: 82.5,
            reps: 8,
            rpe: null,
            isWarmup: false,
            completedAt: null,
            isPrWeight: false,
            isPrVolume: false,
            type: 'normal',
            repsMode: 'reps_range',
            minReps: 8,
            maxReps: 10,
            effortMode: 'rir',
            effortValue: 2,
            is_session_only: false,
          },
          {
            id: 'demo_s_4',
            sessionExerciseId: 'demo_ex_1',
            index: 4,
            weight: 65,
            reps: 12,
            rpe: null,
            isWarmup: false,
            completedAt: null,
            isPrWeight: false,
            isPrVolume: false,
            type: 'drop',
            repsMode: 'reps_max',
            effortMode: 'none',
            drop_percent: 20,
            is_session_only: true,
          },
        ],
      },
      {
        id: 'demo_ex_2',
        exerciseId: 'ex_peito_06',
        name: 'Crossover no cabo',
        muscleGroup: 'Peito',
        equipment: 'Cabo',
        defaultIncrement: 2.5,
        targetSets: 3,
        repMin: 12,
        repMax: 15,
        restS: 60,
        note: null,
        previousLog: '20 kg × 12',
        previousSets: [
          { weight: 20, reps: 12 },
          { weight: 20, reps: 12 },
        ],
        sets: [
          {
            id: 'demo_s_5',
            sessionExerciseId: 'demo_ex_2',
            index: 1,
            weight: 20,
            reps: 14,
            rpe: null,
            isWarmup: false,
            completedAt: null,
            isPrWeight: false,
            isPrVolume: false,
            type: 'normal',
            repsMode: 'reps_range',
            minReps: 12,
            maxReps: 15,
            effortMode: 'none',
            is_session_only: false,
          },
          {
            id: 'demo_s_6',
            sessionExerciseId: 'demo_ex_2',
            index: 2,
            weight: 20,
            reps: 0,
            rpe: null,
            isWarmup: false,
            completedAt: null,
            isPrWeight: false,
            isPrVolume: false,
            type: 'myo_reps',
            repsMode: 'reps_range',
            minReps: 12,
            maxReps: 20,
            effortMode: 'none',
            is_session_only: false,
            technique_config: JSON.stringify({
              activation_min: 12,
              activation_max: 20,
              mini_target_reps: 4,
              max_mini_sets: 5,
              intra_rest_s: 15,
            }),
          },
        ],
      },
    ],
    refExerciseNames: DEV_REF_EXERCISE_NAMES,
  };
}

function makeWorstFixture(): ActiveSessionFixture {
  return {
    // 1. Nome longo com hífen e diacríticos + título composto
    sessionName:
      'Aleksandra Wiśniewska-Kowalczyk — Hipertrofia Máxima & Periodização Ondulatória Diária (Semana 12)',
    // 2. Grupo longo com diacríticos empilhados (vietnamita)
    groupName: 'Divisão Upper/Lower — Bloco Avançado (Đặng Thị Ngọc Hân)',
    // 3. Nota com quebras de linha e texto longo
    sessionNote:
      'Linha 1: Foco técnico na excêntrica controlada.\nLinha 2: Manter escápulas retraídas e pausa de 2 segundos na base mesmo sob fadiga acumulada.',
    // 4. Duração extrema: 1.284 horas
    startedAt: Date.now() - 1284 * 3600 * 1000,
    totalPausedS: 0,
    refExerciseNames: DEV_REF_EXERCISE_NAMES,
    exercises: [
      {
        id: 'worst_ex_1',
        exerciseId: 'ex_ombro_01',
        // Nome longo de exercício (60+ chars) + par SuperSet
        name: 'Desenvolvimento militar com barra em pé por trás da nuca — Aleksandra Wiśniewska-Kowalczyk',
        muscleGroup: 'Ombros',
        equipment: 'Barra',
        defaultIncrement: 2.5,
        targetSets: 5,
        repMin: 1,
        repMax: 100,
        restS: 180,
        note: 'Linha 1: Banco a 85°\nLinha 2: Não hiperestender a lombar durante as repetições finais.',
        previousLog: '1000 kg × 1',
        previousSets: [
          { weight: 22.5, reps: 12 },
          { weight: 1000, reps: 1 },
          { weight: 220.5, reps: 28 },
          { weight: 185.25, reps: 100 },
        ],
        supersetId: 'worst_pair_1',
        supersetType: 'superset',
        sets: [
          // Linha 1: Aquecimento marcado como "sessão" (tag 'sessão' em coluna de 40px)
          {
            id: 'worst_s_1',
            sessionExerciseId: 'worst_ex_1',
            index: 1,
            weight: 22.5,
            reps: 12,
            rpe: null,
            isWarmup: true,
            completedAt: FIXED_NOW - 800000,
            isPrWeight: false,
            isPrVolume: false,
            type: 'warmup',
            repsMode: 'reps_range',
            minReps: 8,
            maxReps: 12,
            effortMode: 'none',
            is_session_only: true,
          },
          // Linha 2: Carga gigante (1000+ kg) + 1 rep ("1 reps") + PR badge + refExerciseName longo
          {
            id: 'worst_s_2',
            sessionExerciseId: 'worst_ex_1',
            index: 2,
            weight: 1003.1,
            reps: 1,
            rpe: 10,
            isWarmup: false,
            completedAt: FIXED_NOW - 500000,
            isPrWeight: true,
            isPrVolume: true,
            type: 'normal',
            repsMode: 'reps',
            minReps: 1,
            maxReps: 1,
            effortMode: 'percent_1rm_exercise',
            effortValue: 92.5,
            effortRefExerciseId: 'ref_long',
            is_session_only: false,
          },
          // Linha 3: Badge de 3 letras (MYO) + PR (dot sobrepõe badge) + sessão + sub_reps longo
          {
            id: 'worst_s_3',
            sessionExerciseId: 'worst_ex_1',
            index: 3,
            weight: 225.5,
            reps: 31,
            rpe: null,
            isWarmup: false,
            completedAt: FIXED_NOW - 200000,
            isPrWeight: true,
            isPrVolume: false,
            type: 'myo_reps',
            repsMode: 'reps_range',
            minReps: 12,
            maxReps: 20,
            effortMode: 'none',
            is_session_only: true,
            technique_config: JSON.stringify({
              activation_min: 12,
              activation_max: 20,
              mini_target_reps: 4,
              max_mini_sets: 5,
              intra_rest_s: 15,
            }),
            sub_reps: '[15,4,4,4,4]',
          },
          // Linha 4: Drop set com percentual decimal fora da faixa e peso manual
          {
            id: 'worst_s_4',
            sessionExerciseId: 'worst_ex_1',
            index: 4,
            weight: 185.25,
            reps: 120,
            rpe: null,
            isWarmup: false,
            completedAt: null,
            isPrWeight: false,
            isPrVolume: false,
            type: 'drop',
            repsMode: 'time_range',
            minReps: 60,
            maxReps: 120,
            effortMode: 'none',
            drop_percent: 12.35,
            manual_weight: true,
            is_session_only: false,
          },
          // Linha 5: Cluster em andamento no bloco 10/12 (testa botão "Bloco 10/12" em 100px)
          {
            id: 'worst_s_5',
            sessionExerciseId: 'worst_ex_1',
            index: 5,
            weight: 140,
            reps: 18,
            rpe: null,
            isWarmup: false,
            completedAt: null,
            isPrWeight: false,
            isPrVolume: false,
            type: 'cluster',
            repsMode: 'reps',
            minReps: 24,
            maxReps: 24,
            effortMode: 'none',
            is_session_only: false,
            technique_config: JSON.stringify({
              blocks: 12,
              block_reps: 2,
              intra_rest_s: 15,
            }),
            sub_reps: '[2,2,2,2,2,2,2,2,2]',
          },
        ],
      },
      {
        id: 'worst_ex_2',
        exerciseId: 'ex_peito_j',
        // Nome de 1 letra, segundo do par
        name: 'J',
        muscleGroup: 'Peito',
        equipment: 'Halteres',
        defaultIncrement: 2,
        targetSets: 3,
        repMin: 1,
        repMax: 1,
        restS: 0,
        // Escaping: texto literal, nunca interpretado
        note: '<script>alert(1)</script> &amp; **negrito**',
        previousLog: '—',
        previousSets: [],
        supersetId: 'worst_pair_1',
        supersetType: 'superset',
        sets: [
          {
            id: 'worst_s_6',
            sessionExerciseId: 'worst_ex_2',
            index: 1,
            weight: 0,
            reps: 0,
            rpe: null,
            isWarmup: false,
            completedAt: null,
            isPrWeight: false,
            isPrVolume: false,
            type: 'normal',
            repsMode: 'reps_range',
            minReps: 1,
            maxReps: 1,
            effortMode: 'rpe_range',
            effortValue: 7.5,
            effortValueMax: 9.5,
            is_session_only: false,
          },
          {
            id: 'worst_s_7',
            sessionExerciseId: 'worst_ex_2',
            index: 2,
            weight: 1284,
            reps: 1284,
            rpe: null,
            isWarmup: false,
            completedAt: null,
            isPrWeight: false,
            isPrVolume: false,
            type: 'muscle_round',
            repsMode: 'reps',
            minReps: 24,
            maxReps: 24,
            effortMode: 'none',
            is_session_only: true,
            technique_config: JSON.stringify({
              blocks: 6,
              block_reps: 4,
              intra_rest_s: 10,
            }),
          },
          {
            id: 'worst_s_8',
            sessionExerciseId: 'worst_ex_2',
            index: 3,
            weight: Number.NaN,
            reps: -3,
            rpe: null,
            isWarmup: false,
            completedAt: FIXED_NOW - 50000,
            isPrWeight: false,
            isPrVolume: false,
            type: 'rest_pause',
            repsMode: 'reps_max',
            effortMode: 'none',
            is_session_only: false,
            sub_reps: '[12,4,3,2,2,1,1,1,1,1]',
          },
        ],
      },
      {
        id: 'worst_ex_3',
        exerciseId: 'ex_rtl_compound',
        // RTL + palavra composta alemã sem espaços (30+ chars) + 0 séries
        name: 'نور الهدى عبد الرحمن — BrustdrückenLanghantelübungen',
        muscleGroup: 'Costas',
        equipment: 'Máquina',
        defaultIncrement: 5,
        targetSets: 0,
        repMin: 8,
        repMax: 12,
        restS: 90,
        note: '',
        previousLog: '—',
        previousSets: [],
        sets: [],
      },
      {
        id: 'worst_ex_4',
        exerciseId: 'ex_emoji',
        // Emoji + ZWJ sequence + palavra alemã sem quebras na referência
        name: '🦊 Fox & 👩🏽‍💻 Priya — Remada Benachrichtigungseinstellungen',
        muscleGroup: 'Costas',
        equipment: 'Barra',
        defaultIncrement: 2.5,
        targetSets: 2,
        repMin: 6,
        repMax: 8,
        restS: 90,
        note: '   ',
        previousLog: '—',
        previousSets: [],
        sets: [
          {
            id: 'worst_s_9',
            sessionExerciseId: 'worst_ex_4',
            index: 1,
            weight: 0.1 + 0.2,
            reps: 1,
            rpe: null,
            isWarmup: false,
            completedAt: null,
            isPrWeight: false,
            isPrVolume: false,
            type: 'normal',
            repsMode: 'reps_max',
            maxReps: 1,
            effortMode: 'percent_1rm_exercise',
            effortValue: 80,
            effortRefExerciseId: 'ref_unbreakable',
            is_session_only: false,
          },
          {
            id: 'worst_s_10',
            sessionExerciseId: 'worst_ex_4',
            index: 2,
            weight: 999.99,
            reps: 999,
            rpe: null,
            isWarmup: false,
            completedAt: null,
            isPrWeight: false,
            isPrVolume: false,
            type: 'failure',
            repsMode: 'amrap',
            effortMode: 'last_week_plus',
            effortValue: 12.5,
            is_session_only: false,
          },
        ],
      },
    ],
  };
}

function makeEmptyFixture(): ActiveSessionFixture {
  return {
    sessionName: '',
    groupName: null,
    sessionNote: '',
    startedAt: Date.now(),
    totalPausedS: 0,
    exercises: [],
    refExerciseNames: DEV_REF_EXERCISE_NAMES,
  };
}

function makeOneFixture(): ActiveSessionFixture {
  return {
    sessionName: 'Treino único',
    groupName: 'Único',
    sessionNote: '1 série',
    startedAt: Date.now() - 45 * 1000,
    totalPausedS: 0,
    refExerciseNames: DEV_REF_EXERCISE_NAMES,
    exercises: [
      {
        id: 'one_ex_1',
        exerciseId: 'ex_peito_01',
        name: 'Supino reto com barra',
        muscleGroup: 'Peito',
        equipment: 'Barra',
        defaultIncrement: 2.5,
        targetSets: 1,
        repMin: 1,
        repMax: 1,
        restS: 60,
        note: null,
        previousLog: '60 kg × 1',
        previousSets: [{ weight: 60, reps: 1 }],
        sets: [
          {
            id: 'one_s_1',
            sessionExerciseId: 'one_ex_1',
            index: 1,
            weight: 60,
            reps: 1,
            rpe: null,
            isWarmup: false,
            completedAt: null,
            isPrWeight: false,
            isPrVolume: false,
            type: 'normal',
            repsMode: 'reps',
            minReps: 1,
            maxReps: 1,
            effortMode: 'none',
            is_session_only: false,
          },
        ],
      },
    ],
  };
}

function makeHugeFixture(): ActiveSessionFixture {
  // 10 exercícios com 105 séries no primeiro e 100 nos demais = 1.005 linhas de série
  // (também testa o badge de 3 dígitos '100'..'105' e o loop O(N^2) de getSetDisplayLabel)
  const exercises: DevActiveExerciseItem[] = [];
  for (let exIdx = 0; exIdx < 10; exIdx++) {
    const setsCount = exIdx === 0 ? 105 : 100;
    const exId = `huge_ex_${exIdx + 1}`;
    const sets: DevSetItem[] = [];
    for (let sIdx = 0; sIdx < setsCount; sIdx++) {
      sets.push({
        id: `huge_s_${exIdx + 1}_${sIdx + 1}`,
        sessionExerciseId: exId,
        index: sIdx + 1,
        weight: 60 + (sIdx % 10) * 2.5,
        reps: 8 + (sIdx % 5),
        rpe: null,
        isWarmup: false,
        completedAt: sIdx < 2 ? FIXED_NOW - 100000 : null,
        isPrWeight: sIdx === 99,
        isPrVolume: false,
        type: 'normal',
        repsMode: 'reps_range',
        minReps: 8,
        maxReps: 12,
        effortMode: 'rpe',
        effortValue: 8,
        is_session_only: sIdx === 100,
      });
    }
    exercises.push({
      id: exId,
      exerciseId: `ex_huge_${exIdx + 1}`,
      name: `Exercício ${exIdx + 1} — Volume extremo (${setsCount} séries)`,
      muscleGroup: 'Peito',
      equipment: 'Barra',
      defaultIncrement: 2.5,
      targetSets: setsCount,
      repMin: 8,
      repMax: 12,
      restS: 90,
      note: null,
      previousLog: '60 kg × 10',
      previousSets: [{ weight: 60, reps: 10 }],
      sets,
    });
  }

  return {
    sessionName: 'Sessão de estresse (1.005 séries)',
    groupName: 'Benchmark de lista sem virtualização',
    sessionNote: '10 exercícios × ~100 séries para testar renderização e getSetDisplayLabel.',
    startedAt: Date.now() - 75 * 60 * 1000,
    totalPausedS: 0,
    refExerciseNames: DEV_REF_EXERCISE_NAMES,
    exercises,
  };
}

export function getActiveSessionFixture(key: BreakUIDatasetKey): ActiveSessionFixture {
  switch (key) {
    case 'demo':
      return makeDemoFixture();
    case 'worst':
      return makeWorstFixture();
    case 'empty':
      return makeEmptyFixture();
    case 'one':
      return makeOneFixture();
    case 'huge':
      return makeHugeFixture();
  }
}

export function toSetTableVMs(ex: DevActiveExerciseItem): SetVM[] {
  return ex.sets.map((s, sIdx) => ({
    id: s.id,
    weightKg: s.weight,
    reps: s.reps,
    rpe: s.rpe,
    isWarmup: s.isWarmup,
    isFailure: s.type === 'failure',
    completedAt: s.completedAt,
    isPr: s.isPrWeight || s.isPrVolume,
    type: s.type,
    repsMode: s.repsMode,
    minReps: s.minReps,
    maxReps: s.maxReps,
    effortMode: s.effortMode,
    effortValue: s.effortValue,
    effortValueMax: s.effortValueMax,
    effortRefExerciseId: s.effortRefExerciseId,
    rest_s: s.restS,
    is_session_only: s.is_session_only,
    completed: s.completedAt !== null,
    manual_weight: s.manual_weight,
    drop_percent: s.drop_percent,
    dropPercent: s.drop_percent,
    technique_config: s.technique_config,
    techniqueConfig: s.techniqueConfig ?? s.technique_config,
    sub_reps: s.sub_reps,
    subReps: s.subReps ?? s.sub_reps,
    previous: ex.previousSets?.[sIdx]
      ? { weightKg: ex.previousSets[sIdx].weight, reps: ex.previousSets[sIdx].reps }
      : null,
  }));
}
