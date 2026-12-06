/**
 * ╔══════════════════════════════════════════════════════════════════════╗
 * ║  THEME CONTROL CENTER                                                ║
 * ║                                                                      ║
 * ║  Every colour in the app comes from this file. Buttons, text,        ║
 * ║  backgrounds, cards, the tab bar, charts, status and alert colours,  ║
 * ║  glucose ranges, gradients, shadows and the brand font — each is a   ║
 * ║  named ROLE below, and each theme gives every role a value.          ║
 * ║                                                                      ║
 * ║  To change a colour everywhere: change it here, once.                ║
 * ║  To add a theme: copy one object, give it a new id, add it to        ║
 * ║  THEMES at the bottom. It appears in Settings → Appearance.          ║
 * ╚══════════════════════════════════════════════════════════════════════╝
 *
 * Nothing else in the codebase should write a colour literal. Screens read
 * roles (`theme.text.primary`, `theme.button.filled.fill`…) through
 * lib/theme.ts, or through the design-token names in constants/design.ts
 * and components/ui/ios.ts, which are derived from the active theme here.
 *
 * Dark mode: roles that change in dark mode have a `…Dark` partner (iOS
 * resolves the pair at draw time via DynamicColorIOS — see `dyn()`).
 */

export type ThemeId = 'prevelet' | 'classic'

export interface Theme {
  id: ThemeId
  /** Shown in Settings → Appearance. */
  name: string
  description: string

  // ─── 1 · BRAND PALETTE ─────────────────────────────────────────────────
  brand: {
    /** The accent: filled buttons, icons, selected states, switches, tab bar. */
    tint: string
    /** The accent as small tappable TEXT (links, text buttons) — must pass AA. */
    tintText: string
    tintPressed: string
    /** The accent on the dark ground (dark mode). */
    tintLift: string
    /** Chart strokes and soft marks. */
    tintSoft: string
    /** Tracks and wells (gauge tracks, progress wells). */
    tintPale: string
    /** Brand dark: serif headings, the dark ground, the icon plate. */
    ink: string
    inkRaised: string
    inkSunken: string
    /** Text on the dark ground. */
    onInk: string
    onInkDim: string
    /** The flat background. */
    canvas: string
    canvasEdge: string
    /** The warm floor of gradients and rings. */
    accent: string
  }

  // ─── 2 · TEXT ──────────────────────────────────────────────────────────
  text: {
    primary: string
    secondary: string
    /** Secondary grey that still meets AA (4.5:1) as small text on white — inactive tab labels. */
    secondaryStrong: string
    tertiary: string
    quaternary: string
    /** Text and icons drawn ON a tint (or status) fill. */
    onTint: string
    primaryDark: string
    secondaryDark: string
    tertiaryDark: string
    quaternaryDark: string
  }

  // ─── 3 · SURFACES ──────────────────────────────────────────────────────
  surface: {
    /** The screen background, top → bottom. */
    ground: readonly [string, string, string]
    /** Home's longer background. */
    groundHome: readonly [string, string, string, string]
    /** A solid, opaque surface (sheets, raised chips, the segmented thumb). */
    solid: string
    card: string
    cardRaised: string
    cardDark: string
    cardRaisedDark: string
    fill: string
    fillSecondary: string
    fillTertiary: string
    fillDark: string
    fillSecondaryDark: string
    fillTertiaryDark: string
    separator: string
    separatorDark: string
    /** Hairlines on the dark ground. */
    inkSeparator: string
    /** Behind modals and sheets. */
    scrim: string
    /** Gauge and ring tracks. */
    track: string
    /** Wheel-picker well and selection band (NativeControls fallback). */
    wheelWell: string
    wheelBand: string
    /** Plain shadow colour for small lifted controls. */
    controlShadow: string
  }

  /** Liquid Glass fills (used where real glass is unavailable, and as tints). */
  material: {
    clear: { fill: string; flat: string; blur: number; border: string | null }
    regular: { fill: string; flat: string; blur: number; border: string | null }
    thick: { fill: string; flat: string; blur: number; border: string | null }
    card: { fill: string; flat: string; blur: number; border: string | null }
    /** Native glass tint for the `thick` material. */
    thickTint: string
    /** Glass fills on the dark ground. */
    dark: { clear: string; regular: string; thick: string; card: string }
  }

  // ─── 4 · BUTTONS ───────────────────────────────────────────────────────
  button: {
    filled: { fill: string; title: string }
    /** `fill` for the flat fallback; `glass` tints real Liquid Glass. */
    tinted: { fill: string; glass: string; title: string }
    gray: { fill: string; title: string }
    glass: { title: string }
    plain: { title: string }
    delete: { fill: string; title: string }
    /** The Help request button and the sheet's send button: a clear red people
     *  find at once, deep enough for white text (AA), never the alarm-bright red. */
    help: { fill: string; title: string }
    /** The ring round a screen's one prominent call to action. */
    ctaRing: string
  }

  // ─── 5 · STATUS & ALERTS ───────────────────────────────────────────────
  status: {
    /** The three monitoring states. */
    normal: string
    elevated: string
    high: string
    /** Apple's semantic colours, for fills and icons. */
    red: string
    green: string
    orange: string
    yellow: string
    pink: string
    gray: string
    teal: string
    /** Increased-contrast steps, for TEXT and small icons on light grounds. */
    redText: string
    greenText: string
    /** Fill for white text (badges) — AA with white, unlike greenText (4.4:1). */
    greenStrong: string
    orangeText: string
    /** Soft washes behind a status icon or chip. */
    redWash: string
    greenWash: string
    amberWash: string
    roseWash: string
    sageWash: string
    tealWash: string
    /** Accent washes used by alert popups (high / medium). */
    alertRose: string
    alertAmber: string
  }

  /**
   * The three notice classes (V1 backend spec section 4, 5 Dec 2026): Regular
   * #5A61AC, Attention #F59E0B, Urgent #EF4444 (HELP, falls and urgent readings).
   * The founder chose this red over the earlier "no saturated red" rule. Icon
   * tiles, dots and accent bars only, always with words: amber is not a text
   * colour (2.1:1 on white).
   */
  notice: {
    regular: string
    attention: string
    urgent: string
  }

  /** Blood-sugar ranges. */
  glucose: {
    urgentLow: string
    low: string
    inRange: string
    high: string
    urgentHigh: string
  }

  /** Patient events (hospital, ED visit, falls, caregiver flags…). */
  events: {
    hospital: string
    edVisit: string
    fall: string
    fallInjury: string
    caregiverConcern: string
    symptom: string
    other: string
  }

  /** Icon tints for the metric cards on Insights. */
  metric: {
    heart: string
    sleep: string
    oxygen: string
    steps: string
  }

  // ─── 6 · CHARTS, GRADIENTS, SHADOWS ────────────────────────────────────
  /** The Weekly Progress ring (n/7 days): its track, the fill while in progress,
   *  and 7/7 complete. Complete is a celebration, not a clinical signal. */
  progress: { track: string; fill: string; complete: string }
  gradient: {
    /** Gauges and progress only. */
    loop: readonly [string, string, string]
    /** Avatar / identity discs. */
    identity: readonly [string, string]
    /** The dark plate (icon, splash). */
    ink: readonly [string, string, string]
    /** Radial hero glow stops. */
    aura: readonly { offset: number; color: string; opacity: number }[]
  }
  shadow: {
    /** Neutral lift. */
    ink: string
    /** Tinted lift (cards, CTAs). */
    tint: string
  }

  // ─── 7 · TYPE ──────────────────────────────────────────────────────────
  font: {
    brandRegular: string
    brandSemibold: string
    /** The horizontal logo's name (the supplied logo is set in Medium). */
    brandMedium: string
  }

  // ─── 8 · LAYOUT ────────────────────────────────────────────────────────
  layout: {
    /**
     * The top of the patient Home screen:
     *   'balance'  — the Daily Balance hero (serif title, dial, chips, card)
     *   'greeting' — the original large-title greeting with the check-in button
     */
    homeHeader: 'balance' | 'greeting'
  }
}

// ══════════════════════════════════════════════════════════════════════════
//  PREVELET — the founder's 15 Nov 2026 palette, exactly
//  (PREVELET_Visual_Identity_UI_Measurements_Handoff.xlsx, "Color Tokens"):
//    Deep Indigo      #1D1B4B  headings, important numbers, primary text, brand mark
//    Periwinkle       #5A61AC  primary buttons, active/selected states, links
//    Secondary Violet #8287C2  decorative icons, chart accents (never small text)
//    Progress accent  #A8AFD8  secondary progress visuals
//    Progress track   #C2C8E6  inactive portions of progress
//    Lavender         #D5B6D7  rare wellness accent only
//    App background   #F9F7FC  every screen, flat, no gradients
//    Card             #FFFFFF  cards, panels, sheets
//    Soft selected    #EEE8F5  selected filters and segmented controls
//    Border           #DFD9E9  thin separators and card outlines
//    Secondary text   #57506D  explanations, timestamps, placeholders
//  Measured: #5A61AC 5.6:1 and #57506D 7.6:1 on white (AA for small text);
//  #8287C2 3.4:1 (icons only). Status colours stay Apple's, apart from the brand.
// ══════════════════════════════════════════════════════════════════════════
const prevelet: Theme = {
  id: 'prevelet',
  name: 'Prevelet',
  description: 'Deep Indigo and Periwinkle on a warm canvas',

  brand: {
    tint: '#5A61AC',
    tintText: '#5A61AC',
    tintPressed: '#1D1B4B',
    tintLift: '#A8AFD8',
    tintSoft: '#8287C2',
    tintPale: '#C2C8E6',
    ink: '#1D1B4B',
    inkRaised: '#2A2766',
    inkSunken: '#161339',
    onInk: '#F9F7FC',
    onInkDim: '#C2C8E6',
    canvas: '#F9F7FC',
    canvasEdge: '#DFD9E9',
    accent: '#A8AFD8',
  },

  text: {
    primary: '#1D1B4B',
    secondary: '#57506D',
    secondaryStrong: '#57506D',
    tertiary: 'rgba(87,80,109,0.5)',
    quaternary: 'rgba(87,80,109,0.25)',
    onTint: '#FFFFFF',
    primaryDark: '#F9F7FC',
    secondaryDark: 'rgba(249,247,252,0.6)',
    tertiaryDark: 'rgba(249,247,252,0.3)',
    quaternaryDark: 'rgba(249,247,252,0.18)',
  },

  surface: {
    // One warm canvas behind everything: no screen gradients (Global rules).
    ground: ['#F9F7FC', '#F9F7FC', '#F9F7FC'],
    groundHome: ['#F9F7FC', '#F9F7FC', '#F9F7FC', '#F9F7FC'],
    solid: '#FFFFFF',
    card: '#FFFFFF',
    cardRaised: '#FFFFFF',
    cardDark: 'rgba(42,40,112,0.82)',
    cardRaisedDark: 'rgba(42,40,112,0.94)',
    fill: '#EEE8F5',
    fillSecondary: '#EEE8F5',
    fillTertiary: '#DFD9E9',
    fillDark: 'rgba(120,120,128,0.36)',
    fillSecondaryDark: 'rgba(120,120,128,0.32)',
    fillTertiaryDark: 'rgba(120,120,128,0.4)',
    separator: '#DFD9E9',
    separatorDark: 'rgba(221,224,244,0.2)',
    inkSeparator: 'rgba(221,224,244,0.16)',
    scrim: 'rgba(29,27,75,0.55)',
    track: '#C2C8E6',
    wheelWell: '#FFFFFF',
    wheelBand: '#EEE8F5',
    controlShadow: '#000000',
  },

  material: {
    clear:   { fill: 'rgba(255,255,255,0.28)', flat: 'rgba(255,255,255,0.55)', blur: 8,  border: 'rgba(255,255,255,0.5)' },
    regular: { fill: 'rgba(255,255,255,0.55)', flat: 'rgba(255,255,255,0.93)', blur: 20, border: 'rgba(255,255,255,0.7)' },
    thick:   { fill: 'rgba(255,255,255,0.82)', flat: '#FFFFFF', blur: 30, border: null },
    card:    { fill: '#FFFFFF', flat: '#FFFFFF', blur: 0, border: '#DFD9E9' },
    thickTint: 'rgba(255,255,255,0.35)',
    dark: {
      clear: 'rgba(42,40,112,0.45)',
      regular: 'rgba(42,40,112,0.80)',
      thick: 'rgba(42,40,112,0.92)',
      card: 'rgba(42,40,112,0.86)',
    },
  },

  button: {
    filled: { fill: '#5A61AC', title: '#FFFFFF' },
    tinted: { fill: '#EEE8F5', glass: 'rgba(90,97,172,0.22)', title: '#5A61AC' },
    gray: { fill: '#EEE8F5', title: '#5A61AC' },
    glass: { title: '#1D1B4B' },
    plain: { title: '#5A61AC' },
    delete: { fill: '#FF3B30', title: '#FF3B30' },
    help: { fill: '#C62828', title: '#FFFFFF' },
    ctaRing: 'rgba(168,175,216,0.5)',
  },

  // Status stays apart from the brand (Global rules, "Safety"): Apple's set, so a
  // medical state is never read as a brand colour. The semantic palette is still an
  // open item on her sheet.
  status: {
    normal: '#34C759',
    elevated: '#FF9500',
    high: '#FF3B30',
    red: '#FF3B30',
    green: '#34C759',
    orange: '#FF9500',
    yellow: '#B25000',
    pink: '#FF2D55',
    gray: '#8E8E93',
    teal: '#30B0C7',
    redText: '#D70015',
    greenText: '#248A3D',
    greenStrong: '#1E7B34',
    orangeText: '#C93400',
    redWash: 'rgba(255,59,48,0.12)',
    greenWash: 'rgba(52,199,89,0.12)',
    amberWash: 'rgba(217,142,43,0.1)',
    roseWash: 'rgba(255,59,48,0.1)',
    sageWash: 'rgba(87,108,93,0.12)',
    tealWash: 'rgba(50,173,230,0.12)',
    alertRose: 'rgba(255,59,48,0.08)',
    alertAmber: 'rgba(217,142,43,0.1)',
  },

  notice: { regular: '#5A61AC', attention: '#F59E0B', urgent: '#EF4444' },
  glucose: {
    urgentLow: '#D70015',
    low: '#C93400',
    inRange: '#1E7B34',
    high: '#C93400',
    urgentHigh: '#D70015',
  },

  events: {
    hospital: '#FF3B30',
    edVisit: '#FF9500',
    fall: '#B25000',
    fallInjury: '#FF3B30',
    caregiverConcern: '#5A61AC',
    symptom: '#8287C2',
    other: '#8E8E93',
  },

  metric: {
    heart: '#5A61AC',
    sleep: '#5A61AC',
    oxygen: '#30B0C7',
    steps: '#FF9500',
  },

  // Founder's handoff (15 Nov 2026): track #C2C8E6, periwinkle in progress,
  // Vibrant Green #39C978 at 7/7 only.
  progress: { track: '#C2C8E6', fill: '#5A61AC', complete: '#39C978' },

  gradient: {
    // Progress only: in progress, accent, track.
    loop: ['#5A61AC', '#A8AFD8', '#C2C8E6'],
    // Flat: no gradients on surfaces.
    identity: ['#5A61AC', '#5A61AC'],
    ink: ['#1D1B4B', '#1D1B4B', '#1D1B4B'],
    aura: [
      { offset: 0, color: '#5A61AC', opacity: 0 },
      { offset: 1, color: '#F9F7FC', opacity: 0 },
    ],
  },
  shadow: { ink: '#1D1B4B', tint: '#5A61AC' },

  font: { brandRegular: 'Poppins_400Regular', brandSemibold: 'Poppins_600SemiBold', brandMedium: 'Poppins_500Medium' },

  layout: { homeHeader: 'balance' },
}

// ══════════════════════════════════════════════════════════════════════════
//  CLASSIC — the original look the app was rebranded from (Vivora):
//  copper tint, Mystic Navy text, a warm canvas.
// ══════════════════════════════════════════════════════════════════════════
const classic: Theme = {
  id: 'classic',
  name: 'Classic',
  description: 'The original warm copper and navy',

  brand: {
    tint: '#C16910',
    // Copper fails AA as small text, so Classic links are navy (as they were).
    tintText: '#13273F',
    tintPressed: '#A2560C',
    tintLift: '#E3B884',
    tintSoft: '#D08A45',
    tintPale: '#EFE6D8',
    ink: '#13273F',
    inkRaised: '#1E3553',
    inkSunken: '#0B1826',
    onInk: '#EDEAE2',
    onInkDim: '#B9BEC6',
    canvas: '#F6F4EF',
    canvasEdge: '#EBE6DB',
    accent: '#E8C9A6',
  },

  text: {
    primary: '#13273F',
    secondary: '#56606B',
    secondaryStrong: '#5C5A55',
    tertiary: '#9BA3AB',
    quaternary: '#C3C8CD',
    onTint: '#FFFFFF',
    primaryDark: '#EDEAE2',
    secondaryDark: 'rgba(237,234,226,0.62)',
    tertiaryDark: 'rgba(237,234,226,0.32)',
    quaternaryDark: 'rgba(237,234,226,0.18)',
  },

  surface: {
    ground: ['#F6F4EF', '#F4F0E8', '#EFE6D8'],
    groundHome: ['#F2EEE5', '#F6F4EF', '#F4EFE6', '#EFE5D6'],
    solid: '#FFFFFF',
    card: 'rgba(255,255,255,0.86)',
    cardRaised: 'rgba(255,255,255,0.95)',
    cardDark: 'rgba(30,53,83,0.82)',
    cardRaisedDark: 'rgba(30,53,83,0.94)',
    fill: '#EFEBE2',
    fillSecondary: '#F7F5F0',
    fillTertiary: 'rgba(120,110,90,0.18)',
    fillDark: 'rgba(160,150,130,0.3)',
    fillSecondaryDark: 'rgba(160,150,130,0.26)',
    fillTertiaryDark: 'rgba(160,150,130,0.34)',
    separator: '#EBE6DB',
    separatorDark: 'rgba(237,234,226,0.2)',
    inkSeparator: 'rgba(237,234,226,0.16)',
    scrim: 'rgba(11,24,38,0.55)',
    track: '#FFFFFF',
    wheelWell: 'rgba(120,110,90,0.09)',
    wheelBand: 'rgba(120,110,90,0.12)',
    controlShadow: '#000000',
  },

  material: {
    clear:   { fill: 'rgba(255,255,255,0.3)',  flat: 'rgba(255,255,255,0.6)',  blur: 8,  border: 'rgba(255,255,255,0.5)' },
    regular: { fill: 'rgba(255,255,255,0.6)',  flat: 'rgba(255,255,255,0.94)', blur: 20, border: 'rgba(255,255,255,0.7)' },
    thick:   { fill: 'rgba(255,255,255,0.86)', flat: 'rgba(255,255,255,0.96)', blur: 30, border: null },
    card:    { fill: 'rgba(255,255,255,0.66)', flat: 'rgba(255,255,255,0.9)',  blur: 24, border: 'rgba(255,255,255,0.9)' },
    thickTint: 'rgba(255,255,255,0.4)',
    dark: {
      clear: 'rgba(30,53,83,0.45)',
      regular: 'rgba(30,53,83,0.80)',
      thick: 'rgba(30,53,83,0.92)',
      card: 'rgba(30,53,83,0.86)',
    },
  },

  button: {
    filled: { fill: '#C16910', title: '#FFFFFF' },
    tinted: { fill: 'rgba(193,105,16,0.15)', glass: 'rgba(193,105,16,0.22)', title: '#13273F' },
    gray: { fill: '#EFEBE2', title: '#13273F' },
    glass: { title: '#13273F' },
    plain: { title: '#13273F' },
    delete: { fill: '#FF3B30', title: '#FF3B30' },
    help: { fill: '#C62828', title: '#FFFFFF' },
    ctaRing: 'rgba(232,201,166,0.55)',
  },

  // Status stays Apple's in Classic too: for a product that raises medical
  // alerts, red has to read as red. Change here if a softer set is wanted.
  status: {
    normal: '#34C759',
    elevated: '#C16910',
    high: '#FF3B30',
    red: '#FF3B30',
    green: '#34C759',
    orange: '#FF9500',
    yellow: '#B25000',
    pink: '#FF2D55',
    gray: '#8E8E93',
    teal: '#30B0C7',
    redText: '#D70015',
    greenText: '#248A3D',
    greenStrong: '#1E7B34',
    orangeText: '#C93400',
    redWash: 'rgba(255,59,48,0.12)',
    greenWash: 'rgba(52,199,89,0.12)',
    amberWash: 'rgba(217,142,43,0.1)',
    roseWash: 'rgba(217,69,107,0.1)',
    sageWash: 'rgba(87,108,93,0.12)',
    tealWash: 'rgba(50,173,230,0.12)',
    alertRose: 'rgba(217,69,107,0.08)',
    alertAmber: 'rgba(217,142,43,0.1)',
  },

  notice: { regular: '#5A61AC', attention: '#F59E0B', urgent: '#EF4444' },
  glucose: {
    urgentLow: '#D70015',
    low: '#C93400',
    inRange: '#1E7B34',
    high: '#C93400',
    urgentHigh: '#D70015',
  },

  events: {
    hospital: '#FF3B30',
    edVisit: '#FF9500',
    fall: '#B25000',
    fallInjury: '#FF3B30',
    caregiverConcern: '#C16910',
    symptom: '#D08A45',
    other: '#8E8E93',
  },

  metric: {
    heart: '#C9463D',
    sleep: '#13273F',
    oxygen: '#2E7D8C',
    steps: '#C16910',
  },

  progress: { track: '#F3E6D6', fill: '#C16910', complete: '#39C978' },

  gradient: {
    loop: ['#C16910', '#E3B884', '#F3E6D6'],
    identity: ['#E3B884', '#C16910'],
    ink: ['#1E3553', '#13273F', '#0B1826'],
    aura: [
      { offset: 0, color: '#13273F', opacity: 0.45 },
      { offset: 0.3, color: '#2C4A6B', opacity: 0.36 },
      { offset: 0.58, color: '#C9955E', opacity: 0.3 },
      { offset: 0.78, color: '#EBCFA9', opacity: 0.2 },
      { offset: 1, color: '#F6F4EF', opacity: 0 },
    ],
  },
  shadow: { ink: '#13273F', tint: '#C16910' },

  font: { brandRegular: 'Poppins_400Regular', brandSemibold: 'Poppins_600SemiBold', brandMedium: 'Poppins_500Medium' },

  layout: { homeHeader: 'greeting' },
}

/** Every theme, in the order Settings → Appearance lists them. */
export const THEMES: Record<ThemeId, Theme> = { prevelet, classic }
export const THEME_ORDER: ThemeId[] = ['prevelet', 'classic']
