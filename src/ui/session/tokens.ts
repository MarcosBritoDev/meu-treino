// Tokens visuais alinhados à referência Stitch — derivados do tema ativo
import { darkColors, withAlpha, type ThemeColors } from '../../theme/colors';
import { fontFamilies } from '../../theme/typography';

/**
 * Deriva os tokens da sessão a partir da paleta do tema.
 * Nenhum hex é declarado aqui: tudo vem de `ThemeColors`.
 */
export function getSessionTokens(colors: ThemeColors) {
  return {
    bg: colors.background,
    card: colors.surfaceContainer,
    card2: colors.surfaceContainerHigh,
    field: colors.surfaceContainerHighest,
    border: colors.outlineVariant,
    primary: colors.primary,
    onPrimary: colors.onPrimary,
    primaryTint: withAlpha(colors.primary, 0.15),
    goldAccent: colors.primary,
    goldDark: colors.onPrimaryContainer,
    inputBg: colors.surfaceContainerHighest,
    timerBg: colors.surfaceContainerHigh,
    subtext: colors.onSurfaceVariant,
    headerText: colors.textMuted,
    wBadgeBg: withAlpha(colors.primary, 0.12),
    wBadgeText: colors.primaryText,
    fBadgeBg: withAlpha(colors.error, 0.15),
    fBadgeText: colors.error,
    pendingCheckBg: colors.surfaceContainerHigh,
    pendingCheckIcon: colors.textMuted,
    amber: colors.pr,
    text: colors.onSurface,
    text2: colors.onSurfaceVariant,
    muted: colors.textMuted,
    success: colors.success,
  } as const;
}

export type SessionTokens = ReturnType<typeof getSessionTokens>;

/**
 * @deprecated Tokens estáticos do Warm Dark, mantidos para componentes ainda
 * não migrados. Use `getSessionTokens(useTheme().colors)`.
 */
export const C: SessionTokens = getSessionTokens(darkColors);

export const F = {
  number: fontFamilies.outfitSemiBold,
  numberBold: fontFamilies.outfitBold,
  body: fontFamilies.dmSansRegular,
  bodyMedium: fontFamilies.dmSansMedium,
};
