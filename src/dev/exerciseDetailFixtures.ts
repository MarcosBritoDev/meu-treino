import type { ExerciseItemData, EvolutionPoint } from '../domain/search';
import type {
  ExerciseRecords,
  ExerciseSessionHistoryItem,
  WorkoutOption,
} from '../db/library';

export type ExerciseDetailFixtureMode =
  | 'live'
  | 'demo'
  | 'worst'
  | 'empty'
  | 'one'
  | 'huge';

export interface ExerciseDetailFixture {
  label: string;
  exercise: ExerciseItemData;
  records: ExerciseRecords;
  evolutionPoints: EvolutionPoint[];
  sessionHistory: ExerciseSessionHistoryItem[];
  workouts: WorkoutOption[];
}

const NOW = Date.now();
const DAY = 24 * 60 * 60 * 1000;

const demoExercise: ExerciseItemData = {
  id: 'fixture-demo-supino',
  name: 'Supino reto com barra',
  muscleGroup: 'Peito',
  equipment: 'Barra',
  kind: 'composto',
  defaultIncrement: 2.5,
  defaultRestS: 90,
  notes:
    'Postura e alinhamento: Mantenha as escápulas retraídas e os pés firmes no chão.\nTrajetória e controle: Desça a barra até tocar levemente a linha média do peito.',
  isCustom: false,
  archived: false,
  secondaryMuscles: ['Tríceps', 'Ombro anterior'],
  defaultTargetType: 'reps',
};

const demoPoints: EvolutionPoint[] = [
  { date: NOW - 21 * DAY, weight: 70 },
  { date: NOW - 14 * DAY, weight: 75 },
  { date: NOW - 7 * DAY, weight: 77.5 },
  { date: NOW - 2 * DAY, weight: 80 },
];

const demoHistory: ExerciseSessionHistoryItem[] = [
  {
    sessionId: 'demo-s4',
    date: NOW - 2 * DAY,
    bestWeight: 80,
    bestReps: 8,
    totalVolume: 2400,
    avgRpe: 8.5,
    setCount: 4,
    isAllTimePR: true,
  },
  {
    sessionId: 'demo-s3',
    date: NOW - 7 * DAY,
    bestWeight: 77.5,
    bestReps: 8,
    totalVolume: 2325,
    avgRpe: 8,
    setCount: 4,
    isAllTimePR: false,
  },
  {
    sessionId: 'demo-s2',
    date: NOW - 14 * DAY,
    bestWeight: 75,
    bestReps: 10,
    totalVolume: 2250,
    avgRpe: 7.5,
    setCount: 3,
    isAllTimePR: false,
  },
];

const demoWorkouts: WorkoutOption[] = [
  { id: 'w-demo-1', name: 'Treino A — Peito e Tríceps', exerciseCount: 5 },
  { id: 'w-demo-2', name: 'Treino B — Superiores Geral', exerciseCount: 6 },
];

// Worst-case dataset: realistic extremes across every rendered field
const worstExercise: ExerciseItemData = {
  id: 'fixture-worst-arnold',
  name: 'Desenvolvimento Arnold Unilateral Sentado com Rotação Completa em Banco Inclinado 75° — Edição Hiperextensão',
  muscleGroup: 'Pescoço / Trapézio',
  equipment: 'Halteres',
  kind: 'composto',
  defaultIncrement: 2.5,
  defaultRestS: 1284,
  notes:
    'Postura e alinhamento: Mantenha escápulas retraídas e abdômen contraído durante toda a excêntrica para evitar compensação lombar excessiva.\nTrajetória e controle: Desça os halteres em arco controlado até a linha dos ombros sem bater as anilhas no topo.\nAmplitude completa: Não trave os cotovelos no topo e evite impulso com o quadril em cargas máximas.',
  isCustom: true,
  archived: false,
  secondaryMuscles: [
    'Ombro anterior',
    'Ombro lateral',
    'Ombro posterior',
    'Costas superiores',
    'Tríceps',
    'Abdômen',
  ],
  defaultTargetType: 'reps',
};

const worstPoints: EvolutionPoint[] = Array.from({ length: 14 }, (_, i) => ({
  date: NOW - (26 - i * 2) * DAY,
  weight: i === 0 ? 2.5 : i === 13 ? 1284.5 : 40 + i * 22.5,
}));

const worstHistory: ExerciseSessionHistoryItem[] = [
  {
    sessionId: 'worst-s1',
    date: NOW - 1 * DAY,
    bestWeight: 1284.5,
    bestReps: 100,
    totalVolume: 256900,
    avgRpe: 9.5,
    setCount: 1,
    isAllTimePR: true,
  },
  {
    sessionId: 'worst-s2',
    date: Date.UTC(2024, 0, 5, 18, 0),
    bestWeight: 0,
    bestReps: 1,
    totalVolume: 0,
    avgRpe: null,
    setCount: 1,
    isAllTimePR: false,
  },
  {
    sessionId: 'worst-s3',
    date: Date.UTC(2025, 11, 31, 23, 30),
    bestWeight: 12.25,
    bestReps: 15,
    totalVolume: 1837.5,
    avgRpe: 7,
    setCount: 12,
    isAllTimePR: false,
  },
];

const worstWorkouts: WorkoutOption[] = [
  {
    id: 'w-worst-1',
    name: 'Treino A — Upper Body Hypertrophy & Strength (Foco Peito, Costas, Ombros e Braços)',
    exerciseCount: 1,
  },
  {
    id: 'w-worst-2',
    name: 'Treino B — Lower Body Posterior Chain & Core',
    exerciseCount: 1284,
  },
  { id: 'w-worst-3', name: 'Treino C — Pull', exerciseCount: 0 },
  { id: 'w-worst-4', name: 'Treino D — Push', exerciseCount: 7 },
  { id: 'w-worst-5', name: 'Treino E — Full Body', exerciseCount: 9 },
  { id: 'w-worst-6', name: 'Treino F — Mobilidade', exerciseCount: 4 },
  { id: 'w-worst-7', name: 'Treino G — Condicionamento', exerciseCount: 6 },
  { id: 'w-worst-8', name: 'Treino H — Força Máxima', exerciseCount: 5 },
];

const emptyExercise: ExerciseItemData = {
  id: 'fixture-empty-prancha',
  name: 'Jo',
  muscleGroup: 'Outro',
  equipment: 'Outro',
  kind: 'isolamento',
  defaultIncrement: 0,
  defaultRestS: 0,
  notes: null,
  isCustom: false,
  archived: false,
  secondaryMuscles: [],
  defaultTargetType: 'time',
};

const oneExercise: ExerciseItemData = {
  id: 'fixture-one-rosca',
  name: 'Rosca direta com barra W',
  muscleGroup: 'Bíceps',
  equipment: 'Barra',
  kind: 'isolamento',
  defaultIncrement: 1,
  defaultRestS: 60,
  notes: 'Postura e alinhamento: Cotovelos fixos ao lado do tronco.',
  isCustom: false,
  archived: false,
  secondaryMuscles: ['Antebraço'],
  defaultTargetType: 'reps',
};

const hugePoints: EvolutionPoint[] = Array.from({ length: 120 }, (_, i) => ({
  date: NOW - (120 - i) * DAY,
  weight: 50 + (i % 15) * 2.5 + Math.floor(i / 10) * 5,
}));

const hugeHistory: ExerciseSessionHistoryItem[] = Array.from(
  { length: 1000 },
  (_, i) => ({
    sessionId: `huge-s-${i}`,
    date: NOW - i * DAY,
    bestWeight: 80 + (i % 10) * 2.5,
    bestReps: 8 + (i % 5),
    totalVolume: 2400 + (i % 8) * 150,
    avgRpe: 8,
    setCount: i % 3 === 0 ? 1 : 4,
    isAllTimePR: i === 0,
  })
);

export const EXERCISE_DETAIL_FIXTURES: Record<
  Exclude<ExerciseDetailFixtureMode, 'live'>,
  ExerciseDetailFixture
> = {
  demo: {
    label: 'Demo',
    exercise: demoExercise,
    records: {
      maxWeight: { weight: 80, reps: 8, completedAt: NOW - 2 * DAY },
      maxVolume: { volume: 640, weight: 80, reps: 8, completedAt: NOW - 2 * DAY },
    },
    evolutionPoints: demoPoints,
    sessionHistory: demoHistory,
    workouts: demoWorkouts,
  },
  worst: {
    label: 'Worst',
    exercise: worstExercise,
    records: {
      maxWeight: {
        weight: 1284.5,
        reps: 100,
        completedAt: Date.UTC(2025, 11, 31, 23, 30),
      },
      maxVolume: {
        volume: 128450.75,
        weight: 1284.5,
        reps: 100,
        completedAt: Date.UTC(2025, 11, 31, 23, 30),
      },
    },
    evolutionPoints: worstPoints,
    sessionHistory: worstHistory,
    workouts: worstWorkouts,
  },
  empty: {
    label: 'Empty',
    exercise: emptyExercise,
    records: { maxWeight: null, maxVolume: null },
    evolutionPoints: [],
    sessionHistory: [],
    workouts: [],
  },
  one: {
    label: 'One',
    exercise: oneExercise,
    records: {
      maxWeight: { weight: 30, reps: 1, completedAt: NOW - DAY },
      maxVolume: { volume: 30, weight: 30, reps: 1, completedAt: NOW - DAY },
    },
    evolutionPoints: [{ date: NOW - DAY, weight: 30 }],
    sessionHistory: [
      {
        sessionId: 'one-s1',
        date: NOW - DAY,
        bestWeight: 30,
        bestReps: 1,
        totalVolume: 30,
        avgRpe: 9,
        setCount: 1,
        isAllTimePR: true,
      },
    ],
    workouts: [{ id: 'w-one-1', name: 'Treino Único', exerciseCount: 1 }],
  },
  huge: {
    label: '1k rows',
    exercise: demoExercise,
    records: {
      maxWeight: { weight: 145, reps: 6, completedAt: NOW - DAY },
      maxVolume: { volume: 870, weight: 145, reps: 6, completedAt: NOW - DAY },
    },
    evolutionPoints: hugePoints,
    sessionHistory: hugeHistory,
    workouts: demoWorkouts,
  },
};
