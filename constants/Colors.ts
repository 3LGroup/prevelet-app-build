/**
 * Prevelet colour aliases — Design System v2.
 *
 * Every value here DERIVES from constants/design.ts; nothing is written twice.
 * This module exists only because ~15 call sites already import `Colors`, and
 * because React Navigation's ThemeProvider wants a light/dark pair.
 *
 * Prefer `iOS` (components/ui/ios.ts) or the raw tokens in new code.
 */
import { BRAND, BRAND_EXT, SYSTEM, STATUS } from './design'
import { theme } from '../lib/theme'

export const Colors = {
  // ---- Brand ----
  primary: BRAND.indigo,          // the tint · AccentColor
  primaryForeground: theme.text.onTint,
  midnight: BRAND.midnight,
  navyDeep: BRAND_EXT.midnightSunken,
  accent: BRAND.indigo,
  periwinkle: BRAND.periwinkle,
  mist: BRAND.mist,
  blush: BRAND.blush,

  // ---- System semantic ----
  grey: SYSTEM.secondaryLabel,
  creme: BRAND.mist,
  bitBlue: theme.surface.solid,

  /**
   * Status is Apple's, not a brand tint. A user knows what systemRed means
   * before they have learned anything about this product, and for a product
   * that raises medical alerts that head start is worth more than palette
   * consistency.
   */
  statusNormal: STATUS.normal,     // systemGreen #34C759 · Health only
  statusElevated: STATUS.elevated, // the tint #6366F1
  statusHigh: STATUS.high,         // systemRed #FF3B30

  destructive: STATUS.high,
  warning: STATUS.elevated,
  success: STATUS.normal,

  // ---- Surfaces ----
  // The real ground is GRADIENT.screen, painted by Screen.tsx; this is the
  // flat fallback for anything that cannot take a gradient.
  background: BRAND.lavender,
  card: theme.surface.card,  // the thick material

  muted: SYSTEM.fill,
  mutedForeground: SYSTEM.secondaryLabel,

  text: SYSTEM.label,
  textSecondary: SYSTEM.secondaryLabel,

  border: SYSTEM.separator,

  light: {
    text: SYSTEM.label,
    textSecondary: SYSTEM.secondaryLabel,
    background: BRAND.lavender,
    card: theme.surface.card,
    tint: BRAND.indigo,
    tabIconDefault: SYSTEM.gray,
    tabIconSelected: BRAND.indigo,
    border: SYSTEM.separator,
  },
  /**
   * Dark mode sits on MIDNIGHT, never black — the brand's own instruction.
   * Text is Mist rather than white so it belongs to the same family as the
   * light theme's ink rather than reading as a different product.
   */
  dark: {
    text: BRAND_EXT.onMidnight,
    textSecondary: BRAND_EXT.onMidnightDim,
    background: BRAND.midnight,
    card: BRAND_EXT.midnightRaised,
    // The tint lifts on the dark ground: #6366F1 is too dark on Midnight.
    tint: BRAND_EXT.indigoLift,
    tabIconDefault: BRAND_EXT.onMidnightDim,
    tabIconSelected: theme.brand.tintLift,
    border: theme.surface.inkSeparator,
  },
}

export default Colors
