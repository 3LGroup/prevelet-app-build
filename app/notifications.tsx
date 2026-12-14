import React, { useEffect, useState } from 'react'
import { View, Pressable, RefreshControl, StyleSheet } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Screen, AppText, SecondaryText, iOS, ListSection } from '../components/ui'
import { useAuthStore } from '../stores/authStore'
import { useNotificationHistory, notificationText } from '../lib/notifications/history'
import { loadPeopleNames, type PeopleNames } from '../components/caregiver/ActivityFeed'
import { theme } from '../lib/theme'
import { t, fmtWhen } from '../lib/i18n'
import { REVIEW_COMPLETION_KINDS, reviewResultHref } from '../lib/review/links'
import { ATTENTION_KINDS } from '../supabase/functions/_shared/notificationCopy'

/**
 * Notifications — every notice the server sent this person (V1 push copy),
 * kept here even when phone notifications are off. Pushed over the tabs from
 * the bell on Home (patient) or the Notifications tab (caregiver), with the
 * native navigation bar (nativeHeader in app/_layout). Opening it marks
 * everything read.
 */
export default function NotificationsScreen() {
  const userId = useAuthStore((s) => s.user?.id)
  const { rows, loading, reload, markAllRead } = useNotificationHistory(userId)
  const [names, setNames] = useState<PeopleNames>({})
  const [refreshing, setRefreshing] = useState(false)

  const patientIds = [...new Set(rows.filter((r) => r.audience === 'caregiver' && r.patient_id).map((r) => r.patient_id!))]
  const idsKey = patientIds.join(',')
  useEffect(() => {
    if (patientIds.length) loadPeopleNames(patientIds).then(setNames).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey])

  useEffect(() => { if (!loading && rows.some((r) => !r.read_at)) markAllRead() }, [loading, rows, markAllRead])

  const onRefresh = async () => { setRefreshing(true); await reload(); setRefreshing(false) }

  return (
    <Screen
      back
      title={t('notif.screenTitle')}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={iOS.secondaryLabel} />}
    >
      {!loading && rows.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="notifications-outline" size={36} color={iOS.secondaryLabel} />
          <AppText variant="title3" style={{ marginTop: 12 }}>{t('notif.empty')}</AppText>
          <SecondaryText center style={{ marginTop: 6 }}>{t('notif.emptyHint')}</SecondaryText>
        </View>
      ) : (
        <ListSection>
          {rows.map((n) => {
            const { title, body } = notificationText(n, n.patient_id ? names[n.patient_id]?.name : null, n.patient_id ? names[n.patient_id]?.gender : null)
            const help = n.category === 'assistance'
            const attention = ATTENTION_KINDS.has(n.kind)
            // The monthly review's completion notice opens the stored result (13.05).
            const reviewId = REVIEW_COMPLETION_KINDS.has(n.kind) && typeof n.params?.reviewId === 'string' ? n.params.reviewId : null
            // The subscription reminder opens My Subscription (founder, 14 Dec 2026, Q23).
            const href = reviewId ? reviewResultHref(reviewId, n.audience === 'caregiver' ? n.patient_id : null)
              : n.kind === 'membership_ending' ? '/account/subscription' : null
            const Row = href ? Pressable : View
            return (
              <Row
                key={n.id}
                style={styles.row}
                accessible
                accessibilityRole={href ? 'button' : undefined}
                accessibilityLabel={`${title}. ${body}. ${fmtWhen(n.created_at)}`}
                {...(href ? { onPress: () => router.push(href as any) } : {})}
              >
                {/* V1 spec notice classes: help is Urgent red, the review's completion Attention amber, the rest Regular periwinkle. */}
                <View style={[styles.icon, { backgroundColor: help ? theme.notice.urgent : attention ? theme.notice.attention : theme.notice.regular }]}>
                  <Ionicons name={ICON[n.kind] ?? 'notifications-outline'} size={18} color={theme.text.onTint} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText variant="body" weight="600">{title}</AppText>
                  <AppText variant="body" color={iOS.secondaryLabel} style={{ marginTop: 2 }}>{body}</AppText>
                  <AppText variant="footnote" color={iOS.secondaryLabel} style={{ marginTop: 4 }}>{fmtWhen(n.created_at)}</AppText>
                </View>
              </Row>
            )
          })}
        </ListSection>
      )}
    </Screen>
  )
}

const ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  med_due: 'medkit-outline',
  med_unconfirmed: 'medkit-outline',
  band_no_readings: 'watch-outline',
  band_reconnected: 'watch-outline',
  band_low_battery: 'battery-dead-outline',
  appt_upcoming: 'calendar-outline',
  appt_book: 'calendar-outline',
  appt_attendance: 'calendar-outline',
  task_due: 'checkbox-outline',
  monthly_review: 'clipboard-outline',
  review_open: 'calendar-outline',
  review_completed: 'clipboard-outline',
  review_completed_by_admin: 'clipboard-outline',
  help_request: 'hand-left-outline',
  help_acknowledged: 'hand-left-outline',
  help_not_acknowledged: 'hand-left-outline',
  caregiver_connected: 'people-outline',
  caregiver_removed: 'people-outline',
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 24 },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'flex-start' },
  icon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
})
