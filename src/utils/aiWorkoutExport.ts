import * as Clipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import type {
  AiExportExerciseItem,
  AiExportSetItem,
  AiWorkoutExportData,
  WeightUnit,
} from '../db/progress';
import type { E1rmTrend30dItem } from '../domain/aiExportAnalytics';
import { formatarPeso, KG_TO_LB } from '../domain/weight';
import { isMicroPauseTechnique } from '../domain/techniqueMath';

export interface AiWorkoutExportOptions {
  includeAiPrompt: boolean;
  includeProgressionTable: boolean;
  includeSessionLogs: boolean;
  includeTrendsAndFatigue?: boolean;
}

const ptBrIntFormatter = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 0,
});

const ptBrDecimalFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const WEEKDAYS_PT_BR = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
] as const;

export function formatIntPtBr(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value);
  return ptBrIntFormatter.format(Object.is(rounded, -0) ? 0 : rounded);
}

export function formatDecimalPtBr(value: number): string {
  if (!Number.isFinite(value)) return '0,0';
  const rounded = Math.round(value * 10) / 10;
  return ptBrDecimalFormatter.format(Object.is(rounded, -0) ? 0 : rounded);
}

export function formatVolumeNumberPtBr(volumeKg: number, unit: WeightUnit): string {
  const safe = Number.isFinite(volumeKg) ? volumeKg : 0;
  const converted = unit === 'lb' ? safe * KG_TO_LB : safe;
  return formatIntPtBr(converted);
}

export function formatVolumeWithUnitPtBr(volumeKg: number, unit: WeightUnit): string {
  return `${formatVolumeNumberPtBr(volumeKg, unit)} ${unit}`;
}

export function formatLoadPtBr(weightKg: number, unit: WeightUnit): string {
  if (!Number.isFinite(weightKg) || weightKg <= 0) {
    return 'Peso corporal';
  }
  return formatarPeso(weightKg, unit);
}

export function formatRestTimePtBr(restSeconds: number | null | undefined): string {
  const safe = typeof restSeconds === 'number' && Number.isFinite(restSeconds) ? Math.round(restSeconds) : 0;
  if (safe <= 0) return '0s';
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (secs === 0) return `${mins}min`;
  return `${mins}min ${secs}s`;
}

export function formatDatePtBr(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '—';
  const d = new Date(timestamp);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

export function formatWeekdayPtBr(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '';
  return WEEKDAYS_PT_BR[new Date(timestamp).getDay()] ?? '';
}

function formatDeltaPtBr(deltaPercent: number | null, comparisonLabel: string | null): string {
  if (deltaPercent === null || !comparisonLabel) return 'Sem base anterior';
  const sign = deltaPercent > 0 ? '+' : '';
  return `${sign}${formatIntPtBr(deltaPercent)}% vs. ${comparisonLabel}`;
}

function formatTechniqueLabel(type: string, dropPercent: number | null): string | null {
  const normalized = (type || 'normal').trim().toLowerCase();
  if (normalized === 'drop') {
    const pct = dropPercent != null ? ` (-${formatIntPtBr(dropPercent)}%)` : '';
    return `Drop-set${pct}`;
  }
  if (normalized === 'cluster') return 'Cluster';
  if (normalized === 'muscle_round') return 'Muscle Round';
  if (normalized === 'myo_reps') return 'Myo-Reps';
  if (normalized === 'rest_pause') return 'Rest-Pause';
  if (normalized === 'failure') return 'Até a falha';
  return null;
}

function parseSubRepsDisplay(rawSubReps: string | null): string | null {
  if (!rawSubReps) return null;
  try {
    const parsed = JSON.parse(rawSubReps);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((n) => String(n)).join(' + ');
    }
  } catch {
    // ignore malformed json
  }
  return null;
}

function collectExerciseTechniques(exercise: AiExportExerciseItem): string[] {
  const tags = new Set<string>();
  if (exercise.supersetType === 'biset') {
    tags.add('Bi-set');
  } else if (exercise.supersetType === 'superset') {
    tags.add('Superset');
  }
  for (const st of exercise.sets) {
    const label = formatTechniqueLabel(st.type, st.dropPercent);
    if (label) tags.add(label);
  }
  return Array.from(tags);
}

function formatSetLine(set: AiExportSetItem, indexInList: number, unit: WeightUnit): string {
  const loadStr = formatLoadPtBr(set.weightKg, unit);
  const subReps = isMicroPauseTechnique(set.type) ? parseSubRepsDisplay(set.subReps) : null;
  const repsStr = subReps ? `${set.reps} reps (${subReps})` : `${set.reps} reps`;

  const tags: string[] = [];
  if (set.isWarmup) {
    tags.push('Aquecimento');
  }
  const techLabel = formatTechniqueLabel(set.type, set.dropPercent);
  if (techLabel) {
    tags.push(techLabel);
  }
  if (set.rpe != null && Number.isFinite(set.rpe)) {
    tags.push(`RPE ${formatDecimalPtBr(set.rpe)}`);
  }
  if (set.isPrWeight || set.isPrVolume) {
    const prParts: string[] = [];
    if (set.isPrWeight) prParts.push('carga');
    if (set.isPrVolume) prParts.push('volume');
    tags.push(`PR (${prParts.join(' + ')})`);
  }

  const suffix = tags.length > 0 ? ` [${tags.join(' · ')}]` : '';
  return `  - Série ${indexInList + 1}: ${loadStr} × ${repsStr}${suffix}`;
}

function formatBestSetCompact(weightKg: number, reps: number, unit: WeightUnit): string {
  if (weightKg <= 0) {
    return `Peso corporal × ${reps}`;
  }
  return `${formatarPeso(weightKg, unit)} × ${reps}`;
}

function escapeMarkdownCell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function formatSignedDeltaWeight(deltaKg: number, unit: WeightUnit): string {
  const sign = deltaKg > 0 ? '+' : '';
  return `${sign}${formatarPeso(deltaKg, unit)}`;
}

function formatE1rmTrendLabel(row: E1rmTrend30dItem, unit: WeightUnit): string {
  if (row.direction === 'single' || row.deltaKg === null) {
    return '1 sessão nos últimos 30d';
  }
  const deltaWeight = formatSignedDeltaWeight(row.deltaKg, unit);
  const pctStr =
    row.deltaPercent !== null
      ? ` (${row.deltaPercent > 0 ? '+' : ''}${formatDecimalPtBr(row.deltaPercent)}%)`
      : '';
  if (row.direction === 'up') return `Alta: ${deltaWeight}${pctStr}`;
  if (row.direction === 'down') return `Queda: ${deltaWeight}${pctStr}`;
  return `Estável: ${deltaWeight}${pctStr}`;
}

/**
 * Gera o documento Markdown completo formatado em pt-BR para análise por IA.
 */
export function generateAiWorkoutMarkdown(
  data: AiWorkoutExportData,
  options: AiWorkoutExportOptions
): string {
  const sections: string[] = [];
  const unit = data.unit;

  // a) Prompt inicial para IA
  if (options.includeAiPrompt) {
    sections.push(
      [
        '## Prompt para Análise (Personal Trainer IA)',
        '',
        'Atue como um personal trainer e especialista em fisiologia do exercício e periodização. Analise o relatório de treinos abaixo (incluindo tendências de e1RM, volume semanal e exercícios estagnados) e forneça uma avaliação prática e objetiva em português:',
        '1. **Volume semanal por grupo muscular**: compare as séries válidas na semana (últimos 7 dias) com a média do período; aponte músculos sub-treinados (< 10 séries/sem) ou com possível excesso de fadiga (> 20 séries/sem) e sugira ajustes concretos de volume.',
        '2. **Tendência de e1RM (30 dias) e progressão**: identifique exercícios em alta, estáveis ou em queda nos últimos 30 dias e avalie se a resposta de força está adequada.',
        '3. **Exercícios estagnados e troca de estímulo**: para cada exercício estagnado (3+ sessões seguidas sem progressão de carga ou repetições), recomende uma ação concreta (troca de variação, ajuste na faixa de repetições, redução de volume/RPE ou deload pontual).',
        '4. **Consistência, recuperação e plano de ação**: analise frequência semanal, duração média das sessões, uso de técnicas avançadas e liste de 3 a 5 recomendações práticas imediatas para o próximo microciclo.',
      ].join('\n')
    );
  }

  // b) Resumo executivo
  const weeks = Math.max(0.1, Math.round((data.durationDays / 7) * 10) / 10);
  const periodRangeStr = `${formatDatePtBr(data.startDateTs)} a ${formatDatePtBr(data.endDateTs)}`;
  const durationStr = `${formatIntPtBr(data.durationDays)} ${
    data.durationDays === 1 ? 'dia' : 'dias'
  } (${formatDecimalPtBr(weeks)} semanas)`;

  const volumeComparativo =
    data.previousPeriodVolumeKg !== null
      ? ` (${formatDeltaPtBr(data.volumeDeltaPercent, data.comparisonLabel)})`
      : '';
  const setsComparativo =
    data.previousPeriodValidSets !== null
      ? ` (${formatDeltaPtBr(data.setsDeltaPercent, data.comparisonLabel)})`
      : '';

  const executiveLines: string[] = [
    '## Resumo Executivo',
    '',
    `- **Período**: ${data.periodLabel} (${periodRangeStr})`,
    `- **Duração**: ${durationStr}`,
    `- **Filtro ativo**: ${data.activeFilterLabel}`,
    `- **Total de sessões**: ${formatIntPtBr(data.sessionCount)}`,
    `- **Frequência média semanal**: ${formatDecimalPtBr(data.avgFrequencyPerWeek)} sessões/sem`,
    `- **Duração média por sessão**: ${formatIntPtBr(data.avgDurationMin)} min`,
    `- **Volume total**: ${formatVolumeWithUnitPtBr(data.totalVolumeKg, unit)}${volumeComparativo}`,
    `- **Séries válidas**: ${formatIntPtBr(data.totalValidSets)} séries${setsComparativo}`,
  ];

  if (data.prs.length > 0) {
    executiveLines.push(`- **PRs batidos no período (${formatIntPtBr(data.prs.length)})**:`);
    for (const pr of data.prs) {
      const e1rmSuffix =
        pr.e1rmKg !== null ? ` (e1RM ${formatarPeso(pr.e1rmKg, unit)})` : '';
      executiveLines.push(
        `  - ${pr.exerciseName}: ${formatBestSetCompact(pr.weightKg, pr.reps, unit)}${e1rmSuffix} em ${formatDatePtBr(pr.date)}`
      );
    }
  } else {
    executiveLines.push('- **PRs batidos no período**: Nenhum PR registrado no período');
  }

  sections.push(executiveLines.join('\n'));

  // c) Tabela Markdown de Volume por Grupo Muscular
  const muscleLines: string[] = [
    '## Volume por Grupo Muscular',
    '',
    `| Músculo | Séries válidas | Média/sem | Volume (${unit}) | % do total |`,
    '| --- | ---: | ---: | ---: | ---: |',
  ];

  if (data.muscleVolume.length === 0) {
    muscleLines.push('| — | 0 | 0,0 | 0 | 0,0% |');
  } else {
    for (const row of data.muscleVolume) {
      muscleLines.push(
        `| ${escapeMarkdownCell(row.muscleGroup)} | ${formatIntPtBr(row.validSets)} | ${formatDecimalPtBr(
          row.avgSetsPerWeek
        )} | ${formatVolumeNumberPtBr(row.volumeKg, unit)} | ${formatDecimalPtBr(
          row.percentOfTotal
        )}% |`
      );
    }
  }
  sections.push(muscleLines.join('\n'));

  // c2) Contexto de Fadiga e Tendências (e1RM 30d, séries na semana, estagnados)
  const shouldIncludeTrends = options.includeTrendsAndFatigue !== false;
  const hasTrendsContext =
    data.e1rmTrends30d !== undefined ||
    data.weeklyMuscleSets !== undefined ||
    data.stagnantExercises !== undefined;

  if (shouldIncludeTrends && hasTrendsContext) {
    const formulaLabel = data.oneRmFormula === 'brzycki' ? 'Brzycki' : 'Epley';
    const contextLines: string[] = ['## Contexto de Fadiga e Tendências', ''];

    // 1. Tendência de e1RM dos últimos 30 dias por exercício principal
    contextLines.push(`### Tendência de e1RM — Últimos 30 dias (${formulaLabel})`);
    if (!data.e1rmTrends30d || data.e1rmTrends30d.length === 0) {
      contextLines.push('_Sem dados suficientes de e1RM nos últimos 30 dias._');
    } else {
      contextLines.push(
        '| Exercício | Músculo | Sessões (30d) | e1RM inicial | e1RM atual | Tendência |'
      );
      contextLines.push('| --- | --- | ---: | ---: | ---: | --- |');
      for (const row of data.e1rmTrends30d) {
        contextLines.push(
          `| ${escapeMarkdownCell(row.name)} | ${escapeMarkdownCell(
            row.muscleGroup
          )} | ${formatIntPtBr(row.sessionCount)} | ${formatarPeso(
            row.startE1rmKg,
            unit
          )} | ${formatarPeso(row.endE1rmKg, unit)} | ${formatE1rmTrendLabel(row, unit)} |`
        );
      }
    }
    contextLines.push('');

    // 2. Contagem de séries válidas por grupo muscular na semana (últimos 7 dias)
    contextLines.push('### Séries Válidas na Semana (Últimos 7 dias)');
    if (!data.weeklyMuscleSets || data.weeklyMuscleSets.length === 0) {
      contextLines.push('_Nenhuma série válida registrada nos últimos 7 dias._');
    } else {
      contextLines.push(
        `| Músculo | Séries válidas (7d) | Sessões (7d) | Volume 7d (${unit}) |`
      );
      contextLines.push('| --- | ---: | ---: | ---: |');
      for (const row of data.weeklyMuscleSets) {
        contextLines.push(
          `| ${escapeMarkdownCell(row.muscleGroup)} | ${formatIntPtBr(
            row.validSets
          )} | ${formatIntPtBr(row.sessionCount)} | ${formatVolumeNumberPtBr(
            row.volumeKg,
            unit
          )} |`
        );
      }
    }
    contextLines.push('');

    // 3. Exercícios estagnados (3+ sessões seguidas sem progressão)
    contextLines.push('### Exercícios Estagnados (3+ sessões seguidas sem progressão)');
    if (!data.stagnantExercises || data.stagnantExercises.length === 0) {
      contextLines.push(
        '_Nenhum exercício estagnado (3+ sessões seguidas sem progressão de carga ou repetições)._'
      );
    } else {
      for (const ex of data.stagnantExercises) {
        const bestStr = formatBestSetCompact(
          ex.lastBestSet.weightKg,
          ex.lastBestSet.reps,
          unit
        );
        const e1rmStr =
          ex.lastBestSet.e1rmKg > 0
            ? ` · e1RM ${formatarPeso(ex.lastBestSet.e1rmKg, unit)}`
            : '';
        contextLines.push(
          `- **${ex.name}** (${ex.muscleGroup}): **${formatIntPtBr(
            ex.consecutiveSessions
          )} sessões seguidas** sem progressão — última melhor série: ${bestStr}${e1rmStr} (em ${formatDatePtBr(
            ex.lastSessionDate
          )})`
        );
      }
    }

    sections.push(contextLines.join('\n').trimEnd());
  }

  // d) Tabela Markdown de Progressão por Exercício
  if (options.includeProgressionTable) {
    const formulaLabel = data.oneRmFormula === 'brzycki' ? 'Brzycki' : 'Epley';
    const progLines: string[] = [
      '## Progressão por Exercício',
      '',
      `| Exercício | Músculo | Sessões | Primeira melhor série | Última melhor série | e1RM (${formulaLabel}) | Status |`,
      '| --- | --- | ---: | --- | --- | ---: | --- |',
    ];

    if (data.exerciseProgression.length === 0) {
      progLines.push('| — | — | 0 | — | — | — | — |');
    } else {
      for (const row of data.exerciseProgression) {
        const firstStr = formatBestSetCompact(
          row.firstBestSet.weightKg,
          row.firstBestSet.reps,
          unit
        );
        const lastStr = formatBestSetCompact(
          row.lastBestSet.weightKg,
          row.lastBestSet.reps,
          unit
        );
        const e1rmStr =
          row.e1rmKg !== null ? formatarPeso(row.e1rmKg, unit) : '—';

        progLines.push(
          `| ${escapeMarkdownCell(row.name)} | ${escapeMarkdownCell(
            row.muscleGroup
          )} | ${formatIntPtBr(row.sessionCount)} | ${firstStr} | ${lastStr} | ${e1rmStr} | ${
            row.status
          } |`
        );
      }
    }
    sections.push(progLines.join('\n'));
  }

  // e) Log detalhado de sessões
  if (options.includeSessionLogs) {
    const logLines: string[] = ['## Log Detalhado de Sessões', ''];

    if (data.sessions.length === 0) {
      logLines.push('_Nenhuma sessão concluída no período selecionado._');
    } else {
      for (const session of data.sessions) {
        const sessionDate = session.endedAt || session.startedAt;
        const dateStr = formatDatePtBr(sessionDate);
        const weekday = formatWeekdayPtBr(sessionDate);
        const volStr = formatVolumeWithUnitPtBr(session.totalVolumeKg, unit);

        logLines.push(
          `### ${dateStr} (${weekday}) — ${session.name} · ${formatIntPtBr(
            session.durationMin
          )} min · ${volStr}`
        );

        if (session.note) {
          logLines.push(`> _Nota da sessão_: ${session.note}`);
        }

        if (session.exercises.length === 0) {
          logLines.push('- _Sem exercícios registrados._');
          logLines.push('');
          continue;
        }

        for (const ex of session.exercises) {
          const equipStr = ex.equipment ? ` (${ex.equipment})` : '';
          const restStr = `Descanso: ${formatRestTimePtBr(ex.restS)}`;
          const techniques = collectExerciseTechniques(ex);
          const techStr =
            techniques.length > 0 ? ` · Técnicas: ${techniques.join(', ')}` : '';

          logLines.push(`- **${ex.name}**${equipStr} — ${restStr}${techStr}`);
          if (ex.note) {
            logLines.push(`  - _Nota_: ${ex.note}`);
          }
          ex.sets.forEach((st, idx) => {
            logLines.push(formatSetLine(st, idx, unit));
          });
        }
        logLines.push('');
      }
    }

    sections.push(logLines.join('\n').trimEnd());
  }

  // f) Resumo de cardio (incluído quando houver sessões de cardio no período)
  const cardioLogs = data.cardioLogs ?? [];
  if (cardioLogs.length > 0) {
    const cardioLabels: Record<'treadmill' | 'stairs' | 'bike', string> = {
      treadmill: 'Esteira',
      stairs: 'Escada',
      bike: 'Bike',
    };
    const cardioUnits: Record<'treadmill' | 'stairs' | 'bike', string> = {
      treadmill: 'passos',
      stairs: 'degraus',
      bike: 'pedaladas',
    };
    const cardioRateUnits: Record<'treadmill' | 'stairs' | 'bike', string> = {
      treadmill: 'passos/min',
      stairs: 'degraus/min',
      bike: 'RPM',
    };
    const cardioSourceLabels: Record<'pedometer' | 'accelerometer' | 'manual', string> = {
      pedometer: 'Pedômetro',
      accelerometer: 'Acelerômetro',
      manual: 'Manual',
    };

    const totalSeconds = cardioLogs.reduce(
      (acc, c) => acc + Math.max(0, c.durationSeconds),
      0
    );
    const totalMinutes = Math.round(totalSeconds / 60);
    const totalDurationStr =
      totalMinutes < 60
        ? `${formatIntPtBr(Math.max(1, totalMinutes))} min`
        : `${formatIntPtBr(Math.floor(totalMinutes / 60))}h ${totalMinutes % 60}min`;

    const cardioLines: string[] = [
      '## Cardio no Período',
      '',
      `- **Sessões:** ${formatIntPtBr(cardioLogs.length)}`,
      `- **Tempo total:** ${totalDurationStr}`,
      '',
      '| Data | Modalidade | Duração | Total | Taxa média | Origem | Detalhes |',
      '| :--- | :--- | ---: | ---: | ---: | :--- | :--- |',
    ];

    for (const c of cardioLogs) {
      const mins = Math.floor(Math.max(0, c.durationSeconds) / 60);
      const secs = Math.floor(Math.max(0, c.durationSeconds) % 60);
      const clock = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      const rate =
        c.durationSeconds > 0
          ? `${formatIntPtBr(Math.round((c.stepsOrReps / c.durationSeconds) * 60))} ${cardioRateUnits[c.type]}`
          : '—';
      const detailParts: string[] = [];
      if (typeof c.speedKmh === 'number' && Number.isFinite(c.speedKmh) && c.speedKmh > 0) {
        detailParts.push(`${String(c.speedKmh).replace('.', ',')} km/h`);
      }
      if (
        typeof c.inclinePercent === 'number' &&
        Number.isFinite(c.inclinePercent) &&
        c.inclinePercent > 0
      ) {
        detailParts.push(`${String(c.inclinePercent).replace('.', ',')}% incl.`);
      }
      if (
        typeof c.resistanceLevel === 'number' &&
        Number.isFinite(c.resistanceLevel) &&
        c.resistanceLevel > 0
      ) {
        detailParts.push(`Nv. ${Math.round(c.resistanceLevel)}`);
      }
      if (typeof c.notes === 'string' && c.notes.trim().length > 0) {
        detailParts.push(c.notes.trim());
      }
      const detailsStr = detailParts.length > 0 ? escapeMarkdownCell(detailParts.join(' · ')) : '—';
      cardioLines.push(
        `| ${formatDatePtBr(c.createdAt)} | ${cardioLabels[c.type]} | ${clock} | ${formatIntPtBr(
          c.stepsOrReps
        )} ${cardioUnits[c.type]} | ${rate} | ${cardioSourceLabels[c.source]} | ${detailsStr} |`
      );
    }

    sections.push(cardioLines.join('\n'));
  }

  return sections.join('\n\n');
}

/**
 * Formata o resumo de tamanho exibido no bottom sheet antes da exportação.
 */
export function formatExportPreviewSummary(
  sessionCount: number,
  markdownLength: number
): string {
  const sessionLabel =
    sessionCount === 1 ? '1 sessão' : `${formatIntPtBr(sessionCount)} sessões`;

  let charLabel: string;
  if (markdownLength >= 1000) {
    const inThousands = markdownLength / 1000;
    charLabel = `~${formatDecimalPtBr(inThousands)} mil caracteres`;
  } else {
    charLabel = `${formatIntPtBr(markdownLength)} caracteres`;
  }

  return `${sessionLabel} · ${charLabel}`;
}

/**
 * Copia o Markdown gerado para a área de transferência.
 */
export async function copyAiMarkdownToClipboard(markdown: string): Promise<void> {
  await Clipboard.setStringAsync(markdown);
}

function formatFileDateStamp(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Salva um arquivo temporário `treino-YYYY-MM-DD.md` em cache e abre a Share Sheet nativa.
 */
export async function shareAiMarkdownFile(
  markdown: string,
  referenceDate: Date = new Date()
): Promise<void> {
  if (!FileSystem.cacheDirectory) {
    throw new Error('Diretório temporário indisponível neste dispositivo.');
  }

  const fileName = `treino-${formatFileDateStamp(referenceDate)}.md`;
  const fileUri = `${FileSystem.cacheDirectory}${fileName}`;

  await FileSystem.writeAsStringAsync(fileUri, markdown, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Compartilhamento nativo não disponível neste dispositivo.');
  }

  await Sharing.shareAsync(fileUri, {
    mimeType: 'text/markdown',
    dialogTitle: 'Compartilhar resumo de treino (.md)',
    UTI: 'net.daringfireball.markdown',
  });
}
