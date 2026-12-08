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
// Dark (OKLCH Neutral Slate — hue 250, convertido para sRGB hex para React Native)
//
// Tokens de referência:
// --bg-dark: oklch(0.10 0.008 250)      -> #020305
// --bg: oklch(0.14 0.008 250)           -> #07090C
// --bg-light: oklch(0.18 0.008 250)     -> #0F1215
// --text: oklch(0.95 0.005 250)         -> #ECEFF2
// --text-muted: oklch(0.65 0.008 250)   -> #8C9094
// --highlight: oklch(0.32 0.008 250)    -> #303337
// --border: oklch(0.25 0.008 250)       -> #1F2225
// --border-muted: oklch(0.20 0.008 250) -> #13161A
// --primary: oklch(0.70 0.10 250)       -> #6DA3DA
// --secondary: oklch(0.50 0.015 250)    -> #5D646C
// --danger: oklch(0.65 0.12 25)         -> #CE7069
// --warning: oklch(0.75 0.10 85)        -> #CBA960
// --success: oklch(0.68 0.10 155)       -> #62AB7D
// --info: oklch(0.70 0.10 245)          -> #67A5D9
// ---------------------------------------------------------------------------

export const darkColors: ThemeColors = {
  // Fundos & Superfícies
  background: '#07090C',              // --bg: oklch(0.14 0.008 250)
  surfaceDim: '#040608',              // oklch(0.12 0.008 250)
  surfaceBright: '#303337',           // --highlight: oklch(0.32 0.008 250)
  surfaceContainerLowest: '#020305',  // --bg-dark: oklch(0.10 0.008 250)
  surfaceContainerLow: '#0B0E11',     // oklch(0.16 0.008 250)
  surfaceContainer: '#0F1215',        // --bg-light: oklch(0.18 0.008 250) — Cartão nível 1
  surfaceContainerHigh: '#181B1E',    // oklch(0.22 0.008 250) — Cartão nível 2 / botão secundário
  surfaceContainerHighest: '#1F2225', // --border: oklch(0.25 0.008 250) — Campos de texto / inputs

  // Textos
  onSurface: '#ECEFF2',               // --text: oklch(0.95 0.005 250)
  onSurfaceVariant: '#B4B8BC',        // oklch(0.78 0.008 250)
  textMuted: '#8C9094',               // --text-muted: oklch(0.65 0.008 250)

  // Bordas & Divisores
  outline: '#5D646C',                 // --secondary: oklch(0.50 0.015 250) (~3.3:1 sobre --bg)
  outlineVariant: '#13161A',          // --border-muted: oklch(0.20 0.008 250)

  // Primária
  primary: '#6DA3DA',                 // --primary: oklch(0.70 0.10 250)
  onPrimary: '#07090C',               // --bg (~7.5:1 sobre --primary)
  primaryContainer: '#0D2034',        // oklch(0.24 0.045 250)
  onPrimaryContainer: '#B4D5F8',      // oklch(0.86 0.06 250)
  accentPressed: '#558AC0',           // oklch(0.62 0.10 250)
  primaryText: '#6DA3DA',             // --primary (~7.5:1 sobre --bg)

  // Âmbar / Warning (Personal Record / Recorde pessoal e troféu)
  pr: '#CBA960',                      // --warning: oklch(0.75 0.10 85)
  onPr: '#07090C',
  prContainer: '#2B2005',             // oklch(0.25 0.045 85)
  onPrContainer: '#EDD5A3',           // oklch(0.88 0.07 85)
  prText: '#CBA960',

  // Técnica secundária (Muscle-Round — --info)
  techniquePlum: '#67A5D9',           // --info: oklch(0.70 0.10 245)
  techniquePlumContainer: '#0A2133',  // oklch(0.24 0.045 245)
  onTechniquePlumContainer: '#B1D6F6',// oklch(0.86 0.06 245)

  // Superfícies de estado ativo e desabilitado
  surfaceContainerActive: '#20252A',  // oklch(0.26 0.012 250)
  surfaceDisabled: '#13161A',         // --border-muted: oklch(0.20 0.008 250)
  onSurfaceDisabled: '#5D646C',       // --secondary: oklch(0.50 0.015 250)

  // Status
  success: '#62AB7D',                 // --success: oklch(0.68 0.10 155)
  onSuccess: '#07090C',
  successContainer: '#0B2516',        // oklch(0.24 0.045 155)
  onSuccessContainer: '#B3DDC0',      // oklch(0.86 0.06 155)
  successText: '#62AB7D',
  error: '#CE7069',                   // --danger: oklch(0.65 0.12 25)
  onError: '#07090C',
  errorContainer: '#331513',          // oklch(0.24 0.05 25)
  onErrorContainer: '#FCC0BA',        // oklch(0.86 0.07 25)

  // Sobreposição (Modais e BottomSheets — base --bg-dark #020305)
  overlay: 'rgba(2, 3, 5, 0.70)',
  transparent: 'transparent',
};

// ---------------------------------------------------------------------------
// Light (OKLCH Neutral Slate — hue 250, convertido para sRGB hex para React Native)
//
// Tokens de referência:
// --bg-dark: oklch(0.90 0.008 250)      -> #DADEE3
// --bg: oklch(0.96 0.008 250)           -> #EEF2F7
// --bg-light: oklch(1.00 0 0)           -> #FFFFFF
// --text: oklch(0.18 0.008 250)         -> #0F1215
// --text-muted: oklch(0.48 0.008 250)   -> #5A5E62
// --highlight: oklch(1.00 0 0)          -> #FFFFFF
// --border: oklch(0.84 0.008 250)       -> #C7CBD0
// --border-muted: oklch(0.90 0.008 250) -> #DADEE3
// --primary: oklch(0.52 0.12 250)       -> #286CAB
// --secondary: oklch(0.55 0.015 250)    -> #6B727A
// --danger: oklch(0.55 0.14 25)         -> #B54A46
// --warning: oklch(0.62 0.12 85)        -> #A77F19
// --success: oklch(0.52 0.11 155)       -> #267B4C
// --info: oklch(0.55 0.11 245)          -> #3077AD (ajustado para #2971A7 em texto AA)
// ---------------------------------------------------------------------------

export const lightColors: ThemeColors = {
  // Fundos & Superfícies
  background: '#EEF2F7',              // --bg: oklch(0.96 0.008 250)
  surfaceDim: '#DADEE3',              // --bg-dark: oklch(0.90 0.008 250)
  surfaceBright: '#FFFFFF',           // --highlight: oklch(1.00 0 0)
  surfaceContainerLowest: '#FFFFFF',  // --bg-light: oklch(1.00 0 0)
  surfaceContainerLow: '#F6F9FC',     // oklch(0.98 0.005 250)
  surfaceContainer: '#FFFFFF',        // --bg-light: oklch(1.00 0 0) — Cartão nível 1
  surfaceContainerHigh: '#E4E8ED',    // oklch(0.93 0.008 250) — Cartão nível 2 / botão secundário
  surfaceContainerHighest: '#DADEE3', // --bg-dark: oklch(0.90 0.008 250) — Campos de texto / inputs

  // Textos
  onSurface: '#0F1215',               // --text: oklch(0.18 0.008 250)
  onSurfaceVariant: '#3A3D41',        // oklch(0.36 0.008 250)
  textMuted: '#5A5E62',               // --text-muted: oklch(0.48 0.008 250)

  // Bordas & Divisores
  outline: '#6B727A',                 // --secondary: oklch(0.55 0.015 250) (~4.3:1 sobre --bg)
  outlineVariant: '#C7CBD0',          // --border: oklch(0.84 0.008 250)

  // Primária
  primary: '#286CAB',                 // --primary: oklch(0.52 0.12 250)
  onPrimary: '#FFFFFF',               // --bg-light (~5.5:1 sobre --primary)
  primaryContainer: '#D4E7FC',        // oklch(0.92 0.035 250)
  onPrimaryContainer: '#003969',      // oklch(0.34 0.10 250)
  accentPressed: '#0E5794',           // oklch(0.45 0.12 250)
  primaryText: '#286CAB',             // --primary (~4.9:1 sobre --bg)

  // Âmbar / Warning (Personal Record)
  pr: '#A77F19',                      // --warning: oklch(0.62 0.12 85)
  onPr: '#0F1215',                    // --text (~5.1:1 sobre --warning)
  prContainer: '#F4E6CA',             // oklch(0.93 0.04 85)
  onPrContainer: '#583D00',           // oklch(0.38 0.09 85)
  prText: '#7D5E07',                  // oklch(0.50 0.10 85) (~5.4:1 sobre --bg)

  // Técnica secundária (Muscle-Round — --info ajustado para WCAG AA sobre --bg)
  techniquePlum: '#2971A7',           // oklch(0.53 0.11 245) (~4.65:1 sobre --bg)
  techniquePlumContainer: '#D2E8FB',  // oklch(0.92 0.035 245)
  onTechniquePlumContainer: '#003E66',// oklch(0.35 0.09 245)

  // Superfícies de estado ativo e desabilitado
  surfaceContainerActive: '#DFE5EC',  // oklch(0.92 0.012 250)
  surfaceDisabled: '#DADEE3',         // --border-muted: oklch(0.90 0.008 250)
  onSurfaceDisabled: '#6B727A',       // --secondary: oklch(0.55 0.015 250)

  // Status
  success: '#267B4C',                 // --success: oklch(0.52 0.11 155)
  onSuccess: '#FFFFFF',               // ~5.2:1 sobre --success
  successContainer: '#E4F5E9',        // oklch(0.955 0.025 155)
  onSuccessContainer: '#004522',      // oklch(0.34 0.09 155)
  successText: '#267B4C',             // --success (~4.65:1 sobre --bg, ~4.61:1 sobre successContainer)
  error: '#B54A46',                   // --danger: oklch(0.55 0.14 25)
  onError: '#FFFFFF',                 // ~5.2:1 sobre --danger
  errorContainer: '#FFDFDC',          // oklch(0.93 0.035 25)
  onErrorContainer: '#751F1F',        // oklch(0.38 0.12 25)

  // Sobreposição (base --text #0F1215)
  overlay: 'rgba(15, 18, 21, 0.45)',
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
