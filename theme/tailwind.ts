/**
 * The Tailwind (NativeWind) class colours — `bg-card`, `text-primary`,
 * `border-border`… — filled from the ACTIVE THEME.
 *
 * tailwind.config.js holds only NAMES: every colour there is a CSS variable
 * (`var(--c-card)`, or `rgb(var(--c-primary) / <alpha-value>)` where classes
 * use an opacity modifier like `bg-primary/10`). app/_layout.tsx applies the
 * values below at the root with NativeWind's `vars()`. So the class palette,
 * too, is controlled from theme/themes.ts and nowhere else.
 */
import type { Theme } from './themes'

/** '#RRGGBB' → 'R G B', the form `rgb(var(--x) / <alpha>)` needs. */
function rgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`
}

export function tailwindVars(t: Theme): Record<string, string> {
  return {
    // brand
    '--c-indigo': rgb(t.brand.tint),
    '--c-midnight': t.brand.ink,
    '--c-periwinkle': t.brand.tintSoft,
    '--c-mist': t.brand.tintPale,
    '--c-lavender': t.brand.canvas,
    '--c-blush': t.brand.accent,
    '--c-primary': rgb(t.button.filled.fill),
    '--c-primary-foreground': t.button.filled.title,
    '--c-secondary': t.surface.fill,
    '--c-secondary-foreground': rgb(t.brand.tint),
    '--c-deep': t.brand.ink,
    '--c-deep-sunken': t.brand.inkSunken,
    '--c-grey': t.text.secondary,
    // status
    '--c-status-normal': rgb(t.status.normal),
    '--c-status-elevated': rgb(t.status.elevated),
    '--c-status-high': rgb(t.status.high),
    '--c-destructive': rgb(t.status.red),
    '--c-destructive-foreground': t.text.onTint,
    '--c-warning': rgb(t.status.elevated),
    '--c-warning-foreground': t.text.onTint,
    '--c-success': rgb(t.status.green),
    '--c-success-foreground': t.text.onTint,
    // surfaces
    '--c-background': rgb(t.brand.canvas),
    '--c-foreground': t.text.primary,
    '--c-card': t.surface.card,
    '--c-card-raised': t.surface.cardRaised,
    '--c-card-foreground': t.text.primary,
    '--c-popover': t.surface.solid,   // dialogs/sheets: opaque, never see-through
    '--c-popover-foreground': t.text.primary,
    '--c-muted': t.surface.fill,
    '--c-muted-foreground': t.text.secondary,
    '--c-accent': rgb(t.brand.tint),
    '--c-accent-foreground': t.text.onTint,
    '--c-border': t.surface.separator,
    '--c-input': t.surface.fill,
    '--c-field': t.surface.wheelWell,
    '--c-field-focus': t.surface.cardRaised,
    '--c-ring': rgb(t.brand.tint),
    '--c-canvas': rgb(t.brand.canvas),
    // dark ground
    '--c-dark-bg': t.brand.ink,
    '--c-dark-card': t.material.dark.thick,
    '--c-dark-muted': t.surface.fillDark,
    '--c-dark-ink': t.text.primaryDark,
    '--c-dark-ink-dim': t.text.secondaryDark,
    '--c-dark-border': t.surface.separatorDark,
    '--c-dark-tint': t.brand.tintLift,
  }
}

/**
 * On web, NativeWind colours are real CSS variables, and a view's variables
 * only reach its DOM descendants — but dialogs and sheets render in a portal
 * outside the app root. So on web the variables are also set on the document
 * root, where every portal inherits them. (Native passes them through React
 * context, which modals keep.)
 */
export function applyWebRootVars(t: Theme): void {
  if (typeof document === 'undefined') return
  const vs = tailwindVars(t)
  for (const k in vs) document.documentElement.style.setProperty(k, vs[k])
}
