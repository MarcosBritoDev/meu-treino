import { formatarPeso } from './weight';
import { ALL_MUSCLES } from './exerciseCatalog';

const ptBrCountFormatter = new Intl.NumberFormat('pt-BR');

export interface ExerciseItemData {
  id: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  kind: 'composto' | 'isolamento';
  defaultIncrement: number;
  defaultRestS: number;
  notes?: string | null;
  isCustom: boolean;
  archived: boolean;
  bestWeight?: number | null;
  bestReps?: number | null;
  secondaryMuscles?: string[] | string;
  defaultTargetType?: 'reps' | 'time' | string;
}

export const ORDERED_MUSCLE_GROUPS = [
  'Peito',
  'Costas',
  'Pernas',
  'Ombros',
  'Braços',
  'Abdômen',
] as const;

export const FILTER_CHIPS = [
  'Todos',
  'Peito',
  'Costas',
  'Pernas',
  'Ombros',
  'Braços',
  'Abdômen',
] as const;

export type FilterChip = (typeof FILTER_CHIPS)[number];

/**
 * Remove acentos, caracteres diacríticos e converte para minúsculas
 */
export function normalizeSearchText(text: string): string {
  if (!text) return '';
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Formata o cabeçalho de seção de grupo muscular estritamente em sentence case.
 * Exemplo: "Peito · 2 exercícios", "Pernas · 1 exercício", "Peito · 1.284 exercícios".
 */
export function formatGroupHeader(group: string, count: number): string {
  const safeCount = Number.isFinite(count) ? count : 0;
  const noun = safeCount === 1 ? 'exercício' : 'exercícios';
  const cleanGroup = (group || '').replace(/\s+/g, ' ').trim() || 'Outro';
  return `${cleanGroup} · ${ptBrCountFormatter.format(safeCount)} ${noun}`;
}

/**
 * Formata a melhor marca (PR) em Outfit com algarismos tabulares e unidade ativa.
 * Séries com peso 0 exibem "Peso corporal × N".
 * Retorna null se o exercício nunca tiver sido treinado com séries válidas.
 */
export function formatExercisePR(
  bestWeight: number | null | undefined,
  bestReps: number | null | undefined,
  unit: 'kg' | 'lb'
): string | null {
  if (bestWeight == null || bestReps == null) {
    return null;
  }
  const weightNum = Number(bestWeight);
  const repsNum = Number(bestReps);
  if (!Number.isFinite(weightNum) || !Number.isFinite(repsNum) || repsNum <= 0 || weightNum < 0) {
    return null;
  }
  const repsText = ptBrCountFormatter.format(Math.round(repsNum));
  if (weightNum === 0) {
    return `Peso corporal × ${repsText}`;
  }
  return `${formatarPeso(weightNum, unit)} × ${repsText}`;
}

export interface ExerciseSection {
  group: string;
  data: ExerciseItemData[];
}

function normalizeDisplayGroupName(rawGroup: string | null | undefined): string {
  const cleaned = (rawGroup || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Outro';

  const norm = normalizeSearchText(cleaned);
  const legacyMatch = ORDERED_MUSCLE_GROUPS.find((g) => normalizeSearchText(g) === norm);
  if (legacyMatch) return legacyMatch;

  const catalogMatch = ALL_MUSCLES.find((m) => normalizeSearchText(m) === norm);
  if (catalogMatch) return catalogMatch;

  return cleaned;
}

const ORDERED_SECTION_GROUPS: readonly string[] = [
  ...ORDERED_MUSCLE_GROUPS,
  ...ALL_MUSCLES.filter(
    (m) => !ORDERED_MUSCLE_GROUPS.some((legacy) => normalizeSearchText(legacy) === normalizeSearchText(m))
  ),
];

/**
 * Filtra e agrupa exercícios respeitando os grupos legados e a ordem anatômica do catálogo,
 * com ordenação alfabética dos nomes.
 * Combina busca (sem acentos / caixa alta) e chip por lógica E.
 * Exercícios arquivados são desconsiderados.
 */
export function filterAndGroupExercises(
  exercises: ExerciseItemData[],
  selectedGroup: string,
  searchQuery: string
): ExerciseSection[] {
  const q = normalizeSearchText(searchQuery);
  const selectedGroupNorm = normalizeSearchText(selectedGroup);

  // Filtra exercícios
  const filtered = exercises.filter((ex) => {
    if (ex.archived) return false;

    const exGroupDisplay = normalizeDisplayGroupName(ex.muscleGroup);

    // Filtro por chip
    if (selectedGroup !== 'Todos' && normalizeSearchText(exGroupDisplay) !== selectedGroupNorm) {
      return false;
    }

    // Filtro por texto de busca (nome ou grupo muscular)
    if (q.length > 0) {
      const nameNorm = normalizeSearchText(ex.name);
      const muscleNorm = normalizeSearchText(ex.muscleGroup);
      if (!nameNorm.includes(q) && !muscleNorm.includes(q)) {
        return false;
      }
    }

    return true;
  });

  // Agrupa por nome canônico de músculo/região (case-insensitive)
  const groupedMap = new Map<string, ExerciseItemData[]>();
  for (const ex of filtered) {
    const key = normalizeDisplayGroupName(ex.muscleGroup);
    const bucket = groupedMap.get(key);
    if (bucket) {
      bucket.push(ex);
    } else {
      groupedMap.set(key, [ex]);
    }
  }

  const sections: ExerciseSection[] = [];

  for (const group of ORDERED_SECTION_GROUPS) {
    const itemsInGroup = groupedMap.get(group);
    if (itemsInGroup && itemsInGroup.length > 0) {
      itemsInGroup.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      sections.push({ group, data: itemsInGroup });
      groupedMap.delete(group);
    }
  }

  // Eventuais grupos customizados fora do catálogo padrão, ordenados alfabeticamente
  const customGroups = Array.from(groupedMap.keys()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  for (const group of customGroups) {
    const itemsInGroup = groupedMap.get(group);
    if (itemsInGroup && itemsInGroup.length > 0) {
      itemsInGroup.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      sections.push({ group, data: itemsInGroup });
    }
  }

  return sections;
}

/**
 * Retorna o título da tela de estado vazio conforme a biblioteca ter ou não itens.
 */
export function getEmptyStateTitle(isLibraryEmpty: boolean): string {
  if (isLibraryEmpty) {
    return 'Sua biblioteca está vazia';
  }
  return 'Nenhum exercício encontrado';
}

/**
 * Retorna a mensagem descritiva do estado vazio.
 * Formato especificado: Não encontramos "<termo>" na sua biblioteca.
 */
export function getEmptyStateDescription(
  isLibraryEmpty: boolean,
  searchQuery: string,
  selectedGroup: string
): string {
  if (isLibraryEmpty) {
    return 'Cadastre seu primeiro exercício para começar a montar seus treinos.';
  }
  const q = searchQuery.trim();
  if (q.length > 0) {
    return `Não encontramos "${q}" na sua biblioteca.`;
  }
  if (selectedGroup !== 'Todos') {
    return `Não encontramos exercícios para o grupo "${selectedGroup}" na sua biblioteca.`;
  }
  return 'Não encontramos resultados para os filtros selecionados na sua biblioteca.';
}

/**
 * Verifica se já existe um exercício ativo com o mesmo nome no mesmo grupo muscular,
 * ignorando acentos e maiúsculas/minúsculas.
 */
export function isExerciseNameDuplicate(
  name: string,
  muscleGroup: string,
  existingExercises: { name: string; muscleGroup: string; archived?: boolean }[]
): boolean {
  const normName = normalizeSearchText(name);
  if (!normName || !muscleGroup) return false;

  return existingExercises.some((ex) => {
    if (ex.archived) return false;
    return (
      ex.muscleGroup.trim().toLowerCase() === muscleGroup.trim().toLowerCase() &&
      normalizeSearchText(ex.name) === normName
    );
  });
}

/**
 * Deriva a região corporal a partir do grupo muscular:
 * Peito, Costas, Ombros, Braços -> "Membros superiores"
 * Pernas -> "Membros inferiores"
 * Abdômen -> "Core e abdômen"
 */
export function deriveBodyRegion(muscleGroup: string): string {
  const norm = normalizeSearchText(muscleGroup);
  if (
    norm.includes('peito') ||
    norm.includes('costas') ||
    norm.includes('ombro') ||
    norm.includes('braco') ||
    norm.includes('triceps') ||
    norm.includes('biceps')
  ) {
    return 'Membros superiores';
  }
  if (
    norm.includes('perna') ||
    norm.includes('quadriceps') ||
    norm.includes('posterior') ||
    norm.includes('gluteo') ||
    norm.includes('panturrilha')
  ) {
    return 'Membros inferiores';
  }
  if (norm.includes('abdomen') || norm.includes('core') || norm.includes('lombar')) {
    return 'Core e abdômen';
  }
  return 'Geral';
}

export interface ExecutionTip {
  title: string;
  text: string;
}

/**
 * Converte as notas do exercício em até 3 cartões de dicas de execução.
 * Se notes for vazio ou nulo, retorna array vazio para ocultar a seção.
 */
export function parseExecutionTips(notes?: string | null): ExecutionTip[] {
  if (!notes || !notes.trim()) return [];

  const raw = notes.trim();
  // Divide por quebras de linha ou frases terminadas em ponto/ponto-e-vírgula
  const sentences = raw
    .split(/(?<=[.;\n])\s+/)
    .map((s) => s.trim().replace(/^[•\-\*]\s*/, ''))
    .filter((s) => s.length > 3);

  if (sentences.length === 0) {
    return [{ title: 'Instrução técnica', text: raw }];
  }

  const defaultTitles = [
    'Postura e alinhamento',
    'Trajetória e controle',
    'Amplitude completa',
  ];

  return sentences.slice(0, 3).map((sent, idx) => {
    // Se a frase contiver dois pontos (ex: "Banco a 30°: Inclinação ideal"), usa a primeira parte como título
    if (sent.includes(':')) {
      const parts = sent.split(':');
      return {
        title: parts[0].trim(),
        text: parts.slice(1).join(':').trim(),
      };
    }
    return {
      title: defaultTitles[idx] || 'Dica técnica',
      text: sent,
    };
  });
}

export interface EvolutionPoint {
  date: number; // timestamp ms
  weight: number; // peso em kg
  epley1rmKg?: number;
  brzycki1rmKg?: number;
  bestSetWeightKg?: number;
  bestSetReps?: number;
}

export interface EvolutionStats {
  points: EvolutionPoint[];
  cycleChangePercent: number;
  peakWeight: number;
}

export type EvolutionPresetPeriod = '4 sem' | '3 meses' | 'tudo';

export type EvolutionPeriodFilter =
  | EvolutionPresetPeriod
  | { type: 'custom'; startTs: number; endTs: number; label?: string };

/**
 * Normaliza um intervalo de timestamps para cobrir o início do primeiro dia (00:00:00.000)
 * até o fim do último dia (23:59:59.999) no fuso horário local.
 */
export function normalizeLocalDateRange(
  startTs: number,
  endTs: number
): { startTs: number; endTs: number } {
  const minTs = Math.min(startTs, endTs);
  const maxTs = Math.max(startTs, endTs);
  const s = new Date(minTs);
  const e = new Date(maxTs);
  return {
    startTs: new Date(s.getFullYear(), s.getMonth(), s.getDate(), 0, 0, 0, 0).getTime(),
    endTs: new Date(e.getFullYear(), e.getMonth(), e.getDate(), 23, 59, 59, 999).getTime(),
  };
}

/**
 * Filtra itens com timestamp `date` dentro de um intervalo normalizado por dia local.
 */
export function filterByDateRange<T extends { date: number }>(
  items: T[],
  startTs: number,
  endTs: number
): T[] {
  if (!items || items.length === 0) return [];
  const { startTs: normStart, endTs: normEnd } = normalizeLocalDateRange(startTs, endTs);
  return items.filter((item) => item.date >= normStart && item.date <= normEnd);
}

/**
 * Filtra pontos de evolução por período (4 semanas, 3 meses, tudo ou intervalo customizado)
 * e calcula a variação percentual no ciclo e o pico de carga, sem fallback silencioso.
 */
export function filterEvolutionByPeriod(
  allPoints: EvolutionPoint[],
  period: EvolutionPeriodFilter,
  now: number = Date.now()
): EvolutionStats {
  if (!allPoints || allPoints.length === 0) {
    return { points: [], cycleChangePercent: 0, peakWeight: 0 };
  }

  let effectivePoints: EvolutionPoint[];

  if (typeof period === 'object' && period.type === 'custom') {
    effectivePoints = filterByDateRange(allPoints, period.startTs, period.endTs);
  } else {
    let minDate = 0;
    if (period === '4 sem') {
      minDate = now - 28 * 24 * 60 * 60 * 1000;
    } else if (period === '3 meses') {
      minDate = now - 90 * 24 * 60 * 60 * 1000;
    }

    effectivePoints = minDate > 0
      ? allPoints.filter((p) => p.date >= minDate)
      : allPoints;
  }

  if (effectivePoints.length === 0) {
    return { points: [], cycleChangePercent: 0, peakWeight: 0 };
  }

  const peakWeight = Math.max(...effectivePoints.map((p) => p.weight));

  let cycleChangePercent = 0;
  if (effectivePoints.length >= 2) {
    const first = effectivePoints[0].weight;
    const last = effectivePoints[effectivePoints.length - 1].weight;
    if (first > 0) {
      cycleChangePercent = ((last - first) / first) * 100;
    }
  }

  return {
    points: effectivePoints,
    cycleChangePercent,
    peakWeight,
  };
}

const SHORT_MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const LONG_MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'
];

/**
 * Formata data no estilo "24 de out"
 */
export function formatPtBrDateMedium(timestamp: number | null): string {
  if (!timestamp) return '—';
  const d = new Date(timestamp);
  const day = d.getDate();
  const month = SHORT_MONTHS[d.getMonth()] || '';
  return `${day} de ${month}`;
}

/**
 * Formata data no estilo "24 de outubro" (ou "24 de outubro de 2024" se for de outro ano)
 */
export function formatPtBrDateLong(timestamp: number | null): string {
  if (!timestamp) return '—';
  const d = new Date(timestamp);
  const day = d.getDate();
  const month = LONG_MONTHS[d.getMonth()] || '';
  const currentYear = new Date().getFullYear();
  if (d.getFullYear() !== currentYear) {
    return `${day} de ${month} de ${d.getFullYear()}`;
  }
  return `${day} de ${month}`;
}

/**
 * Formata data curta no estilo "24 Out" (para eixos de gráficos)
 */
export function formatPtBrDateDayMonth(timestamp: number | null): string {
  if (!timestamp) return '—';
  const d = new Date(timestamp);
  const day = String(d.getDate()).padStart(2, '0');
  const month = SHORT_MONTHS[d.getMonth()] || '';
  const monthCap = month.charAt(0).toUpperCase() + month.slice(1);
  return `${day} ${monthCap}`;
}



