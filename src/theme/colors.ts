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
// Warm Dark (Calm Warm Dark — baixo cansaço visual, sem halation)
// ---------------------------------------------------------------------------

export const darkColors: ThemeColors = {
  // Fundos & Superfícies
  background: '#1C1A18',             // Grafite quente suave, nunca preto puro
  surfaceDim: '#171513',
  surfaceBright: '#3B3631',
  surfaceContainerLowest: '#151311',
  surfaceContainerLow: '#211E1C',
  surfaceContainer: '#25221F',        // Cartão nível 1
  surfaceContainerHigh: '#2E2A26',    // Cartão nível 2 / botão secundário
  surfaceContainerHighest: '#38332E', // Campos de texto / inputs

  // Textos (zona anti-halation: ~12-13.3:1 no primário, AAA no secundário, AA no mudo)
  onSurface: '#E7E0D8',               // Texto primário (~13.3:1 sobre #1C1A18)
  onSurfaceVariant: '#B3A99F',        // Texto secundário (~7.5:1 sobre #1C1A18)
  textMuted: '#948B82',               // Texto mudo / placeholders (~5.2:1 no fundo, ~4.7:1 em cartões)

  // Bordas & Divisores
  outline: '#7C736B',
  outlineVariant: '#38332E',          // Borda sutil de 1px

  // Primária (Coral acetinado — sem vibração sRGB em fundo escuro)
  primary: '#EE8568',                 // Ações primárias, aba ativa, chips selecionados
  onPrimary: '#1C1A18',               // Texto escuro sobre coral (~6.8:1)
  primaryContainer: '#33241F',        // Tint coral ambiente (timer de descanso, destaques)
  onPrimaryContainer: '#F4B8A6',
  accentPressed: '#DC7256',           // Estado pressionado da primária
  primaryText: '#EE8568',             // ~6.8:1 sobre #1C1A18

  // Âmbar (EXCLUSIVO para Personal Record / Recorde pessoal e troféu)
  pr: '#E8BC72',
  onPr: '#1C1A18',
  prContainer: '#332A19',
  onPrContainer: '#F2D29B',
  prText: '#E8BC72',

  // Técnica secundária (Muscle-Round — rosa-ameixa quente, distinto do âmbar de PR)
  techniquePlum: '#D8A3C0',
  techniquePlumContainer: '#31222B',
  onTechniquePlumContainer: '#EBC4DA',

  // Superfícies de estado ativo e desabilitado
  surfaceContainerActive: '#37312B',
  surfaceDisabled: '#2B2724',
  onSurfaceDisabled: '#787068',

  // Status
  success: '#7EC090',                 // Verde suave harmonizado
  onSuccess: '#1C1A18',
  successContainer: '#1E2B22',        // Tint verde ambiente para blocos concluídos
  onSuccessContainer: '#A9D9B6',
  successText: '#7EC090',
  error: '#E66E76',                   // Carmesim-rosado suave (distinto do coral primário)
  onError: '#1C1A18',
  errorContainer: '#3A2224',
  onErrorContainer: '#F2B6BA',

  // Sobreposição (Modais e BottomSheets — base #151311, sem preto puro)
  overlay: 'rgba(21, 19, 17, 0.70)',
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
