/**
 * Check-in tab (File 04 §09–§10, File 01 §07): two cards — Daily Check-in and
 * Monthly Health Review (the V1.0 review where the server offers it, else the old card) — plus, only when four or more of the last seven days
 * had a low answer, the Daily Check in Review (V1 backend spec 3.3). Optional self-reflection:
 * skipping either has no penalty and no guilt copy.
 *
 * The check-ins themselves are pushed screens: app/checkins/daily.tsx and
 * app/checkins/monthly.tsx. Logic lives in lib/checkin.
 */
import React, { useCallback } from 'react'
import { RefreshControl, StyleSheet, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router, useFocusEffect, type Href } from 'expo-router'
import { Body, Button, Card, Screen, iOS } from '../../components/ui'
import { DailyCard, InsightCard, MonthlyCard, ReminderToggle, ReviewCard, SummaryCard } from '../../components/checkin/LandingCards'
import { StatusView } from '../../components/checkin/StatusView'
import { useCheckinOverview } from '../../lib/checkin/useCheckinOverview'
import { t } from '../../lib/i18n'
import { useAuthStore } from '../../stores/authStore'
import { useReviewStatusStore } from '../../stores/reviewStatusStore'

const DAILY = '/checkins/daily' as Href
const MONTHLY = '/checkins/monthly' as Href
const SUMMARY = '/checkins/summary' as Href
const REVIEW = '/checkins/review' as Href
const REVIEWS = '/checkins/reviews' as Href

export default function CheckinScreen() {
  const s = useCheckinOverview()
  // Monthly Health Review V1.0: asked again each time Check-in opens (the dot and this card, 06.03).
  const patientId = useAuthStore((x) => x.patient?.id ?? null)
  const review = useReviewStatusStore((x) => (patientId ? x.byPatient[patientId] : undefined))
  const refreshReview = useReviewStatusStore((x) => x.refresh)
  useFocusEffect(useCallback(() => {
    if (patientId) refreshReview(patientId).catch(() => {})
  }, [patientId, refreshReview]))
  const v1 = review && review.status !== 'OFF' ? review : null

  const reviewCard = v1 ? (
    <ReviewCard
      status={v1}
      onStart={() => router.push(REVIEW)}
      onResult={(id) => router.push({ pathname: '/checkins/review-result', params: { id } } as unknown as Href)}
      onHistory={() => router.push(REVIEWS)}
    />
  ) : null

  // Dementia / cognitive impairment: no daily check-in; we rely on vitals and the caregiver
  // instead of asking (lib/checkin-questions.ts → shouldSkipCheckin). The monthly review is
  // still offered (founder, 14 Dec 2026, Q1): the Individual or the Care Admin completes it.
  if (s.skip) {
    return (
      <Screen title={t('ci.title')} maxWidth={720}>
        {reviewCard ?? (
          <StatusView icon="shield-checkmark-outline" title={t('ci.noCheckinNeeded')} body={t('ci.noCheckinNeededBody')} announce={false} />
        )}
      </Screen>
    )
  }

  return (
    <Screen
      title={t('ci.title')}
      maxWidth={720}
      refreshControl={<RefreshControl refreshing={s.refreshing} onRefresh={s.refresh} tintColor={iOS.secondaryLabel} />}
    >
      <View style={styles.stack}>
        {s.error ? (
          <Card>
            <View style={styles.errorRow}>
              <Ionicons name="cloud-offline-outline" size={22} color={iOS.label} accessibilityElementsHidden importantForAccessibility="no" />
              <View style={styles.gap} />
              <Body color={iOS.label} style={styles.flex}>{t('ci.loadFailed')}</Body>
            </View>
            <View style={styles.retry}>
              <Button variant="gray" onPress={() => { void s.reload() }} fullWidth>{t('ci.tryAgain')}</Button>
            </View>
          </Card>
        ) : null}

        <DailyCard done={s.dailyDone} loading={s.loading} onStart={() => router.push(DAILY)} />
        {reviewCard ?? (
          <MonthlyCard monthly={s.monthly} loading={s.loading} onStart={() => router.push(MONTHLY)} />
        )}
        <SummaryCard onOpen={() => router.push(SUMMARY)} />
        {s.lowPattern ? <InsightCard days={s.lowPattern} /> : null}
        <ReminderToggle />
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  stack: { gap: 16 },
  errorRow: { flexDirection: 'row', alignItems: 'flex-start' },
  gap: { width: 10 },
  flex: { flex: 1 },
  retry: { marginTop: 14 },
})
