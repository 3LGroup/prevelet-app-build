import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { STATUS } from '../constants/design'
import { t, fmtDate, fmtTime } from './i18n'

/**
 * Utility function for merging Tailwind CSS classes
 * Combines clsx for conditional classes and tailwind-merge for deduplication
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Format a date for display
 */
export function formatDate(date: string | Date): string {
  const d = typeof date === 'string' ? new Date(date) : date
  return fmtDate(d, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

/**
 * Format a time for display
 */
export function formatTime(date: string | Date): string {
  const d = typeof date === 'string' ? new Date(date) : date
  return fmtTime(d, {
    hour: 'numeric',
    minute: '2-digit',
  })
}

/**
 * Pick a count form. Arabic says 1, 2, 3–10 and 11+ differently, so each
 * counted phrase has four keys (English uses the same words for the last three).
 */
function countKey(base: string, n: number): string {
  if (n === 1) return `${base}One`
  if (n === 2) return `${base}Two`
  if (n >= 3 && n <= 10) return `${base}Few`
  return `${base}Many`
}

/**
 * Format relative time (e.g., "2 hours ago")
 */
export function formatRelativeTime(date: string | Date): string {
  const d = typeof date === 'string' ? new Date(date) : date
  const now = new Date()
  const diffMs = now.getTime() - d.getTime()
  const diffMins = Math.floor(diffMs / 60000)
  const diffHours = Math.floor(diffMins / 60)
  const diffDays = Math.floor(diffHours / 24)

  if (diffMins < 1) return t('common.justNow')
  if (diffMins < 60) return t(countKey('common.minAgo', diffMins), { n: diffMins })
  if (diffHours < 24) return t(countKey('common.hoursAgo', diffHours), { n: diffHours })
  if (diffDays < 7) return t(countKey('common.daysAgo', diffDays), { n: diffDays })
  return formatDate(d)
}

/**
 * Get risk tier color classes
 */
export function getRiskTierColors(tier: 'low' | 'medium' | 'high') {
  switch (tier) {
    case 'high':
      return {
        bg: 'bg-destructive',
        text: 'text-white',
        border: 'border-destructive',
      }
    case 'medium':
      return {
        bg: 'bg-warning',
        text: 'text-white',
        border: 'border-warning',
      }
    case 'low':
    default:
      return {
        bg: 'bg-success',
        text: 'text-white',
        border: 'border-success',
      }
  }
}

/**
 * Get severity color classes
 */
export function getSeverityColors(severity: 'low' | 'medium' | 'high') {
  return getRiskTierColors(severity)
}

/**
 * Capitalize first letter of a string
 */
export function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1)
}

/**
 * Format medication frequency for display
 */
export function formatFrequency(frequency: string | null): string {
  if (!frequency) return t('common.asNeeded')
  switch (frequency) {
    case 'once_daily':
      return t('common.onceDaily')
    case 'twice_daily':
      return t('common.twiceDaily')
    case 'three_times_daily':
      return t('common.threeTimesDaily')
    case 'as_needed':
      return t('common.asNeeded')
    default:
      return frequency
  }
}

// ============================================
// MONITORING TIER HELPERS
// ============================================

import type { MonitoringTier } from '../types/database'

/**
 * Get color classes for monitoring tier
 * Tier 1 = Weekly (green/low urgency)
 * Tier 2 = Every 48hrs (yellow/warning)
 * Tier 3 = Daily (red/high urgency)
 */
export function getTierColors(tier: MonitoringTier) {
  switch (tier) {
    case 3:
      return {
        bg: 'bg-destructive',
        text: 'text-white',
        border: 'border-destructive',
        iconColor: STATUS.high,
      }
    case 2:
      return {
        bg: 'bg-warning',
        text: 'text-white',
        border: 'border-warning',
        iconColor: STATUS.elevated,
      }
    case 1:
    default:
      return {
        bg: 'bg-success',
        text: 'text-white',
        border: 'border-success',
        iconColor: STATUS.normal,
      }
  }
}

/**
 * Get short label for monitoring tier badge
 */
export function getTierLabel(tier: MonitoringTier): string {
  switch (tier) {
    case 3:
      return t('common.tierDaily')
    case 2:
      return t('common.tier48hr')
    case 1:
    default:
      return t('common.tierWeekly')
  }
}

/**
 * Get full description for monitoring tier
 */
export function getTierDescription(tier: MonitoringTier): string {
  switch (tier) {
    case 3:
      return t('common.tierDailyMonitoring')
    case 2:
      return t('common.tier48hrMonitoring')
    case 1:
    default:
      return t('common.tierWeeklyMonitoring')
  }
}

/**
 * Get icon name for monitoring tier
 */
export function getTierIcon(tier: MonitoringTier): string {
  switch (tier) {
    case 3:
      return 'alert-circle'
    case 2:
      return 'time'
    case 1:
    default:
      return 'checkmark-circle'
  }
}

/**
 * Format check-in frequency based on tier
 */
export function formatCheckInFrequency(tier: MonitoringTier): string {
  switch (tier) {
    case 3:
      return t('common.checkInDaily')
    case 2:
      return t('common.checkInEvery2Days')
    case 1:
    default:
      return t('common.checkInWeekly')
  }
}

/**
 * Get days between check-ins for a tier
 */
export function getCheckInIntervalDays(tier: MonitoringTier): number {
  switch (tier) {
    case 3:
      return 1
    case 2:
      return 2
    case 1:
    default:
      return 7
  }
}
