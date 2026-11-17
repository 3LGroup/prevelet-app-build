/**
 * The Aura — one hero visual per screen.
 *
 * "Brand character lives only in the editorial serif, the Aura and a few
 * custom wellness widgets." The Aura is the product's single piece of
 * atmosphere, and the design system is explicit that it is a HERO, not a
 * background: one per screen, anchored to the thing the screen is about.
 *
 * (The previous revision used a page-wide three-blob wash on every screen.
 * That is the thing this component replaces. If you want a screen ground,
 * that is GRADIENT.screen in components/ui/Screen.tsx, not this.)
 *
 * Radial stops run indigo core -> periwinkle -> soft indigo -> pale indigo ->
 * out to nothing, and the whole thing is blurred, so it reads as light rather than as
 * a drawn shape.
 */
import React from 'react'
import { View, StyleSheet, Platform, type ViewStyle, type StyleProp } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import Svg, { Defs, RadialGradient, Stop, Ellipse } from 'react-native-svg'
import { GRADIENT } from '../../constants/design'
import { theme } from '../../lib/theme'

export interface AuraProps {
  /** Height of the bloom. The system's hero is ~190pt, settings' is ~300pt. */
  height?: number
  /**
   * Dial the whole thing down. A screen carrying bad news should not glow
   * prettily behind it, which is the one case where the hero is wrong.
   */
  calm?: boolean
  /** How far the bloom is inset from its container's sides. */
  inset?: number
  style?: StyleProp<ViewStyle>
}

/**
 * react-native-svg has no blur filter on every platform, and an SVG filter is
 * expensive where it exists. The softness instead comes from the stop ramp
 * itself, which carries five stops rather than the usual two.
 */
export function Aura({ height = 190, calm = false, inset = 18, style }: AuraProps) {
  const damp = calm ? 0.35 : 1

  return (
    <View
      pointerEvents="none"
      style={[{ height, overflow: 'hidden' }, style]}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="auraBloom" cx="50%" cy="42%" rx="60%" ry="55%">
            {GRADIENT.aura.map((s, i) => (
              <Stop
                key={i}
                offset={`${s.offset * 100}%`}
                stopColor={s.color}
                stopOpacity={s.opacity * damp}
              />
            ))}
          </RadialGradient>
        </Defs>
        <Ellipse
          cx="50%"
          cy="52%"
          rx={`${100 - (inset / 3)}%`}
          ry="58%"
          fill="url(#auraBloom)"
        />
      </Svg>
    </View>
  )
}

/** The Aura as a full-bleed wash behind a hero card, rather than under it. */
export function AuraBackdrop({ calm, style }: { calm?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <Aura
      calm={calm}
      height={300}
      style={[StyleSheet.absoluteFill as ViewStyle, { opacity: Platform.OS === 'web' ? 0.9 : 0.85 }, style]}
    />
  )
}

export default Aura

/**
 * ScreenGround — the screen background.
 *
 * v2 replaces systemGroupedBackground with a single vertical gradient:
 * the theme's indigo ramp (theme/themes.ts surface.ground). This is
 * the ground, NOT the Aura — the two were conflated in the previous revision,
 * which washed every screen in the hero and left the brand reading as
 * decoration. A screen gets exactly one ground and at most one Aura.
 *
 * components/ui/Screen.tsx paints this itself; this component is for the
 * screens that build their own scaffold from SafeAreaView.
 */
export function ScreenGround({
  children, variant = 'default', style,
}: {
  children?: React.ReactNode
  /** 'home' is the longer four-stop ramp the system uses on its hero screen. */
  variant?: 'default' | 'home'
  style?: StyleProp<ViewStyle>
}) {
  const home = variant === 'home'
  return (
    <View style={[{ flex: 1, backgroundColor: theme.surface.ground[0] }, style]}>
      <LinearGradient
        colors={home ? GRADIENT.screenHome : GRADIENT.screen}
        locations={home ? [0, 0.45, 0.8, 1] : [0, 0.55, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      {children}
    </View>
  )
}
