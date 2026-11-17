import React from 'react'
import { Ionicons } from '@expo/vector-icons'
import { useDirection } from '../../lib/direction'
import { t } from '../../lib/i18n'

/**
 * Direction-aware navigation icons.
 *
 * Phase 8, Layout and Direction: "icon direction (back arrows, chevrons,
 * progress indicators)" mirrors between RTL and LTR. In Arabic, "back" points
 * right and "forward" points left.
 *
 * These read the direction themselves so call sites stay a one-for-one swap
 * for `<Ionicons name="chevron-back" …>` — no hook plumbing per screen.
 *
 * Use these for NAVIGATION affordances only. Icons that are not directional
 * (a heart, a bluetooth glyph) must not be flipped, and neither must the logo
 * or a chart.
 */

export interface DirectionalIconProps {
  size?: number
  color?: string
  style?: any
  /** Defaults are set per-component; override only when the label needs context. */
  accessibilityLabel?: string
}

export function BackChevron({ size = 24, color, style, accessibilityLabel = t('back') }: DirectionalIconProps) {
  const dir = useDirection()
  return (
    <Ionicons
      name={dir === 'rtl' ? 'chevron-forward' : 'chevron-back'}
      size={size}
      color={color}
      style={style}
      accessibilityLabel={accessibilityLabel}
    />
  )
}

export function ForwardChevron({ size = 18, color, style, accessibilityLabel }: DirectionalIconProps) {
  const dir = useDirection()
  return (
    <Ionicons
      name={dir === 'rtl' ? 'chevron-back' : 'chevron-forward'}
      size={size}
      color={color}
      style={style}
      accessibilityLabel={accessibilityLabel}
    />
  )
}

export function BackArrow({ size = 24, color, style, accessibilityLabel = t('back') }: DirectionalIconProps) {
  const dir = useDirection()
  return (
    <Ionicons
      name={dir === 'rtl' ? 'arrow-forward' : 'arrow-back'}
      size={size}
      color={color}
      style={style}
      accessibilityLabel={accessibilityLabel}
    />
  )
}

export function ForwardArrow({ size = 18, color, style, accessibilityLabel }: DirectionalIconProps) {
  const dir = useDirection()
  return (
    <Ionicons
      name={dir === 'rtl' ? 'arrow-back' : 'arrow-forward'}
      size={size}
      color={color}
      style={style}
      accessibilityLabel={accessibilityLabel}
    />
  )
}

export default BackChevron
