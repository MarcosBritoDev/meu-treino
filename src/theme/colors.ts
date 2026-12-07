/**
 * Volt Precision Warm — Tokens de cor
 * Fiel à seção em prosa de volt_precision_warm/DESIGN.md
 *
 * Regra: Proibido azul, laranja queimado, fundo branco ou preto puro.
 *
 * Sistema de temas extensível:
 * - Cada tema implementa a interface `ThemeColors` (mesmas chaves).
 * - Temas são registrados em `THEMES: Record<ThemeId, ThemeDefinition>`.
 * - Para adicionar um novo tema (ex.: OLED, Alto Contraste), basta incluir
 *   o id em `ThemeId`, criar a paleta e registrá-la em `THEMES` —
 *   nenhum componente precisa ser alterado.
 */

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

export type ThemeId = 'warm-dark' | 'warm-light';
export type ThemePreference = ThemeId | 'system';

export const DEFAULT_THEME_ID: ThemeId = 'warm-dark';
export const DEFAULT_THEME_PREFERENCE: ThemePreference = 'warm-dark';

export interface ThemeColors {
  // Fundos & Superfícies
  background: string;
  surfaceDim: string;
  surfaceBright: string;
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;

  // Textos
  onSurface: string;
  onSurfaceVariant: string;
  textMuted: string;

  // Bordas & Divisores
  outline: string;
  outlineVariant: string;

  // Primária (Coral quente)
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  accentPressed: string;
  /** Coral para texto/ícone sobre superfícies (garante contraste WCAG AA). */
  primaryText: string;

  // Âmbar (EXCLUSIVO para PR)
  pr: string;
  onPr: string;
  prContainer: string;
  onPrContainer: string;
  /** Âmbar para texto/ícone sobre superfícies (garante contraste WCAG AA). */
  prText: string;

  // Técnica secundária (Muscle-Round)
  techniquePlum: string;
  techniquePlumContainer: string;
  onTechniquePlumContainer: string;

  // Estados ativo e desabilitado
  surfaceContainerActive: string;
  surfaceDisabled: string;
  onSurfaceDisabled: string;

  // Status
  success: string;
  onSuccess: string;
  successContainer: string;
  onSuccessContainer: string;
  /** Verde para texto/ícone sobre superfícies (garante contraste WCAG AA). */
  successText: string;
  error: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;

  // Sobreposição
  overlay: string;
  transparent: string;
}

export interface ThemeDefinition {
  id: ThemeId;
  isDark: boolean;
  colors: ThemeColors;
}

// ---------------------------------------------------------------------------
// Warm Dark (tema original)
// ---------------------------------------------------------------------------

export const darkColors: ThemeColors = {
  // Fundos & Superfícies
  background: '#1A1715',             // Grafite quente, nunca preto puro
  surfaceDim: '#141210',
  surfaceBright: '#3A3531',
  surfaceContainerLowest: '#120F0D',
  surfaceContainerLow: '#1F1B19',
  surfaceContainer: '#23201D',        // Cartão nível 1
  surfaceContainerHigh: '#2D2925',    // Cartão nível 2 / botão secundário
  surfaceContainerHighest: '#38332F', // Campos de texto / inputs

  // Textos
  onSurface: '#F5EFE8',               // Texto primário (~15.6:1 sobre #1A1715)
  onSurfaceVariant: '#B7ADA3',        // Texto secundário (~8.1:1 sobre #1A1715)
  textMuted: '#9A9086',               // Texto mudo / placeholders (~5.7:1 no fundo, ~5.2:1 em cartões)

  // Bordas & Divisores
  outline: '#7D746B',
  outlineVariant: '#3A3531',          // Borda sutil de 1px

  // Primária (Coral quente)
  primary: '#FF7A59',                 // Ações primárias, aba ativa, chips selecionados
  onPrimary: '#1A1715',               // Texto escuro sobre coral
  primaryContainer: '#3A251F',        // Tint coral suave (timer de descanso, destaques)
  onPrimaryContainer: '#FFB4A0',
  accentPressed: '#E8654A',           // Estado pressionado da primária
  primaryText: '#FF7A59',             // ~6.95:1 sobre #1A1715

  // Âmbar (EXCLUSIVO para Personal Record / Recorde pessoal e troféu)
  pr: '#FFC46B',
  onPr: '#1A1715',
  prContainer: '#3D2E12',
  onPrContainer: '#FFD699',
  prText: '#FFC46B',

  // Técnica secundária (Muscle-Round — rosa-ameixa quente, distinto do âmbar de PR)
  techniquePlum: '#E2A3C7',
  techniquePlumContainer: '#36212D',
  onTechniquePlumContainer: '#F0C2DC',

  // Superfícies de estado ativo e desabilitado
  surfaceContainerActive: '#362E29',
  surfaceDisabled: '#2A2623',
  onSurfaceDisabled: '#787068',

  // Status
  success: '#7BC98F',                 // Verde suave
  onSuccess: '#1A1715',
  successContainer: '#1B2D22',        // Tint verde suave para blocos concluídos
  onSuccessContainer: '#A6E3B6',
  successText: '#7BC98F',
  error: '#F4606A',                   // Carmesim-rosado suave (distinto do coral primário)
  onError: '#1A1715',
  errorContainer: '#4A1F1F',
  onErrorContainer: '#FFB4B4',

  // Sobreposição (Modais e BottomSheets — grafite quente, sem preto puro)
  overlay: 'rgba(18, 15, 13, 0.70)',
  transparent: 'transparent',
};

// ---------------------------------------------------------------------------
// Warm Light — creme/areia quente, sem branco puro
//
// Contraste (WCAG 2.1) calculado sobre background #F7F3EE:
// - onSurface #2A231E ........ ~14.0:1 (AAA)
// - onSurfaceVariant #564D44 . ~7.5:1 (AAA)
// - textMuted #6B6056 ........ ~5.5:1 (AA; ~4.5:1 em surfaceContainerHighest)
// - outline #8C8178 .......... ~3.4:1 (AA componentes não-texto)
// - primaryText #B4452B ...... ~5.0:1 (AA)
// - prText #8A5A00 ........... ~5.4:1 (AA)
// - successText #266A3A ...... ~5.9:1 (AA; ~5.5:1 sobre successContainer)
// - error #C23B3B ............ ~4.8:1 (AA)
//
// Os acentos de marca (#FF7A59, #FFC46B, #7BC98F) são mantidos como
// preenchimento; o texto sobre eles usa tinta escura #1A1715 (~7:1).
// Para coral/âmbar/verde como TEXTO sobre superfície clara, use as
// variantes `*Text`, pois os acentos puros ficam abaixo de 3:1 no creme.
// ---------------------------------------------------------------------------

export const lightColors: ThemeColors = {
  // Fundos & Superfícies (escada monotônica de elevação quente)
  background: '#F7F3EE',              // Creme/areia quente, nunca branco puro
  surfaceDim: '#EDE6DE',
  surfaceBright: '#FCFAF7',
  surfaceContainerLowest: '#FCF9F5',
  surfaceContainerLow: '#F9F5F0',
  surfaceContainer: '#F4EEE7',        // Cartão nível 1
  surfaceContainerHigh: '#EDE5DC',    // Cartão nível 2 / botão secundário
  surfaceContainerHighest: '#E5DCD1', // Campos de texto / inputs

  // Textos
  onSurface: '#2A231E',
  onSurfaceVariant: '#564D44',
  textMuted: '#6B6056',

  // Bordas & Divisores
  outline: '#8C8178',
  outlineVariant: '#E2D9CF',

  // Primária (Coral quente)
  primary: '#FF7A59',
  onPrimary: '#1A1715',               // ~7:1 sobre coral
  primaryContainer: '#FFE3D9',
  onPrimaryContainer: '#8A2E17',      // ~7:1 sobre #FFE3D9
  accentPressed: '#E8654A',
  primaryText: '#B4452B',

  // Âmbar (EXCLUSIVO para PR)
  pr: '#FFC46B',
  onPr: '#1A1715',
  prContainer: '#FCEBC8',
  onPrContainer: '#6B4400',
  prText: '#8A5A00',

  // Técnica secundária (Muscle-Round)
  techniquePlum: '#9C4A7A',           // ~5.2:1 sobre o fundo
  techniquePlumContainer: '#F5DEEA',
  onTechniquePlumContainer: '#6E2D54',

  // Superfícies de estado ativo e desabilitado
  surfaceContainerActive: '#F4E9E0',
  surfaceDisabled: '#E5DCD1',
  onSurfaceDisabled: '#8C8178',

  // Status
  success: '#7BC98F',
  onSuccess: '#1A1715',
  successContainer: '#DDF0E1',
  onSuccessContainer: '#1D552E',
  successText: '#266A3A',
  error: '#C23B3B',
  onError: '#FFF8F3',
  errorContainer: '#FBE0DE',
  onErrorContainer: '#8C2323',

  // Sobreposição (overlay quente, mais leve que no escuro)
  overlay: 'rgba(42, 35, 30, 0.45)',
  transparent: 'transparent',
};

// ---------------------------------------------------------------------------
// Registro de temas
// ---------------------------------------------------------------------------

export const THEMES: Record<ThemeId, ThemeDefinition> = {
  'warm-dark': { id: 'warm-dark', isDark: true, colors: darkColors },
  'warm-light': { id: 'warm-light', isDark: false, colors: lightColors },
};

const THEME_PREFERENCES: readonly ThemePreference[] = ['warm-dark', 'warm-light', 'system'];

export function isThemePreference(value: unknown): value is ThemePreference {
  return typeof value === 'string' && (THEME_PREFERENCES as readonly string[]).includes(value);
}

/**
 * Resolve a preferência do usuário em um tema concreto.
 * `system` segue o esquema do SO (`useColorScheme()`), caindo no escuro
 * quando o SO não informa preferência.
 */
export function resolveThemeId(
  preference: ThemePreference,
  systemScheme: 'light' | 'dark' | null | undefined
): ThemeId {
  if (preference === 'system') {
    return systemScheme === 'light' ? 'warm-light' : 'warm-dark';
  }
  return THEMES[preference] ? preference : DEFAULT_THEME_ID;
}

/** Converte `#RRGGBB` em `rgba(r, g, b, alpha)`. */
export function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * @deprecated Paleta estática (sempre Warm Dark). Mantida temporariamente
 * para telas ainda não migradas — use `useTheme().colors` ou `useThemedStyles`.
 */
export const colors = darkColors;

export type Colors = ThemeColors;
