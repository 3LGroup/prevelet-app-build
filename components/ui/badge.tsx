import React from 'react'
import { View } from 'react-native'
import { Text } from './Text'
import { Ionicons } from '@expo/vector-icons'
import { cn, getTierColors, getTierLabel, getTierIcon } from '../../lib/utils'
import type { MonitoringTier } from '../../types/database'
import { t } from '../../lib/i18n'
import { RTL_TEXT } from '../../lib/direction'
import { theme } from '../../lib/theme'

export interface BadgeProps {
  children: React.ReactNode
  variant?: 'default' | 'secondary' | 'destructive' | 'success' | 'warning' | 'outline'
  size?: 'default' | 'sm' | 'lg'
  className?: string
  textClassName?: string
}

const variantStyles = {
  default: 'bg-primary',
  secondary: 'bg-muted dark:bg-dark-muted',
  destructive: 'bg-destructive',
  success: 'bg-success',
  warning: 'bg-warning',
  outline: 'bg-transparent border-2 border-primary',
}

/**
 * White text needs the darker AA fills: on the bright system green / red /
 * orange it measured 2.2–3.6:1.
 */
const SOLID_FILL: Partial<Record<keyof typeof variantStyles, string>> = {
  destructive: theme.status.redText,
  success: theme.status.greenStrong,
  warning: theme.status.orangeText,
}
const TIER_FILL = { 1: SOLID_FILL.success, 2: SOLID_FILL.warning, 3: SOLID_FILL.destructive }

const variantTextStyles = {
  default: 'text-primary-foreground',
  secondary: 'text-muted-foreground dark:text-dark-ink-dim',
  destructive: 'text-white',
  success: 'text-white',
  warning: 'text-white',
  outline: 'text-primary dark:text-dark-tint',
}

const sizeStyles = {
  default: 'px-3 py-1',
  sm: 'px-2 py-0.5',
  lg: 'px-4 py-2',
}

const sizeTextStyles = {
  default: 'text-base',
  sm: 'text-sm',
  lg: 'text-lg',
}

export function Badge({
  children,
  variant = 'default',
  size = 'default',
  className,
  textClassName,
}: BadgeProps) {
  return (
    <View
      className={cn(
        'rounded-full self-start',
        variantStyles[variant],
        sizeStyles[size],
        className
      )}
      style={SOLID_FILL[variant] ? { backgroundColor: SOLID_FILL[variant] } : undefined}
    >
      <Text
        className={cn(
          'font-semibold',
          variantTextStyles[variant],
          sizeTextStyles[size],
          textClassName
        )}
       style={RTL_TEXT}>
        {children}
      </Text>
    </View>
  )
}

// Risk tier badge with pre-configured colors
export interface RiskBadgeProps {
  tier: 'low' | 'medium' | 'high'
  size?: 'default' | 'sm' | 'lg'
  className?: string
}

export function RiskBadge({ tier, size = 'default', className }: RiskBadgeProps) {
  const variant = tier === 'high' ? 'destructive' : tier === 'medium' ? 'warning' : 'success'
  const label = tier.charAt(0).toUpperCase() + tier.slice(1)

  return (
    <Badge variant={variant} size={size} className={className}>
      {label}
    </Badge>
  )
}

// Alert severity badge
export interface SeverityBadgeProps {
  severity: 'low' | 'medium' | 'high'
  size?: 'default' | 'sm' | 'lg'
  className?: string
}

export function SeverityBadge({ severity, size = 'default', className }: SeverityBadgeProps) {
  return <RiskBadge tier={severity} size={size} className={className} />
}

// ============================================
// NEW MONITORING TIER BADGE
// ============================================

export interface TierBadgeProps {
  tier: MonitoringTier
  size?: 'default' | 'sm' | 'lg'
  showIcon?: boolean
  className?: string
}

/**
 * Monitoring Tier Badge
 * Tier 1 = Weekly (green) - Stable, low complexity
 * Tier 2 = 48hr (yellow) - Moderate complexity or recent instability
 * Tier 3 = Daily (red) - High complexity or recent significant events
 */
export function TierBadge({
  tier,
  size = 'default',
  showIcon = false,
  className,
}: TierBadgeProps) {
  const colors = getTierColors(tier)
  const label = getTierLabel(tier)
  const iconName = getTierIcon(tier)

  const iconSizes = {
    default: 14,
    sm: 12,
    lg: 16,
  }

  return (
    <View
      className={cn(
        'rounded-full self-start flex-row items-center',
        colors.bg,
        sizeStyles[size],
        className
      )}
      style={{ backgroundColor: TIER_FILL[tier] }}
    >
      {showIcon && (
        <Ionicons
          name={iconName as any}
          size={iconSizes[size]}
          color={theme.text.onTint}
          style={{ marginEnd: 4 }}
        />
      )}
      <Text
        className={cn(
          'font-semibold text-white',
          sizeTextStyles[size]
        )}
       style={RTL_TEXT}>
        {label}
      </Text>
    </View>
  )
}

// Extended tier badge with additional info
export interface TierBadgeExtendedProps extends TierBadgeProps {
  showFrequency?: boolean
}

export function TierBadgeExtended({
  tier,
  size = 'default',
  showIcon = true,
  showFrequency = true,
  className,
}: TierBadgeExtendedProps) {
  const colors = getTierColors(tier)
  const label = getTierLabel(tier)
  const iconName = getTierIcon(tier)

  const frequencyText = {
    1: t('common.weeklyCheckIns'),
    2: t('common.every48hrCheckIns'),
    3: t('common.dailyCheckIns'),
  }

  return (
    <View className={cn('flex-row items-center', className)}>
      <TierBadge tier={tier} size={size} showIcon={showIcon} />
      {showFrequency && (
        <Text className="ml-2 text-sm text-muted-foreground dark:text-dark-ink-dim" style={RTL_TEXT}>
          {frequencyText[tier]}
        </Text>
      )}
    </View>
  )
}

export default Badge
