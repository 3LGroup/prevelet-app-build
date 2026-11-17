/**
 * A Home section heading: Vitals, Medications, Tasks, Activity, Sleep.
 * Founder's handoff (15 Nov 2026): 18 pt, Semibold (600), Deep Indigo.
 *
 * With `onToggle` it also opens and closes its section (her rule for
 * Medications and Tasks: "auto-open when pending, user can manually
 * collapse"). The whole heading is the control, 44 pt or taller, and it says
 * whether the section is open.
 */
import React from 'react'
import { View, Pressable, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { AppText } from '../ui'
import { theme } from '../../lib/theme'
import { TOUCH } from '../../constants/design'

export function HomeSectionTitle({ children, open, onToggle, trailing }: {
  children: string
  /** Present with onToggle: whether the section is open. */
  open?: boolean
  onToggle?: () => void
  /** A control at the end of the row (Manage, Add, Customize). */
  trailing?: React.ReactNode
}) {
  const title = (
    <AppText weight="600" style={styles.title} accessibilityRole={onToggle ? undefined : 'header'}>{children}</AppText>
  )
  return (
    <View style={styles.row}>
      {onToggle ? (
        <Pressable onPress={onToggle} accessibilityRole="button" accessibilityLabel={children}
          accessibilityState={{ expanded: !!open }} aria-expanded={!!open} style={styles.toggle}>
          {title}
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={theme.text.secondary} />
        </Pressable>
      ) : (
        <View style={styles.toggle}>{title}</View>
      )}
      {trailing}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  toggle: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: TOUCH.min },
  title: { fontSize: 18, lineHeight: 24, color: theme.text.primary },
})
