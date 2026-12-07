import { describe, it, expect } from 'vitest';
import {
  resolveQuickActiveSetIndex,
  resolveQuickBarInitialValues,
  formatQuickBarIndicator,
  isSetCompletedLike,
} from '../domain/sessionMath';

describe('Modo Rápido — Helpers de seleção e pré-preenchimento', () => {
  it('detecta corretamente série concluída por completed ou completedAt', () => {
    expect(isSetCompletedLike({ completed: true })).toBe(true);
    expect(isSetCompletedLike({ completedAt: 1700000000000 })).toBe(true);
    expect(isSetCompletedLike({ completed: false, completedAt: null })).toBe(false);
    expect(isSetCompletedLike({})).toBe(false);
  });

  it('seleciona a primeira série pendente quando nenhuma está selecionada manualmente', () => {
    const sets = [
      { id: 's1', completedAt: 1000 },
      { id: 's2', completedAt: null },
      { id: 's3', completedAt: null },
    ];
    expect(resolveQuickActiveSetIndex(sets, null)).toBe(1);
  });

  it('retorna -1 quando todas as séries estão concluídas e nenhuma está selecionada', () => {
    const sets = [
      { id: 's1', completedAt: 1000 },
      { id: 's2', completedAt: 2000 },
    ];
    expect(resolveQuickActiveSetIndex(sets, null)).toBe(-1);
  });

  it('permite selecionar temporariamente uma série já concluída para edição', () => {
    const sets = [
      { id: 's1', completedAt: 1000 },
      { id: 's2', completedAt: 2000 },
    ];
    expect(resolveQuickActiveSetIndex(sets, 's1')).toBe(0);
  });

  it('pré-preenche com valores existentes da série ativa', () => {
    const sets = [
      { id: 's1', weightKg: 42.5, reps: 10, completedAt: null },
    ];
    expect(resolveQuickBarInitialValues(sets, 0, [], 'kg')).toEqual({
      weightText: '42,5',
      repsText: '10',
    });
  });

  it('faz fallback para a série anterior do mesmo exercício quando a série ativa está vazia', () => {
    const sets = [
      { id: 's1', weightKg: 60, reps: 8, completedAt: 1000 },
      { id: 's2', weightKg: 0, reps: 0, completedAt: null },
    ];
    expect(resolveQuickBarInitialValues(sets, 1, [null, { weightKg: 55, reps: 10 }], 'kg')).toEqual({
      weightText: '60',
      repsText: '8',
    });
  });

  it('faz fallback para o registro anterior (último treino) quando não há série anterior no exercício', () => {
    const sets = [
      { id: 's1', weightKg: 0, reps: 0, completedAt: null },
    ];
    expect(resolveQuickBarInitialValues(sets, 0, [{ weightKg: 50, reps: 12 }], 'kg')).toEqual({
      weightText: '50',
      repsText: '12',
    });
  });

  it('formata o indicador discreto da barra rápida por tipo de série', () => {
    expect(formatQuickBarIndicator(0, '1', 'normal')).toBe('Série 1');
    expect(formatQuickBarIndicator(2, 'MYO', 'myo_reps')).toBe('Série 3 · Myo-Reps');
    expect(formatQuickBarIndicator(1, 'CL', 'cluster')).toBe('Série 2 · Cluster');
    expect(formatQuickBarIndicator(1, 'MR', 'muscle_round')).toBe('Série 2 · Muscle-Round');
    expect(formatQuickBarIndicator(1, 'RP', 'rest_pause')).toBe('Série 2 · Rest-Pause');
    expect(formatQuickBarIndicator(0, 'A', 'warmup')).toBe('Série 1 · Aquecimento');
    expect(formatQuickBarIndicator(3, 'F', 'failure')).toBe('Série 4 · Falha');
    expect(formatQuickBarIndicator(2, 'D', 'drop')).toBe('Série 3 · Drop');
  });
});
