/**
 * One reminder on the landing list: the type ("Appointment", "Lab Test",
 * "Personal Health Reminder"), the line under it ("Cardiology · 20 October ·
 * 10:00 AM"), and — after a lab appointment has passed — the two follow-up
 * actions, "Upload your results" and "Mark as done".
 */
import React from 'react'
import { View, Pressable, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { AppText, Button, iOS } from '../ui'
import { ForwardChevron } from '../ui/DirectionalIcon'
import type { Reminder } from '../../types/database'
import { t } from '../../lib/i18n'
import { LAYOUT } from '../../constants/design'
import { phaseOf } from '../../lib/reminders/rules'
import { kindLabel, rowSubtitle, whenLabel } from '../../lib/reminders/format'
import { IconTile, KIND_ICON } from './Parts'

export function ReminderRow({
  reminder, now, snoozedUntil, onPress, onUploadResults, onMarkDone, history,
}: {
  reminder: Reminder
  now: Date
  snoozedUntil?: Date | null
  onPress: () => void
  onUploadResults?: () => void
  onMarkDone?: () => void
  /** Drawn quieter, in History. */
  history?: boolean
}) {
  const phase = phaseOf(reminder, now)
  const label = kindLabel(reminder.kind)
  const subtitle = rowSubtitle(reminder, now, phase)
  const quiet = !reminder.enabled && !history
  const status = quiet ? t('rem.notifOff') : snoozedUntil ? t('rem.snoozedUntil', { when: whenLabel(snoozedUntil, now) }) : null
  const a11y = [label, subtitle, status].filter(Boolean).join('. ')

  return (
    <View>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={a11y}
        accessibilityHint={t('rem.a11y.openHint')}
        style={styles.row}
      >
        <IconTile name={KIND_ICON[reminder.kind]} muted={history} />
        <View style={{ width: 12 }} />
        <View style={{ flex: 1 }}>
          <AppText variant="headline" color={history ? iOS.secondaryLabel : iOS.label}>{label}</AppText>
          <AppText variant="callout" color={iOS.secondaryLabel}>{subtitle}</AppText>
          {status ? (
            <View style={styles.status}>
              <Ionicons name={quiet ? 'notifications-off-outline' : 'time-outline'} size={16} color={iOS.secondaryLabel} />
              <View style={{ width: 6 }} />
              <AppText variant="callout" color={iOS.secondaryLabel} style={{ flexShrink: 1 }}>{status}</AppText>
            </View>
          ) : null}
        </View>
        <View style={{ width: 8 }} />
        <ForwardChevron size={18} color={iOS.quaternary} />
      </Pressable>
      {phase === 'lab_results' && !history && (onUploadResults || onMarkDone) ? (
        <View style={styles.actions}>
          {onUploadResults ? <Button variant="tinted" icon="square.and.arrow.up" onPress={onUploadResults}>{t('rem.uploadResults')}</Button> : null}
          {onMarkDone ? <Button variant="plain" onPress={onMarkDone}>{t('rem.markDone')}</Button> : null}
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    minHeight: 60, flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: LAYOUT.margin, paddingVertical: 12,
  },
  status: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  // Under the text column: gutter + tile + gap.
  actions: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8,
    paddingStart: LAYOUT.margin + 29 + 12, paddingEnd: LAYOUT.margin, paddingBottom: 14,
  },
})
