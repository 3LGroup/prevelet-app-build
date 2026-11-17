import React from 'react'
import { View } from 'react-native'
import { Text } from './Text'
import { Ionicons } from '@expo/vector-icons'
import { cn } from '../../lib/utils'
import { STATUS, type StatusLevel } from '../../constants/design'
import { t } from '../../lib/i18n'
import { RTL_TEXT } from '../../lib/direction'

/**
 * StatusIndicator — the ONE way to show a risk tier or vital state.
 *
 * Phase 8, Accessibility Minimums:
 *   "Never colour-alone: every functional-colour status indicator is paired
 *    with an icon or label — colour is a reinforcement, never the only
 *    signal, for the portion of the user base with colour vision deficiency."
 *
 * This component makes that structural: you cannot render it without a label,
 * and the icon is on by default. Reach for this instead of a bare coloured dot.
 */

export const STATUS_LABEL: Record<StatusLevel, string> = {
  normal: t('common.statusNormal'),
  elevated: t('common.statusElevated'),
  high: t('common.statusHigh'),
}

/** Distinct shapes, not just distinct colours — legible without hue. */
const STATUS_ICON: Record<StatusLevel, keyof typeof Ionicons.glyphMap> = {
  normal: 'checkmark-circle',
  elevated: 'alert-circle',
  high: 'warning',
}

export interface StatusIndicatorProps {
  level: StatusLevel
  /** Defaults to the tier name. Never rendered empty. */
  label?: string
  showIcon?: boolean
  size?: 'sm' | 'default'
  className?: string
}

export function StatusIndicator({
  level,
  label,
  showIcon = true,
  size = 'default',
  className,
}: StatusIndicatorProps) {
  const color = STATUS[level]
  const text = label ?? STATUS_LABEL[level]
  const iconSize = size === 'sm' ? 14 : 16

  return (
    <View
      className={cn('flex-row items-center gap-space-1', className)}
      accessible
      accessibilityRole="text"
      accessibilityLabel={t('common.statusA11y', { text })}
    >
      {showIcon && (
        <Ionicons name={STATUS_ICON[level]} size={iconSize} color={color} />
      )}
      {/*
        The COLOUR lives on the icon; the LABEL is navy.
        status-elevated is copper, which measures 2.50:1 on Creme White — below
        the 4.5:1 AA minimum for text. Colouring the label would violate the
        copper rule for one of the three levels, so all three are treated the
        same way: icon carries hue + shape, text carries meaning and contrast.
      */}
      <Text
        className={cn(
          size === 'sm' ? 'text-label' : 'text-body',
          'font-medium text-primary dark:text-dark-tint'
        )}
       style={RTL_TEXT}>
        {text}
      </Text>
    </View>
  )
}

/**
 * A dot + label pairing, matching the proof screens' vitals list
 * ("● Normal", "● Elevated"). The label is mandatory — the dot never
 * appears on its own.
 */
export interface StatusDotProps {
  level: StatusLevel
  label?: string
  className?: string
}

export function StatusDot({ level, label, className }: StatusDotProps) {
  const color = STATUS[level]
  const text = label ?? STATUS_LABEL[level]

  return (
    <View
      className={cn('flex-row items-center gap-space-1', className)}
      accessible
      accessibilityRole="text"
      accessibilityLabel={t('common.statusA11y', { text })}
    >
      <View
        style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }}
      />
      {/* Dot carries the colour; the label stays navy for AA. */}
      <Text className="text-label font-medium text-primary dark:text-dark-tint" style={RTL_TEXT}>{text}</Text>
    </View>
  )
}

/** Map the app's existing severity vocabulary onto the functional set. */
export function severityToStatus(
  severity: 'low' | 'medium' | 'high'
): StatusLevel {
  return severity === 'high' ? 'high' : severity === 'medium' ? 'elevated' : 'normal'
}

/** Map a monitoring tier (1–3) onto the functional set. */
export function tierToStatus(tier: 1 | 2 | 3): StatusLevel {
  return tier === 3 ? 'high' : tier === 2 ? 'elevated' : 'normal'
}

export default StatusIndicator
