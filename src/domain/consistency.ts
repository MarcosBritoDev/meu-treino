export interface SessionHistoryItem {
  id: string;
  name: string;
  workoutId?: string | null;
  groupId?: string | null;
  startedAt: number;
  endedAt: number;
  durationMin: number;
  volumeKg: number;
  hasPr: boolean;
}

export const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

export const WEEKDAY_SHORT_LABELS = [
  'Seg',
  'Ter',
  'Qua',
  'Qui',
  'Sex',
  'Sáb',
  'Dom',
] as const;

export interface CalendarDayCell {
  dateKey: string;
  year: number;
  month: number;
  dayOfMonth: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  isFuture: boolean;
  sessions: SessionHistoryItem[];
  workoutCount: number;
  hasPr: boolean;
}

export interface CalendarWeekRow {
  weekIndex: number;
  days: CalendarDayCell[];
  /** Quantidade de dias distintos com treino nesta semana (Seg-Dom) */
  trainedDaysCount: number;
  /** Quantidade total de sessões concluídas nesta semana (Seg-Dom) */
  sessionsCount: number;
  /** Se a semana atingiu a meta semanal de treinos */
  hitGoal: boolean;
  /** Se ao menos um dia desta semana pertence ao mês exibido */
  hasCurrentMonthDay: boolean;
}

export interface MonthCalendarData {
  year: number;
  month: number; // 0-11
  monthLabel: string;
  weeks: CalendarWeekRow[];
  trainedDaysCount: number;
  totalSessionsCount: number;
  totalDurationMin: number;
  totalVolumeKg: number;
  weeksHitGoalCount: number;
  totalWeeksInMonth: number;
}

/**
 * Converte um Date ou timestamp local para chave YYYY-MM-DD.
 */
export function toLocalDateKey(input: Date | number): string {
  const d = input instanceof Date ? input : new Date(input);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Agrupa sessões concluídas por chave de data local (YYYY-MM-DD),
 * ordenadas da mais recente para a mais antiga dentro do dia.
 */
export function groupSessionsByDateKey(
  sessions: SessionHistoryItem[]
): Map<string, SessionHistoryItem[]> {
  const map = new Map<string, SessionHistoryItem[]>();
  if (!sessions || sessions.length === 0) return map;

  for (const s of sessions) {
    const ts = s.endedAt || s.startedAt;
    if (!Number.isFinite(ts) || ts <= 0) continue;
    const key = toLocalDateKey(ts);
    const existing = map.get(key);
    if (existing) {
      existing.push(s);
    } else {
      map.set(key, [s]);
    }
  }

  for (const list of map.values()) {
    list.sort((a, b) => (b.endedAt || b.startedAt) - (a.endedAt || a.startedAt));
  }

  return map;
}

/**
 * Constrói a grade mensal (semanas iniciando na Segunda-feira) com métricas de consistência.
 */
export function buildMonthCalendar(
  year: number,
  month: number,
  sessionsByDateKey: Map<string, SessionHistoryItem[]>,
  weeklyGoal: number = 3,
  referenceDate: Date = new Date()
): MonthCalendarData {
  const safeGoal = Math.min(7, Math.max(1, Math.floor(weeklyGoal || 3)));
  const todayKey = toLocalDateKey(referenceDate);
  const todayStartTs = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    0,
    0,
    0,
    0
  ).getTime();

  const firstDayOfMonth = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // Segunda = 0, ..., Domingo = 6
  const firstWeekdayMon0 = (firstDayOfMonth.getDay() + 6) % 7;
  const totalCells = Math.ceil((firstWeekdayMon0 + daysInMonth) / 7) * 7;

  const startDate = new Date(year, month, 1 - firstWeekdayMon0);

  const cells: CalendarDayCell[] = [];
  let trainedDaysCount = 0;
  let totalSessionsCount = 0;
  let totalDurationMin = 0;
  let totalVolumeKg = 0;

  for (let i = 0; i < totalCells; i++) {
    const cellDate = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate() + i
    );
    const cYear = cellDate.getFullYear();
    const cMonth = cellDate.getMonth();
    const cDay = cellDate.getDate();
    const dateKey = toLocalDateKey(cellDate);
    const isCurrentMonth = cYear === year && cMonth === month;
    const isToday = dateKey === todayKey;
    const cellStartTs = new Date(cYear, cMonth, cDay, 0, 0, 0, 0).getTime();
    const isFuture = cellStartTs > todayStartTs;

    const daySessions = sessionsByDateKey.get(dateKey) ?? [];
    const workoutCount = daySessions.length;
    const hasPr = daySessions.some((s) => s.hasPr);

    if (isCurrentMonth && workoutCount > 0) {
      trainedDaysCount++;
      totalSessionsCount += workoutCount;
      for (const s of daySessions) {
        totalDurationMin += s.durationMin || 0;
        totalVolumeKg += s.volumeKg || 0;
      }
    }

    cells.push({
      dateKey,
      year: cYear,
      month: cMonth,
      dayOfMonth: cDay,
      isCurrentMonth,
      isToday,
      isFuture,
      sessions: daySessions,
      workoutCount,
      hasPr,
    });
  }

  const weeks: CalendarWeekRow[] = [];
  let weeksHitGoalCount = 0;

  for (let w = 0; w < cells.length / 7; w++) {
    const weekDays = cells.slice(w * 7, (w + 1) * 7);
    const weekTrainedDays = weekDays.filter((d) => d.workoutCount > 0).length;
    const weekSessionsCount = weekDays.reduce((acc, d) => acc + d.workoutCount, 0);
    const hitGoal = weekSessionsCount >= safeGoal || weekTrainedDays >= safeGoal;
    const hasCurrentMonthDay = weekDays.some((d) => d.isCurrentMonth);

    if (hasCurrentMonthDay && hitGoal) {
      weeksHitGoalCount++;
    }

    weeks.push({
      weekIndex: w,
      days: weekDays,
      trainedDaysCount: weekTrainedDays,
      sessionsCount: weekSessionsCount,
      hitGoal,
      hasCurrentMonthDay,
    });
  }

  return {
    year,
    month,
    monthLabel: MONTH_NAMES_PT[month] ?? '',
    weeks,
    trainedDaysCount,
    totalSessionsCount,
    totalDurationMin,
    totalVolumeKg,
    weeksHitGoalCount,
    totalWeeksInMonth: weeks.length,
  };
}

/**
 * Calcula a maior sequência histórica (recorde) de semanas consecutivas
 * atingindo pelo menos `targetDaysPerWeek` treinos concluídos (Seg a Dom).
 */
export function calcBestWeeklyStreak(
  completedSessionDates: (number | Date | string | null | undefined)[],
  targetDaysPerWeek: number = 3
): number {
  const target =
    typeof targetDaysPerWeek === 'number' && targetDaysPerWeek > 0
      ? Math.floor(targetDaysPerWeek)
      : 3;

  if (!completedSessionDates || completedSessionDates.length === 0) {
    return 0;
  }

  // Agrupa contagem de sessões por timestamp da segunda-feira 00:00:00 local
  const weekCounts = new Map<number, number>();
  for (const item of completedSessionDates) {
    if (item == null) continue;
    const d = item instanceof Date ? new Date(item.getTime()) : new Date(item);
    const ts = d.getTime();
    if (!Number.isFinite(ts) || ts <= 0) continue;

    const day = d.getDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const monday = new Date(
      d.getFullYear(),
      d.getMonth(),
      d.getDate() + diffToMonday,
      0,
      0,
      0,
      0
    ).getTime();

    weekCounts.set(monday, (weekCounts.get(monday) ?? 0) + 1);
  }

  if (weekCounts.size === 0) return 0;

  // Ordena semanas que bateram a meta e verifica semanas consecutivas
  // (diferença exata de 7 dias no calendário local)
  const qualifyingMondays = Array.from(weekCounts.entries())
    .filter(([, count]) => count >= target)
    .map(([mondayTs]) => mondayTs)
    .sort((a, b) => a - b);

  if (qualifyingMondays.length === 0) return 0;

  let best = 1;
  let current = 1;

  for (let i = 1; i < qualifyingMondays.length; i++) {
    const prevDate = new Date(qualifyingMondays[i - 1]);
    const expectedNextMonday = new Date(
      prevDate.getFullYear(),
      prevDate.getMonth(),
      prevDate.getDate() + 7,
      0,
      0,
      0,
      0
    ).getTime();

    if (qualifyingMondays[i] === expectedNextMonday) {
      current++;
      if (current > best) best = current;
    } else {
      current = 1;
    }
  }

  return best;
}
