/**
 * Monthly Health Reviews history (master spec 13.03): completed reviews only (founder, 14 Dec 2026), latest first,
 * each opening its original, versioned result read-only. For the person, or with ?patientId=
 * for a linked caregiver (RLS decides what they may read). Missed months are not listed.
 */
import React, { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from 'react-native'
import { router, type Href } from 'expo-router'
import { Button, ListSection, Row, Screen, iOS } from '../../components/ui'
import { StatusView } from '../../components/checkin/StatusView'
import { useTargetPatient } from '../../hooks/useTargetPatient'
import { fetchReviewHistory, type StoredReview } from '../../lib/review/api'
import { reviewMonth } from '../../lib/review/month'
import { LANG } from '../../lib/locale'
import { t } from '../../lib/i18n'

/** The line under the month: the level the person saw, or the incomplete state (13.03). */
function summaryOf(r: StoredReview): string {
  const snap = r.displayed_text_snapshot?.[LANG === 'ar' ? 'ar' : 'en']
  if (r.processing_status === 'COMPLETED' && snap?.level) return snap.level
  return t('rev.UI002_TITLE')
}

export default function ReviewHistoryScreen() {
  const { patient, params } = useTargetPatient()
  const patientId = patient?.id ?? null
  const [rows, setRows] = useState<StoredReview[] | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    if (!patientId) return
    setFailed(false)
    try {
      setRows(await fetchReviewHistory(patientId))
    } catch (e) {
      console.warn('[review] history failed to load:', e)
      setFailed(true)
    }
  }, [patientId])
  useEffect(() => { void load() }, [load])

  let content: React.ReactNode
  if (failed) {
    content = (
      <StatusView icon="cloud-offline-outline" title={t('rev.SCREEN_HISTORY')} body={t('ci.loadFailed')}>
        <Button onPress={() => { void load() }} fullWidth>{t('ci.tryAgain')}</Button>
      </StatusView>
    )
  } else if (!rows) {
    content = (
      <View style={styles.center}>
        <ActivityIndicator color={iOS.secondaryLabel} accessibilityLabel={t('ci.loading')} />
      </View>
    )
  } else {
    content = (
      <ListSection>
        {rows.map((r) => (
          <Row
            key={r.id}
            label={reviewMonth(r.review_period)}
            subtitle={r.submitted_by === 'ADMIN_CAREGIVER'
              // Founder, 14 Dec 2026, Q21: the submitter by name, in her gender-neutral wording.
              ? `${summaryOf(r)}\n${r.submitted_by_name_snapshot?.trim() ? t('cgd.reviewCompletedBy', { name: r.submitted_by_name_snapshot.trim() }) : t('rev.SOURCE_ADMIN')}`
              : summaryOf(r)}
            onPress={() => router.push({ pathname: '/checkins/review-result', params: { id: r.id, ...params } } as unknown as Href)}
          />
        ))}
      </ListSection>
    )
  }

  return (
    <Screen back title={t('rev.SCREEN_HISTORY')} scroll={false} maxWidth={640}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
        {content}
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingTop: 8, paddingBottom: Platform.OS === 'web' ? 48 : 32 },
  center: { paddingVertical: 64, alignItems: 'center' },
})
