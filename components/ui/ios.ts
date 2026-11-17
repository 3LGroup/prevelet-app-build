/**
 * Prevelet — semantic tokens, in the iOS names the app already uses.
 *
 * The canonical values live in constants/design.ts, which encodes the
 * Prevelet Design System v2 (see docs/design-system-v2.md). This module is
 * the adapter: it re-exports them under the `iOS.*` names ~50 files already
 * import, so the system can change without touching every screen.
 *
 * The v2 thesis, restated here because this is the file people reach for:
 * the brand is a TINT ON TOP OF APPLE'S SEMANTICS. Status colour is Apple's,
 * materials are Liquid Glass, and the loop gradient belongs to gauges and
 * progress alone.
 */
import {
  BRAND, BRAND_EXT, SYSTEM, STATUS, RADIUS, SPACE, LAYOUT, SHADOW, TYPE, dyn,
} from '../../constants/design'
import { theme } from '../../lib/theme'
import { IS_RTL } from '../../lib/locale'

export const iOS = {
  /**
   * The tint — the brand board's Indigo #6366F1. At 4.2:1 it is for fills,
   * icons and large type; tappable TEXT uses `link` below (#4F46E5). Unlike the
   * v1 accent it CLEARS AA for body text — the tint may be used for tappable
   * labels exactly as Apple uses it, and `link` below is no longer a
   * workaround.
   */
  // The tint LIFTS on the dark ground: #6366F1 is too dark on Deep Indigo.
  tint: dyn(BRAND.indigo, BRAND_EXT.indigoLift),
  tintPressed: BRAND_EXT.indigoPressed,
  tintSoft: BRAND.periwinkle,
  tintFill: BRAND_EXT.indigoFill,

  /** Links take the tint, per HIG. */
  // AA for small text: the deeper step of the brand hue, not #6366F1 itself.
  link: dyn(BRAND_EXT.indigoText, BRAND_EXT.indigoLift),

  label: SYSTEM.label,
  secondaryLabel: SYSTEM.secondaryLabel,
  tertiaryLabel: SYSTEM.tertiaryLabel,
  quaternary: SYSTEM.quaternaryLabel,

  separator: SYSTEM.separator,

  /**
   * Surfaces. `groupedBg` is the flat fallback for the screen ground; the
   * real ground is GRADIENT.screen, painted by components/ui/Screen.tsx.
   * `card` is the thick-material fill, opaque enough to stand alone wherever
   * blur is unavailable.
   */
  groupedBg: dyn(BRAND.lavender, BRAND.midnight),
  card: dyn(theme.surface.card, theme.surface.cardDark),
  cardRaised: dyn(theme.surface.cardRaised, theme.surface.cardRaisedDark),
  /** Opaque panel for anything floating over a dimmed screen (dialogs,
   *  sheets) — a translucent card there lets the page show through. */
  sheet: dyn(theme.surface.solid, theme.material.dark.thick),
  fill: SYSTEM.fill,
  fillSecondary: SYSTEM.fillSecondary,

  /** Dark mode sits on Midnight, never black. */
  deepBg: BRAND.midnight,
  deepCard: BRAND_EXT.midnightRaised,
  deepSunken: BRAND_EXT.midnightSunken,
  deepSeparator: theme.surface.inkSeparator,
  onDeep: BRAND_EXT.onMidnight,
  onDeepDim: BRAND_EXT.onMidnightDim,

  /**
   * Status — Apple's values, not brand tints. A user knows what #FF3B30 means
   * before they have learned anything about this product, and for a product
   * that raises medical alerts that head start is worth more than palette
   * consistency.
   */
  red: SYSTEM.red,        // destructive, and an active escalation
  amber: BRAND.indigo,    // "worth a look" — the tint, per the v2 colour page
  green: SYSTEM.green,    // Health only
  pink: SYSTEM.pink,
  gray: SYSTEM.gray,
  orange: SYSTEM.orange,

  /** Brand, for the places that are actually about identity. */
  navy: BRAND.midnight,
  midnight: BRAND.midnight,
  creme: BRAND.mist,
  navyDeep: BRAND_EXT.midnightSunken,
  blush: BRAND.blush,
  mist: BRAND.mist,
  periwinkle: BRAND.periwinkle,

  /**
   * Per-metric colour. The palette stays closed: the metric GLYPH carries the
   * identity, not a hue, so every metric reads in the system label colour and
   * the tile behind it carries the tint.
   */
  metric: {
    heart: SYSTEM.label, bp: SYSTEM.label, spo2: SYSTEM.label,
    glucose: SYSTEM.label, temp: SYSTEM.label, sleep: SYSTEM.label,
    activity: SYSTEM.label, meds: SYSTEM.label,
  },
} as const

/**
 * SF Pro Dynamic Type, in the iOS role names.
 *
 * `fontWeight` only — no `fontFamily`, so iOS resolves the system face (SF
 * Pro) and Dynamic Type scales it. Setting a family here is what would break
 * accessibility sizing, which is exactly what the design system warns about.
 */
// Arabic headings are Medium, not bold (Nov 2026 item 9).
const HEADING = <W extends '600' | '700'>(latin: W) => (IS_RTL ? ('500' as const) : latin)

export const type = {
  largeTitle: { fontSize: TYPE.largeTitle.size, lineHeight: TYPE.largeTitle.lineHeight, fontWeight: HEADING('700'), letterSpacing: 0.37 },
  title1:     { fontSize: TYPE.title1.size, lineHeight: TYPE.title1.lineHeight, fontWeight: HEADING('700') },
  title2:     { fontSize: TYPE.title2.size, lineHeight: TYPE.title2.lineHeight, fontWeight: HEADING('700') },
  title3:     { fontSize: 20, lineHeight: 25, fontWeight: HEADING('600') },
  headline:   { fontSize: TYPE.headline.size, lineHeight: TYPE.headline.lineHeight, fontWeight: HEADING('600') },
  body:       { fontSize: TYPE.body.size, lineHeight: TYPE.body.lineHeight, fontWeight: '400' as const },
  callout:    { fontSize: 16, lineHeight: 21, fontWeight: '400' as const },
  subhead:    { fontSize: TYPE.subheadline.size, lineHeight: TYPE.subheadline.lineHeight, fontWeight: '400' as const },
  footnote:   { fontSize: TYPE.footnote.size, lineHeight: TYPE.footnote.lineHeight, fontWeight: '400' as const },
  caption1:   { fontSize: 14, lineHeight: 18, fontWeight: '400' as const },
  caption2:   { fontSize: TYPE.caption2.size, lineHeight: TYPE.caption2.lineHeight, fontWeight: '400' as const },
} as const

/**
 * Concentric radii. `row` is the inner step, `card` the group step — so a
 * control inside a 26pt card padded by 12 lands on 14 (cards are 22pt since 15 Nov 2026), the system's
 * own inner value rather than a coincidence.
 */
export const radius = {
  row: RADIUS.inner,
  card: RADIUS.group,
  icon: RADIUS.icon,
  sheet: RADIUS.sheet,
  alert: RADIUS.alert,
  button: RADIUS.capsule,
  pill: RADIUS.capsule,
} as const

export const spacing = {
  screen: LAYOUT.margin,
  gutter: LAYOUT.margin,
  section: SPACE[6],
} as const

/**
 * The card lift.
 *
 * v1 spread an indigo glow onto every surface. v2 does not: depth comes from
 * the Liquid Glass material, and the shadow under a card is a soft, tinted,
 * low-opacity lift — `0 8px 24px rgba(99,102,241,.08)` from the system's own
 * elevation table. Everything that spreads `...cardShadow` picks that up.
 */
export const cardShadow = SHADOW.card

export { SHADOW, STATUS }
