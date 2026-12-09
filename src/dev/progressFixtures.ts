import {
  isCustomDateRange,
  type DayBarItem,
  type PRItem,
  type PeriodFilter,
  type ProgressScreenData,
  type SessionHistoryItem,
  type StrengthProgressionItem,
} from '../db/progress';
import { ALL_MUSCLES, EQUIPMENTS } from '../domain/exerciseCatalog';
import { getCurrentWeekDays } from '../domain/home';
import { calcVolumeDeltaPercent, type MuscleDistributionItem } from '../domain/progressMath';
import type { BreakUIDatasetKey } from './activeSessionFixtures';

const MS_HOUR = 60 * 60 * 1000;
const MS_DAY = 24 * MS_HOUR;

function resolvePeriodWindow(period: PeriodFilter, referenceDate: Date) {
  const now = referenceDate.getTime();

  if (isCustomDateRange(period)) {
    const diffDays = Math.max(1, Math.round((period.endTs - period.startTs) / MS_DAY));
    return {
      startTs: period.startTs,
      endTs: period.endTs,
      prevStartTs: period.startTs - diffDays * MS_DAY,
      prevEndTs: period.startTs,
      periodComparisonLabel: `${diffDays}d ant.`,
    };
  }

  if (period === '7d') {
    return {
      startTs: now - 7 * MS_DAY,
      endTs: now,
      prevStartTs: now - 14 * MS_DAY,
      prevEndTs: now - 7 * MS_DAY,
      periodComparisonLabel: '7d ant.',
    };
  }

  if (period === '30d') {
    return {
      startTs: now - 30 * MS_DAY,
      endTs: now,
      prevStartTs: now - 60 * MS_DAY,
      prevEndTs: now - 30 * MS_DAY,
      periodComparisonLabel: '30d ant.',
    };
  }

  if (period === '90d') {
    return {
      startTs: now - 90 * MS_DAY,
      endTs: now,
      prevStartTs: now - 180 * MS_DAY,
      prevEndTs: now - 90 * MS_DAY,
      periodComparisonLabel: '90d ant.',
    };
  }

  return {
    startTs: null,
    endTs: null,
    prevStartTs: null,
    prevEndTs: null,
    periodComparisonLabel: null,
  };
}

function buildWeeklyBars(
  sessions: SessionHistoryItem[],
  referenceDate: Date
): DayBarItem[] {
  const weekDays = getCurrentWeekDays(referenceDate);
  return weekDays.map((wd) => {
    const daysSessions = sessions.filter((sess) => {
      const time = sess.endedAt || sess.startedAt;
      return time >= wd.startOfDay && time <= wd.endOfDay;
    });
    const dayVol = daysSessions.reduce((acc, curr) => acc + curr.volumeKg, 0);
    const dayDur = daysSessions.reduce((acc, curr) => acc + curr.durationMin, 0);
    const dayName =
      daysSessions.length > 0
        ? daysSessions.map((s) => s.name).join(', ')
        : 'Descanso';

    return {
      index: wd.index,
      label: wd.label,
      dayOfMonth: wd.dayOfMonth,
      volumeKg: dayVol,
      isToday: wd.isToday,
      hasWorkout: daysSessions.length > 0,
      workoutName: dayName,
      durationMin: dayDur,
    };
  });
}

function makeEmptyFixture(referenceDate: Date): ProgressScreenData {
  return {
    unit: 'kg',
    sessions: [],
    prs: [],
    weeklyBars: buildWeeklyBars([], referenceDate),
    frequencyGoal: 3,
    weeklyStreak: 0,
    periodVolumeKg: 0,
    previousPeriodVolumeKg: null,
    previousPeriodWorkoutCount: 0,
    volumeDeltaPercent: null,
    periodComparisonLabel: null,
    periodValidSetsCount: 0,
    periodDurationMin: 0,
    periodWorkoutCount: 0,
    muscleDistribution: [],
    strengthProgression: [],
  };
}

function makeOneFixture(period: PeriodFilter, referenceDate: Date): ProgressScreenData {
  const now = referenceDate.getTime();
  const sessionTime = now - 2 * MS_HOUR;

  const sessions: SessionHistoryItem[] = [
    {
      id: 'one_sess_1',
      name: 'Treino Único',
      startedAt: sessionTime - 1 * 60 * 1000,
      endedAt: sessionTime,
      durationMin: 1,
      volumeKg: 100,
      hasPr: true,
    },
  ];

  const window = resolvePeriodWindow(period, referenceDate);
  const inPeriod =
    (window.startTs === null || sessionTime >= window.startTs) &&
    (window.endTs === null || sessionTime <= window.endTs);

  const prs: PRItem[] = [
    {
      exerciseId: 'one_ex_1',
      exerciseName: 'Supino reto com barra',
      muscleGroup: 'Peito',
      equipment: 'Barra',
      weight: 100,
      reps: 1,
      date: sessionTime,
      e1rmKg: 100,
    },
  ];

  return {
    unit: 'kg',
    sessions,
    prs,
    weeklyBars: buildWeeklyBars(sessions, referenceDate),
    frequencyGoal: 1,
    weeklyStreak: 1,
    periodVolumeKg: inPeriod ? 100 : 0,
    previousPeriodVolumeKg: window.prevStartTs !== null ? 0 : null,
    previousPeriodWorkoutCount: 0,
    volumeDeltaPercent: null,
    periodComparisonLabel: window.periodComparisonLabel,
    periodValidSetsCount: inPeriod ? 1 : 0,
    periodDurationMin: inPeriod ? 1 : 0,
    periodWorkoutCount: inPeriod ? 1 : 0,
    muscleDistribution: inPeriod
      ? [
          {
            muscle: 'Peito',
            sets: 1,
            primarySets: 1,
            secondarySets: 0,
          },
        ]
      : [],
    // Evolução de força exige >= 2 sessões no mesmo exercício
    strengthProgression: [],
  };
}

function makeDemoFixture(period: PeriodFilter, referenceDate: Date): ProgressScreenData {
  const now = referenceDate.getTime();
  const weekDays = getCurrentWeekDays(referenceDate);
  const todayIdx = Math.max(0, weekDays.findIndex((d) => d.isToday));

  const sessions: SessionHistoryItem[] = [
    {
      id: 'demo_sess_1',
      name: 'Push A',
      startedAt: now - 3 * MS_HOUR,
      endedAt: now - 2 * MS_HOUR - 12 * 60 * 1000,
      durationMin: 48,
      volumeKg: 6420,
      hasPr: true,
    },
    {
      id: 'demo_sess_2',
      name: 'Pull A',
      startedAt: (weekDays[Math.max(0, todayIdx - 1)]?.startOfDay ?? now - MS_DAY) + 18 * MS_HOUR,
      endedAt: (weekDays[Math.max(0, todayIdx - 1)]?.startOfDay ?? now - MS_DAY) + 18 * MS_HOUR + 52 * 60 * 1000,
      durationMin: 52,
      volumeKg: 7180,
      hasPr: false,
    },
    {
      id: 'demo_sess_3',
      name: 'Legs A',
      startedAt: now - 3 * MS_DAY,
      endedAt: now - 3 * MS_DAY + 58 * 60 * 1000,
      durationMin: 58,
      volumeKg: 9350,
      hasPr: true,
    },
    {
      id: 'demo_sess_4',
      name: 'Push A',
      startedAt: now - 8 * MS_DAY,
      endedAt: now - 8 * MS_DAY + 45 * 60 * 1000,
      durationMin: 45,
      volumeKg: 6050,
      hasPr: false,
    },
    {
      id: 'demo_sess_5',
      name: 'Pull A',
      startedAt: now - 10 * MS_DAY,
      endedAt: now - 10 * MS_DAY + 50 * 60 * 1000,
      durationMin: 50,
      volumeKg: 6890,
      hasPr: false,
    },
    {
      id: 'demo_sess_6',
      name: 'Legs A',
      startedAt: now - 12 * MS_DAY,
      endedAt: now - 12 * MS_DAY + 55 * 60 * 1000,
      durationMin: 55,
      volumeKg: 8740,
      hasPr: false,
    },
    {
      id: 'demo_sess_7',
      name: 'Push A',
      startedAt: now - 24 * MS_DAY,
      endedAt: now - 24 * MS_DAY + 46 * 60 * 1000,
      durationMin: 46,
      volumeKg: 5900,
      hasPr: false,
    },
    {
      id: 'demo_sess_8',
      name: 'Pull A',
      startedAt: now - 42 * MS_DAY,
      endedAt: now - 42 * MS_DAY + 49 * 60 * 1000,
      durationMin: 49,
      volumeKg: 6500,
      hasPr: true,
    },
  ];

  const window = resolvePeriodWindow(period, referenceDate);
  const periodSessions = sessions.filter((s) => {
    if (window.startTs !== null && s.endedAt < window.startTs) return false;
    if (window.endTs !== null && s.endedAt > window.endTs) return false;
    return true;
  });

  const periodVolumeKg = periodSessions.reduce((acc, s) => acc + s.volumeKg, 0);
  const periodDurationMin = periodSessions.reduce((acc, s) => acc + s.durationMin, 0);
  const periodWorkoutCount = periodSessions.length;
  const periodValidSetsCount = periodWorkoutCount * 16;

  let previousPeriodVolumeKg: number | null = null;
  let previousPeriodWorkoutCount = 0;
  let volumeDeltaPercent: number | null = null;
  if (window.prevStartTs !== null && window.prevEndTs !== null) {
    const prevSessions = sessions.filter(
      (s) => s.endedAt >= window.prevStartTs! && s.endedAt < window.prevEndTs!
    );
    previousPeriodWorkoutCount = prevSessions.length;
    previousPeriodVolumeKg = prevSessions.reduce((acc, s) => acc + s.volumeKg, 0);
    volumeDeltaPercent = calcVolumeDeltaPercent(periodVolumeKg, previousPeriodVolumeKg);
  }

  const multiplier = Math.max(1, periodWorkoutCount);
  const muscleDistribution: MuscleDistributionItem[] =
    periodWorkoutCount === 0
      ? []
      : [
          { muscle: 'Peito', sets: 4 * multiplier, primarySets: 4 * multiplier, secondarySets: 0 },
          { muscle: 'Quadríceps', sets: 4 * multiplier, primarySets: 4 * multiplier, secondarySets: 0 },
          { muscle: 'Dorsais', sets: 3.5 * multiplier, primarySets: 3 * multiplier, secondarySets: 0.5 * multiplier },
          { muscle: 'Ombro anterior', sets: 2.5 * multiplier, primarySets: 1 * multiplier, secondarySets: 1.5 * multiplier },
          { muscle: 'Tríceps', sets: 2 * multiplier, primarySets: 1 * multiplier, secondarySets: 1 * multiplier },
          { muscle: 'Bíceps', sets: 1.5 * multiplier, primarySets: 1 * multiplier, secondarySets: 0.5 * multiplier },
        ];

  const strengthProgression: StrengthProgressionItem[] = [
    {
      exerciseId: 'demo_ex_supino',
      name: 'Supino reto com barra',
      muscleGroup: 'Peito',
      equipment: 'Barra',
      currentE1rmKg: 104.5,
      deltaKg: 4.5,
      currentBrzycki1rmKg: 102.4,
      brzyckiDeltaKg: 4.4,
      bestWeightKg: 82.5,
      bestReps: 8,
      sessionCount: 6,
      history: [
        { sessionId: 'demo-s1', date: now - 35 * MS_DAY, epley1rmKg: 100.0, brzycki1rmKg: 98.0, bestWeightKg: 80, bestReps: 8 },
        { sessionId: 'demo-s2', date: now - 28 * MS_DAY, epley1rmKg: 101.2, brzycki1rmKg: 99.1, bestWeightKg: 80, bestReps: 8 },
        { sessionId: 'demo-s3', date: now - 21 * MS_DAY, epley1rmKg: 102.5, brzycki1rmKg: 100.5, bestWeightKg: 82.5, bestReps: 7 },
        { sessionId: 'demo-s4', date: now - 14 * MS_DAY, epley1rmKg: 103.3, brzycki1rmKg: 101.2, bestWeightKg: 82.5, bestReps: 8 },
        { sessionId: 'demo-s5', date: now - 7 * MS_DAY, epley1rmKg: 104.5, brzycki1rmKg: 102.4, bestWeightKg: 82.5, bestReps: 8 },
      ],
    },
    {
      exerciseId: 'demo_ex_agachamento',
      name: 'Agachamento livre com barra',
      muscleGroup: 'Quadríceps',
      equipment: 'Barra',
      currentE1rmKg: 144,
      deltaKg: 6,
      currentBrzycki1rmKg: 139.4,
      brzyckiDeltaKg: 5.8,
      bestWeightKg: 120,
      bestReps: 6,
      sessionCount: 5,
      history: [
        { sessionId: 'demo-sq1', date: now - 28 * MS_DAY, epley1rmKg: 138.0, brzycki1rmKg: 133.6, bestWeightKg: 115, bestReps: 6 },
        { sessionId: 'demo-sq2', date: now - 20 * MS_DAY, epley1rmKg: 140.4, brzycki1rmKg: 135.9, bestWeightKg: 117.5, bestReps: 6 },
        { sessionId: 'demo-sq3', date: now - 12 * MS_DAY, epley1rmKg: 141.6, brzycki1rmKg: 137.1, bestWeightKg: 117.5, bestReps: 6 },
        { sessionId: 'demo-sq4', date: now - 4 * MS_DAY, epley1rmKg: 144.0, brzycki1rmKg: 139.4, bestWeightKg: 120, bestReps: 6 },
      ],
    },
    {
      exerciseId: 'demo_ex_puxada',
      name: 'Puxada frontal no cabo',
      muscleGroup: 'Dorsais',
      equipment: 'Cabo / Polia',
      currentE1rmKg: 86.7,
      deltaKg: 2.5,
      bestWeightKg: 65,
      bestReps: 10,
      sessionCount: 5,
    },
    {
      exerciseId: 'demo_ex_rosca',
      name: 'Rosca direta com barra',
      muscleGroup: 'Bíceps',
      equipment: 'Barra',
      currentE1rmKg: 46.7,
      deltaKg: 0,
      bestWeightKg: 35,
      bestReps: 10,
      sessionCount: 4,
    },
  ];

  const prs: PRItem[] = [
    {
      exerciseId: 'demo_ex_agachamento',
      exerciseName: 'Agachamento livre com barra',
      muscleGroup: 'Quadríceps',
      equipment: 'Barra',
      weight: 120,
      reps: 6,
      date: now - 3 * MS_DAY,
      e1rmKg: 144,
    },
    {
      exerciseId: 'demo_ex_supino',
      exerciseName: 'Supino reto com barra',
      muscleGroup: 'Peito',
      equipment: 'Barra',
      weight: 82.5,
      reps: 8,
      date: now - 2 * MS_HOUR,
      e1rmKg: 104.5,
    },
    {
      exerciseId: 'demo_ex_puxada',
      exerciseName: 'Puxada frontal no cabo',
      muscleGroup: 'Dorsais',
      equipment: 'Cabo / Polia',
      weight: 65,
      reps: 10,
      date: now - 42 * MS_DAY,
      e1rmKg: 86.7,
    },
  ];

  return {
    unit: 'kg',
    sessions,
    prs,
    weeklyBars: buildWeeklyBars(sessions, referenceDate),
    frequencyGoal: 3,
    weeklyStreak: 4,
    periodVolumeKg,
    previousPeriodVolumeKg,
    previousPeriodWorkoutCount,
    volumeDeltaPercent,
    periodComparisonLabel: window.periodComparisonLabel,
    periodValidSetsCount,
    periodDurationMin,
    periodWorkoutCount,
    muscleDistribution,
    strengthProgression,
  };
}

function makeWorstFixture(period: PeriodFilter, referenceDate: Date): ProgressScreenData {
  const now = referenceDate.getTime();
  const weekDays = getCurrentWeekDays(referenceDate);

  // Espalha sessões pela semana atual para testar barras extremas (128.400 kg vs 15 kg vs 0 kg ativo vs descanso)
  const monTs = (weekDays[0]?.startOfDay ?? now - 3 * MS_DAY) + 8 * MS_HOUR;
  const tueTs = (weekDays[1]?.startOfDay ?? now - 2 * MS_DAY) + 9 * MS_HOUR;
  const thuTs = (weekDays[3]?.startOfDay ?? now - 1 * MS_DAY) + 19 * MS_HOUR;
  const friTs = (weekDays[4]?.startOfDay ?? now) + 12 * MS_HOUR;

  const sessions: SessionHistoryItem[] = [
    {
      id: 'worst_sess_1',
      // Nome longo com hífen + diacríticos + sufixos de cópia (excede maxLength=40 do form) + volume/duração altos + PRBadge
      name: 'Aleksandra Wiśniewska-Kowalczyk — Periodização Ondulatória (Cópia) (Cópia)',
      startedAt: now - 22 * MS_HOUR,
      endedAt: now - 30 * 60 * 1000,
      durationMin: 1284,
      volumeKg: 128456.78,
      hasPr: true,
    },
    {
      id: 'worst_sess_2',
      // Palavra composta alemã sem espaços (quebra chip e título) + duração > 1.000h + PRBadge
      name: 'BrustdrückenLanghantelübungenHypertrophie',
      startedAt: now - 4622700 * 1000,
      endedAt: now - 1 * MS_DAY,
      durationMin: 77045,
      volumeKg: 1234567,
      hasPr: true,
    },
    {
      id: 'worst_sess_3',
      // Emoji + ZWJ sequence + RTL árabe + volume 0 kg + 1 min
      name: '🦊 Fox & 👩🏽‍💻 Priya — نور الهدى عبد الرحمن',
      startedAt: thuTs - 60 * 1000,
      endedAt: thuTs,
      durationMin: 1,
      volumeKg: 0,
      hasPr: false,
    },
    {
      id: 'worst_sess_4',
      // Nome de 1 letra + sessão de menor volume (15 kg) para testar barra mínima
      name: 'J',
      startedAt: tueTs - 45 * 60 * 1000,
      endedAt: tueTs,
      durationMin: 45,
      volumeKg: 15,
      hasPr: true,
    },
    {
      id: 'worst_sess_5',
      // Dia com pico extremo na barra semanal (128.400 kg)
      name: 'Treino Pico Semanal — Barra & Anilhas',
      startedAt: monTs - 90 * 60 * 1000,
      endedAt: monTs,
      durationMin: 90,
      volumeKg: 128400,
      hasPr: false,
    },
    {
      id: 'worst_sess_6',
      // Quebra de linha + escaping literal + data futura (+3 dias -> formatSessionDate exibe "Hoje")
      name: 'Treino <script>alert(1)</script> &amp; **A**\nĐặng Thị Ngọc Hân',
      startedAt: now + 3 * MS_DAY - 60 * 60 * 1000,
      endedAt: now + 3 * MS_DAY,
      durationMin: 60,
      volumeKg: 6400,
      hasPr: false,
    },
    {
      id: 'worst_sess_7',
      // Nome só com espaços (chip vazio na barra horizontal + título em branco)
      name: '   ',
      startedAt: now - 45 * MS_DAY,
      endedAt: now - 45 * MS_DAY + 30 * 60 * 1000,
      durationMin: 30,
      volumeKg: 1200,
      hasPr: false,
    },
    {
      id: 'worst_sess_8',
      // Timestamp 0 (1970-01-01 / 31 dez 1969 no fuso -03:00)
      name: 'Treino Legado Época Unix',
      startedAt: 0,
      endedAt: 0,
      durationMin: 40,
      volumeKg: 3000,
      hasPr: false,
    },
    {
      id: 'worst_sess_9',
      // Sexta-feira na semana atual para garantir contraste com pico de segunda
      name: "Seán O'Brien-Ó Súilleabháin — Upper",
      startedAt: friTs - 50 * 60 * 1000,
      endedAt: friTs,
      durationMin: 50,
      volumeKg: 8450,
      hasPr: false,
    },
  ];

  const window = resolvePeriodWindow(period, referenceDate);
  const periodSessions = sessions.filter((s) => {
    if (window.startTs !== null && s.endedAt < window.startTs) return false;
    if (window.endTs !== null && s.endedAt > window.endTs) return false;
    return true;
  });

  // Valores extremos realistas reagindo ao período selecionado
  let periodVolumeKg = periodSessions.reduce((acc, s) => acc + s.volumeKg, 0);
  let previousPeriodVolumeKg: number | null = null;
  let previousPeriodWorkoutCount = 0;
  let volumeDeltaPercent: number | null = null;
  let periodWorkoutCount = periodSessions.length > 0 ? 1284 : 0;
  let periodValidSetsCount = periodSessions.length > 0 ? 14280 : 0;
  let periodDurationMin = periodSessions.length > 0 ? 77045 : 0;

  if (period === '30d') {
    periodVolumeKg = 12845678.9;
    previousPeriodVolumeKg = 98812914;
    previousPeriodWorkoutCount = 12;
    volumeDeltaPercent = -87;
  } else if (period === '90d') {
    periodVolumeKg = 42500.30000000004;
    previousPeriodVolumeKg = 42500;
    previousPeriodWorkoutCount = 36;
    volumeDeltaPercent = 0;
  } else if (period === 'tudo') {
    periodVolumeKg = 12345678.9;
    previousPeriodVolumeKg = null;
    previousPeriodWorkoutCount = 0;
    volumeDeltaPercent = null;
  } else if (isCustomDateRange(period)) {
    previousPeriodVolumeKg = periodVolumeKg > 0 ? 100 : 0;
    previousPeriodWorkoutCount = periodVolumeKg > 0 ? 3 : 0;
    volumeDeltaPercent = calcVolumeDeltaPercent(periodVolumeKg, previousPeriodVolumeKg);
  } else {
    // '7d'
    periodVolumeKg = Math.round(periodVolumeKg * 100) / 100;
    previousPeriodVolumeKg = 100;
    previousPeriodWorkoutCount = 3;
    volumeDeltaPercent = calcVolumeDeltaPercent(periodVolumeKg, previousPeriodVolumeKg);
  }

  const muscleDistribution: MuscleDistributionItem[] = [
    { muscle: 'Pescoço / Trapézio', sets: 1284.5, primarySets: 1200, secondarySets: 84.5 },
    { muscle: 'Posterior de coxa', sets: 128.5, primarySets: 110, secondarySets: 18.5 },
    { muscle: 'Peito', sets: 1, primarySets: 1, secondarySets: 0 },
    { muscle: 'Ombro anterior', sets: 0.5, primarySets: 0, secondarySets: 0.5 },
    { muscle: 'Costas superiores', sets: 42.5, primarySets: 36, secondarySets: 6.5 },
    { muscle: 'Quadríceps', sets: 38, primarySets: 38, secondarySets: 0 },
    { muscle: 'Glúteos', sets: 24.5, primarySets: 18, secondarySets: 6.5 },
    { muscle: 'Panturrilha', sets: 19, primarySets: 19, secondarySets: 0 },
    { muscle: 'Ombro lateral', sets: 16, primarySets: 14, secondarySets: 2 },
    { muscle: 'Ombro posterior', sets: 12.5, primarySets: 8, secondarySets: 4.5 },
    { muscle: 'Tríceps', sets: 9.5, primarySets: 5, secondarySets: 4.5 },
    { muscle: 'Corpo inteiro', sets: 4, primarySets: 4, secondarySets: 0 },
  ];

  const strengthProgression: StrengthProgressionItem[] = [
    {
      exerciseId: 'worst_ex_1',
      name: 'Aleksandra Wiśniewska-Kowalczyk — Supino Inclinado com Barra Guiada Smith (Pegada Fechada)',
      muscleGroup: 'Peito',
      equipment: 'Barra de segurança',
      currentE1rmKg: 1284.5,
      deltaKg: 1000.0,
      bestWeightKg: 1025.5,
      bestReps: 12,
      sessionCount: 128,
    },
    {
      exerciseId: 'worst_ex_2',
      name: 'BrustdrückenLanghantelübungenHypertrophie',
      muscleGroup: 'Pescoço / Trapézio',
      equipment: 'Barra',
      currentE1rmKg: 95.3,
      deltaKg: -142.5,
      bestWeightKg: 80,
      bestReps: 6,
      sessionCount: 44,
    },
    {
      exerciseId: 'worst_ex_3',
      name: '🦊 Fox & 👩🏽‍💻 Priya — تمرين الضغط العالي',
      muscleGroup: 'Ombro anterior',
      equipment: 'Halteres',
      currentE1rmKg: 42.3,
      // 0.04 > 0 -> arredondado a 1 casa dá "0.0" e vira "+0 kg" no formatador atual
      deltaKg: 0.04,
      bestWeightKg: 0.1 + 0.2,
      bestReps: 1,
      sessionCount: 19,
    },
    {
      exerciseId: 'worst_ex_4',
      name: 'J — Đặng Thị Ngọc Hân',
      muscleGroup: 'Quadríceps',
      equipment: 'Máquina',
      currentE1rmKg: 140,
      deltaKg: 0,
      bestWeightKg: 120,
      bestReps: 5,
      sessionCount: 12,
    },
    {
      exerciseId: 'worst_ex_5',
      name: 'Remada <script>alert(1)</script> &amp; **bold**\nLinha 2',
      muscleGroup: 'Costas superiores',
      equipment: 'Cabo / Polia',
      currentE1rmKg: 88.5,
      deltaKg: 12.5,
      bestWeightKg: 75,
      bestReps: 8,
      sessionCount: 8,
    },
    {
      exerciseId: 'worst_ex_6',
      name: '   ',
      muscleGroup: 'Outro',
      equipment: 'Outro',
      currentE1rmKg: 50,
      deltaKg: -2.5,
      bestWeightKg: 45,
      bestReps: 3,
      sessionCount: 2,
    },
  ];

  const prs: PRItem[] = [
    {
      exerciseId: 'worst_ex_1',
      exerciseName: 'Aleksandra Wiśniewska-Kowalczyk — Levantamento Terra Sumô com Barra de Segurança',
      muscleGroup: 'Posterior de coxa',
      equipment: 'Barra de segurança',
      weight: 1284.5,
      reps: 1,
      date: now - 1 * MS_DAY,
      e1rmKg: 1284.5,
    },
    {
      exerciseId: 'worst_ex_2',
      exerciseName: 'BrustdrückenLanghantelübungenHypertrophie — Đặng Thị Ngọc Hân',
      muscleGroup: 'Pescoço / Trapézio',
      // Só espaços -> deixa ponto separador órfão ("Pescoço / Trapézio ·    ")
      equipment: '   ',
      weight: 0.1 + 0.2,
      reps: 1284,
      date: now - 5 * MS_DAY,
      e1rmKg: 13.1,
    },
    {
      exerciseId: 'worst_ex_3',
      exerciseName: '🦊 Fox & 👩🏽‍💻 Priya — تمرين القرفصاء الخلفي',
      muscleGroup: 'Glúteos',
      equipment: 'Halteres',
      weight: 120,
      reps: 8,
      // Timestamp 0 -> "31/12/1969" ou "01/01/1970"
      date: 0,
      e1rmKg: 152,
    },
    {
      exerciseId: 'worst_ex_4',
      exerciseName: 'J',
      muscleGroup: '<script>alert(1)</script>',
      equipment: 'Cabo / Polia',
      weight: 65,
      reps: 10,
      // Data futura
      date: now + 3 * MS_DAY,
      e1rmKg: 86.7,
    },
    {
      exerciseId: 'worst_ex_5',
      exerciseName: 'Supino reto\ncom pausa &amp; **correntes**',
      muscleGroup: 'Peito',
      equipment: 'Barra',
      weight: 100,
      reps: 5,
      // NaN -> "NaN/NaN/NaN"
      date: Number.NaN,
      e1rmKg: 116.7,
    },
    {
      exerciseId: 'worst_ex_6',
      exerciseName: '   ',
      muscleGroup: 'Outro',
      equipment: '',
      weight: 20,
      reps: 15,
      date: now - 400 * MS_DAY,
      e1rmKg: 30,
    },
  ];

  return {
    unit: 'kg',
    sessions,
    prs,
    weeklyBars: buildWeeklyBars(sessions, referenceDate),
    // Sem limite superior em groups.frequency_days
    frequencyGoal: 14,
    weeklyStreak: 128,
    periodVolumeKg,
    previousPeriodVolumeKg,
    previousPeriodWorkoutCount,
    volumeDeltaPercent,
    periodComparisonLabel: window.periodComparisonLabel,
    periodValidSetsCount,
    periodDurationMin,
    periodWorkoutCount,
    muscleDistribution,
    strengthProgression,
  };
}

function makeHugeFixture(period: PeriodFilter, referenceDate: Date): ProgressScreenData {
  const now = referenceDate.getTime();
  const routineNames = Array.from({ length: 40 }, (_, idx) => {
    if (idx === 0) return 'Push A — Hipertrofia';
    if (idx === 1) return 'Pull A — Costas & Bíceps';
    if (idx === 2) return 'Legs A — Posterior e Quadríceps';
    return `Rotina Mesociclo #${idx + 1}`;
  });

  // 1.284 sessões ao longo de ~3,5 anos
  const totalSessions = 1284;
  const sessions: SessionHistoryItem[] = Array.from({ length: totalSessions }, (_, i) => {
    const endedAt = now - i * MS_DAY - 2 * MS_HOUR;
    const durationMin = 35 + ((i * 7) % 55);
    return {
      id: `huge_sess_${i + 1}`,
      name: routineNames[i % routineNames.length],
      startedAt: endedAt - durationMin * 60 * 1000,
      endedAt,
      durationMin,
      volumeKg: 3200 + ((i * 317) % 9800),
      hasPr: i % 5 === 0,
    };
  });

  const window = resolvePeriodWindow(period, referenceDate);
  const periodSessions = sessions.filter((s) => {
    if (window.startTs !== null && s.endedAt < window.startTs) return false;
    if (window.endTs !== null && s.endedAt > window.endTs) return false;
    return true;
  });

  const periodVolumeKg = periodSessions.reduce((acc, s) => acc + s.volumeKg, 0);
  const periodDurationMin = periodSessions.reduce((acc, s) => acc + s.durationMin, 0);
  const periodWorkoutCount = periodSessions.length;
  const periodValidSetsCount = periodWorkoutCount * 18;

  let previousPeriodVolumeKg: number | null = null;
  let previousPeriodWorkoutCount = 0;
  let volumeDeltaPercent: number | null = null;
  if (window.prevStartTs !== null && window.prevEndTs !== null) {
    const prevSessions = sessions.filter(
      (s) => s.endedAt >= window.prevStartTs! && s.endedAt < window.prevEndTs!
    );
    previousPeriodWorkoutCount = prevSessions.length;
    previousPeriodVolumeKg = prevSessions.reduce((acc, s) => acc + s.volumeKg, 0);
    volumeDeltaPercent = calcVolumeDeltaPercent(periodVolumeKg, previousPeriodVolumeKg);
  }

  // Todos os 20 músculos do catálogo
  const muscleDistribution: MuscleDistributionItem[] = ALL_MUSCLES.map((muscle, idx) => {
    const primary = Math.max(1, (ALL_MUSCLES.length - idx) * Math.max(1, Math.round(periodWorkoutCount / 4)));
    const secondary = idx % 2 === 0 ? primary * 0.5 : 0;
    return {
      muscle,
      sets: primary + secondary,
      primarySets: primary,
      secondarySets: secondary,
    };
  });

  // 150 exercícios em evolução de força e 150 PRs (lista longa sem paginação)
  const totalExercises = 150;
  const strengthProgression: StrengthProgressionItem[] = Array.from(
    { length: totalExercises },
    (_, i) => {
      const muscle = ALL_MUSCLES[i % ALL_MUSCLES.length];
      const equipment = EQUIPMENTS[i % EQUIPMENTS.length];
      const bestWeight = 20 + ((i * 5) % 160);
      const bestReps = 4 + (i % 10);
      const e1rm = Math.round(bestWeight * (1 + bestReps / 30) * 10) / 10;
      const delta = ((i % 9) - 2) * 2.5;
      return {
        exerciseId: `huge_ex_${i + 1}`,
        name: `Exercício ${i + 1} — ${muscle} (${equipment})`,
        muscleGroup: muscle,
        equipment,
        currentE1rmKg: e1rm,
        deltaKg: delta,
        bestWeightKg: bestWeight,
        bestReps,
        sessionCount: Math.max(2, 180 - i),
      };
    }
  );

  const prs: PRItem[] = Array.from({ length: totalExercises }, (_, i) => {
    const muscle = ALL_MUSCLES[i % ALL_MUSCLES.length];
    const equipment = EQUIPMENTS[i % EQUIPMENTS.length];
    const weight = 25 + ((i * 7.5) % 180);
    const reps = 1 + (i % 12);
    const e1rm = reps === 1 ? weight : Math.round(weight * (1 + reps / 30) * 10) / 10;
    return {
      exerciseId: `huge_ex_${i + 1}`,
      exerciseName: `Exercício ${i + 1} — ${muscle}`,
      muscleGroup: muscle,
      equipment,
      weight,
      reps,
      date: now - i * 3 * MS_DAY,
      e1rmKg: e1rm,
    };
  });

  return {
    unit: 'kg',
    sessions,
    prs,
    weeklyBars: buildWeeklyBars(sessions, referenceDate),
    frequencyGoal: 5,
    weeklyStreak: 64,
    periodVolumeKg,
    previousPeriodVolumeKg,
    previousPeriodWorkoutCount,
    volumeDeltaPercent,
    periodComparisonLabel: window.periodComparisonLabel,
    periodValidSetsCount,
    periodDurationMin,
    periodWorkoutCount,
    muscleDistribution,
    strengthProgression,
  };
}

export function getProgressFixture(
  mode: BreakUIDatasetKey,
  period: PeriodFilter = '7d',
  referenceDate: Date = new Date()
): ProgressScreenData {
  switch (mode) {
    case 'empty':
      return makeEmptyFixture(referenceDate);
    case 'one':
      return makeOneFixture(period, referenceDate);
    case 'worst':
      return makeWorstFixture(period, referenceDate);
    case 'huge':
      return makeHugeFixture(period, referenceDate);
    case 'demo':
    default:
      return makeDemoFixture(period, referenceDate);
  }
}
