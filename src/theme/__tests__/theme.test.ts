import { describe, it, expect } from 'vitest';
import {
  darkColors,
  lightColors,
  THEMES,
  DARK_THEMES,
  LIGHT_THEMES,
  resolveThemeId,
  isThemePreference,
  withAlpha,
  typography,
  radii,
  spacing,
  type ThemeColors,
} from '../index';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('Tokens de Design — Volt Precision Warm', () => {
  describe('Cores e Contraste', () => {
    it('deve possuir as cores exatas do tema Dark (paleta OKLCH hue 250)', () => {
      expect(darkColors.background).toBe('#07090C');
      expect(darkColors.surfaceContainerLowest).toBe('#020305');
      expect(darkColors.surfaceContainer).toBe('#0F1215');
      expect(darkColors.surfaceContainerHigh).toBe('#181B1E');
      expect(darkColors.surfaceContainerHighest).toBe('#1F2225');
      expect(darkColors.outline).toBe('#5D646C');
      expect(darkColors.outlineVariant).toBe('#13161A');
      expect(darkColors.primary).toBe('#6DA3DA');
      expect(darkColors.onPrimary).toBe('#07090C');
      expect(darkColors.accentPressed).toBe('#558AC0');
      expect(darkColors.primaryContainer).toBe('#0D2034');
      expect(darkColors.pr).toBe('#CBA960');
      expect(darkColors.onSurface).toBe('#ECEFF2');
      expect(darkColors.onSurfaceVariant).toBe('#B4B8BC');
      expect(darkColors.textMuted).toBe('#8C9094');
      expect(darkColors.surfaceContainerActive).toBe('#20252A');
      expect(darkColors.surfaceDisabled).toBe('#13161A');
      expect(darkColors.onSurfaceDisabled).toBe('#5D646C');
      expect(darkColors.success).toBe('#62AB7D');
      expect(darkColors.error).toBe('#CE7069');
      expect(darkColors.overlay).toBe('rgba(2, 3, 5, 0.70)');
    });

    it('deve possuir as cores exatas do tema Light (paleta OKLCH hue 250)', () => {
      expect(lightColors.background).toBe('#EEF2F7');
      expect(lightColors.surfaceDim).toBe('#DADEE3');
      expect(lightColors.surfaceContainerLowest).toBe('#FFFFFF');
      expect(lightColors.surfaceContainerLow).toBe('#F6F9FC');
      expect(lightColors.surfaceContainer).toBe('#FFFFFF');
      expect(lightColors.surfaceContainerHigh).toBe('#E4E8ED');
      expect(lightColors.surfaceContainerHighest).toBe('#DADEE3');
      expect(lightColors.outline).toBe('#6B727A');
      expect(lightColors.outlineVariant).toBe('#C7CBD0');
      expect(lightColors.primary).toBe('#286CAB');
      expect(lightColors.onPrimary).toBe('#FFFFFF');
      expect(lightColors.accentPressed).toBe('#0E5794');
      expect(lightColors.primaryContainer).toBe('#D4E7FC');
      expect(lightColors.primaryText).toBe('#286CAB');
      expect(lightColors.pr).toBe('#A77F19');
      expect(lightColors.prText).toBe('#7D5E07');
      expect(lightColors.onSurface).toBe('#0F1215');
      expect(lightColors.onSurfaceVariant).toBe('#3A3D41');
      expect(lightColors.textMuted).toBe('#5A5E62');
      expect(lightColors.success).toBe('#267B4C');
      expect(lightColors.successText).toBe('#267B4C');
      expect(lightColors.error).toBe('#B54A46');
      expect(lightColors.overlay).toBe('rgba(15, 18, 21, 0.45)');
    });

    it('deve garantir paridade exata de chaves entre darkColors e lightColors', () => {
      const darkKeys = Object.keys(darkColors).sort();
      const lightKeys = Object.keys(lightColors).sort();

      expect(lightKeys).toEqual(darkKeys);
      for (const theme of Object.values(THEMES)) {
        expect(Object.keys(theme.colors).sort()).toEqual(darkKeys);
        for (const value of Object.values(theme.colors)) {
          expect(typeof value).toBe('string');
          expect(value.length).toBeGreaterThan(0);
        }
      }
    });

    it('não deve conter preto puro (#000000) em nenhum tema nem fundo principal branco puro', () => {
      const palettes: [string, ThemeColors][] = [
        ['warm-dark', darkColors],
        ['warm-light', lightColors],
      ];

      for (const [, palette] of palettes) {
        expect(palette.background.toLowerCase()).not.toBe('#000000');
        expect(palette.background.toLowerCase()).not.toBe('#ffffff');

        const hexValues = Object.values(palette).filter(
          (c) => typeof c === 'string' && c.startsWith('#')
        );

        for (const hex of hexValues) {
          expect(hex.toLowerCase()).not.toBe('#000000');
        }
      }
    });

    it('deve atender WCAG AA (>= 4.5:1) para textos sobre fundo e cartões em ambos os temas', () => {
      const palettes: [string, ThemeColors][] = [
        ['warm-dark', darkColors],
        ['warm-light', lightColors],
      ];

      for (const [, palette] of palettes) {
        // Textos principais sobre background e surfaceContainer
        expect(contrastRatio(palette.onSurface, palette.background)).toBeGreaterThanOrEqual(7);
        expect(contrastRatio(palette.onSurface, palette.surfaceContainer)).toBeGreaterThanOrEqual(7);
        expect(contrastRatio(palette.onSurfaceVariant, palette.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(palette.onSurfaceVariant, palette.surfaceContainer)).toBeGreaterThanOrEqual(4.5);

        // Variantes semânticas *Text e erro sobre background
        expect(contrastRatio(palette.primaryText, palette.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(palette.prText, palette.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(palette.successText, palette.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(palette.error, palette.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(palette.techniquePlum, palette.background)).toBeGreaterThanOrEqual(4.5);

        // Texto sobre preenchimentos e containers semânticos
        expect(contrastRatio(palette.onPrimary, palette.primary)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(palette.onPr, palette.pr)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(palette.onSuccess, palette.success)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(palette.onError, palette.error)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(palette.onPrimaryContainer, palette.primaryContainer)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(palette.onPrContainer, palette.prContainer)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(palette.onSuccessContainer, palette.successContainer)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(palette.onTechniquePlumContainer, palette.techniquePlumContainer)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(palette.onErrorContainer, palette.errorContainer)).toBeGreaterThanOrEqual(4.5);

        // Texto mudo mantém AA (>= 4.5:1) sobre fundo e cartões em ambos os temas
        expect(contrastRatio(palette.textMuted, palette.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(palette.textMuted, palette.surfaceContainer)).toBeGreaterThanOrEqual(4.5);

        // Outline para componentes não-texto (WCAG AA >= 3:1)
        expect(contrastRatio(palette.outline, palette.background)).toBeGreaterThanOrEqual(3);
      }

      // No tema claro, textMuted mantém AA mesmo dentro de inputs e successText mantém AA sobre successContainer
      expect(contrastRatio(lightColors.textMuted, lightColors.surfaceContainerHighest)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(lightColors.successText, lightColors.successContainer)).toBeGreaterThanOrEqual(4.5);
    });

    it('deve resolver preferências de tema e gerar cores com alpha corretamente', () => {
      expect(THEMES['warm-dark'].isDark).toBe(true);
      expect(THEMES['warm-light'].isDark).toBe(false);

      expect(resolveThemeId('system', 'light')).toBe('warm-light');
      expect(resolveThemeId('system', 'dark')).toBe('warm-dark');
      expect(resolveThemeId('system', null)).toBe('warm-dark');
      expect(resolveThemeId('warm-light', 'dark')).toBe('warm-light');
      expect(resolveThemeId('warm-dark', 'light')).toBe('warm-dark');

      expect(isThemePreference('warm-dark')).toBe(true);
      expect(isThemePreference('warm-light')).toBe(true);
      expect(isThemePreference('system')).toBe(true);
      expect(isThemePreference('invalid')).toBe(false);

      expect(withAlpha('#FF7A59', 0.5)).toBe('rgba(255, 122, 89, 0.5)');
    });

    it('deve registrar todos os 11 novos temas (7 escuros e 4 claros) com paletas exatas', () => {
      const expectedDarkIds = [
        'default',
        'catppuccin-frappe',
        'catppuccin-macchiato',
        'catppuccin-mocha',
        'rose-pine',
        'gruvbox-dark',
        'nvchad-onedark',
      ] as const;

      const expectedLightIds = [
        'catppuccin-latte',
        'rose-pine-dawn',
        'ivory',
        'pastel',
      ] as const;

      for (const id of expectedDarkIds) {
        const theme = THEMES[id];
        expect(theme).toBeDefined();
        expect(theme.isDark).toBe(true);
        expect(isThemePreference(id)).toBe(true);
        expect(resolveThemeId(id, 'light')).toBe(id);
        expect(DARK_THEMES.some((t) => t.id === id)).toBe(true);
        expect(theme.colors.background).toBe(theme.palette.background);
        expect(theme.colors.surfaceContainer).toBe(theme.palette.surface);
        expect(theme.colors.primary).toBe(theme.palette.accent);
      }

      for (const id of expectedLightIds) {
        const theme = THEMES[id];
        expect(theme).toBeDefined();
        expect(theme.isDark).toBe(false);
        expect(isThemePreference(id)).toBe(true);
        expect(resolveThemeId(id, 'dark')).toBe(id);
        expect(LIGHT_THEMES.some((t) => t.id === id)).toBe(true);
        expect(theme.colors.background).toBe(theme.palette.background);
        expect(theme.colors.surfaceContainer).toBe(theme.palette.surface);
        expect(theme.colors.primary).toBe(theme.palette.accent);
      }

      for (const theme of Object.values(THEMES)) {
        const c = theme.colors;
        expect(contrastRatio(c.onSurface, c.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.onSurface, c.surfaceContainer)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.onSurfaceVariant, c.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.onSurfaceVariant, c.surfaceContainer)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.textMuted, c.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.textMuted, c.surfaceContainer)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.primaryText, c.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.prText, c.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.successText, c.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.error, c.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.onPrimary, c.primary)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.onPrimaryContainer, c.primaryContainer)).toBeGreaterThanOrEqual(4.5);
      }
    });
  });

  describe('Tipografia e Escala', () => {
    it('deve conter a escala tipográfica exata (48/52, 28/34, 20/26, 17/24, 15/22, 13/18, 12/16)', () => {
      expect(typography.displayLarge.fontSize).toBe(48);
      expect(typography.displayLarge.lineHeight).toBe(52);

      expect(typography.displayMedium.fontSize).toBe(28);
      expect(typography.displayMedium.lineHeight).toBe(34);

      expect(typography.headline.fontSize).toBe(20);
      expect(typography.headline.lineHeight).toBe(26);

      expect(typography.bodyLarge.fontSize).toBe(17);
      expect(typography.bodyLarge.lineHeight).toBe(24);

      expect(typography.bodyMedium.fontSize).toBe(15);
      expect(typography.bodyMedium.lineHeight).toBe(22);

      expect(typography.bodySmall.fontSize).toBe(13);
      expect(typography.bodySmall.lineHeight).toBe(18);

      expect(typography.labelSmall.fontSize).toBe(12);
      expect(typography.labelSmall.lineHeight).toBe(16);
    });

    it('todos os títulos e números de destaque devem ter tabular-nums habilitado', () => {
      expect(typography.displayLarge.fontVariant).toContain('tabular-nums');
      expect(typography.displayMedium.fontVariant).toContain('tabular-nums');
      expect(typography.headline.fontVariant).toContain('tabular-nums');
      expect(typography.numberMedium.fontVariant).toContain('tabular-nums');
      expect(typography.numberSmall.fontVariant).toContain('tabular-nums');
    });
  });

  describe('Raios e Espaçamentos', () => {
    it('deve ter raios corretos para cartões (24), inputs (16), sheet (28) e pílula (9999)', () => {
      expect(radii.card).toBe(24);
      expect(radii.input).toBe(16);
      expect(radii.sheet).toBe(28);
      expect(radii.pill).toBe(9999);
    });

    it('deve respeitar acessibilidade de alvo mínimo (48px) e alturas de botão/tab', () => {
      expect(spacing.touchTargetMin).toBe(48);
      expect(spacing.tabBarHeight).toBe(72);
      expect(spacing.buttonHeight).toBe(56);
      expect(spacing.buttonLargeHeight).toBe(64);
      expect(spacing.margin).toBe(20);
      expect(spacing.gutter).toBe(12);
    });
  });
});
