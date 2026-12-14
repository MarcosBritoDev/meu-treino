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

export type ThemeId =
  | 'warm-dark'
  | 'warm-light'
  | 'default'
  | 'catppuccin-frappe'
  | 'catppuccin-macchiato'
  | 'catppuccin-mocha'
  | 'rose-pine'
  | 'gruvbox-dark'
  | 'nvchad-onedark'
  | 'catppuccin-latte'
  | 'rose-pine-dawn'
  | 'ivory'
  | 'pastel';
export type ThemePreference = ThemeId | 'system';

export const DEFAULT_THEME_ID: ThemeId = 'warm-dark';
export const DEFAULT_THEME_PREFERENCE: ThemePreference = 'warm-dark';

export interface ThemePalettePreview {
  background: string;
  surface: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  bold: string;
  italic: string;
  code: string;
  error: string;
  success: string;
  warning: string;
}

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
  name: string;
  isDark: boolean;
  colors: ThemeColors;
  palette: ThemePalettePreview;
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
// Helpers de cor para gerar ThemeColors a partir de uma paleta de 12 tokens
// ---------------------------------------------------------------------------

interface ThemeSpec extends ThemePalettePreview {
  id: ThemeId;
  name: string;
  isDark: boolean;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function toHexByte(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');
}

function mixHex(hexA: string, hexB: string, weightB: number): string {
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  const r = r1 + (r2 - r1) * w;
  const g = g1 + (g2 - g1) * w;
  const b = b1 + (b2 - b1) * w;
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function pickReadableForeground(bgHex: string, optionA: string, optionB: string): string {
  const best = contrastRatio(bgHex, optionA) >= contrastRatio(bgHex, optionB) ? optionA : optionB;
  if (contrastRatio(bgHex, best) >= 4.5) return best;
  const darkTarget = '#101010';
  const lightTarget = '#fafafa';
  const target =
    contrastRatio(bgHex, darkTarget) >= contrastRatio(bgHex, lightTarget)
      ? darkTarget
      : lightTarget;
  return ensureContrast(best, bgHex, 4.5, target);
}

function ensureContrast(
  fgHex: string,
  bgHex: string,
  minRatio: number,
  towardHex: string
): string {
  if (contrastRatio(fgHex, bgHex) >= minRatio) return fgHex;
  if (contrastRatio(towardHex, bgHex) < minRatio) {
    return contrastRatio(towardHex, bgHex) > contrastRatio(fgHex, bgHex) ? towardHex : fgHex;
  }
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 16; i += 1) {
    const mid = (lo + hi) / 2;
    const candidate = mixHex(fgHex, towardHex, mid);
    if (contrastRatio(candidate, bgHex) >= minRatio) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return mixHex(fgHex, towardHex, hi);
}

function ensureContrastOnSurfaces(
  fgHex: string,
  bgA: string,
  bgB: string,
  minRatio: number,
  towardHex: string
): string {
  const passA = ensureContrast(fgHex, bgA, minRatio, towardHex);
  return ensureContrast(passA, bgB, minRatio, towardHex);
}

function createThemeFromSpec(spec: ThemeSpec): ThemeDefinition {
  const {
    id,
    name,
    isDark,
    background,
    surface,
    border,
    text,
    textMuted,
    accent,
    bold,
    italic,
    code,
    error,
    success,
    warning,
  } = spec;

  const palette: ThemePalettePreview = {
    background,
    surface,
    border,
    text,
    textMuted,
    accent,
    bold,
    italic,
    code,
    error,
    success,
    warning,
  };

  const surfaceIsLighterThanBg =
    !isDark && relativeLuminance(surface) > relativeLuminance(background);

  const surfaceContainerHigh = surfaceIsLighterThanBg
    ? mixHex(background, border, 0.25)
    : mixHex(surface, border, 0.32);

  const surfaceContainerHighest = surfaceIsLighterThanBg
    ? mixHex(background, border, 0.5)
    : mixHex(surface, border, 0.6);

  const refinedTextMuted = ensureContrastOnSurfaces(
    textMuted,
    background,
    surface,
    4.5,
    text
  );

  const refinedOnSurfaceVariant = ensureContrastOnSurfaces(
    mixHex(text, refinedTextMuted, 0.4),
    background,
    surface,
    5.0,
    text
  );

  const primaryContainer = mixHex(background, accent, isDark ? 0.22 : 0.16);
  const prContainer = mixHex(background, warning, isDark ? 0.22 : 0.18);
  const techniquePlumContainer = mixHex(background, italic, isDark ? 0.22 : 0.16);
  const successContainer = mixHex(background, success, isDark ? 0.22 : 0.16);
  const errorContainer = mixHex(background, error, isDark ? 0.22 : 0.16);

  const colors: ThemeColors = {
    background,
    surfaceDim: mixHex(background, isDark ? '#080808' : border, 0.3),
    surfaceBright: isDark ? mixHex(surface, text, 0.14) : mixHex(surface, '#ffffff', 0.6),
    surfaceContainerLowest: isDark
      ? mixHex(background, '#080808', 0.35)
      : mixHex(surface, '#ffffff', 0.55),
    surfaceContainerLow: mixHex(background, surface, 0.5),
    surfaceContainer: surface,
    surfaceContainerHigh,
    surfaceContainerHighest,

    onSurface: text,
    onSurfaceVariant: refinedOnSurfaceVariant,
    textMuted: refinedTextMuted,

    outline: border,
    outlineVariant: mixHex(border, surface, 0.55),

    primary: accent,
    onPrimary: pickReadableForeground(accent, background, text),
    primaryContainer,
    onPrimaryContainer: ensureContrast(
      mixHex(accent, text, 0.55),
      primaryContainer,
      4.5,
      text
    ),
    accentPressed: mixHex(accent, isDark ? '#080808' : text, 0.18),
    primaryText: ensureContrastOnSurfaces(accent, background, surface, 4.5, text),

    pr: warning,
    onPr: pickReadableForeground(warning, background, text),
    prContainer,
    onPrContainer: ensureContrast(
      mixHex(warning, text, 0.55),
      prContainer,
      4.5,
      text
    ),
    prText: ensureContrastOnSurfaces(warning, background, surface, 4.5, text),

    techniquePlum: ensureContrastOnSurfaces(italic, background, surface, 4.5, text),
    techniquePlumContainer,
    onTechniquePlumContainer: ensureContrast(
      mixHex(italic, text, 0.55),
      techniquePlumContainer,
      4.5,
      text
    ),

    surfaceContainerActive: mixHex(surface, accent, 0.14),
    surfaceDisabled: mixHex(background, surface, 0.6),
    onSurfaceDisabled: mixHex(refinedTextMuted, background, 0.35),

    success,
    onSuccess: pickReadableForeground(success, background, text),
    successContainer,
    onSuccessContainer: ensureContrast(
      mixHex(success, text, 0.55),
      successContainer,
      4.5,
      text
    ),
    successText: ensureContrastOnSurfaces(success, background, surface, 4.5, text),

    error: ensureContrastOnSurfaces(error, background, surface, 4.5, text),
    onError: pickReadableForeground(error, background, text),
    errorContainer,
    onErrorContainer: ensureContrast(
      mixHex(error, text, 0.55),
      errorContainer,
      4.5,
      text
    ),

    overlay: withAlpha(background, isDark ? 0.72 : 0.45),
    transparent: 'transparent',
  };

  return { id, name, isDark, colors, palette };
}

// ---------------------------------------------------------------------------
// Registro de temas
// ---------------------------------------------------------------------------

const CUSTOM_THEMES: ThemeDefinition[] = [
  // Escuros (dark)
  createThemeFromSpec({
    id: 'default',
    name: 'Default',
    isDark: true,
    background: '#141414',
    surface: '#1c1c1c',
    border: '#434343',
    text: '#e6e6e6',
    textMuted: '#8d8d8d',
    accent: '#8d8d8d',
    bold: '#e6e6e6',
    italic: '#e6e6e6',
    code: '#e6e6e6',
    error: '#ef4444',
    success: '#22c55e',
    warning: '#f59e0b',
  }),
  createThemeFromSpec({
    id: 'catppuccin-frappe',
    name: 'Catppuccin Frappé',
    isDark: true,
    background: '#303446',
    surface: '#414559',
    border: '#51576d',
    text: '#c6d0f5',
    textMuted: '#a5adce',
    accent: '#ca9ee6',
    bold: '#eebebe',
    italic: '#f4b8e4',
    code: '#ef9f76',
    error: '#e78284',
    success: '#a6d189',
    warning: '#e5c890',
  }),
  createThemeFromSpec({
    id: 'catppuccin-macchiato',
    name: 'Catppuccin Macchiato',
    isDark: true,
    background: '#24273a',
    surface: '#363a4f',
    border: '#494d64',
    text: '#cad3f5',
    textMuted: '#a5adcb',
    accent: '#c6a0f6',
    bold: '#b7bdf8',
    italic: '#f5bde6',
    code: '#f5a97f',
    error: '#ed8796',
    success: '#a6da95',
    warning: '#eed49f',
  }),
  createThemeFromSpec({
    id: 'catppuccin-mocha',
    name: 'Catppuccin Mocha',
    isDark: true,
    background: '#1e1e2e',
    surface: '#313244',
    border: '#45475a',
    text: '#cdd6f4',
    textMuted: '#a6adc8',
    accent: '#cba6f7',
    bold: '#b4befe',
    italic: '#f5c2e7',
    code: '#fab387',
    error: '#f38ba8',
    success: '#a6e3a1',
    warning: '#f9e2af',
  }),
  createThemeFromSpec({
    id: 'rose-pine',
    name: 'Rosé Pine',
    isDark: true,
    background: '#191724',
    surface: '#1f1d2e',
    border: '#403d52',
    text: '#e0def4',
    textMuted: '#908caa',
    accent: '#c4a7e7',
    bold: '#c4a7e7',
    italic: '#ebbcba',
    code: '#f6c177',
    error: '#eb6f92',
    success: '#9ccfd8',
    warning: '#f6c177',
  }),
  createThemeFromSpec({
    id: 'gruvbox-dark',
    name: 'Gruvbox Dark',
    isDark: true,
    background: '#282828',
    surface: '#32302f',
    border: '#504945',
    text: '#ebdbb2',
    textMuted: '#a89984',
    accent: '#fe8019',
    bold: '#83a598',
    italic: '#d3869b',
    code: '#8ec07c',
    error: '#fb4934',
    success: '#b8bb26',
    warning: '#fabd2f',
  }),
  createThemeFromSpec({
    id: 'nvchad-onedark',
    name: 'NvChad Onedark',
    isDark: true,
    background: '#1e222a',
    surface: '#282c34',
    border: '#42464e',
    text: '#abb2bf',
    textMuted: '#565c64',
    accent: '#61afef',
    bold: '#c882e7',
    italic: '#a3b8ef',
    code: '#e7c787',
    error: '#e06c75',
    success: '#98c379',
    warning: '#e7c787',
  }),
  // Claros (light)
  createThemeFromSpec({
    id: 'catppuccin-latte',
    name: 'Catppuccin Latte',
    isDark: false,
    background: '#eff1f5',
    surface: '#e6e9ef',
    border: '#ccd0da',
    text: '#4c4f69',
    textMuted: '#6c6f85',
    accent: '#8839ef',
    bold: '#7287fd',
    italic: '#ea76cb',
    code: '#fe640b',
    error: '#d20f39',
    success: '#40a02b',
    warning: '#df8e1d',
  }),
  createThemeFromSpec({
    id: 'rose-pine-dawn',
    name: 'Rosé Pine Dawn',
    isDark: false,
    background: '#faf4ed',
    surface: '#fffaf3',
    border: '#dfdad9',
    text: '#575279',
    textMuted: '#797593',
    accent: '#907aa9',
    bold: '#907aa9',
    italic: '#d7827e',
    code: '#ea9d34',
    error: '#b4637a',
    success: '#56949f',
    warning: '#ea9d34',
  }),
  createThemeFromSpec({
    id: 'ivory',
    name: 'Ivory',
    isDark: false,
    background: '#faf9f5',
    surface: '#f0eee6',
    border: '#e0ddd2',
    text: '#3d3d3a',
    textMuted: '#83827d',
    accent: '#d97757',
    bold: '#3266c9',
    italic: '#3f8f6b',
    code: '#c4613f',
    error: '#c43d3d',
    success: '#3f8f6b',
    warning: '#b8822a',
  }),
  createThemeFromSpec({
    id: 'pastel',
    name: 'Pastel',
    isDark: false,
    background: '#f2f0e8',
    surface: '#e8e6dc',
    border: '#d6d3c6',
    text: '#4a4842',
    textMuted: '#8f8b80',
    accent: '#4f8a46',
    bold: '#4f8a46',
    italic: '#8a5cb5',
    code: '#b8623b',
    error: '#c0533f',
    success: '#4f8a46',
    warning: '#b8862c',
  }),
];

export const THEMES: Record<ThemeId, ThemeDefinition> = {
  'warm-dark': {
    id: 'warm-dark',
    name: 'Volt Escuro',
    isDark: true,
    colors: darkColors,
    palette: {
      background: darkColors.background,
      surface: darkColors.surfaceContainer,
      border: darkColors.outline,
      text: darkColors.onSurface,
      textMuted: darkColors.textMuted,
      accent: darkColors.primary,
      bold: darkColors.primaryText,
      italic: darkColors.techniquePlum,
      code: darkColors.pr,
      error: darkColors.error,
      success: darkColors.success,
      warning: darkColors.pr,
    },
  },
  'warm-light': {
    id: 'warm-light',
    name: 'Volt Claro',
    isDark: false,
    colors: lightColors,
    palette: {
      background: lightColors.background,
      surface: lightColors.surfaceContainer,
      border: lightColors.outline,
      text: lightColors.onSurface,
      textMuted: lightColors.textMuted,
      accent: lightColors.primary,
      bold: lightColors.primaryText,
      italic: lightColors.techniquePlum,
      code: lightColors.pr,
      error: lightColors.error,
      success: lightColors.success,
      warning: lightColors.pr,
    },
  },
  ...(Object.fromEntries(CUSTOM_THEMES.map((t) => [t.id, t])) as Record<
    Exclude<ThemeId, 'warm-dark' | 'warm-light'>,
    ThemeDefinition
  >),
};

export const DARK_THEMES: ThemeDefinition[] = [
  THEMES['default'],
  THEMES['catppuccin-frappe'],
  THEMES['catppuccin-macchiato'],
  THEMES['catppuccin-mocha'],
  THEMES['rose-pine'],
  THEMES['gruvbox-dark'],
  THEMES['nvchad-onedark'],
  THEMES['warm-dark'],
];

export const LIGHT_THEMES: ThemeDefinition[] = [
  THEMES['catppuccin-latte'],
  THEMES['rose-pine-dawn'],
  THEMES['ivory'],
  THEMES['pastel'],
  THEMES['warm-light'],
];

const THEME_PREFERENCES: readonly ThemePreference[] = [
  ...(Object.keys(THEMES) as ThemeId[]),
  'system',
];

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
