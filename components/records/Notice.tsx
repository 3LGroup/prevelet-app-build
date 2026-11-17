/**
 * A calm inline message — a saved reading's interpretation, an upload
 * failure, "Your report is ready." Functional colour is a leading-edge bar
 * and the icon only (never a full-bleed background), and the icon shape
 * carries the same meaning as the colour (never colour alone).
 */
import React from 'react'
import { View, StyleSheet, type ViewStyle } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { AppText, iOS, iOSRadius as radius } from '../ui'
import { STATUS } from '../../constants/design'

export type NoticeTone = 'info' | 'success' | 'warning' | 'urgent'

const TONE: Record<NoticeTone, { color: string; icon: keyof typeof Ionicons.glyphMap }> = {
  info: { color: iOS.secondaryLabel, icon: 'information-circle' },
  success: { color: STATUS.normal, icon: 'checkmark-circle' },
  warning: { color: STATUS.elevated, icon: 'alert-circle' },
  urgent: { color: STATUS.high, icon: 'warning' },
}

export function Notice({
  tone = 'info', title, body, children, style, live = true,
}: {
  tone?: NoticeTone
  title?: string
  body?: string
  children?: React.ReactNode
  style?: ViewStyle
  /** Announce to screen readers when it appears (default on). */
  live?: boolean
}) {
  const t = TONE[tone]
  return (
    <View
      style={[styles.wrap, { borderStartColor: t.color }, style]}
      accessibilityRole={tone === 'urgent' ? 'alert' : undefined}
      accessibilityLiveRegion={live ? (tone === 'urgent' ? 'assertive' : 'polite') : undefined}
    >
      <View style={styles.row}>
        <Ionicons name={t.icon} size={22} color={t.color} style={styles.icon} accessibilityElementsHidden importantForAccessibility="no" />
        <View style={{ width: 10 }} />
        <View style={{ flex: 1 }}>
          {title ? <AppText variant="headline" color={iOS.label}>{title}</AppText> : null}
          {body ? <AppText variant="body" color={iOS.label} style={title ? { marginTop: 2 } : null}>{body}</AppText> : null}
        </View>
      </View>
      {children ? <View style={{ marginTop: 12 }}>{children}</View> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: iOS.card, borderRadius: radius.row, borderStartWidth: 4,
    paddingVertical: 12, paddingHorizontal: 14,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  icon: { marginTop: 1 },
})
