import type {
  InProgressSessionInfo,
  WorkoutGroupDetail,
  WorkoutItemDetail,
  WorkoutSummaryResult,
} from '../db/workouts';
import type { BreakUIDatasetKey } from './activeSessionFixtures';

export interface WorkoutsScreenFixture {
  summary: WorkoutSummaryResult;
  conflictSession: InProgressSessionInfo | null;
}

function makeDemoFixture(): WorkoutsScreenFixture {
  const groups: WorkoutGroupDetail[] = [
    {
      id: 'demo_grp_ppl',
      name: 'PPL',
      description: 'Push / Pull / Legs focada em progressão linear e controle de volume.',
      frequencyDays: 6,
      frequencyText: '6 dias por semana',
      position: 0,
      isActive: true,
      badge: 'Ativo',
      workoutCount: 3,
      totalEstimatedMin: 138,
      workouts: [
        {
          id: 'demo_w_push',
          groupId: 'demo_grp_ppl',
          code: 'A-1',
          name: 'Push A',
          position: 0,
          exerciseCount: 5,
          totalSets: 18,
          estimatedDurationMin: 46,
          targetMuscles: 'Peito, ombros e braços',
          previewExercises: 'Supino inclinado — 4 séries',
          isNext: true,
        },
        {
          id: 'demo_w_pull',
          groupId: 'demo_grp_ppl',
          code: 'A-2',
          name: 'Pull A',
          position: 1,
          exerciseCount: 5,
          totalSets: 17,
          estimatedDurationMin: 44,
          targetMuscles: 'Costas e braços',
          previewExercises: 'Puxada alta — 4 séries',
          isNext: false,
        },
        {
          id: 'demo_w_legs',
          groupId: 'demo_grp_ppl',
          code: 'A-3',
          name: 'Legs A',
          position: 2,
          exerciseCount: 5,
          totalSets: 19,
          estimatedDurationMin: 48,
          targetMuscles: 'Pernas',
          previewExercises: 'Agachamento livre — 4 séries',
          isNext: false,
        },
      ],
    },
    {
      id: 'demo_grp_ul',
      name: 'Upper / Lower',
      description: 'Membros superiores e inferiores alternados com descanso ativo.',
      frequencyDays: 4,
      frequencyText: '4 dias por semana',
      position: 1,
      isActive: false,
      badge: 'Secundário',
      workoutCount: 2,
      totalEstimatedMin: 92,
      workouts: [
        {
          id: 'demo_w_upper',
          groupId: 'demo_grp_ul',
          code: 'B-1',
          name: 'Upper A',
          position: 0,
          exerciseCount: 6,
          totalSets: 18,
          estimatedDurationMin: 48,
          targetMuscles: 'Peito, costas e ombros',
          previewExercises: 'Supino reto — 4 séries',
        },
        {
          id: 'demo_w_lower',
          groupId: 'demo_grp_ul',
          code: 'B-2',
          name: 'Lower A',
          position: 1,
          exerciseCount: 5,
          totalSets: 16,
          estimatedDurationMin: 44,
          targetMuscles: 'Pernas e abdômen',
          previewExercises: 'Leg press 45° — 4 séries',
        },
      ],
    },
    {
      id: 'demo_grp_fb',
      name: 'Fullbody 3x',
      description: 'Treino de corpo inteiro com foco em compostos básicos.',
      frequencyDays: 3,
      frequencyText: '3 dias por semana',
      position: 2,
      isActive: false,
      badge: 'Manutenção',
      workoutCount: 3,
      totalEstimatedMin: 120,
      workouts: [
        {
          id: 'demo_w_fb1',
          groupId: 'demo_grp_fb',
          code: 'C-1',
          name: 'Fullbody A',
          position: 0,
          exerciseCount: 6,
          totalSets: 18,
          estimatedDurationMin: 40,
          targetMuscles: 'Peito, costas e pernas',
          previewExercises: 'Agachamento — 3 séries',
        },
        {
          id: 'demo_w_fb2',
          groupId: 'demo_grp_fb',
          code: 'C-2',
          name: 'Fullbody B',
          position: 1,
          exerciseCount: 6,
          totalSets: 18,
          estimatedDurationMin: 40,
          targetMuscles: 'Ombros, pernas e braços',
          previewExercises: 'Terra romeno — 3 séries',
        },
        {
          id: 'demo_w_fb3',
          groupId: 'demo_grp_fb',
          code: 'C-3',
          name: 'Fullbody C',
          position: 2,
          exerciseCount: 6,
          totalSets: 18,
          estimatedDurationMin: 40,
          targetMuscles: 'Peito, costas e abdômen',
          previewExercises: 'Supino inclinado — 3 séries',
        },
      ],
    },
  ];

  return {
    summary: {
      totalGroups: groups.length,
      totalWorkouts: 8,
      groups,
    },
    conflictSession: null,
  };
}

function makeWorstFixture(): WorkoutsScreenFixture {
  const activeWorkouts: WorkoutItemDetail[] = [
    {
      id: 'worst_w_1',
      groupId: 'worst_grp_active',
      code: 'A-1',
      // Nome longo que excede maxLength=40 via duplicateWorkout + músculos longos + isNext badge
      name: 'Push A — Peitoral Superior, Deltoides e Tríceps (Cópia)',
      position: 0,
      exerciseCount: 12,
      totalSets: 48,
      estimatedDurationMin: 145,
      targetMuscles: 'Peito, costas, pernas, ombros, braços e abdômen',
      previewExercises: 'Supino reto — 4 séries',
      isNext: true,
    },
    {
      id: 'worst_w_2',
      groupId: 'worst_grp_active',
      code: 'A-2',
      // Nome de 1 letra + contagens exatas de 1 (plural/singular)
      name: 'J',
      position: 1,
      exerciseCount: 1,
      totalSets: 1,
      estimatedDurationMin: 1,
      targetMuscles: 'Geral',
      previewExercises: 'Agachamento — 1 série',
      isNext: false,
    },
    {
      id: 'worst_w_3',
      groupId: 'worst_grp_active',
      code: 'A-3',
      // Palavra composta alemã sem espaços (41 chars) + 0 exercícios e 0 séries
      name: 'BrustdrückenLanghantelübungenHypertrophie',
      position: 2,
      exerciseCount: 0,
      totalSets: 0,
      estimatedDurationMin: 1,
      targetMuscles: 'Ombro anterior e Costas superiores',
      previewExercises: '',
      isNext: false,
    },
    {
      id: 'worst_w_4',
      groupId: 'worst_grp_active',
      code: 'A-4',
      // Emoji + ZWJ sequence + RTL árabe + contagens grandes sem separador de milhar
      name: '🦊 Fox & 👩🏽‍💻 Priya — نور الهدى عبد الرحمن',
      position: 3,
      exerciseCount: 1284,
      totalSets: 12840,
      estimatedDurationMin: 1284,
      targetMuscles: 'Peito, ombros, braços, costas, pernas e abdômen',
      previewExercises: 'Remada curvada — 1284 séries',
      isNext: false,
    },
    {
      id: 'worst_w_5',
      groupId: 'worst_grp_active',
      code: 'A-5',
      // Nome só com espaços (título colapsado / ponto órfão nos músculos)
      name: '   ',
      position: 4,
      exerciseCount: 2,
      totalSets: 6,
      estimatedDurationMin: 24,
      targetMuscles: 'Costas',
      previewExercises: 'Puxada frontal — 3 séries',
      isNext: false,
    },
  ];

  const groups: WorkoutGroupDetail[] = [
    {
      id: 'worst_grp_active',
      // Nome longo com hífen, diacríticos poloneses e sufixos de cópia (excede 40 chars do form)
      name: 'Aleksandra Wiśniewska-Kowalczyk — Periodização Ondulatória (Cópia) (Cópia)',
      // Diacríticos vietnamitas empilhados + quebra de linha + escaping literal
      description:
        'Linha 1: Bloco Đặng Thị Ngọc Hân — controle excêntrico 3-1-1-0.\nLinha 2: Manter RIR 1-2 e validar <script>alert(1)</script> &amp; **negrito** sem interpretar.',
      frequencyDays: 6,
      frequencyText: '6 dias por semana',
      position: 0,
      isActive: true,
      badge: 'Ativo',
      workoutCount: activeWorkouts.length,
      totalEstimatedMin: 1455,
      workouts: activeWorkouts,
    },
    {
      id: 'worst_grp_inactive_1',
      // Diacríticos empilhados + palavra alemã sem espaços + description null (duplica nome no resumo) + workoutCount=1 ("1 treinos")
      name: 'Đặng Thị Ngọc Hân — Benachrichtigungseinstellungen',
      description: null,
      frequencyDays: 1,
      frequencyText: '1 dias por semana',
      position: 1,
      isActive: false,
      badge: 'Invitation expired 12 days ago / Manutenção prolongada',
      workoutCount: 1,
      totalEstimatedMin: 45,
      workouts: [
        {
          id: 'worst_w_in1_1',
          groupId: 'worst_grp_inactive_1',
          code: 'B-1',
          name: 'Treino Único — Fullbody com foco em hipertrofia máxima (Cópia)',
          position: 0,
          exerciseCount: 5,
          totalSets: 15,
          estimatedDurationMin: 45,
          targetMuscles: 'Peito, costas, pernas e ombros',
          previewExercises: 'Supino reto — 3 séries',
        },
      ],
    },
    {
      id: 'worst_grp_inactive_2',
      // Badge de 1 letra + descrição com newline em linha única (trunca contagem e duração!) + 0 treinos
      name: '🦊 Upper / Lower — 👩🏽‍💻 Bloco de Força',
      description: 'Linha 1: Foco em força máxima.\nLinha 2: <script>alert(1)</script> &amp; **negrito**',
      frequencyDays: null,
      frequencyText: '0 treinos',
      position: 2,
      isActive: false,
      badge: 'A',
      workoutCount: 0,
      totalEstimatedMin: 1,
      workouts: [],
    },
    {
      id: 'worst_grp_inactive_3',
      // RTL + tradução longa (30% maior) + números grandes sem formatação
      name: 'نور الهدى عبد الرحمن — تقسيم الدفع والسحب',
      description:
        'Paramètres de confidentialité et de sécurité — descrição estendida em tradução com volume acumulado.',
      frequencyDays: 5,
      frequencyText: '5 dias por semana',
      position: 3,
      isActive: false,
      badge: 'Secundário',
      workoutCount: 1284,
      totalEstimatedMin: 1284,
      workouts: [
        {
          id: 'worst_w_in3_1',
          groupId: 'worst_grp_inactive_3',
          code: 'D-1',
          name: 'Konstantin Oberhauser-Wettstein',
          position: 0,
          exerciseCount: 8,
          totalSets: 24,
          estimatedDurationMin: 65,
          targetMuscles: 'Costas e braços',
          previewExercises: 'Barra fixa — 4 séries',
        },
      ],
    },
  ];

  return {
    summary: {
      totalGroups: groups.length,
      totalWorkouts: 1290,
      groups,
    },
    conflictSession: {
      id: 'worst_conflict_sess',
      nameSnapshot:
        'Aleksandra Wiśniewska-Kowalczyk — Sessão de Hipertrofia Máxima & Periodização (Semana 12)',
      startedAt: Date.now() - 1284 * 3600 * 1000,
      workoutId: 'worst_w_1',
    },
  };
}

function makeEmptyFixture(): WorkoutsScreenFixture {
  return {
    summary: {
      totalGroups: 0,
      totalWorkouts: 0,
      groups: [],
    },
    conflictSession: null,
  };
}

function makeOneFixture(): WorkoutsScreenFixture {
  const onlyWorkout: WorkoutItemDetail = {
    id: 'one_w_1',
    groupId: 'one_grp_1',
    code: 'A-1',
    name: 'Treino Único',
    position: 0,
    exerciseCount: 1,
    totalSets: 1,
    estimatedDurationMin: 1,
    targetMuscles: 'Peito',
    previewExercises: 'Supino reto — 1 série',
    isNext: true,
  };

  return {
    summary: {
      totalGroups: 1,
      totalWorkouts: 1,
      groups: [
        {
          id: 'one_grp_1',
          name: 'Rotina Única',
          description: '1 dia por semana',
          frequencyDays: 1,
          frequencyText: '1 dias por semana',
          position: 0,
          isActive: true,
          badge: 'Ativo',
          workoutCount: 1,
          totalEstimatedMin: 1,
          workouts: [onlyWorkout],
        },
      ],
    },
    conflictSession: null,
  };
}

function makeHugeFixture(): WorkoutsScreenFixture {
  const activeWorkouts: WorkoutItemDetail[] = [];
  for (let i = 0; i < 20; i++) {
    activeWorkouts.push({
      id: `huge_active_w_${i + 1}`,
      groupId: 'huge_grp_active',
      code: `A-${i + 1}`,
      name: `Ficha ${i + 1} — Rotina de Alto Volume`,
      position: i,
      exerciseCount: 6,
      totalSets: 20,
      estimatedDurationMin: 55,
      targetMuscles: 'Peito, ombros e braços',
      previewExercises: 'Supino reto — 4 séries',
      isNext: i === 0,
    });
  }

  const groups: WorkoutGroupDetail[] = [
    {
      id: 'huge_grp_active',
      name: 'Bloco Principal (20 fichas)',
      description: 'Stress test de lista não virtualizada com 1.001 grupos e 1.020 fichas.',
      frequencyDays: 6,
      frequencyText: '6 dias por semana',
      position: 0,
      isActive: true,
      badge: 'Ativo',
      workoutCount: activeWorkouts.length,
      totalEstimatedMin: 1100,
      workouts: activeWorkouts,
    },
  ];

  for (let g = 1; g <= 1000; g++) {
    const workoutId = `huge_w_${g}`;
    groups.push({
      id: `huge_grp_${g}`,
      name: `Divisão ${g} — Ciclo Periodizado`,
      description: g % 2 === 0 ? `Mesociclo ${g} de hipertrofia` : null,
      frequencyDays: (g % 4) + 3,
      frequencyText: `${(g % 4) + 3} dias por semana`,
      position: g,
      isActive: false,
      badge: g % 3 === 0 ? 'Manutenção' : 'Secundário',
      workoutCount: 1,
      totalEstimatedMin: 45,
      workouts: [
        {
          id: workoutId,
          groupId: `huge_grp_${g}`,
          code: `G-${g}`,
          name: `Treino ${g}`,
          position: 0,
          exerciseCount: 5,
          totalSets: 15,
          estimatedDurationMin: 45,
          targetMuscles: 'Geral',
          previewExercises: 'Agachamento — 3 séries',
        },
      ],
    });
  }

  return {
    summary: {
      totalGroups: groups.length,
      totalWorkouts: 1020,
      groups,
    },
    conflictSession: null,
  };
}

export function getWorkoutsFixture(key: BreakUIDatasetKey): WorkoutsScreenFixture {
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
