/**
 * Prevelet — Tailwind/NativeWind tokens, Design System v2.
 *
 * Mirrors constants/design.ts and components/ui/ios.ts. Most screens style via
 * the iOS token module; these classes cover the NativeWind call sites. Keep all
 * three in sync. Reference: docs/design-system-v2.md.
 *
 * v2 is Apple's semantics tinted Prevelet Indigo, so the status colours below
 * are Apple's own values, not brand-derived tints.
 *
 * @type {import('tailwindcss').Config}
 */
module.exports = {
  content: [
    './app/**/*.{js,jsx,ts,tsx}',
    './components/**/*.{js,jsx,ts,tsx}',
  ],
  presets: [require('nativewind/preset')],
  // 'media' follows the OS appearance, which is what a `dark:` variant should
  // track on a platform with no in-app theme toggle.
  darkMode: 'media',
  theme: {
    extend: {
      // Every colour is a CSS variable filled from the ACTIVE THEME at launch
      // (theme/tailwind.ts, applied in app/_layout.tsx). No colour VALUES live
      // here — edit them in theme/themes.ts, the theme control center.
      colors: {
        indigo: 'rgb(var(--c-indigo) / <alpha-value>)',
        midnight: 'var(--c-midnight)',
        periwinkle: 'var(--c-periwinkle)',
        mist: 'var(--c-mist)',
        lavender: 'var(--c-lavender)',
        blush: 'var(--c-blush)',
        primary: 'rgb(var(--c-primary) / <alpha-value>)',
        'primary-foreground': 'var(--c-primary-foreground)',
        secondary: 'var(--c-secondary)',
        'secondary-foreground': 'rgb(var(--c-secondary-foreground) / <alpha-value>)',
        deep: 'var(--c-deep)',
        'deep-sunken': 'var(--c-deep-sunken)',
        grey: 'var(--c-grey)',
        'status-normal': 'rgb(var(--c-status-normal) / <alpha-value>)',
        'status-elevated': 'rgb(var(--c-status-elevated) / <alpha-value>)',
        'status-high': 'rgb(var(--c-status-high) / <alpha-value>)',
        destructive: 'rgb(var(--c-destructive) / <alpha-value>)',
        'destructive-foreground': 'var(--c-destructive-foreground)',
        warning: 'rgb(var(--c-warning) / <alpha-value>)',
        'warning-foreground': 'var(--c-warning-foreground)',
        success: 'rgb(var(--c-success) / <alpha-value>)',
        'success-foreground': 'var(--c-success-foreground)',
        background: 'rgb(var(--c-background) / <alpha-value>)',
        foreground: 'var(--c-foreground)',
        card: 'var(--c-card)',
        'card-raised': 'var(--c-card-raised)',
        'card-foreground': 'var(--c-card-foreground)',
        popover: 'var(--c-popover)',
        'popover-foreground': 'var(--c-popover-foreground)',
        muted: 'var(--c-muted)',
        'muted-foreground': 'var(--c-muted-foreground)',
        accent: 'rgb(var(--c-accent) / <alpha-value>)',
        'accent-foreground': 'var(--c-accent-foreground)',
        border: 'var(--c-border)',
        input: 'var(--c-input)',
        field: 'var(--c-field)',
        'field-focus': 'var(--c-field-focus)',
        ring: 'rgb(var(--c-ring) / <alpha-value>)',
        canvas: 'rgb(var(--c-canvas) / <alpha-value>)',
        'dark-bg': 'var(--c-dark-bg)',
        'dark-card': 'var(--c-dark-card)',
        'dark-muted': 'var(--c-dark-muted)',
        'dark-ink': 'var(--c-dark-ink)',
        'dark-ink-dim': 'var(--c-dark-ink-dim)',
        'dark-border': 'var(--c-dark-border)',
        'dark-tint': 'var(--c-dark-tint)',
      },

      // ---- Spacing: the v2 scale, 4 · 8 · 12 · 16 · 20 · 32 ----
      spacing: {
        'space-1': '4px',
        'space-2': '8px',
        'space-3': '12px',
        'space-4': '16px',                  // screen margin, card padding
        'space-5': '20px',
        'space-6': '32px',
      },

      fontFamily: {
        // Latin is the SYSTEM face — SF Pro on iOS — so Dynamic Type scales it.
        // Naming a family is what breaks accessibility sizing, which is why
        // `sans` resolves to the platform stack rather than to a webfont.
        sans: ['system-ui'],
        body: ['system-ui'],
        medium: ['system-ui'],
        semibold: ['system-ui'],
        demi: ['system-ui'],
        // ⚠️ The editorial serif is RATIONED: one hero line per screen and one
        // emotional word per card. components/ui/Editorial.tsx is the only
        // component permitted to set it — do not reach for these classes.
        editorial: ['PlayfairDisplay_400Regular'],
        'editorial-italic': ['PlayfairDisplay_400Regular_Italic'],
        heading: ['system-ui'],
        'heading-semi': ['system-ui'],
        arabic: ['IBMPlexSansArabic_400Regular'],
        'arabic-medium': ['IBMPlexSansArabic_500Medium'],
        'arabic-demi': ['IBMPlexSansArabic_600SemiBold'],
      },

      // ---- Type: the SF Pro Dynamic Type ramp ----
      fontSize: {
        caption2: ['14px', '17px'],
        footnote: ['14px', '19px'],
        subheadline: ['16px', '21px'],
        body: ['17px', '25px'],
        headline: ['17px', '22px'],
        title2: ['22px', '28px'],
        title1: ['28px', '34px'],
        'large-title': ['34px', '41px'],

        label: ['14px', '19px'],
        numeral: ['22px', '28px'],
        heading: ['22px', '28px'],
        display: ['34px', '41px'],

        // Floors: nothing under the 14px label size (CLAUDE.md type scale).
        xs: ['14px', '17px'],
        sm: ['14px', '19px'],
        base: ['17px', '25px'],
        lg: ['20px', '25px'],
        xl: ['22px', '28px'],
        '2xl': ['28px', '34px'],
        '3xl': ['34px', '41px'],
      },

      // ---- Touch targets: 44px min, 56px for critical actions ----
      minHeight: {
        touch: '44px',
        'touch-critical': '56px',
        11: '44px',
        12: '48px',
        14: '56px',
      },
      minWidth: {
        touch: '44px',
        'touch-critical': '56px',
        11: '44px',
        12: '48px',
        14: '56px',
      },

      // Concentric radii: inner = outer − padding, continuous (squircle).
      borderRadius: {
        icon: '7px',                        // list icon tile
        inner: '14px',                      // a control inside a group
        card: '26px',                       // a card, a list section
        group: '26px',
        sheet: '38px',
        alert: '32px',
        capsule: '999px',
        lg: '26px',
        md: '14px',
        sm: '7px',
      },

      // Motion: short, gentle, explanatory. Never a bounce or spring.
      transitionDuration: { fast: '150ms', base: '200ms', slow: '250ms' },

      boxShadow: {
        control: '0 2px 10px rgba(0,0,0,0.08)',
        card: '0 8px 24px rgba(0,0,0,0.07)',
        raised: '0 10px 30px rgba(0,0,0,0.12)',
        bar: '0 8px 24px rgba(0,0,0,0.12)',
      },

      maxWidth: { content: '720px' },
    },
  },
  plugins: [],
}
