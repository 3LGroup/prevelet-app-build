import React from 'react'
import { View, Pressable } from 'react-native'
import { Text } from './Text'
import { Ionicons } from '@expo/vector-icons'
import { cn } from '../../lib/utils'
import { STATUS, TOUCH, type StatusLevel } from '../../constants/design'
import { useDirection, accentBorder, RTL_TEXT } from '../../lib/direction'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'

/**
 * AlertCard — Phase 8 alert presentation.
 *
 *   "Visually, an alert uses the relevant functional colour as a left-edge
 *    accent bar and icon only — never as a full-bleed background — so the
 *    surrounding UI stays calm even when flagging something that needs
 *    attention."
 *
 * The accent sits on the LEADING edge, so it moves to the right in RTL
 * (see the Arabic/English pair in the Visual Proof). Copy should follow the
 * Phase 6 voice: short, calm, state what happened and what's being done.
 */

const ALERT_ICON: Record<StatusLevel, keyof typeof Ionicons.glyphMap> = {
  normal: 'checkmark-circle-outline',
  elevated: 'alert-circle-outline',
  high: 'warning-outline',
}

export interface AlertCardProps {
  level: StatusLevel
  title: string
  body?: string
  /** Relative timestamp, e.g. "2 minutes ago". */
  timestamp?: string
  onPress?: () => void
  /**
   * Escalation acknowledgement is a critical action — its target is sized to
   * 56px per the accessibility minimums.
   */
  onAcknowledge?: () => void
  acknowledgeLabel?: string
  /** Resolved or informational alerts read quieter. */
  muted?: boolean
  className?: string
}

export function AlertCard({
  level,
  title,
  body,
  timestamp,
  onPress,
  onAcknowledge,
  acknowledgeLabel = t('acknowledge'),
  muted = false,
  className,
}: AlertCardProps) {
  const dir = useDirection()
  const color = STATUS[level]
  const Wrapper = onPress ? Pressable : View

  return (
    <Wrapper
      onPress={onPress}
      accessible={onPress ? true : undefined}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={onPress ? `${title}. ${body ?? ''}` : undefined}
      // Accent bar on the leading edge only — never a full-bleed background.
      style={accentBorder(dir, color, 4)}
      className={cn(
        'rounded-card p-space-3',
        muted ? 'bg-muted/40 dark:bg-dark-muted' : 'bg-card-raised dark:bg-dark-card',
        onPress && 'active:opacity-95',
        className
      )}
    >
      <View className="flex-row items-start gap-space-2">
        {/* Icon carries the same signal as the colour — never colour-alone. */}
        <Ionicons
          name={ALERT_ICON[level]}
          size={20}
          color={muted ? theme.text.secondary : color}
          style={{ marginTop: 2 }}
        />
        <View className="flex-1">
          <Text
            className="text-body font-demi"
            style={[RTL_TEXT, { color: muted ? theme.text.secondary : theme.text.primary }]}
          >
            {title}
          </Text>
          {body ? (
            <Text className="text-body text-muted-foreground dark:text-dark-ink-dim mt-space-1" style={RTL_TEXT}>
              {body}
            </Text>
          ) : null}
          {timestamp ? (
            <Text className="text-label text-muted-foreground dark:text-dark-ink-dim mt-space-2" style={RTL_TEXT}>
              {timestamp}
            </Text>
          ) : null}
        </View>
      </View>

      {onAcknowledge ? (
        <Pressable
          onPress={onAcknowledge}
          accessible
          accessibilityRole="button"
          accessibilityLabel={acknowledgeLabel}
          style={{ minHeight: TOUCH.critical }}
          className="mt-space-3 rounded-card border-2 border-primary items-center justify-center px-space-4 active:bg-primary/10"
        >
          <Text className="text-body font-demi text-primary dark:text-dark-tint" style={RTL_TEXT}>
            {acknowledgeLabel}
          </Text>
        </Pressable>
      ) : null}
    </Wrapper>
  )
}

export default AlertCard
