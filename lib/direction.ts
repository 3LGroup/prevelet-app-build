/**
 * Prevelet direction system — Phase 8 "Layout and Direction".
 *
 * Prevelet is Arabic-first at the layout level, not just the writing level:
 * every screen is designed in RTL first and LTR is the mirrored output.
 * This module is the single place that answers "which way does this go?",
 * so components never hand-roll a `language === 'ar'` check.
 *
 * MIRROR on direction change:
 *   - navigation position
 *   - icon direction (back arrows, chevrons, progress indicators)
 *   - reading order, and the accent edge of an alert card
 *
 * DO NOT MIRROR:
 *   - numerals, phone numbers, dates in numeral form
 *   - charts and graphs (a trend line still reads left-to-right as
 *     time-forward in both directions)
 *   - the logo, which is never flipped
 */
import { Platform } from 'react-native'
import { IS_RTL } from './locale'

export type Direction = 'rtl' | 'ltr'

/**
 * HOW MIRRORING WORKS NOW: the platform does it. The language is fixed per
 * launch (lib/locale.ts) and Arabic turns on React Native's real RTL mode,
 * so `flexDirection: 'row'`, start/end spacing and even physical left/right
 * layout props mirror by themselves on iOS and Android, and the web sets
 * `dir="rtl"`. The helpers below therefore NEVER flip a layout value by hand
 * (that would flip it back) — they exist for the things the platform can't
 * know: which Ionicons glyph points "back", and text alignment.
 *
 * Prefer start/end props (marginStart, paddingEnd, borderStartWidth) over
 * left/right in new code: they mirror on web too, where physical sides don't.
 */
export function getDirection(): Direction {
  return IS_RTL ? 'rtl' : 'ltr'
}

/**
 * Text alignment for Arabic. React Native's new architecture on iOS left-aligns
 * text unless told otherwise, so Arabic paragraphs in a wide box sat on the
 * left edge. This sets ONLY the alignment: each line still takes its reading
 * order from its own first letter (the Unicode bidi rule), so Arabic sentences
 * read right-to-left while "92 / 100", "125/83" and "67 bpm" keep their
 * order — forcing an RTL writing direction reversed them, which on a blood
 * pressure reading is a misreading. Every text primitive spreads this; in
 * English it is nothing, and an explicit textAlign (e.g. center) overrides it.
 *
 * The VALUE differs by platform because of who mirrors: in RTL, React Native
 * on iOS/Android swaps an explicit 'left' to the right edge (as it does for
 * margins), so 'left' is what lands text on the right there — asking for
 * 'right' gets swapped back to the left. The web doesn't swap, so it needs
 * 'right'.
 */
export const RTL_TEXT = IS_RTL
  ? ({ textAlign: Platform.OS === 'web' ? 'right' : 'left' } as const)
  : null

/** The language is fixed for a launch, so this is constant (a hook in name only). */
export function useDirection(): Direction {
  return IS_RTL ? 'rtl' : 'ltr'
}

export function useIsRTL(): boolean {
  return useDirection() === 'rtl'
}

/**
 * Spread on the app's root view. React Native Web doesn't read the document's
 * `dir` for start / end styles (it compiles them to left / right itself), only a
 * `dir` prop on a view above: without it an Arabic page kept English sides for
 * every marginStart, paddingEnd and accent bar. Nothing on iOS / Android, where
 * the native RTL mode does this.
 *
 * Nothing while the website is being built (no `window`): the pages are made in English, and
 * React keeps a made page's attributes when it takes over, so a written 'ltr' stayed in
 * Arabic. Left out, the view takes the document's own direction, set in lib/locale.ts.
 */
export const WEB_DIRECTION: object = Platform.OS === 'web' && typeof window !== 'undefined'
  ? { dir: IS_RTL ? 'rtl' : 'ltr' } : {}

/**
 * Spread beside FIXED_SIDES, CHART_DIRECTION and LOGO_DIRECTION, on the same view: the
 * web's version of "nothing inside mirrors", for the same reason as WEB_DIRECTION.
 */
export const WEB_LTR: object = Platform.OS === 'web' ? { dir: 'ltr' } : {}

// ============================================
// LAYOUT HELPERS (these mirror)
// ============================================

/** Row direction for content that follows reading order. The platform
 *  mirrors 'row' in RTL itself, so this is always 'row'. */
export function rowDirection(_dir?: Direction): 'row' {
  return 'row'
}

/** The edge an alert's accent bar sits on — leading edge in both directions. */
export function accentEdge(dir: Direction): 'left' | 'right' {
  // A PHYSICAL side for code that must position absolutely. Native swaps
  // left/right in RTL by itself (swapLeftAndRightInRTL), the web does not.
  if (Platform.OS !== 'web') return 'left'
  return dir === 'rtl' ? 'right' : 'left'
}

/**
 * Border style object placing the functional-colour accent on the leading
 * edge. Phase 8: an alert uses the status colour as a left-edge accent bar
 * and icon only — never as a full-bleed background.
 */
export function accentBorder(_dir: Direction, color: string, width = 4) {
  // The START edge: left in English, right in Arabic — mirrored by the platform.
  return { borderStartWidth: width, borderStartColor: color }
}

/** Text alignment following reading order. */
export function textAlign(dir: Direction): 'left' | 'right' {
  return dir === 'rtl' ? 'right' : 'left'
}

/** Chevron/back-arrow that points "backwards" in the current direction. */
export function backIcon(dir: Direction): 'chevron-forward' | 'chevron-back' {
  return dir === 'rtl' ? 'chevron-forward' : 'chevron-back'
}

/** Chevron that points "onwards" (into a detail view). */
export function forwardIcon(dir: Direction): 'chevron-forward' | 'chevron-back' {
  return dir === 'rtl' ? 'chevron-back' : 'chevron-forward'
}

/** Leading-edge padding/margin — logical props the platform mirrors. */
export function paddingStart(_dir: Direction, value: number) {
  return { paddingStart: value }
}

export function marginStart(_dir: Direction, value: number) {
  return { marginStart: value }
}

// ============================================
// THINGS THAT DO NOT MIRROR
// ============================================

/**
 * Numerals stay Western (0–9) in BOTH directions, by design — for consistency
 * across vitals and readings.
 *
 * This is deliberate and was called out explicitly in the design review: do
 * NOT "correct" this to Eastern Arabic-Indic numerals (٠١٢٣٤٥٦٧٨٩). If a
 * future locale library starts localising digits, route numbers through here.
 */
export function formatNumeral(value: number | string): string {
  const s = String(value)
  // Defensive: fold any Arabic-Indic digits back to Western.
  return s.replace(/[٠-٩]/g, (d) =>
    String(d.charCodeAt(0) - 0x0660)
  ).replace(/[۰-۹]/g, (d) =>
    String(d.charCodeAt(0) - 0x06f0)
  )
}

/**
 * Charts never mirror — a trend line reads left-to-right as time-forward in
 * both directions. Chart containers should set this explicitly so an RTL
 * ancestor can't flip them.
 */
export const CHART_DIRECTION = { direction: 'ltr' as const }

/** The logo is never flipped. Marker for review + safe style spread. */
export const LOGO_DIRECTION = { direction: 'ltr' as const }

/**
 * The Home header's logo row keeps PHYSICAL sides in both languages: logo on
 * the left, Help (or the caregiver's switcher) on the right, even in Arabic
 * (founder's UI handoff, 15 Nov 2026, Global Rules · Header "Left/right fixed").
 * The greeting under it reads from the right in Arabic (16 Nov 2026 review).
 * Spread on the row: its subtree lays out left-to-right, so nothing inside
 * mirrors. Use physical left/right props inside it, not start/end.
 */
export const FIXED_SIDES = { direction: 'ltr' as const }


export default {
  getDirection, useDirection, useIsRTL, rowDirection, accentEdge,
  accentBorder, textAlign, backIcon, forwardIcon, formatNumeral,
  CHART_DIRECTION, LOGO_DIRECTION,
}
