/**
 * Monthly Health Review results (master spec 13.02, 13.03; Appendix F / F2). Read-only, for the
 * person and their linked caregivers (RLS). Everything shown is the stored, versioned snapshot
 * of what the server selected (16.05): the level, 0 to 3 fixed cards with their finding labels
 * (REC01 / REC03 only), reminders, the source when the Care Admin submitted, SAF001, and Done.
 * No score, no colour-coded status, no internal prevention status (13.02, 16.03).
 *
 * States: PROCESSING (UI001), COMPLETED, INSUFFICIENT_DATA (UI002_TITLE / UI002), and FAILED
 * (UI003 with UI004 to fetch the same stored result again, never a new questionnaire).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router, useLocalSearchParams, type Href } from 'expo-router'
import { AppText, Body, Button, Callout, Card, Headline, Screen, iOS } from '../../components/ui'
import { StatusView } from '../../components/checkin/StatusView'
import { tintAlpha } from '../../constants/design'
import { fetchStoredReview, type SnapshotSide, type StoredReview } from '../../lib/review/api'
import { LANG } from '../../lib/locale'
import { reviewMonth } from '../../lib/review/month'
import { t } from '../../lib/i18n'

type IconName = keyof typeof Ionicons.glyphMap
/** Icons of the reference screens (Appendix F), in the app's own icon set; never a status colour. */
const LEVEL_ICON: Record<string, IconName> = { L1: 'checkmark-circle-outline', L2: 'fitness-outline', L3: 'medkit-outline' }
const REC_ICON: Record<string, IconName> = {
  REC01: 'medkit-outline', REC02: 'clipboard-outline', REC03: 'fitness-outline', REC04: 'trending-up-outline', REC05: 'heart-outline',
}
const PROCESSING_RETRIES = 3

type Phase = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; review: StoredReview }

export default function ReviewResultScreen() {
  const { id, patientId } = useLocalSearchParams<{ id?: string; patientId?: string }>()
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' })
  const tries = useRef(0)

  const load = useCallback(async () => {
    if (!id) { setPhase({ kind: 'failed' }); return }
    setPhase({ kind: 'loading' })
    try {
      const review = await fetchStoredReview(id)
      if (!review || (review.processing_status !== 'PROCESSING' && !review.displayed_text_snapshot)) { setPhase({ kind: 'failed' }); return }
      setPhase({ kind: 'ready', review })
    } catch (e) {
      console.warn('[review] result failed to load:', e)
      setPhase({ kind: 'failed' })
    }
  }, [id])
  useEffect(() => { void load() }, [load])

  // Still processing: look again a few times, then offer the retry.
  const processing = phase.kind === 'ready' && phase.review.processing_status === 'PROCESSING'
  useEffect(() => {
    if (!processing) return
    if (tries.current >= PROCESSING_RETRIES) { setPhase({ kind: 'failed' }); return }
    const timer = setTimeout(() => { tries.current += 1; void load() }, 3000)
    return () => clearTimeout(timer)
  }, [processing, load])

  const done = () => {
    if (router.canGoBack()) router.back()
    // Opened from a notice or a reload: back to Check-in, or to the caregiver's Home.
    else router.replace((patientId ? '/(caregiver)' : '/(patient)/checkin') as Href)
  }

  let content: React.ReactNode
  if (phase.kind === 'loading' || processing) {
    content = (
      <View style={styles.center} accessibilityLiveRegion="polite">
        <ActivityIndicator color={iOS.secondaryLabel} />
        {processing ? <Body color={iOS.secondaryLabel} style={styles.centerText}>{t('rev.UI001')}</Body> : null}
      </View>
    )
  } else if (phase.kind === 'failed' || phase.review.processing_status === 'FAILED') {
    content = (
      <StatusView icon="cloud-offline-outline" title={t('rev.SCREEN_RESULTS')} body={t('rev.UI003')}>
        <Button onPress={() => { tries.current = 0; void load() }} fullWidth>{t('rev.UI004')}</Button>
        <Callout color={iOS.secondaryLabel} style={styles.centerText}>{t('rev.SAF001')}</Callout>
      </StatusView>
    )
  } else {
    content = <Result review={phase.review} onDone={done} />
  }

  return (
    <Screen back title={t('rev.SCREEN_RESULTS')} scroll={false} maxWidth={640}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
      >
        {content}
      </ScrollView>
    </Screen>
  )
}

function Result({ review, onDone }: { review: StoredReview; onDone: () => void }) {
  const snap: SnapshotSide = review.displayed_text_snapshot![LANG === 'ar' ? 'ar' : 'en']
  const completed = review.processing_status === 'COMPLETED'
  // SAF001 always shows on results (15.01); other approved safety messages come with the review.
  const safety = snap.safety.some((s) => s.id === 'SAF001') ? snap.safety : [{ id: 'SAF001', text: t('rev.SAF001') }, ...snap.safety]
  return (
    <View style={styles.stack}>
      <Callout color={iOS.secondaryLabel}>{reviewMonth(review.review_period)}</Callout>

      {completed && review.patient_level && snap.level ? (
        <Card>
          <View style={styles.row}>
            <Ionicons name={LEVEL_ICON[review.patient_level]} size={26} color={iOS.tint} accessibilityElementsHidden importantForAccessibility="no" />
            <View style={styles.gap} />
            <Headline accessibilityRole="header" style={styles.flex}>{snap.level}</Headline>
          </View>
        </Card>
      ) : null}

      {!completed ? (
        <Card>
          <Headline accessibilityRole="header">{t('rev.UI002_TITLE')}</Headline>
          <Body color={iOS.label} style={styles.message}>{t('rev.UI002')}</Body>
        </Card>
      ) : null}

      {completed ? snap.recommendations.map((rec) => (
        <Card key={rec.id}>
          <View style={styles.row}>
            <Ionicons name={REC_ICON[rec.id] ?? 'ellipse-outline'} size={22} color={iOS.tint} accessibilityElementsHidden importantForAccessibility="no" />
            <View style={styles.gap} />
            <Headline accessibilityRole="header" style={styles.flex}>{rec.title}</Headline>
          </View>
          <Body color={iOS.label} style={styles.message}>{rec.message}</Body>
          {(rec.id === 'REC01' || rec.id === 'REC03') && rec.findings.length ? (
            <View style={styles.findings}>
              {rec.finding_header ? <Callout color={iOS.secondaryLabel}>{rec.finding_header}</Callout> : null}
              <View style={styles.chips}>
                {rec.findings.filter((f) => f.label).map((f) => (
                  <View key={f.id} style={styles.chip}>
                    <AppText variant="subhead" weight="500" color={iOS.label}>{f.label}</AppText>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </Card>
      )) : null}

      {completed ? snap.reminders.filter((r) => r.text).map((r) => (
        <Callout key={r.id} color={iOS.secondaryLabel}>{r.text}</Callout>
      )) : null}

      {snap.source ? <Callout color={iOS.secondaryLabel}>{snap.source}</Callout> : null}

      {safety.filter((s) => s.text).map((s) => (
        <Callout key={s.id} color={iOS.secondaryLabel} style={styles.centerText}>{s.text}</Callout>
      ))}

      <Button onPress={onDone} fullWidth>{t('rev.UI005')}</Button>
    </View>
  )
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingTop: 8, paddingBottom: Platform.OS === 'web' ? 48 : 32 },
  center: { paddingVertical: 64, alignItems: 'center' },
  centerText: { marginTop: 16, textAlign: 'center' },
  stack: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center' },
  gap: { width: 12 },
  flex: { flex: 1 },
  message: { marginTop: 8 },
  findings: { marginTop: 12, gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: tintAlpha(0.1) },
})
