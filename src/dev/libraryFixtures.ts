import type { ExerciseItemData } from '../domain/search';
import type { BreakUIDatasetKey } from './activeSessionFixtures';

function makeDemoExercises(): ExerciseItemData[] {
  return [
    {
      id: 'demo_lib_1',
      name: 'Supino reto com barra',
      muscleGroup: 'Peito',
      equipment: 'Barra',
      kind: 'composto',
      defaultIncrement: 2.5,
      defaultRestS: 120,
      notes: 'Banco plano, escápulas retraídas.',
      isCustom: false,
      archived: false,
      bestWeight: 82.5,
      bestReps: 8,
      secondaryMuscles: ['Ombro anterior', 'Tríceps'],
      defaultTargetType: 'reps',
    },
    {
      id: 'demo_lib_2',
      name: 'Crucifixo com halteres',
      muscleGroup: 'Peito',
      equipment: 'Halteres',
      kind: 'isolamento',
      defaultIncrement: 2,
      defaultRestS: 60,
      notes: null,
      isCustom: false,
      archived: false,
      bestWeight: 18,
      bestReps: 12,
      secondaryMuscles: ['Ombro anterior'],
      defaultTargetType: 'reps',
    },
    {
      id: 'demo_lib_3',
      name: 'Puxada frontal no cabo',
      muscleGroup: 'Costas',
      equipment: 'Cabo / Polia',
      kind: 'composto',
      defaultIncrement: 5,
      defaultRestS: 90,
      notes: null,
      isCustom: false,
      archived: false,
      bestWeight: 65,
      bestReps: 10,
      secondaryMuscles: ['Bíceps', 'Costas superiores'],
      defaultTargetType: 'reps',
    },
    {
      id: 'demo_lib_4',
      name: 'Agachamento livre com barra',
      muscleGroup: 'Pernas',
      equipment: 'Barra',
      kind: 'composto',
      defaultIncrement: 2.5,
      defaultRestS: 150,
      notes: null,
      isCustom: false,
      archived: false,
      bestWeight: 120,
      bestReps: 6,
      secondaryMuscles: ['Glúteos', 'Lombar'],
      defaultTargetType: 'reps',
    },
    {
      id: 'demo_lib_5',
      name: 'Elevação lateral com halteres',
      muscleGroup: 'Ombros',
      equipment: 'Halteres',
      kind: 'isolamento',
      defaultIncrement: 1,
      defaultRestS: 60,
      notes: null,
      isCustom: false,
      archived: false,
      bestWeight: 12,
      bestReps: 15,
      secondaryMuscles: [],
      defaultTargetType: 'reps',
    },
    {
      id: 'demo_lib_6',
      name: 'Rosca direta com barra',
      muscleGroup: 'Braços',
      equipment: 'Barra',
      kind: 'isolamento',
      defaultIncrement: 2.5,
      defaultRestS: 60,
      notes: null,
      isCustom: false,
      archived: false,
      bestWeight: 35,
      bestReps: 10,
      secondaryMuscles: ['Antebraço'],
      defaultTargetType: 'reps',
    },
    {
      id: 'demo_lib_7',
      name: 'Prancha isométrica',
      muscleGroup: 'Abdômen',
      equipment: 'Peso corporal',
      kind: 'isolamento',
      defaultIncrement: 0,
      defaultRestS: 45,
      notes: null,
      isCustom: false,
      archived: false,
      bestWeight: null,
      bestReps: null,
      secondaryMuscles: ['Lombar'],
      defaultTargetType: 'time',
    },
  ];
}

function makeWorstExercises(): ExerciseItemData[] {
  return [
    {
      id: 'worst_lib_1',
      // Excede maxLength=60 do formulário, hífen + diacríticos + sufixo longo
      name: 'Supino inclinado articulado unilateral — Aleksandra Wiśniewska-Kowalczyk (Cópia)',
      muscleGroup: 'Peito',
      // Equipamento longo sem truncamento na pill
      equipment: 'Barra de segurança olímpica',
      kind: 'composto',
      defaultIncrement: 2.5,
      defaultRestS: 120,
      notes: null,
      isCustom: true,
      archived: false,
      // PR gigante sem separador de milhar
      bestWeight: 1284.5,
      bestReps: 1284,
      // Muitos músculos secundários
      secondaryMuscles: [
        'Ombro anterior',
        'Ombro lateral',
        'Tríceps',
        'Abdômen',
        'Antebraço',
      ],
      defaultTargetType: 'reps',
    },
    {
      id: 'worst_lib_2',
      // Nome de 1 letra + PR com carga 0 (peso corporal) + 1 rep
      name: 'J',
      muscleGroup: 'Peito',
      equipment: 'Halteres',
      kind: 'isolamento',
      defaultIncrement: 2,
      defaultRestS: 60,
      notes: null,
      isCustom: true,
      archived: false,
      bestWeight: 0,
      bestReps: 1,
      secondaryMuscles: [],
      defaultTargetType: 'reps',
    },
    {
      id: 'worst_lib_3',
      // Palavra composta alemã sem espaços (41 chars) + 0.1 + 0.2
      name: 'BrustdrückenLanghantelübungenHypertrophie',
      muscleGroup: 'Ombro anterior',
      equipment: 'Cabo / Polia',
      kind: 'composto',
      defaultIncrement: 2.5,
      defaultRestS: 90,
      notes: null,
      isCustom: true,
      archived: false,
      bestWeight: 0.1 + 0.2,
      bestReps: 100,
      secondaryMuscles: ['Peito', 'Tríceps'],
      defaultTargetType: 'reps',
    },
    {
      id: 'worst_lib_4',
      // Diacríticos vietnamitas + quebra de linha + escaping literal
      name: 'Đặng Thị Ngọc Hân — Prancha\n<script>alert(1)</script> &amp; **negrito**',
      muscleGroup: 'Abdômen',
      equipment: 'Peso corporal',
      kind: 'isolamento',
      defaultIncrement: 0,
      defaultRestS: 45,
      notes: null,
      isCustom: true,
      archived: false,
      bestWeight: 1000,
      bestReps: 999,
      secondaryMuscles: ['Lombar', 'Ombro anterior'],
      defaultTargetType: 'time',
    },
    {
      id: 'worst_lib_5',
      // Emoji + ZWJ + RTL árabe + equipamento alemão longo sem espaços + músculo moderno
      name: '🦊 Fox & 👩🏽‍💻 Priya — نور الهدى عبد الرحمن',
      muscleGroup: 'Dorsais',
      equipment: 'Langhanteltrainingsgerät',
      kind: 'composto',
      defaultIncrement: 5,
      defaultRestS: 120,
      notes: null,
      isCustom: true,
      archived: false,
      bestWeight: null,
      bestReps: null,
      secondaryMuscles: ['Costas superiores', 'Bíceps', 'Antebraço', 'Lombar'],
      defaultTargetType: 'reps',
    },
    {
      id: 'worst_lib_6',
      // Grupo muscular vazio ('') + NaN em bestWeight + secundários (gera ' · Bíceps' e cabeçalho vazio)
      name: 'Remada baixa unilateral com pega neutra',
      muscleGroup: '',
      equipment: 'Cabo',
      kind: 'isolamento',
      defaultIncrement: 2.5,
      defaultRestS: 60,
      notes: null,
      isCustom: true,
      archived: false,
      bestWeight: Number.NaN,
      bestReps: 10,
      secondaryMuscles: ['Bíceps'],
      defaultTargetType: 'reps',
    },
    {
      id: 'worst_lib_7',
      // Nome só com espaços + equipamento só com espaços + PR extremo
      name: '   ',
      muscleGroup: 'Costas',
      equipment: '   ',
      kind: 'composto',
      defaultIncrement: 2.5,
      defaultRestS: 90,
      notes: null,
      isCustom: true,
      archived: false,
      bestWeight: 9999.99,
      bestReps: 1,
      secondaryMuscles: ['Pescoço / Trapézio'],
      defaultTargetType: 'reps',
    },
    {
      id: 'worst_lib_8',
      // Expansão de tradução francesa + grupo moderno 'Quadríceps'
      name: 'Paramètres de confidentialité et de sécurité — Agachamento profundo',
      muscleGroup: 'Quadríceps',
      equipment: 'Barra de segurança',
      kind: 'composto',
      defaultIncrement: 2.5,
      defaultRestS: 150,
      notes: null,
      isCustom: true,
      archived: false,
      bestWeight: 205.75,
      bestReps: 5,
      secondaryMuscles: ['Glúteos', 'Adutores', 'Lombar'],
      defaultTargetType: 'reps',
    },
    {
      id: 'worst_lib_9',
      // Case mismatch ('peito' minúsculo cria seção separada de 'Peito'!)
      name: 'Flexão declinada — Konstantin Oberhauser-Wettstein',
      muscleGroup: 'peito',
      equipment: 'Peso corporal',
      kind: 'composto',
      defaultIncrement: 0,
      defaultRestS: 60,
      notes: null,
      isCustom: true,
      archived: false,
      bestWeight: 25,
      bestReps: 12,
      secondaryMuscles: ['Ombro anterior', 'Tríceps'],
      defaultTargetType: 'reps',
    },
  ];
}

function makeEmptyExercises(): ExerciseItemData[] {
  return [];
}

function makeOneExercises(): ExerciseItemData[] {
  return [
    {
      id: 'one_lib_1',
      name: 'Supino reto com barra',
      muscleGroup: 'Peito',
      equipment: 'Barra',
      kind: 'composto',
      defaultIncrement: 2.5,
      defaultRestS: 120,
      notes: null,
      isCustom: false,
      archived: false,
      bestWeight: 80,
      bestReps: 1,
      secondaryMuscles: ['Tríceps'],
      defaultTargetType: 'reps',
    },
  ];
}

function makeHugeExercises(): ExerciseItemData[] {
  const muscles = [
    'Peito',
    'Costas',
    'Pernas',
    'Ombros',
    'Braços',
    'Abdômen',
    'Quadríceps',
    'Dorsais',
  ];
  const equipments = ['Barra', 'Halteres', 'Máquina', 'Cabo / Polia', 'Peso corporal', 'Smith'];
  const list: ExerciseItemData[] = [];

  for (let i = 1; i <= 1284; i++) {
    const muscleGroup = muscles[(i - 1) % muscles.length];
    const equipment = equipments[(i - 1) % equipments.length];
    const hasPR = i % 3 !== 0;
    list.push({
      id: `huge_lib_${i}`,
      name: `Exercício ${String(i).padStart(4, '0')} — ${muscleGroup} (${equipment})`,
      muscleGroup,
      equipment,
      kind: i % 2 === 0 ? 'composto' : 'isolamento',
      defaultIncrement: 2.5,
      defaultRestS: 90,
      notes: null,
      isCustom: i > 40,
      archived: false,
      bestWeight: hasPR ? 40 + (i % 25) * 2.5 : null,
      bestReps: hasPR ? 6 + (i % 8) : null,
      secondaryMuscles: i % 4 === 0 ? ['Abdômen', 'Antebraço'] : [],
      defaultTargetType: 'reps',
    });
  }

  return list;
}

export function getLibraryExercisesFixture(key: BreakUIDatasetKey): ExerciseItemData[] {
  switch (key) {
    case 'demo':
      return makeDemoExercises();
    case 'worst':
      return makeWorstExercises();
    case 'empty':
      return makeEmptyExercises();
    case 'one':
      return makeOneExercises();
    case 'huge':
      return makeHugeExercises();
  }
}
