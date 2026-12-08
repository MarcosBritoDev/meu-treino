import { describe, it, expect } from 'vitest';
import {
  toLocalDateKey,
  groupSessionsByDateKey,
  buildMonthCalendar,
  calcBestWeeklyStreak,
} from '../consistency';
import type { SessionHistoryItem } from '../../db/progress';

function makeSession(id: string, year: number, month: number, day: number, hasPr = false): SessionHistoryItem {
  const ts = new Date(year, month, day, 18, 0, 0, 0).getTime();
  return {
    id,
    name: `Treino ${id}`,
    startedAt: ts - 3600 * 1000,
    endedAt: ts,
    durationMin: 60,
    volumeKg: 5000,
    hasPr,
  };
}

describe('consistency domain', () => {
  it('formats local date keys consistently', () => {
    expect(toLocalDateKey(new Date(2026, 9, 5, 14, 30))).toBe('2026-10-05');
    expect(toLocalDateKey(new Date(2026, 0, 1, 0, 0))).toBe('2026-01-01');
  });

  it('builds a Monday-first month calendar grid with weekly goal hits', () => {
    // Outubro 2026 começa na quinta-feira (index 3 em Seg=0..Dom=6)
    const sessions: SessionHistoryItem[] = [
      makeSession('1', 2026, 9, 5, true),  // Seg
      makeSession('2', 2026, 9, 7, false), // Qua
      makeSession('3', 2026, 9, 9, false), // Sex -> 3 treinos na semana (meta = 3)
      makeSession('4', 2026, 9, 12, false), // Seg próxima semana (1 treino)
    ];

    const grouped = groupSessionsByDateKey(sessions);
    const cal = buildMonthCalendar(
      2026,
      9,
      grouped,
      3,
      new Date(2026, 9, 15, 12, 0)
    );

    expect(cal.monthLabel).toBe('Outubro');
    expect(cal.trainedDaysCount).toBe(4);
    expect(cal.totalSessionsCount).toBe(4);
    expect(cal.weeksHitGoalCount).toBe(1);
    expect(cal.weeks[1].hitGoal).toBe(true);
    expect(cal.weeks[2].hitGoal).toBe(false);

    const oct5 = cal.weeks[1].days.find((d) => d.dayOfMonth === 5 && d.isCurrentMonth);
    expect(oct5?.hasPr).toBe(true);
    expect(oct5?.workoutCount).toBe(1);

    const oct15 = cal.weeks[2].days.find((d) => d.dayOfMonth === 15 && d.isCurrentMonth);
    expect(oct15?.isToday).toBe(true);
  });

  it('computes all-time best weekly streak across consecutive weeks', () => {
    const dates = [
      // Semana 1 (3 treinos)
      new Date(2026, 8, 7, 18, 0).getTime(),
      new Date(2026, 8, 9, 18, 0).getTime(),
      new Date(2026, 8, 11, 18, 0).getTime(),
      // Semana 2 (3 treinos) -> streak 2
      new Date(2026, 8, 14, 18, 0).getTime(),
      new Date(2026, 8, 16, 18, 0).getTime(),
      new Date(2026, 8, 18, 18, 0).getTime(),
      // Semana 3 (falhou: 1 treino)
      new Date(2026, 8, 21, 18, 0).getTime(),
      // Semana 4 (3 treinos) -> streak 1
      new Date(2026, 8, 28, 18, 0).getTime(),
      new Date(2026, 8, 30, 18, 0).getTime(),
      new Date(2026, 9, 2, 18, 0).getTime(),
    ];

    expect(calcBestWeeklyStreak(dates, 3)).toBe(2);
    expect(calcBestWeeklyStreak([], 3)).toBe(0);
  });
});
