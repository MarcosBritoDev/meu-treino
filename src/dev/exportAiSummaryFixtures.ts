import type {
  AiExportExerciseProgressionRow,
  AiExportMuscleVolumeRow,
  AiExportPrItem,
  AiExportSessionItem,
  AiWorkoutExportData,
  PeriodFilter,
  ProgressGroupFilterOption,
  ProgressWorkoutFilterOption,
} from '../db/progress';
import type { DevFixtureMode } from './activeSessionFixtures';

export interface ExportAiSummaryFixtureBundle {
  scopeOptions: {
    groups: ProgressGroupFilterOption[];
    workouts: ProgressWorkoutFilterOption[];
  };
  /** Gera AiWorkoutExportData respeitando período e escopo selecionados */
  getExportData: (
    period: PeriodFilter,
    filters?: { groupId?: string | null; workoutId?: string | null }
  ) => AiWorkoutExportData;
  /** Sugestão de período inicial ao trocar para este dataset (ex.: custom range longo no worst) */
  overrideInitialPeriod?: PeriodFilter;
}

const MS_DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();

function buildSampleSessions(
  count: number,
  workoutName: string,
  notesOverride?: string
): AiExportSessionItem[] {
  const capped = Math.min(count, 25);
  return Array.from({ length: capped }, (_, idx) => {
    const startedAt = NOW - idx * 2 * MS_DAY - 55 * 60 * 1000;
    const endedAt = NOW - idx * 2 * MS_DAY;
    return {
      id: `fx-sess-${idx + 1}`,
      name: workoutName,
      startedAt,
      endedAt,
      durationMin: 52 + (idx % 18),
      totalVolumeKg: 6420 + idx * 140,
      validSetsCount: 16,
      exercises: [
        {
          exerciseId: 'fx-ex-1',
          name: 'Supino Reto com Barra',
          muscleGroup: 'Peito',
          equipment: 'Barra',
          restS: 120,
          note: notesOverride ?? (idx === 0 ? 'Última série bem controlada.' : null),
          supersetId: null,
          supersetType: null,
          sets: [
            {
              index: 1,
              weightKg: 80,
              reps: 8,
              rpe: 8,
              isWarmup: false,
              type: 'normal',
              dropPercent: null,
              techniqueConfig: null,
              subReps: null,
              isPrWeight: idx === 0,
              isPrVolume: false,
            },
          ],
        },
      ],
    };
  });
}

function buildBaseExportData(params: {
  sessionCount: number;
  durationDays: number;
  periodLabel: string;
  activeFilterLabel: string;
  workoutName?: string;
  notesOverride?: string;
}): AiWorkoutExportData {
  const {
    sessionCount,
    durationDays,
    periodLabel,
    activeFilterLabel,
    workoutName = 'Treino A — Peito e Tríceps',
    notesOverride,
  } = params;

  const prs: AiExportPrItem[] =
    sessionCount > 0
      ? [
          {
            exerciseName: 'Supino Reto com Barra',
            muscleGroup: 'Peito',
            equipment: 'Barra',
            weightKg: 90,
            reps: 6,
            date: NOW - MS_DAY,
            e1rmKg: 108,
            isPrWeight: true,
            isPrVolume: false,
          },
        ]
      : [];

  const muscleVolume: AiExportMuscleVolumeRow[] =
    sessionCount > 0
      ? [
          {
            muscleGroup: 'Peito',
            validSets: sessionCount * 7,
            avgSetsPerWeek: 10.5,
            volumeKg: sessionCount * 2800,
            percentOfTotal: 41,
          },
        ]
      : [];

  const exerciseProgression: AiExportExerciseProgressionRow[] =
    sessionCount > 0
      ? [
          {
            exerciseId: 'fx-ex-1',
            name: 'Supino Reto com Barra',
            muscleGroup: 'Peito',
            equipment: 'Barra',
            sessionCount,
            firstBestSet: { weightKg: 80, reps: 8, e1rmKg: 101.3 },
            lastBestSet: { weightKg: 90, reps: 6, e1rmKg: 108 },
            e1rmKg: 108,
            status: sessionCount === 1 ? '1 sessão' : 'Evoluindo',
          },
        ]
      : [];

  return {
    unit: 'kg',
    periodLabel,
    comparisonLabel: 'período anterior',
    startDateTs: NOW - durationDays * MS_DAY,
    endDateTs: NOW,
    durationDays,
    activeFilterLabel,
    sessionCount,
    avgFrequencyPerWeek: sessionCount > 0 ? 3.5 : 0,
    avgDurationMin: sessionCount > 0 ? 56 : 0,
    totalVolumeKg: sessionCount * 6840,
    totalValidSets: sessionCount * 16,
    previousPeriodVolumeKg: sessionCount > 0 ? sessionCount * 6200 : null,
    previousPeriodValidSets: sessionCount > 0 ? sessionCount * 15 : null,
    volumeDeltaPercent: sessionCount > 0 ? 10.3 : null,
    setsDeltaPercent: sessionCount > 0 ? 6.7 : null,
    prs,
    muscleVolume,
    exerciseProgression,
    e1rmTrends30d:
      sessionCount > 0
        ? [
            {
              exerciseId: 'fx-ex-1',
              name: 'Supino Reto com Barra',
              muscleGroup: 'Peito',
              equipment: 'Barra',
              sessionCount: Math.min(sessionCount, 6),
              startE1rmKg: 101.3,
              endE1rmKg: 108,
              peakE1rmKg: 108,
              deltaKg: 6.7,
              deltaPercent: 6.6,
              direction: 'up',
            },
          ]
        : [],
    weeklyMuscleSets:
      sessionCount > 0
        ? [
            {
              muscleGroup: 'Peito',
              validSets: 12,
              sessionCount: 2,
              volumeKg: 5400,
            },
          ]
        : [],
    stagnantExercises:
      sessionCount >= 3
        ? [
            {
              exerciseId: 'fx-ex-2',
              name: 'Elevação Lateral com Halteres',
              muscleGroup: 'Ombros',
              equipment: 'Halteres',
              consecutiveSessions: 3,
              lastBestSet: { weightKg: 12, reps: 12, e1rmKg: 16.8 },
              lastSessionDate: NOW - 2 * MS_DAY,
            },
          ]
        : [],
    sessions:
      sessionCount > 0 ? buildSampleSessions(sessionCount, workoutName, notesOverride) : [],
  };
}

const DEMO_GROUPS: ProgressGroupFilterOption[] = [
  { id: 'demo-g1', name: 'Push / Pull / Legs', isActive: true },
  { id: 'demo-g2', name: 'Upper / Lower', isActive: false },
  { id: 'demo-g3', name: 'Full Body 3x', isActive: false },
];

const DEMO_WORKOUTS: ProgressWorkoutFilterOption[] = [
  { id: 'demo-w1', groupId: 'demo-g1', name: 'Push (Peito, Ombro, Tríceps)' },
  { id: 'demo-w2', groupId: 'demo-g1', name: 'Pull (Costas, Bíceps)' },
  { id: 'demo-w3', groupId: 'demo-g1', name: 'Legs (Quadríceps, Posterior)' },
  { id: 'demo-w4', groupId: 'demo-g2', name: 'Upper A' },
];

const WORST_GROUPS: ProgressGroupFilterOption[] = [
  {
    id: 'worst-g1',
    // Excede maxLength=40 do formulário via importação/DB; hífen e diacríticos
    name: 'Periodização Ondulatória Diária — Hipertrofia & Força (Bloco Intensificação)',
    isActive: true,
  },
  {
    id: 'worst-g2',
    // Palavra composta sem espaços (53 chars)
    name: 'Ganzkörperkrafttrainingsprogramm-Intensivierung-2026',
    isActive: false,
  },
  {
    id: 'worst-g3',
    // Emoji ZWJ + colchetes
    name: '🏋🏽‍♀️ Treino Superior — Semana 12 [Deload]',
    isActive: false,
  },
  {
    id: 'worst-g4',
    // Nome de 1 letra
    name: 'A',
    isActive: false,
  },
  {
    id: 'worst-g5',
    // Diacríticos empilhados (Vietnamita) + RTL
    name: 'Đặng Thị Ngọc Hân — تمرين القوة العليا',
    isActive: false,
  },
  {
    id: 'worst-g6',
    // Conteúdo com sintaxe Markdown/HTML literal
    name: 'Treino **Foco** & <script>alert(1)</script>',
    isActive: false,
  },
];

const WORST_WORKOUTS: ProgressWorkoutFilterOption[] = [
  {
    id: 'worst-w1',
    groupId: 'worst-g1',
    name: 'Upper-Body-Push-Pull-Hypertrophy-Microcycle-4-Extended-Edition',
  },
  {
    id: 'worst-w2',
    groupId: 'worst-g1',
    name: 'B',
  },
  {
    id: 'worst-w3',
    groupId: 'worst-g2',
    name: 'Schwerpunkttraining-Oberkörper-Maximalkraft-Einheit-1',
  },
  {
    id: 'worst-w4',
    groupId: 'worst-g3',
    name: '👩🏽‍💻 Mobilidade & Core — Pós-Treino',
  },
];

const HUGE_GROUPS: ProgressGroupFilterOption[] = Array.from({ length: 1000 }, (_, i) => ({
  id: `huge-g-${i + 1}`,
  name:
    i === 0
      ? 'Periodização Ondulatória Diária — Grupo #0001'
      : `Bloco de Treino ${String(i + 1).padStart(4, '0')}`,
  isActive: i === 0,
}));

const HUGE_WORKOUTS: ProgressWorkoutFilterOption[] = Array.from({ length: 1000 }, (_, i) => ({
  id: `huge-w-${i + 1}`,
  groupId: 'huge-g-1',
  name: `Sessão Modelo ${String(i + 1).padStart(4, '0')} — Foco Composto`,
}));

export function getExportAiSummaryFixture(
  mode: Exclude<DevFixtureMode, 'live'>
): ExportAiSummaryFixtureBundle {
  if (mode === 'empty') {
    return {
      scopeOptions: { groups: [], workouts: [] },
      getExportData: () =>
        buildBaseExportData({
          sessionCount: 0,
          durationDays: 30,
          periodLabel: 'Últimos 30 dias',
          activeFilterLabel: 'Todos os treinos',
        }),
    };
  }

  if (mode === 'one') {
    return {
      scopeOptions: {
        groups: [{ id: 'one-g1', name: 'Treino Único', isActive: true }],
        workouts: [{ id: 'one-w1', groupId: 'one-g1', name: 'Full Body' }],
      },
      getExportData: () =>
        buildBaseExportData({
          sessionCount: 1,
          durationDays: 7,
          periodLabel: 'Últimos 7 dias',
          activeFilterLabel: 'Treino Único · Full Body',
          workoutName: 'Full Body',
        }),
    };
  }

  if (mode === 'worst') {
    return {
      scopeOptions: {
        groups: WORST_GROUPS,
        workouts: WORST_WORKOUTS,
      },
      overrideInitialPeriod: {
        startTs: NOW - 45 * MS_DAY,
        endTs: NOW,
        label: '01/10/2026 – 15/11/2026 (Ciclo Intensificação)',
      },
      getExportData: (period, filters) => {
        const grp = WORST_GROUPS.find((g) => g.id === filters?.groupId);
        const wrk = WORST_WORKOUTS.find((w) => w.id === filters?.workoutId);
        return buildBaseExportData({
          sessionCount: 1284,
          durationDays: 365,
          periodLabel:
            typeof period === 'object' ? period.label : `Período (${period})`,
          activeFilterLabel: grp
            ? wrk
              ? `${grp.name} · ${wrk.name}`
              : grp.name
            : 'Todos os treinos',
          workoutName: wrk?.name ?? WORST_WORKOUTS[0].name,
          notesOverride:
            'Observação longa com **markdown**, `código` e quebra\nde linha para testar sanitização.',
        });
      },
    };
  }

  if (mode === 'huge') {
    return {
      scopeOptions: {
        groups: HUGE_GROUPS,
        workouts: HUGE_WORKOUTS,
      },
      getExportData: (_period, filters) =>
        buildBaseExportData({
          sessionCount: 1284,
          durationDays: 365,
          periodLabel: 'Todo o histórico',
          activeFilterLabel: filters?.groupId ? 'Bloco selecionado' : 'Todos os treinos',
        }),
    };
  }

  // 'demo'
  return {
    scopeOptions: {
      groups: DEMO_GROUPS,
      workouts: DEMO_WORKOUTS,
    },
    getExportData: (_period, filters) => {
      const grp = DEMO_GROUPS.find((g) => g.id === filters?.groupId);
      const wrk = DEMO_WORKOUTS.find((w) => w.id === filters?.workoutId);
      return buildBaseExportData({
        sessionCount: 14,
        durationDays: 30,
        periodLabel: 'Últimos 30 dias',
        activeFilterLabel: grp
          ? wrk
            ? `${grp.name} · ${wrk.name}`
            : grp.name
          : 'Todos os treinos',
      });
    },
  };
}
