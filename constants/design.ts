import { Platform, DynamicColorIOS } from 'react-native'
import { theme } from '../lib/theme'
import { IS_RTL } from '../lib/locale'
import { ARABIC_FACE } from '../lib/arabicType'
import { GEIST_FACE } from '../lib/latinType'

/**
 * Prevelet Design System v2 — iOS native.
 *
 * Source: the "Prevlet Design System v2" project on claude.ai/design
 * (b2a6f79e-8f73-4099-952c-8dba62c30840; the project title misspells the
 * brand, which is Prevelet). The prose reference, with the tables these
 * values came from, is docs/design-system-v2.md.
 *
 * THE ONE RULE THIS FILE EXISTS TO ENFORCE:
 *
 *   "Built on Apple's Human Interface Guidelines: SF Pro, Dynamic Type, Liquid
 *    Glass materials and stock UIKit/SwiftUI controls tinted Prevelet Indigo.
 *    Brand character lives ONLY in the editorial serif, the Aura and a few
 *    custom wellness widgets."
 *
 * The brand is a TINT ON TOP OF SYSTEM SEMANTICS, not a skin over them. Three
 * things follow, and each one is a rule a previous revision of this file broke:
 *
 *   1. GRADIENT.loop is for gauges and progress. Not cards, not backgrounds.
 *   2. The Aura is ONE hero visual per screen, never a page-wide wash.
 *   3. Status colour is Apple's — systemRed, systemGreen — never a brand tint.
 *      A muted brand-derived "clay" red reads as decoration; #FF3B30 reads as
 *      stop. For a product that raises medical alerts that difference matters.
 *
 * Depth comes from Liquid Glass and a soft indigo-tinted shadow, not from a
 * glow on every surface. See MATERIAL and SHADOW below.
 */

// ============================================
// 01 · COLOUR — BRAND
// ============================================
/**
 * Six brand colours, each with exactly one job. Contrast against the light
 * lavender ground:
 *   midnight  #1E1B4B  14.8:1  — safe at any size
 *   indigo    #6366F1   4.2:1  — BELOW AA for small text: fills, icons, buttons
 *                                and large type only. Tappable text takes
 *                                BRAND_EXT.indigoText #4F46E5 (6.3:1). This
 *                                replaces an earlier note that read
 *                                #6366F1 (4.2:1), so the tint may now be used
 *                                for tappable labels as Apple does
 *   periwinkle#6B70C4   4.0:1  — charts and marks, not body text
 */
type BrandPalette = {
  indigo: string; midnight: string; periwinkle: string; mist: string
  lavender: string; lavenderEdge: string; blush: string; soft: string
}
/**
 * The brand palette, from the ACTIVE THEME (theme/themes.ts — the control
 * center). The token names are the original Prevelet ones so every call site
 * follows the theme without an edit; only the values come from the theme.
 */
export const BRAND: BrandPalette = {
  indigo: theme.brand.tint,
  midnight: theme.brand.ink,
  periwinkle: theme.brand.tintSoft,
  mist: theme.brand.tintPale,
  lavender: theme.brand.canvas,
  lavenderEdge: theme.brand.canvasEdge,
  blush: theme.brand.accent,
  soft: theme.brand.tintLift,
}

/** The tint at an alpha, as an rgba() string — for washes and tinted fills. */
export function tintAlpha(alpha: number, hex: string = BRAND.indigo): string {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`
}

/** Steps derived from the brand ramp. No screen invents its own tint. */
export const BRAND_EXT = {
  /** The accent as small tappable text (passes AA). */
  indigoText: theme.brand.tintText,
  indigoPressed: theme.brand.tintPressed,
  indigoLift: theme.brand.tintLift,
  /** Tinted-button fill. */
  indigoFill: theme.button.tinted.fill,
  /** The dark ground, for the icon plate and dark mode. */
  midnightRaised: theme.brand.inkRaised,
  midnightSunken: theme.brand.inkSunken,
  onMidnight: theme.brand.onInk,
  onMidnightDim: theme.brand.onInkDim,
}

// ============================================
// 01 · DARK MODE — how a token adapts
// ============================================
/**
 * `dyn()` is how a semantic colour becomes scheme-aware WITHOUT every call
 * site having to ask.
 *
 * On iOS it returns a real `DynamicColorIOS`, which is precisely what a UIKit
 * semantic colour is: one value that resolves light or dark at draw time. So
 * the ~200 existing `color={iOS.label}` call sites become correct in dark mode
 * with no edit, exactly as `UIColor.label` would.
 *
 * Everywhere else it returns the light value. That is deliberate rather than a
 * shortfall: this is an iOS design system, dark mode is specified against
 * Midnight, and a half-converted dark screen (dark ground, light-only text) is
 * worse than a consistent light one. Components that switch ground colour
 * check `DARK_MODE_SUPPORTED` for the same reason.
 */
export const DARK_MODE_SUPPORTED = Platform.OS === 'ios'

export function dyn(light: string, dark: string): string {
  return Platform.OS === 'ios' ? (DynamicColorIOS({ light, dark }) as unknown as string) : light
}

/**
 * Plain-string colours, for libraries that need a real colour STRING.
 *
 * On iOS `dyn()` returns a DynamicColorIOS, which is an object. React Native's
 * own `color` / `backgroundColor` props accept it, but anything that parses or
 * concatenates a colour does not: react-native-chart-kit (builds gradients
 * from it), react-native-svg stops, expo-linear-gradient. Hand those this set.
 */
export const PLAIN = {
  label: theme.text.primary,
  secondaryLabel: theme.text.secondary,
  tertiaryLabel: theme.text.tertiary,
  fill: theme.surface.fill,
  separator: theme.surface.separator,
  card: theme.surface.solid,
  tint: theme.brand.tint,
  soft: theme.brand.tintLift,
  onTint: theme.text.onTint,
}

// ============================================
// 01 · COLOUR — SYSTEM SEMANTIC (UIColor)
// ============================================
/**
 * Apple's semantic set, used at Apple's values. These are deliberately NOT
 * brand colours: the system meaning is the point, and a user already knows
 * what #FF3B30 means before they have learned anything about this product.
 */
export const SYSTEM = {
  label: dyn(theme.text.primary, theme.text.primaryDark),
  secondaryLabel: dyn(theme.text.secondary, theme.text.secondaryDark),
  tertiaryLabel: dyn(theme.text.tertiary, theme.text.tertiaryDark),
  quaternaryLabel: dyn(theme.text.quaternary, theme.text.quaternaryDark),
  /** Segmented tracks, stepper grounds, search fields. */
  fill: dyn(theme.surface.fill, theme.surface.fillDark),
  fillSecondary: dyn(theme.surface.fillSecondary, theme.surface.fillSecondaryDark),
  fillTertiary: dyn(theme.surface.fillTertiary, theme.surface.fillTertiaryDark),
  separator: dyn(theme.surface.separator, theme.surface.separatorDark),
  red: theme.status.red,      // destructive
  green: theme.status.green,  // Health only
  pink: theme.status.pink,
  gray: theme.status.gray,
  orange: theme.status.orange,
}

/**
 * Status, for the clinical layer.
 *
 * This maps the product's three monitoring states onto the system set rather
 * than onto a bespoke palette. `elevated` is the brand tint, which is the one
 * place the design system explicitly allows brand to carry a data state, and
 * `high` is systemRed because an escalation must look like an escalation.
 */
export const STATUS = {
  normal: theme.status.normal,
  elevated: theme.status.elevated,
  high: theme.status.high,
}

export type StatusLevel = keyof typeof STATUS

// ============================================
// 01 · GRADIENTS
// ============================================
/**
 * Three gradients in the whole system, each with a named and narrow use.
 * Anything not listed here gets a flat fill or a material.
 */
export const GRADIENT = {
  /** The loop. GAUGES AND PROGRESS ONLY — not a card face, not a button fill. */
  loop: theme.gradient.loop,
  /** The radial hero glow. Rendered by components/ui/Aura.tsx. */
  aura: theme.gradient.aura,
  /** The screen ground. Replaces systemGroupedBackground. */
  screen: theme.surface.ground,
  /** The home screen's longer four-stop variant. */
  screenHome: theme.surface.groundHome,
  /** The dark plate the app icon and brand hero sit on. */
  midnight: theme.gradient.ink,
  /** An avatar or identity disc. */
  identity: theme.gradient.identity,
}

// ============================================
// 03 · MATERIALS — Liquid Glass
// ============================================
/**
 * Glass for controls and bars floating over content; thick fill for list
 * cells. `blur` is an expo-blur intensity; `fill` is the tint painted over it,
 * and is also the complete fallback wherever blur is unavailable (Android, and
 * react-native-web, where BlurView degrades to a plain View).
 */
export const MATERIAL = {
  clear: theme.material.clear,
  regular: theme.material.regular,
  thick: theme.material.thick,
  /** The card face used across the sample screens: regular glass, lifted. */
  card: theme.material.card,
}

export type MaterialName = keyof typeof MATERIAL

// ============================================
// 04 · RADIUS — concentric
// ============================================
/**
 * Continuous (squircle) curve in native. The system's rule is CONCENTRIC:
 * an inner radius equals its parent's radius minus the padding between them.
 * `concentric()` is that rule, so a nested corner is never eyeballed.
 */
export const RADIUS = {
  icon: 7,      // a 29pt list icon tile
  inner: 14,    // a control inside a group
  group: 22,    // a card, a list section (founder's handoff, 15 Nov 2026: cards 22 pt)
  sheet: 38,
  alert: 32,
  capsule: 999,
} as const

/** inner = outer − padding, floored at 0. */
export function concentric(outer: number, padding: number): number {
  return Math.max(0, outer - padding)
}

// ============================================
// 04 · SPACING & LAYOUT
// ============================================
export const SPACE = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 32 } as const

export const LAYOUT = {
  /** Screen margin: 16 compact, 20 regular. */
  margin: 16,
  marginWide: 20,
  /** Minimum hit target, and the minimum height of a list row. */
  hit: 44,
  rowHeight: 44,
  /** Hairline, inset to the text column rather than the card edge. */
  separator: 0.5,
  separatorInset: 16,
  maxContentWidth: 720,
  tabletBreakpoint: 768,
} as const

/** Retained name for the ~dozen call sites that still import GRID. */
export const GRID = {
  gutter: LAYOUT.margin,
  columnsMobile: 4,
  columnsTablet: 8,
  maxContentWidth: LAYOUT.maxContentWidth,
  tabletBreakpoint: LAYOUT.tabletBreakpoint,
} as const

// ============================================
// 04 · ELEVATION
// ============================================
/**
 * Soft and indigo-tinted, never grey, and never the glow-on-everything ramp a
 * previous revision used. A card gets `card`; only something that genuinely
 * floats over content gets `bar` or higher.
 */
export const SHADOW = {
  control: { shadowColor: theme.shadow.ink, shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  card:    { shadowColor: theme.shadow.tint, shadowOpacity: 0.08, shadowRadius: 24, shadowOffset: { width: 0, height: 8 }, elevation: 4 },
  raised:  { shadowColor: theme.shadow.tint, shadowOpacity: 0.14, shadowRadius: 30, shadowOffset: { width: 0, height: 10 }, elevation: 6 },
  bar:     { shadowColor: theme.shadow.ink, shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: 8 }, elevation: 10 },
  sheet:   { shadowColor: theme.shadow.ink, shadowOpacity: 0.15, shadowRadius: 40, shadowOffset: { width: 0, height: -10 }, elevation: 16 },
  alert:   { shadowColor: theme.shadow.ink, shadowOpacity: 0.25, shadowRadius: 50, shadowOffset: { width: 0, height: 20 }, elevation: 24 },
  /** The one loud shadow: the primary CTA, ringed in Soft Indigo. */
  cta:     { shadowColor: theme.shadow.tint, shadowOpacity: 0.35, shadowRadius: 30, shadowOffset: { width: 0, height: 10 }, elevation: 12 },
} as const

/** The Soft Indigo ring that sits under the primary CTA, as a border-ish halo. */
export const CTA_RING = theme.button.ctaRing

// ============================================
// 02 · TYPE
// ============================================
/**
 * SF Pro is the system face on iOS and needs no loading; `FONT.SYSTEM` is the
 * platform default. IBM Plex Sans Arabic is the Arabic face (founder, 14 Dec 2026):
 * lib/arabicType.ts picks the font for each weight, components/ui/Text.tsx applies it.
 *
 * ⚠️ PLAYFAIR DISPLAY IS RATIONED. The design system: "Only for one hero line
 * per screen and a single emotional word inside a card. Never for nav bars,
 * lists, buttons or controls." components/ui/Editorial.tsx is the only
 * component permitted to set it.
 */
export const FONT = {
  /** undefined = the platform's own UI face: SF Pro on iOS, Roboto on Android. */
  SYSTEM: undefined as string | undefined,
  ARABIC: {
    regular: ARABIC_FACE.regular,
    medium: ARABIC_FACE.medium,
    demi: ARABIC_FACE.semibold,
  },
  /**
   * The brand board's typeface. Used for BRAND MOMENTS only — the wordmark,
   * the splash and onboarding headlines — exactly where the board shows it.
   * App UI stays the system face (SF Pro) so Dynamic Type and native controls
   * keep working.
   */
  BRAND: {
    // In Arabic the brand face (Latin-only) hands over to the Arabic face.
    // English: Geist, the app's English face (founder's handoff, 15 Nov 2026).
    regular: IS_RTL ? ARABIC_FACE.regular : GEIST_FACE.regular,
    semibold: IS_RTL ? ARABIC_FACE.semibold : GEIST_FACE.semibold,
  },
  /** The "Prevelet" wordmark is the logo: always the brand face, in every
   *  language (it is Latin text and is never mirrored or translated).
   *  Stacked lockups use semibold; the horizontal logo, medium. */
  LOGO: { semibold: theme.font.brandSemibold, medium: theme.font.brandMedium },
  EDITORIAL: {
    regular: 'PlayfairDisplay_400Regular',
    italic: 'PlayfairDisplay_400Regular_Italic',
    medium: 'PlayfairDisplay_500Medium',
  },
} as const

/**
 * SF Pro Dynamic Type, by role — floored at the spec's minimums: secondary
 * reading text (subheadline) at the 16px body floor, labels / timestamps /
 * captions at the 14px label size. Nothing in the scale goes below 14.
 */
export const TYPE = {
  largeTitle:  { size: 34, lineHeight: 41, weight: '700' as const },
  title1:      { size: 28, lineHeight: 34, weight: '700' as const },
  title2:      { size: 22, lineHeight: 28, weight: '700' as const },
  headline:    { size: 17, lineHeight: 22, weight: '600' as const },
  body:        { size: 17, lineHeight: 25, weight: '400' as const },
  subheadline: { size: 16, lineHeight: 21, weight: '400' as const },
  footnote:    { size: 14, lineHeight: 19, weight: '400' as const },
  caption2:    { size: 14, lineHeight: 17, weight: '400' as const },
} as const

/** The editorial sizes the system actually uses. */
export const EDITORIAL_TYPE = {
  hero:   { size: 34, lineHeight: 38 },
  title:  { size: 28, lineHeight: 31 },
  accent: { size: 20, lineHeight: 26 },  // the single emotional word, italic
  inline: { size: 16, lineHeight: 21 },
} as const

/** Body never drops below this for primary reading content. */
export const MIN_BODY_SIZE = 16

/** Dynamic Type is supported to at least this multiplier on every screen. */
export const MAX_TEXT_SCALE = 2.0

export const CONTRAST = { bodyText: 4.5, largeTextAndUi: 3.0 } as const

// ============================================
// 05 · CONTROL METRICS
// ============================================
/** Stock control sizes, so no screen re-measures a switch. */
export const CONTROL = {
  // Primary / secondary buttons: a 44 pt pill (founder's handoff, 15 Nov 2026).
  button:        { height: 44, small: 34, paddingX: 26, smallPaddingX: 14 },
  switch:        { width: 51, height: 31, thumb: 27, inset: 2 },
  segmented:     { height: 32, inset: 2 },
  stepper:       { height: 32, half: 46, divider: 18 },
  slider:        { track: 4, thumb: 28 },
  progress:      { track: 4 },
  search:        { height: 36 },
  listIconTile:  { size: 29, radius: RADIUS.icon },
  tabBar:        { height: 60, inset: 4 },
  circleAction:  { size: 60 },
  grabber:       { width: 36, height: 5 },
} as const

export const MOTION = {
  fast: 150,
  base: 200,
  slow: 250,
  /** The design system's own switch curve. */
  spring: 'cubic-bezier(.3,1.4,.5,1)',
  sheet: 'cubic-bezier(.2,.9,.25,1)',
  easing: 'ease-in-out',
} as const

export const TOUCH = { min: LAYOUT.hit, critical: 56 } as const

export default {
  BRAND, BRAND_EXT, SYSTEM, STATUS, GRADIENT, MATERIAL,
  RADIUS, concentric, SPACE, LAYOUT, GRID, SHADOW, CTA_RING,
  FONT, TYPE, EDITORIAL_TYPE, CONTROL, MOTION, TOUCH,
  MIN_BODY_SIZE, MAX_TEXT_SCALE, CONTRAST,
}
