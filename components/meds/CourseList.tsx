/**
 * Medication course rows for My Medications and Records: English name,
 * strength, schedule (12-hour), duration ("Ongoing" / "Until 20 Oct" / "As
 * needed") and food instructions; past courses add their dates and reason.
 */
import React from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { AppText, Footnote, ForwardChevron, ListSection, iOS } from '../ui'
import { LAYOUT, TOUCH } from '../../constants/design'
import { t } from '../../lib/i18n'
import { courseBucket } from '../../lib/meds/courses'
import { courseDates, durationLabel, instructionLabel, medTitle, scheduleLabel, stopReasonLabel } from '../../lib/meds/format'
import { medFmt } from '../../lib/meds/fmt'
import type { Medication } from '../../types/database'

export function CourseRow({ med, onPress, now = new Date() }: { med: Medication; onPress?: () => void; now?: Date }) {
  const past = courseBucket(med, now) === 'past'
  const instr = instructionLabel(med.instructions, medFmt)
  const lines = past
    ? [
      courseDates(med, medFmt),
      med.status === 'stopped'
        ? [t('med.statusStopped'), stopReasonLabel(med.stop_reason, medFmt)].filter(Boolean).join(' · ')
        : t('med.statusCompleted'),
    ]
    : [scheduleLabel(med, medFmt), [durationLabel(med, medFmt), instr].filter(Boolean).join(' · ')]
  const inner = (
    <>
      <View style={{ flex: 1 }}>
        <AppText variant="body" weight="600">{medTitle(med)}</AppText>
        {lines.map((l, i) => <Footnote key={i} color={iOS.secondaryLabel}>{l}</Footnote>)}
      </View>
      {onPress ? <ForwardChevron size={18} color={iOS.quaternary} /> : null}
    </>
  )
  if (!onPress) return <View style={styles.row}>{inner}</View>
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={[medTitle(med), ...lines].join('. ')} style={styles.row}>
      {inner}
    </Pressable>
  )
}

export function CourseSection({ title, meds, onPress, footer, now }: {
  title: string
  meds: Medication[]
  onPress?: (m: Medication) => void
  footer?: string
  now?: Date
}) {
  if (!meds.length) return null
  return (
    <ListSection header={title} footer={footer} style={{ marginTop: 24 }}>
      {meds.map((m) => <CourseRow key={m.id} med={m} now={now} onPress={onPress ? () => onPress(m) : undefined} />)}
    </ListSection>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH.min, paddingHorizontal: LAYOUT.margin, paddingVertical: 11, gap: 8 },
})
