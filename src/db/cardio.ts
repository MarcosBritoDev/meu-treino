import { desc, eq } from 'drizzle-orm';
import { getDb } from './client';
import {
  cardioLogs,
  type CardioLog,
  type CardioSource,
  type CardioType,
  type InsertCardioLog,
} from './schema';

export interface CreateCardioLogInput {
  id?: string;
  workoutSessionId?: string | null;
  type: CardioType;
  durationSeconds: number;
  stepsOrReps: number;
  source: CardioSource;
  speedKmh?: number | null;
  inclinePercent?: number | null;
  resistanceLevel?: number | null;
  notes?: string | null;
  createdAt?: number;
}

/**
 * Gera um identificador único UUID v4 compatível com Hermes (sem dependência nativa).
 */
function generateCardioLogId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    const value = char === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

/**
 * Insere um novo registro de cardio na tabela `cardio_logs` e retorna o registro salvo.
 */
export function insertCardioLog(input: CreateCardioLogInput): CardioLog {
  const db = getDb();

  const normalizeOptionalNumber = (
    value: number | null | undefined,
    roundInt = false
  ): number | null => {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      return null;
    }
    return roundInt ? Math.round(value) : Math.round(value * 10) / 10;
  };

  const trimmedNotes =
    typeof input.notes === 'string' && input.notes.trim().length > 0
      ? input.notes.trim()
      : null;

  const record: InsertCardioLog = {
    id: input.id ?? generateCardioLogId(),
    workoutSessionId: input.workoutSessionId ?? null,
    type: input.type,
    durationSeconds: Math.max(0, Math.round(input.durationSeconds)),
    stepsOrReps: Math.max(0, Math.round(input.stepsOrReps)),
    source: input.source,
    speedKmh: normalizeOptionalNumber(input.speedKmh),
    inclinePercent: normalizeOptionalNumber(input.inclinePercent),
    resistanceLevel: normalizeOptionalNumber(input.resistanceLevel, true),
    notes: trimmedNotes,
    createdAt: input.createdAt ?? Date.now(),
  };

  db.insert(cardioLogs).values(record).run();

  return {
    id: record.id,
    workoutSessionId: record.workoutSessionId ?? null,
    type: record.type,
    durationSeconds: record.durationSeconds,
    stepsOrReps: record.stepsOrReps,
    source: record.source,
    speedKmh: record.speedKmh ?? null,
    inclinePercent: record.inclinePercent ?? null,
    resistanceLevel: record.resistanceLevel ?? null,
    notes: record.notes ?? null,
    createdAt: record.createdAt,
  };
}

/**
 * Lista os registros de cardio mais recentes em ordem decrescente de criação.
 */
export function getRecentCardioLogs(limit = 20): CardioLog[] {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(200, Math.round(limit)));

  return db
    .select()
    .from(cardioLogs)
    .orderBy(desc(cardioLogs.createdAt))
    .limit(safeLimit)
    .all();
}

/**
 * Lista registros de cardio vinculados a uma sessão de treino específica.
 */
export function getCardioLogsBySession(workoutSessionId: string): CardioLog[] {
  const db = getDb();

  return db
    .select()
    .from(cardioLogs)
    .where(eq(cardioLogs.workoutSessionId, workoutSessionId))
    .orderBy(desc(cardioLogs.createdAt))
    .all();
}

/**
 * Remove um registro de cardio pelo ID.
 */
export function deleteCardioLog(id: string): boolean {
  const db = getDb();
  const result = db.delete(cardioLogs).where(eq(cardioLogs.id, id)).run();
  return result.changes > 0;
}

/**
 * Formata os metadados opcionais (velocidade, inclinação, resistência e nota)
 * em uma string curta para exibição compacta no histórico e exportação.
 */
export function formatCardioDetails(details: {
  speedKmh?: number | null;
  inclinePercent?: number | null;
  resistanceLevel?: number | null;
  notes?: string | null;
}): string | null {
  const parts: string[] = [];

  if (typeof details.speedKmh === 'number' && Number.isFinite(details.speedKmh) && details.speedKmh > 0) {
    parts.push(`${String(details.speedKmh).replace('.', ',')} km/h`);
  }
  if (
    typeof details.inclinePercent === 'number' &&
    Number.isFinite(details.inclinePercent) &&
    details.inclinePercent > 0
  ) {
    parts.push(`${String(details.inclinePercent).replace('.', ',')}% incl.`);
  }
  if (
    typeof details.resistanceLevel === 'number' &&
    Number.isFinite(details.resistanceLevel) &&
    details.resistanceLevel > 0
  ) {
    parts.push(`Nv. ${Math.round(details.resistanceLevel)}`);
  }
  if (typeof details.notes === 'string' && details.notes.trim().length > 0) {
    parts.push(details.notes.trim());
  }

  return parts.length > 0 ? parts.join(' · ') : null;
}
