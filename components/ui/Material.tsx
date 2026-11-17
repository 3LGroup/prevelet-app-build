/**
 * Liquid Glass — the material layer.
 *
 * THIS USES APPLE'S REAL LIQUID GLASS, not an imitation of it. On iOS 26 and
 * later `GlassView` from expo-glass-effect renders a genuine `UIGlassEffect`:
 * the system does the refraction, the specular edge, the adaptive light/dark
 * response and the interactive lensing, and it does them the way every other
 * iOS 26 app does. We are not reproducing any of that in JS.
 *
 * Three tiers, in order of preference:
 *
 *   1. NATIVE LIQUID GLASS — iOS 26+. The real effect.
 *   2. UIBlurEffect        — iOS 18-25, via expo-blur. A real system blur with
 *                            no refraction; the closest the OS offers.
 *   3. FLAT FILL           — Android and web. No blur exists to composite
 *                            against, so the material collapses to the colour
 *                            it would have settled on. This is a fallback, not
 *                            a look: nothing in the product may depend on the
 *                            glass being real.
 *
 * The design system's three materials map onto Apple's two glass styles:
 *   clear   -> 'clear'   · a scrim over a busy hero
 *   regular -> 'regular' · controls and bars floating over content
 *   thick   -> 'regular' + a white tint · list cells, where content sits ON it
 *              ("thick fill for list cells", so it carries more weight)
 */
import React from 'react'
import { View, Platform, StyleSheet, useColorScheme, type ViewStyle, type StyleProp } from 'react-native'
import { BlurView } from 'expo-blur'
import { GlassView, GlassContainer, isLiquidGlassAvailable } from 'expo-glass-effect'
import { MATERIAL, RADIUS, DARK_MODE_SUPPORTED, type MaterialName } from '../../constants/design'
import { theme } from '../../lib/theme'

/**
 * Resolved once at module load: this is a device capability, not state, and
 * calling into the native module per render would be wasteful.
 */
const NATIVE_GLASS = Platform.OS === 'ios' && isLiquidGlassAvailable()
const REAL_BLUR = Platform.OS === 'ios'

/** Which Apple glass style each of our materials asks for. */
const GLASS_STYLE = {
  clear: 'clear',
  regular: 'regular',
  thick: 'regular',
  card: 'regular',
} as const

/**
 * Tint passed to the NATIVE effect. Mostly nothing: Liquid Glass already
 * adapts to what is behind it, and painting our own white over it would undo
 * exactly the work we just asked the system to do. `thick` is the exception —
 * the system spec wants list cells heavier than the bars floating over them.
 */
const NATIVE_TINT: Record<MaterialName, string | undefined> = {
  clear: undefined,
  regular: undefined,
  thick: theme.material.thickTint,
  card: undefined,
}

export interface GlassProps {
  children?: React.ReactNode
  /** Which of the three system materials. 'card' is regular glass, lifted. */
  material?: MaterialName
  radius?: number
  /** Draw the material's hairline. Off for a cell inside an already-edged group. */
  border?: boolean
  /**
   * Interactive lensing — the glass reacts to touch the way a native control
   * does. On for buttons and bars; off for a passive surface.
   */
  interactive?: boolean
  style?: StyleProp<ViewStyle>
  /**
   * Force the flat fill. Pass for anything rendered many times in a list: a
   * dozen live materials on one screen costs more than it is worth, and the
   * fill carries the look on its own.
   */
  flat?: boolean
}

/** Dark materials sit on Midnight, so they tint UP from the raised step. */
const DARK_FILL: Record<MaterialName, string> = {
  clear: theme.material.dark.clear,
  regular: theme.material.dark.regular,
  thick: theme.material.dark.thick,
  card: theme.material.dark.card,
}

export function Glass({
  children, material = 'card', radius = RADIUS.group,
  border = true, interactive = false, style, flat,
}: GlassProps) {
  const m = MATERIAL[material]
  // The hook must run UNCONDITIONALLY — `DARK_MODE_SUPPORTED && useColorScheme()`
  // short-circuits on non-iOS and changes the hook count between renders,
  // which React reports as "rendered fewer hooks than expected".
  const scheme = useColorScheme()
  const deep = DARK_MODE_SUPPORTED && scheme === 'dark'

  // Native Liquid Glass draws its own edge, so our hairline is for the
  // fallbacks only — adding one over the real effect reads as a seam.
  const edge = border && m.border && (!NATIVE_GLASS || flat)
    ? { borderWidth: StyleSheet.hairlineWidth, borderColor: deep ? theme.surface.inkSeparator : m.border }
    : null

  const frame: StyleProp<ViewStyle> = [
    { borderRadius: radius, overflow: 'hidden' as const },
    edge,
    style,
  ]

  // 1 · the real thing. Liquid Glass adapts to light and dark on its own, so
  // it takes the system appearance rather than a tint we chose.
  if (NATIVE_GLASS && !flat) {
    return (
      <GlassView
        glassEffectStyle={GLASS_STYLE[material]}
        tintColor={deep ? undefined : NATIVE_TINT[material]}
        isInteractive={interactive}
        style={frame}
      >
        {children}
      </GlassView>
    )
  }

  // 2 · a real system blur, without the refraction
  if (REAL_BLUR && !flat) {
    return (
      <View style={frame}>
        <BlurView
          intensity={m.blur}
          tint={deep ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        {/* The tint over the blur. Without it the material reads as a smear of
            whatever is behind it rather than as a surface. */}
        <View
          style={[StyleSheet.absoluteFill, { backgroundColor: deep ? DARK_FILL[material] : m.fill }]}
          pointerEvents="none"
        />
        {children}
      </View>
    )
  }

  // 3 · no blur exists to composite against, so the translucent fill would let
  // content behind it stay legible through the surface. `flat` is the same
  // colour at the opacity the material would have settled on.
  return <View style={[frame, { backgroundColor: deep ? DARK_FILL[material] : m.flat }]}>{children}</View>
}

/**
 * Wrap sibling glass elements so the system MERGES them — the tab bar and the
 * circular action beside it flow into one another as they near, which is the
 * behaviour that makes Liquid Glass read as liquid. `spacing` is the distance
 * at which they begin to merge.
 *
 * A no-op wherever the native effect is unavailable, so it is always safe to
 * wrap with it.
 */
export function GlassGroup({
  children, spacing = 20, style,
}: { children: React.ReactNode; spacing?: number; style?: StyleProp<ViewStyle> }) {
  if (!NATIVE_GLASS) return <View style={style}>{children}</View>
  return <GlassContainer spacing={spacing} style={style}>{children}</GlassContainer>
}

/** True when the surfaces on screen are Apple's real Liquid Glass. */
export const hasNativeLiquidGlass = NATIVE_GLASS

export default Glass
