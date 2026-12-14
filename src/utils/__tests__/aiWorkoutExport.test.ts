import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-clipboard', () => ({
  setStringAsync: vi.fn(),
}));
vi.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///tmp/',
  documentDirectory: 'file:///tmp/',
  writeAsStringAsync: vi.fn(),
  EncodingType: { UTF8: 'utf8' },
}));
vi.mock('expo-sharing', () => ({
  isAvailableAsync: vi.fn().mockResolvedValue(false),
  shareAsync: vi.fn(),
}));

import {
  formatExportPreviewSummary,
  formatRestTimePtBr,
  generateAiWorkoutMarkdown,
} from '../aiWorkoutExport';
import type { AiWorkoutExportData } from '../../db/progress';

function buildSampleExportData(overrides?: Partial<AiWorkoutExportData>): AiWorkoutExportData {
  const start = new Date(2026, 10, 1, 9, 0).getTime();
  const end = new Date(2026, 10, 30, 10, 0).getTime();

  return {
    unit: 'kg',
    periodLabel: 'Últimos 30 dias',
    comparisonLabel: '30d ant.',
    startDateTs: start,
    endDateTs: end,
    durationDays: 30,
    activeFilterLabel: 'ABC · Treino A',
    sessionCount: 2,
    avgFrequencyPerWeek: 0.5,
    avgDurationMin: 55,
    totalVolumeKg: 4280.5,
    totalValidSets: 6,
    previousPeriodVolumeKg: 3500,
    previousPeriodValidSets: 5,
    volumeDeltaPercent: 22,
    setsDeltaPercent: 20,
    prs: [
      {
        exerciseName: 'Supino reto',
        muscleGroup: 'Peito',
        equipment: 'Barra',
        weightKg: 90,
        reps: 8,
        date: end,
        e1rmKg: 114,
        isPrWeight: true,
        isPrVolume: false,
      },
    ],
    muscleVolume: [
      {
        muscleGroup: 'Peito',
        validSets: 4,
        avgSetsPerWeek: 0.9,
        volumeKg: 3280.5,
        percentOfTotal: 76.6,
      },
      {
        muscleGroup: 'Abdômen',
        validSets: 2,
        avgSetsPerWeek: 0.5,
        volumeKg: 1000,
        percentOfTotal: 23.4,
      },
    ],
    exerciseProgression: [
      {
        exerciseId: 'ex-1',
        name: 'Supino reto',
        muscleGroup: 'Peito',
        equipment: 'Barra',
        sessionCount: 2,
        firstBestSet: { weightKg: 80, reps: 8, e1rmKg: 101.3 },
        lastBestSet: { weightKg: 90, reps: 8, e1rmKg: 114 },
        e1rmKg: 114,
        status: 'Evoluindo',
      },
      {
        exerciseId: 'ex-2',
        name: 'Barra fixa',
        muscleGroup: 'Costas',
        equipment: 'Peso corporal',
        sessionCount: 1,
        firstBestSet: { weightKg: 0, reps: 15, e1rmKg: 0 },
        lastBestSet: { weightKg: 0, reps: 15, e1rmKg: 0 },
        e1rmKg: null,
        status: '1 sessão',
      },
    ],
    sessions: [
      {
        id: 'sess-1',
        name: 'Treino A',
        startedAt: start,
        endedAt: start + 55 * 60 * 1000,
        durationMin: 55,
        totalVolumeKg: 2140.5,
        validSetsCount: 3,
        exercises: [
          {
            exerciseId: 'ex-1',
            name: 'Supino reto',
            muscleGroup: 'Peito',
            equipment: 'Barra',
            restS: 90,
            note: 'Pausa no peito',
            supersetId: null,
            supersetType: null,
            sets: [
              {
                index: 0,
                weightKg: 40,
                reps: 10,
                rpe: null,
                isWarmup: true,
                type: 'warmup',
                dropPercent: null,
                techniqueConfig: null,
                subReps: null,
                isPrWeight: false,
                isPrVolume: false,
              },
              {
                index: 1,
                weightKg: 90,
                reps: 8,
                rpe: 8.5,
                isWarmup: false,
                type: 'normal',
                dropPercent: null,
                techniqueConfig: null,
                subReps: null,
                isPrWeight: true,
                isPrVolume: false,
              },
            ],
          },
          {
            exerciseId: 'ex-2',
            name: 'Barra fixa',
            muscleGroup: 'Costas',
            equipment: 'Peso corporal',
            restS: 45,
            note: null,
            supersetId: null,
            supersetType: null,
            sets: [
              {
                index: 0,
                weightKg: 0,
                reps: 15,
                rpe: null,
                isWarmup: false,
                type: 'failure',
                dropPercent: null,
                techniqueConfig: null,
                subReps: null,
                isPrWeight: false,
                isPrVolume: false,
              },
            ],
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe('aiWorkoutExport', () => {
  it('formata descanso >= 60s em minutos e segundos', () => {
    expect(formatRestTimePtBr(45)).toBe('45s');
    expect(formatRestTimePtBr(60)).toBe('1min');
    expect(formatRestTimePtBr(90)).toBe('1min 30s');
    expect(formatRestTimePtBr(125)).toBe('2min 5s');
  });

  it('gera todas as 5 seções em pt-BR com formatação correta', () => {
    const data = buildSampleExportData();
    const md = generateAiWorkoutMarkdown(data, {
      includeAiPrompt: true,
      includeProgressionTable: true,
      includeSessionLogs: true,
    });

    expect(md).toContain('## Prompt para Análise (Personal Trainer IA)');
    expect(md).toContain('## Resumo Executivo');
    expect(md).toContain('4.281 kg (+22% vs. 30d ant.)');
    expect(md).toContain('## Volume por Grupo Muscular');
    expect(md).toContain('| Peito | 4 | 0,9 | 3.281 | 76,6% |');
    expect(md).toContain('## Progressão por Exercício');
    expect(md).toContain('| Supino reto | Peito | 2 | 80 kg × 8 | 90 kg × 8 | 114 kg | Evoluindo |');
    expect(md).toContain('| Barra fixa | Costas | 1 | Peso corporal × 15 | Peso corporal × 15 | — | 1 sessão |');
    expect(md).toContain('## Log Detalhado de Sessões');
    expect(md).toContain('Descanso: 1min 30s');
    expect(md).toContain('[Aquecimento]');
    expect(md).toContain('Peso corporal × 15 reps [Até a falha]');
    expect(md).toContain('_Nota_: Pausa no peito');
  });

  it('respeita flags opcionais para omitir prompt, tabela de progressão e log', () => {
    const data = buildSampleExportData();
    const md = generateAiWorkoutMarkdown(data, {
      includeAiPrompt: false,
      includeProgressionTable: false,
      includeSessionLogs: false,
    });

    expect(md).not.toContain('## Prompt para Análise');
    expect(md).toContain('## Resumo Executivo');
    expect(md).toContain('## Volume por Grupo Muscular');
    expect(md).not.toContain('## Progressão por Exercício');
    expect(md).not.toContain('## Log Detalhado de Sessões');
  });

  it('inclui seção de Contexto de Fadiga e Tendências quando dados estão presentes e respeita flag opcional', () => {
    const end = new Date(2026, 10, 30, 10, 0).getTime();
    const data = buildSampleExportData({
      e1rmTrends30d: [
        {
          exerciseId: 'ex-1',
          name: 'Supino reto',
          muscleGroup: 'Peito',
          equipment: 'Barra',
          sessionCount: 4,
          startE1rmKg: 101.3,
          endE1rmKg: 114,
          peakE1rmKg: 114,
          deltaKg: 12.7,
          deltaPercent: 12.5,
          direction: 'up',
        },
      ],
      weeklyMuscleSets: [
        {
          muscleGroup: 'Peito',
          validSets: 12,
          sessionCount: 2,
          volumeKg: 4800,
        },
      ],
      stagnantExercises: [
        {
          exerciseId: 'ex-3',
          name: 'Elevação lateral',
          muscleGroup: 'Ombros',
          equipment: 'Halteres',
          consecutiveSessions: 3,
          lastBestSet: { weightKg: 12, reps: 12, e1rmKg: 16.8 },
          lastSessionDate: end,
        },
      ],
    });

    const mdWithTrends = generateAiWorkoutMarkdown(data, {
      includeAiPrompt: true,
      includeTrendsAndFatigue: true,
      includeProgressionTable: true,
      includeSessionLogs: false,
    });

    expect(mdWithTrends).toContain('## Contexto de Fadiga e Tendências');
    expect(mdWithTrends).toContain('### Tendência de e1RM — Últimos 30 dias (Epley)');
    expect(mdWithTrends).toContain('| Supino reto | Peito | 4 | 101,3 kg | 114 kg | Alta: +12,7 kg (+12,5%) |');
    expect(mdWithTrends).toContain('### Séries Válidas na Semana (Últimos 7 dias)');
    expect(mdWithTrends).toContain('| Peito | 12 | 2 | 4.800 |');
    expect(mdWithTrends).toContain('### Exercícios Estagnados (3+ sessões seguidas sem progressão)');
    expect(mdWithTrends).toContain('**Elevação lateral** (Ombros): **3 sessões seguidas** sem progressão');

    const mdWithoutTrends = generateAiWorkoutMarkdown(data, {
      includeAiPrompt: false,
      includeTrendsAndFatigue: false,
      includeProgressionTable: false,
      includeSessionLogs: false,
    });
    expect(mdWithoutTrends).not.toContain('## Contexto de Fadiga e Tendências');
  });

  it('formata o resumo de preview corretamente', () => {
    expect(formatExportPreviewSummary(12, 4200)).toBe('12 sessões · ~4,2 mil caracteres');
    expect(formatExportPreviewSummary(1, 850)).toBe('1 sessão · 850 caracteres');
    expect(formatExportPreviewSummary(0, 0)).toBe('0 sessões · 0 caracteres');
  });
});
