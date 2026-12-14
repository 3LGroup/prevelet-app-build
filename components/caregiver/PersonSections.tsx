/**
 * A person's screen for a caregiver: one plain row per part, under Overview
 * (founder, 24 Nov 2026: "when we press the person card it should appear this
 * way, clean and clear, with overview above, that's it").
 *
 * Vitals, Sleep and Activity open their own screens with ?patientId=; the
 * others open app/person/[id]/[section].tsx, which shows that part's card.
 */
import React, { useEffect } from 'react'
import { View, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { HealthCard } from './health-ui'
import { AppText, iOS, ForwardChevron } from '../ui'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { useReviewStatusStore } from '../../stores/reviewStatusStore'

export type PersonSection = 'tasks' | 'reminders' | 'review' | 'records' | 'location' | 'caregivers'
export const PERSON_SECTIONS: PersonSection[] = ['tasks', 'reminders', 'review', 'records', 'location', 'caregivers']

/** The string key of each section's title (cgd.secX / cgd.secXSub). */
export const SECTION_KEY: Record<PersonSection, string> = {
  tasks: 'Tasks', reminders: 'Reminders', review: 'Review', records: 'Records', location: 'Location', caregivers: 'Caregivers',
}

type RowDef = { key: string; icon: keyof typeof Ionicons.glyphMap; open: (id: string) => void }

const screen = (pathname: string) => (id: string) => router.push({ pathname, params: { patientId: id } } as any)
const section = (s: PersonSection) => (id: string) => router.push(`/person/${id}/${s}` as any)

const ROWS: RowDef[] = [
  { key: 'Vitals', icon: 'heart-outline', open: screen('/vitals') },
  // The Individual's own My Medications screen, with ?patientId= (founder, 24 Nov 2026:
  // the caregiver gets the same form: any time, every N days / weeks, with / before food).
  { key: 'Meds', icon: 'medkit-outline', open: screen('/medications') },
  { key: 'Tasks', icon: 'list-outline', open: section('tasks') },
  { key: 'Sleep', icon: 'moon-outline', open: screen('/sleep') },
  { key: 'Activity', icon: 'footsteps-outline', open: screen('/activity') },
  // The person's full Reminders list (founder, 24 Nov 2026: caregivers can change them too).
  { key: 'Reminders', icon: 'notifications-outline', open: screen('/care-reminders') },
  // Monthly Health Review (founder, 14 Dec 2026, Q3 option a): on each person's screen; the
  // Care Admin may submit for them, other caregivers see results and history only.
  { key: 'Review', icon: 'calendar-outline', open: section('review') },
  { key: 'Records', icon: 'folder-outline', open: section('records') },
  { key: 'Location', icon: 'location-outline', open: section('location') },
  { key: 'Caregivers', icon: 'people-outline', open: section('caregivers') },
]

export function PersonSections({ patientId }: { patientId: string }) {
  // The review row shows only where the server offers this person the review.
  const review = useReviewStatusStore((x) => x.byPatient[patientId])
  const refreshReview = useReviewStatusStore((x) => x.refresh)
  useEffect(() => { refreshReview(patientId).catch(() => {}) }, [patientId, refreshReview])
  const rows = ROWS.filter((r) => r.key !== 'Review' || (review && review.status !== 'OFF'))
  return (
    <View style={styles.list}>
      {rows.map((r) => {
        const title = t(`cgd.sec${r.key}`)
        const sub = t(`cgd.sec${r.key}Sub`)
        return (
          <HealthCard key={r.key} onPress={() => r.open(patientId)} accessibilityLabel={`${title}. ${sub}`} className="px-4 py-2">
            <View style={styles.row}>
              <Ionicons name={r.icon} size={20} color={theme.brand.tintText} />
              <View style={{ width: 12 }} />
              <View style={styles.text}>
                <AppText variant="body" weight="600" color={iOS.label} numberOfLines={1}>{title}</AppText>
                <AppText variant="callout" color={iOS.secondaryLabel}>{sub}</AppText>
              </View>
              <View style={{ width: 8 }} />
              <ForwardChevron size={18} color={iOS.quaternary} />
            </View>
          </HealthCard>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  text: { flex: 1 },
})
