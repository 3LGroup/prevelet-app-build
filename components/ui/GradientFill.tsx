/**
 * GradientFill — an absolutely-positioned gradient face for a surface that
 * already exists, restricted to the gradients v2 actually sanctions.
 *
 * The design system names three gradients and gives each a narrow use. This
 * component's `kind` union IS that restriction: there is deliberately no
 * "card" or "button" kind, because a gradient on a card face or a button fill
 * is the thing v2 removed. Cards take a material (components/ui/Material.tsx);
 * buttons take a flat tint.
 *
 *   identity · the avatar / identity disc, 135deg indigo ramp
 *   midnight · the dark plate the brand mark sits on
 *   loop     · GAUGES AND PROGRESS ONLY
 *
 * The host view keeps its `backgroundColor` as the fallback and needs
 * `overflow: 'hidden'` or a matching `radius` here.
 */
import React from 'react'
import { StyleSheet } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { GRADIENT } from '../../constants/design'

export type GradientKind = 'identity' | 'midnight' | 'loop'

const STOPS: Record<GradientKind, readonly string[]> = {
  identity: GRADIENT.identity,
  midnight: GRADIENT.midnight,
  loop: GRADIENT.loop,
}

export function GradientFill({
  kind = 'identity',
  radius,
  diagonal = true,
}: {
  kind?: GradientKind
  /** Match the host view's corner radius; the layer is clipped to it. */
  radius?: number
  /** false runs the ramp straight down instead of corner to corner. */
  diagonal?: boolean
}) {
  return (
    <LinearGradient
      colors={STOPS[kind] as [string, string, ...string[]]}
      start={{ x: 0, y: 0 }}
      end={diagonal ? { x: 1, y: 1 } : { x: 0, y: 1 }}
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, radius != null ? { borderRadius: radius } : null]}
    />
  )
}

export default GradientFill
