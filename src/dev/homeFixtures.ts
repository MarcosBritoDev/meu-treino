import type {
  HomeScreenData,
  RecommendedWorkoutExercise,
  WeekDayStatus,
} from '../domain/home';
import type { BreakUIDatasetKey } from './activeSessionFixtures';

function makeWeekDays(completedIndices: number[], todayIndex: number): WeekDayStatus[] {
  const labels = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  const baseDay = 24;
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  return labels.map((label, index) => ({
    index,
    label,
    dayOfMonth: ((baseDay + index - 1) % 31) + 1,
    isToday: index === todayIndex,
    hasCompletedWorkout: completedIndices.includes(index),
    startOfDay: now + (index - todayIndex) * dayMs,
    endOfDay: now + (index - todayIndex) * dayMs + dayMs - 1,
  }));
}

function makeDemoFixture(): HomeScreenData {
  return {
    greeting: 'Bom dia',
    formattedDate: 'Quinta-feira, 24 de outubro',
    userName: 'Marcos',
    hasActiveGroup: true,
    hasWorkouts: true,
    activeSession: null,
    recommendedWorkout: {
      id: 'demo_w_push',
      groupId: 'demo_grp_ppl',
      groupName: 'PPL',
      name: 'Push A',
      targetMuscles: 'Peito, ombros e braços',
      cycleIndex: 1,
      cycleTotal: 3,
      exerciseCount: 5,
      totalSets: 18,
      estimatedDurationMin: 46,
      summaryText: '18 séries · ~46 min',
      exercises: [
        {
          name: 'Supino inclinado com halteres',
          warmupCount: 1,
          otherCount: 3,
          setsSummary: '1 aquec + 3 séries',
          itemText: 'Supino inclinado com halteres — 1 aquec + 3 séries',
        },
        {
          name: 'Desenvolvimento militar',
          warmupCount: 0,
          otherCount: 4,
          setsSummary: '4 séries',
          itemText: 'Desenvolvimento militar — 4 séries',
        },
        {
          name: 'Elevação lateral',
          warmupCount: 0,
          otherCount: 4,
          setsSummary: '4 séries',
          itemText: 'Elevação lateral — 4 séries',
        },
        {
          name: 'Crucifixo na polia',
          warmupCount: 0,
          otherCount: 3,
          setsSummary: '3 séries',
          itemText: 'Crucifixo na polia — 3 séries',
        },
        {
          name: 'Tríceps corda',
          warmupCount: 0,
          otherCount: 3,
          setsSummary: '3 séries',
          itemText: 'Tríceps corda — 3 séries',
        },
      ],
    },
    weekStatus: {
      completedCount: 3,
      frequencyGoal: 5,
      days: makeWeekDays([0, 1, 3], 3),
    },
    lastCompletedSession: {
      id: 'demo_sess_last',
      workoutId: 'demo_w_legs',
      name: 'Legs A',
      relativeDate: 'Ontem · 23/10',
      totalVolumeText: '12.450 kg',
      durationMin: 54,
      totalSets: 19,
    },
  };
}

function makeWorstFixture(): HomeScreenData {
  return {
    greeting: 'Boa noite',
    formattedDate: 'Quarta-feira, 30 de setembro',
    // Nome realista longo com hífen e diacríticos (31 chars; DB sem limite, SettingsScreen maxLength=30)
    userName: 'Aleksandra Wiśniewska-Kowalczyk',
    hasActiveGroup: true,
    hasWorkouts: true,
    activeSession: null,
    recommendedWorkout: {
      id: 'worst_w_1',
      groupId: 'worst_grp_1',
      // Excede maxLength=40 do formulário via importação/DB (sem limite no SQLite)
      groupName: 'Hipertrofia Periodizada Push/Pull/Legs Avançado (Bloco de Força)',
      name: 'Superiores A — Peito, Ombros e Tríceps (Força Máxima + Hipertrofia)',
      targetMuscles: 'Peito, costas, pernas, ombros, braços e abdômen',
      cycleIndex: 12,
      cycleTotal: 14,
      // Números grandes sem formatação pt-BR nem rollup de duração
      exerciseCount: 18,
      totalSets: 1284,
      estimatedDurationMin: 1284,
      summaryText: '1284 séries · ~1284 min',
      exercises: [
        {
          name: 'Supino Inclinado Unilateral na Máquina Articulada (Pegada Neutra)',
          warmupCount: 2,
          otherCount: 4,
          setsSummary: '2 aquec + 4 séries',
          itemText: 'Supino Inclinado Unilateral na Máquina Articulada — 2 aquec + 4 séries',
        },
        {
          name: 'Đặng Thị Ngọc Hân — Desenvolvimento Arnold com Rotação Completa',
          warmupCount: 0,
          otherCount: 4,
          setsSummary: '4 séries',
          itemText: 'Đặng Thị Ngọc Hân — Desenvolvimento Arnold — 4 séries',
        },
        {
          name: 'Elevação Lateral na Polia Baixa Unilateral',
          warmupCount: 0,
          otherCount: 4,
          setsSummary: '4 séries',
          itemText: 'Elevação Lateral na Polia Baixa Unilateral — 4 séries',
        },
        {
          name: 'Tríceps Francês Bilateral com Halteres',
          warmupCount: 0,
          otherCount: 4,
          setsSummary: '4 séries',
          itemText: 'Tríceps Francês Bilateral com Halteres — 4 séries',
        },
      ],
    },
    weekStatus: {
      completedCount: 7,
      // home.ts não aplica clamp 1..7 em frequency_days (diferente de progress.ts)
      frequencyGoal: 12,
      days: makeWeekDays([0, 1, 2, 3, 4, 5, 6], 6),
    },
    lastCompletedSession: {
      id: 'worst_sess_last',
      workoutId: 'worst_w_prev',
      name: 'Inferiores B — Posterior de Coxa, Glúteos e Panturrilha Pesado',
      relativeDate: 'Ontem · 29/09',
      totalVolumeText: '1.234.567 kg',
      durationMin: 1284,
      totalSets: 1284,
    },
  };
}

function makeEmptyFixture(): HomeScreenData {
  return {
    greeting: 'Boa tarde',
    formattedDate: 'Segunda-feira, 14 de dezembro',
    // Espaços em branco: truthy no fallback `data?.userName || 'Atleta'` -> "Boa tarde,    "
    userName: '   ',
    hasActiveGroup: false,
    hasWorkouts: false,
    activeSession: null,
    recommendedWorkout: null,
    weekStatus: {
      completedCount: 0,
      frequencyGoal: 5,
      days: makeWeekDays([], 0),
    },
    lastCompletedSession: null,
  };
}

function makeOneFixture(): HomeScreenData {
  return {
    greeting: 'Bom dia',
    formattedDate: 'Domingo, 1 de março',
    // Nome curto realista de 2 letras
    userName: 'Jo',
    hasActiveGroup: true,
    hasWorkouts: true,
    activeSession: null,
    recommendedWorkout: {
      id: 'one_w_1',
      groupId: 'one_grp_1',
      name: 'A',
      groupName: 'A',
      targetMuscles: 'Peito',
      cycleIndex: 1,
      cycleTotal: 1,
      // Todos os contadores em 1 para expor pluralização hardcoded
      exerciseCount: 1,
      totalSets: 1,
      estimatedDurationMin: 1,
      summaryText: '1 séries · ~1 min',
      exercises: [
        {
          name: 'Supino reto',
          warmupCount: 0,
          otherCount: 1,
          setsSummary: '1 série',
          itemText: 'Supino reto — 1 série',
        },
      ],
    },
    weekStatus: {
      completedCount: 1,
      frequencyGoal: 1,
      days: makeWeekDays([0], 0),
    },
    lastCompletedSession: {
      id: 'one_sess_1',
      workoutId: 'one_w_1',
      name: 'A',
      relativeDate: 'Hoje · 01/03',
      totalVolumeText: '1 kg',
      durationMin: 1,
      totalSets: 1,
    },
  };
}

function makeHugeFixture(): HomeScreenData {
  const exercises: RecommendedWorkoutExercise[] = Array.from({ length: 1000 }, (_, i) => ({
    name: `Exercício ${i + 1} — Variação Composta`,
    warmupCount: i % 3 === 0 ? 1 : 0,
    otherCount: 3,
    setsSummary: '3 séries',
    itemText: `Exercício ${i + 1} — 3 séries`,
  }));

  return {
    greeting: 'Boa noite',
    formattedDate: 'Sexta-feira, 31 de dezembro',
    userName: 'Christopher Alexander Montgomery III',
    hasActiveGroup: true,
    hasWorkouts: true,
    activeSession: null,
    recommendedWorkout: {
      id: 'huge_w_1',
      groupId: 'huge_grp_1',
      groupName: 'Ciclo Anual Completo (1.000 treinos)',
      name: 'Treino 500 — Full Body Maratona de Volume',
      targetMuscles: 'Peito, costas, pernas, ombros, braços e abdômen',
      // 1.000 segmentos em cycleBarRow (Array.from({ length: cycleTotal }))
      cycleIndex: 500,
      cycleTotal: 1000,
      exerciseCount: 1000,
      totalSets: 4000,
      estimatedDurationMin: 3600,
      summaryText: '4000 séries · ~3600 min',
      exercises,
    },
    weekStatus: {
      completedCount: 7,
      frequencyGoal: 7,
      days: makeWeekDays([0, 1, 2, 3, 4, 5, 6], 4),
    },
    lastCompletedSession: {
      id: 'huge_sess_last',
      workoutId: 'huge_w_499',
      name: 'Treino 499 — Full Body Maratona de Volume',
      relativeDate: 'Ontem · 30/12',
      totalVolumeText: '9.876.543 kg',
      durationMin: 1284,
      totalSets: 4000,
    },
  };
}

const CACHE: Partial<Record<BreakUIDatasetKey, HomeScreenData>> = {};

export function getHomeFixture(key: BreakUIDatasetKey): HomeScreenData {
  if (!CACHE[key]) {
    switch (key) {
      case 'demo':
        CACHE[key] = makeDemoFixture();
        break;
      case 'worst':
        CACHE[key] = makeWorstFixture();
        break;
      case 'empty':
        CACHE[key] = makeEmptyFixture();
        break;
      case 'one':
        CACHE[key] = makeOneFixture();
        break;
      case 'huge':
        CACHE[key] = makeHugeFixture();
        break;
    }
  }
  return CACHE[key]!;
}
