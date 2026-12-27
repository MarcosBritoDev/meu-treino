import { describe, it, expect } from 'vitest';
import {
  calcDoubleProgressionSuggestion,
  canCompleteSetWithWeight,
  LOAD_EPSILON_KG,
  MAX_DAYS_SINCE_LAST_SESSION,
  type ProgressionSet,
} from '../doubleProgression';
import { calcWarmupLoad, recalculateWarmupLoads } from '../sessionMath';

const DAY_MS = 1000 * 60 * 60 * 24;
const NOW = new Date('2026-06-15T12:00:00.000Z').getTime();
const THREE_DAYS_AGO = NOW - 3 * DAY_MS;

function makeRangeSet(overrides: Partial<ProgressionSet> = {}): ProgressionSet {
  return {
    type: 'normal',
    completedAt: THREE_DAYS_AGO,
    isWarmup: false,
    weightKg: 20,
    reps: 12,
    repMode: 'reps_range',
    repMax: 12,
    ...overrides,
  };
}

describe('calcDoubleProgressionSuggestion', () => {
  it('sugere +2,5 kg quando todas as 3 séries planejadas atingiram o teto (20 kg × 12)', () => {
    const result = calcDoubleProgressionSuggestion({
      lastSessionSets: [makeRangeSet(), makeRangeSet(), makeRangeSet()],
      plannedRangeSetCount: 3,
      incrementKg: 2.5,
      lastSessionAt: THREE_DAYS_AGO,
      now: NOW,
    });

    expect(result).toEqual({
      currentLoadKg: 20,
      suggestedLoadKg: 22.5,
      incrementKg: 2.5,
    });
  });

  it('sugere quando todas as séries superam o teto (20 kg × 13)', () => {
    const result = calcDoubleProgressionSuggestion({
      lastSessionSets: [
        makeRangeSet({ reps: 13 }),
        makeRangeSet({ reps: 13 }),
        makeRangeSet({ reps: 13 }),
      ],
      plannedRangeSetCount: 3,
      incrementKg: 2.5,
      lastSessionAt: THREE_DAYS_AGO,
      now: NOW,
    });

    expect(result).toEqual({
      currentLoadKg: 20,
      suggestedLoadKg: 22.5,
      incrementKg: 2.5,
    });
  });

  it('retorna null se alguma série válida ficou abaixo do teto (11 reps)', () => {
    const result = calcDoubleProgressionSuggestion({
      lastSessionSets: [
        makeRangeSet({ reps: 12 }),
        makeRangeSet({ reps: 12 }),
        makeRangeSet({ reps: 11 }),
      ],
      plannedRangeSetCount: 3,
      incrementKg: 2.5,
      lastSessionAt: THREE_DAYS_AGO,
      now: NOW,
    });

    expect(result).toBeNull();
  });

  it('retorna null quando apenas 2 de 3 séries planejadas foram concluídas', () => {
    const result = calcDoubleProgressionSuggestion({
      lastSessionSets: [makeRangeSet(), makeRangeSet()],
      plannedRangeSetCount: 3,
      incrementKg: 2.5,
      lastSessionAt: THREE_DAYS_AGO,
      now: NOW,
    });

    expect(result).toBeNull();
  });

  it('ignora séries de aquecimento (não contam nem bloqueiam)', () => {
    const warmupNoTetoEOutrasAbaixo = calcDoubleProgressionSuggestion({
      lastSessionSets: [
        makeRangeSet({ type: 'warmup', isWarmup: true, reps: 12 }),
        makeRangeSet({ reps: 12 }),
        makeRangeSet({ reps: 11 }),
        makeRangeSet({ reps: 12 }),
      ],
      plannedRangeSetCount: 3,
      incrementKg: 2.5,
      lastSessionAt: THREE_DAYS_AGO,
      now: NOW,
    });
    expect(warmupNoTetoEOutrasAbaixo).toBeNull();

    const warmupAbaixoETrabalhoNoTeto = calcDoubleProgressionSuggestion({
      lastSessionSets: [
        makeRangeSet({ type: 'warmup', isWarmup: true, weightKg: 10, reps: 6 }),
        makeRangeSet({ is_warmup: 1, weightKg: 15, reps: 5 }),
        makeRangeSet(),
        makeRangeSet(),
        makeRangeSet(),
      ],
      plannedRangeSetCount: 3,
      incrementKg: 2.5,
      lastSessionAt: THREE_DAYS_AGO,
      now: NOW,
    });
    expect(warmupAbaixoETrabalhoNoTeto).toEqual({
      currentLoadKg: 20,
      suggestedLoadKg: 22.5,
      incrementKg: 2.5,
    });
  });

  it('ignora drop, técnicas de micropausa e séries não concluídas', () => {
    const result = calcDoubleProgressionSuggestion({
      lastSessionSets: [
        makeRangeSet(),
        makeRangeSet(),
        makeRangeSet({ type: 'failure' }),
        makeRangeSet({ type: 'drop', weightKg: 15, reps: 8 }),
        makeRangeSet({ type: 'cluster', weightKg: 20, reps: 4 }),
        makeRangeSet({ type: 'rest_pause', weightKg: 20, reps: 3 }),
        makeRangeSet({ completedAt: null, reps: 5 }),
      ],
      plannedRangeSetCount: 3,
      incrementKg: 2.5,
      lastSessionAt: THREE_DAYS_AGO,
      now: NOW,
    });

    expect(result).toEqual({
      currentLoadKg: 20,
      suggestedLoadKg: 22.5,
      incrementKg: 2.5,
    });
  });

  it('usa a maior carga em pirâmide (20 × 12, 25 × 12, 25 × 12 → 27,5)', () => {
    const result = calcDoubleProgressionSuggestion({
      lastSessionSets: [
        makeRangeSet({ weightKg: 20, reps: 12 }),
        makeRangeSet({ weightKg: 25, reps: 12 }),
        makeRangeSet({ weightKg: 25, reps: 12 }),
      ],
      plannedRangeSetCount: 3,
      incrementKg: 2.5,
      lastSessionAt: THREE_DAYS_AGO,
      now: NOW,
    });

    expect(result).toEqual({
      currentLoadKg: 25,
      suggestedLoadKg: 27.5,
      incrementKg: 2.5,
    });
  });

  it('retorna null quando não está em modo reps_range (reps, amrap, reps_max, time)', () => {
    for (const repMode of ['reps', 'amrap', 'reps_max', 'time', 'time_range']) {
      const result = calcDoubleProgressionSuggestion({
        lastSessionSets: [
          makeRangeSet({ repMode }),
          makeRangeSet({ repMode }),
          makeRangeSet({ repMode }),
        ],
        plannedRangeSetCount: 3,
        incrementKg: 2.5,
        lastSessionAt: THREE_DAYS_AGO,
        now: NOW,
      });
      expect(result).toBeNull();
    }
  });

  it('retorna null para carga 0 (peso corporal)', () => {
    const result = calcDoubleProgressionSuggestion({
      lastSessionSets: [
        makeRangeSet({ weightKg: 0 }),
        makeRangeSet({ weightKg: 0 }),
        makeRangeSet({ weightKg: 0 }),
      ],
      plannedRangeSetCount: 3,
      incrementKg: 2.5,
      lastSessionAt: THREE_DAYS_AGO,
      now: NOW,
    });

    expect(result).toBeNull();
  });

  it('respeita o limite de 30 dias desde a última sessão', () => {
    const exactly30Days = NOW - MAX_DAYS_SINCE_LAST_SESSION * DAY_MS;
    const thirtyOneDays = NOW - (MAX_DAYS_SINCE_LAST_SESSION + 1) * DAY_MS;

    expect(
      calcDoubleProgressionSuggestion({
        lastSessionSets: [makeRangeSet(), makeRangeSet(), makeRangeSet()],
        plannedRangeSetCount: 3,
        incrementKg: 2.5,
        lastSessionAt: exactly30Days,
        now: NOW,
      })
    ).toEqual({
      currentLoadKg: 20,
      suggestedLoadKg: 22.5,
      incrementKg: 2.5,
    });

    expect(
      calcDoubleProgressionSuggestion({
        lastSessionSets: [makeRangeSet(), makeRangeSet(), makeRangeSet()],
        plannedRangeSetCount: 3,
        incrementKg: 2.5,
        lastSessionAt: thirtyOneDays,
        now: NOW,
      })
    ).toBeNull();

    expect(
      calcDoubleProgressionSuggestion({
        lastSessionSets: [makeRangeSet(), makeRangeSet(), makeRangeSet()],
        plannedRangeSetCount: 3,
        incrementKg: 2.5,
        lastSessionAt: null,
        now: NOW,
      })
    ).toBeNull();

    // Sessão futura é inválida
    expect(
      calcDoubleProgressionSuggestion({
        lastSessionSets: [makeRangeSet(), makeRangeSet(), makeRangeSet()],
        plannedRangeSetCount: 3,
        incrementKg: 2.5,
        lastSessionAt: NOW + DAY_MS,
        now: NOW,
      })
    ).toBeNull();
  });

  it('no fallback sem plannedSets avalia apenas as primeiras plannedRangeSetCount séries', () => {
    const result = calcDoubleProgressionSuggestion({
      lastSessionSets: [
        makeRangeSet({ reps: 12 }),
        makeRangeSet({ reps: 12 }),
        makeRangeSet({ reps: 12 }),
        makeRangeSet({ reps: 8 }), // extra abaixo do teto
      ],
      plannedRangeSetCount: 3,
      incrementKg: 2.5,
      lastSessionAt: THREE_DAYS_AGO,
      now: NOW,
    });

    expect(result).toEqual({
      currentLoadKg: 20,
      suggestedLoadKg: 22.5,
      incrementKg: 2.5,
    });
  });

  it('esconde sugestão se a sessão atual já tiver série de trabalho >= carga sugerida', () => {
    expect(
      calcDoubleProgressionSuggestion({
        lastSessionSets: [makeRangeSet(), makeRangeSet(), makeRangeSet()],
        plannedRangeSetCount: 3,
        incrementKg: 2.5,
        lastSessionAt: THREE_DAYS_AGO,
        now: NOW,
        currentSessionSets: [makeRangeSet({ weightKg: 22.5, completedAt: NOW })],
      })
    ).toBeNull();

    expect(
      calcDoubleProgressionSuggestion({
        lastSessionSets: [makeRangeSet(), makeRangeSet(), makeRangeSet()],
        plannedRangeSetCount: 3,
        incrementKg: 2.5,
        lastSessionAt: THREE_DAYS_AGO,
        now: NOW,
        currentSessionSets: [makeRangeSet({ weightKg: 25, completedAt: null })],
      })
    ).toBeNull();

    expect(
      calcDoubleProgressionSuggestion({
        lastSessionSets: [makeRangeSet(), makeRangeSet(), makeRangeSet()],
        plannedRangeSetCount: 3,
        incrementKg: 2.5,
        lastSessionAt: THREE_DAYS_AGO,
        now: NOW,
        currentSessionSets: [makeRangeSet({ weightKg: 20, completedAt: NOW })],
      })
    ).toEqual({
      currentLoadKg: 20,
      suggestedLoadKg: 22.5,
      incrementKg: 2.5,
    });
  });

  it('retorna null para incremento inválido (0, negativo, NaN)', () => {
    for (const incrementKg of [0, -2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const result = calcDoubleProgressionSuggestion({
        lastSessionSets: [makeRangeSet(), makeRangeSet(), makeRangeSet()],
        plannedRangeSetCount: 3,
        incrementKg,
        lastSessionAt: THREE_DAYS_AGO,
        now: NOW,
      });
      expect(result).toBeNull();
    }
  });

  it('evita ruído de ponto flutuante na soma da carga sugerida', () => {
    const result = calcDoubleProgressionSuggestion({
      lastSessionSets: [
        makeRangeSet({ weightKg: 20.1 }),
        makeRangeSet({ weightKg: 20.1 }),
        makeRangeSet({ weightKg: 20.1 }),
      ],
      plannedRangeSetCount: 3,
      incrementKg: 0.2,
      lastSessionAt: THREE_DAYS_AGO,
      now: NOW,
    });

    expect(result).toEqual({
      currentLoadKg: 20.1,
      suggestedLoadKg: 20.3,
      incrementKg: 0.2,
    });
  });

  it('usa LOAD_EPSILON_KG (0,01) na comparação de carga já atingida', () => {
    expect(LOAD_EPSILON_KG).toBe(0.01);

    // 22.49 contra sugerida 22.5 -> dentro do epsilon, esconde a pílula
    expect(
      calcDoubleProgressionSuggestion({
        lastSessionSets: [makeRangeSet(), makeRangeSet(), makeRangeSet()],
        plannedRangeSetCount: 3,
        incrementKg: 2.5,
        lastSessionAt: THREE_DAYS_AGO,
        now: NOW,
        currentSessionSets: [makeRangeSet({ weightKg: 22.49, completedAt: null })],
      })
    ).toBeNull();

    // 22.48 contra sugerida 22.5 -> fora do epsilon, mantém a pílula
    expect(
      calcDoubleProgressionSuggestion({
        lastSessionSets: [makeRangeSet(), makeRangeSet(), makeRangeSet()],
        plannedRangeSetCount: 3,
        incrementKg: 2.5,
        lastSessionAt: THREE_DAYS_AGO,
        now: NOW,
        currentSessionSets: [makeRangeSet({ weightKg: 22.48, completedAt: null })],
      })
    ).toEqual({
      currentLoadKg: 20,
      suggestedLoadKg: 22.5,
      incrementKg: 2.5,
    });
  });

  it('usa a faixa da ficha atual (plannedSets) por posição ao avaliar a última sessão', () => {
    const lastSets = [
      makeRangeSet({ reps: 12 }),
      makeRangeSet({ reps: 12 }),
      makeRangeSet({ reps: 12 }),
    ];

    // Ficha 8–12 -> sugere
    expect(
      calcDoubleProgressionSuggestion({
        lastSessionSets: lastSets,
        plannedSets: [
          { repMode: 'reps_range', repMax: 12 },
          { repMode: 'reps_range', repMax: 12 },
          { repMode: 'reps_range', repMax: 12 },
        ],
        incrementKg: 2.5,
        lastSessionAt: THREE_DAYS_AGO,
        now: NOW,
      })
    ).toEqual({
      currentLoadKg: 20,
      suggestedLoadKg: 22.5,
      incrementKg: 2.5,
    });

    // Ficha alterada para 10–15 -> não sugere
    expect(
      calcDoubleProgressionSuggestion({
        lastSessionSets: lastSets,
        plannedSets: [
          { repMode: 'reps_range', repMax: 15 },
          { repMode: 'reps_range', repMax: 15 },
          { repMode: 'reps_range', repMax: 15 },
        ],
        incrementKg: 2.5,
        lastSessionAt: THREE_DAYS_AGO,
        now: NOW,
      })
    ).toBeNull();

    // Ficha alterada para 6–10 -> sugere
    expect(
      calcDoubleProgressionSuggestion({
        lastSessionSets: lastSets,
        plannedSets: [
          { repMode: 'reps_range', repMax: 10 },
          { repMode: 'reps_range', repMax: 10 },
          { repMode: 'reps_range', repMax: 10 },
        ],
        incrementKg: 2.5,
        lastSessionAt: THREE_DAYS_AGO,
        now: NOW,
      })
    ).toEqual({
      currentLoadKg: 20,
      suggestedLoadKg: 22.5,
      incrementKg: 2.5,
    });

    // Ficha sem faixa (ex: reps fixas) -> não sugere
    expect(
      calcDoubleProgressionSuggestion({
        lastSessionSets: lastSets,
        plannedSets: [
          { repMode: 'reps', repMax: 12 },
          { repMode: 'reps', repMax: 12 },
          { repMode: 'reps', repMax: 12 },
        ],
        incrementKg: 2.5,
        lastSessionAt: THREE_DAYS_AGO,
        now: NOW,
      })
    ).toBeNull();

    // Ficha com menos séries (2) que a última sessão (3) -> compara só as 2 posições existentes
    expect(
      calcDoubleProgressionSuggestion({
        lastSessionSets: [
          makeRangeSet({ reps: 12, weightKg: 20 }),
          makeRangeSet({ reps: 12, weightKg: 20 }),
          makeRangeSet({ reps: 8, weightKg: 20 }),
        ],
        plannedSets: [
          { repMode: 'reps_range', repMax: 12 },
          { repMode: 'reps_range', repMax: 12 },
        ],
        incrementKg: 2.5,
        lastSessionAt: THREE_DAYS_AGO,
        now: NOW,
      })
    ).toEqual({
      currentLoadKg: 20,
      suggestedLoadKg: 22.5,
      incrementKg: 2.5,
    });
  });
});

describe('canCompleteSetWithWeight (carga obrigatória exceto peso corporal)', () => {
  it('não permite concluir sem carga em barra, halteres ou máquina, mas permite em peso corporal', () => {
    expect(canCompleteSetWithWeight(0, 'Barra')).toBe(false);
    expect(canCompleteSetWithWeight(0, 'Halteres')).toBe(false);
    expect(canCompleteSetWithWeight(0, 'Máquina')).toBe(false);
    expect(canCompleteSetWithWeight(null, 'Barra')).toBe(false);
    expect(canCompleteSetWithWeight(0, 'Peso corporal')).toBe(true);
    expect(canCompleteSetWithWeight(10, 'Barra')).toBe(true);
  });
});

describe('recalculateWarmupLoads (aquecimento acompanha carga de trabalho)', () => {
  it('recalcula aquecimentos pendentes não editados e preserva editados, concluídos ou sem percentual', () => {
    expect(calcWarmupLoad(22.5, 50, 2.5)).toBe(12.5);

    const sets = [
      // Pendente com percentual e sem edição manual -> deve recalcular para 12.5
      { id: 'w1', type: 'warmup', isWarmup: true, weight: 10, effortMode: 'percent_1rm', effortValue: 50, completedAt: null, manual_weight: false },
      // Editado manualmente -> deve permanecer 15
      { id: 'w2', type: 'warmup', isWarmup: true, weight: 15, effortMode: 'percent_1rm', effortValue: 60, completedAt: null, manual_weight: true },
      // Já concluído -> deve permanecer 10
      { id: 'w3', type: 'warmup', isWarmup: true, weight: 10, effortMode: 'percent_1rm', effortValue: 50, completedAt: 1700000000, manual_weight: false },
      // Sem percentual -> deve permanecer 10
      { id: 'w4', type: 'warmup', isWarmup: true, weight: 10, effortMode: 'none', effortValue: null, completedAt: null, manual_weight: false },
      // Primeira série de trabalho alterada para 22.5
      { id: 's1', type: 'normal', isWarmup: false, weight: 22.5, completedAt: null },
    ];

    const updated = recalculateWarmupLoads(sets, 2.5);
    expect(updated[0].weight).toBe(12.5);
    expect(updated[1].weight).toBe(15);
    expect(updated[2].weight).toBe(10);
    expect(updated[3].weight).toBe(10);

    // Limpar edição manual (manual_weight = false) volta a seguir o cálculo
    const cleared = updated.map((s) => (s.id === 'w2' ? { ...s, manual_weight: false } : s));
    const afterClear = recalculateWarmupLoads(cleared, 2.5);
    expect(afterClear[1].weight).toBe(12.5);
  });
});
