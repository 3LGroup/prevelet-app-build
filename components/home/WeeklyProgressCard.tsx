/**
 * Home §1: Weekly Progress (15 Nov 2026). It replaces "Your health overview".
 *
 * The ring counts the days of this week, Sunday to Saturday in the person's own
 * time zone, that have reliable band readings (lib/insights/weekly.ts). Tapping
 * the card opens Prevelet Insights, the trends. 7/7 means the week has enough
 * data for its summary; it is not a health score (founder's handoff: the green
 * is "not a clinical success signal").
 *
 * Kept from the overview, outside the tappable area, because they are about the
 * band rather than the week (File 01 §03, File 06 §3):
 *  · after 24 hours without a reliable reading, the calm data-gap notice with
 *    "Got it" (the scheduler sends exactly one push per interruption). It never
 *    fills in or invents data, and missing data is never an emergency;
 *  · a low band battery;
 *  · "Connect your bracelet" when there is no device yet.
 */
import React, { useCallback, useEffect, useState } from 'react'
import { View, Pressable, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { Card, AppText, Headline, Body, Footnote, Button, iOS, ForwardChevron } from '../ui'
import { WeeklyRing } from '../ui/WeeklyRing'
import { supabase } from '../../lib/supabase'
import { currentActor } from '../../lib/actor'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { completedDays, safeZone, weekStart, type WeeklyRow } from '../../lib/insights/weekly'

const GAP_HOURS = 24

export function WeeklyProgressCard({
  patientId, timezone, lastReliableAt, hasDevice, batteryPct, refreshKey,
}: {
  patientId: string
  /** The person's IANA zone (patients.timezone); the week runs on their clock. */
  timezone?: string | null
  /** Newest reliable band reading (any vital), or null when there has never been one. */
  lastReliableAt: string | null
  hasDevice: boolean
  batteryPct?: number | null
  /** Pull-to-refresh bumps this, which reloads the count. */
  refreshKey?: number
}) {
  const tz = safeZone(timezone)
  const [days, setDays] = useState<number | null>(null)

  const load = useCallback(async () => {
    const now = new Date()
    const since = weekStart(now, tz).toISOString()
    // One-hour buckets: at most 168 rows, and each maps to its own local day.
    const { data, error } = await supabase.rpc('vitals_history', {
      p_patient: patientId, p_since: since, p_bucket: '1 hour', p_origin: since,
    })
    if (error) { console.warn('[weekly] not loaded:', error.message); setDays(0); return }
    setDays(completedDays((data as WeeklyRow[]) ?? [], now, tz))
  }, [patientId, tz])
  useEffect(() => { load() }, [load, refreshKey])

  // The data-gap notice: has this interruption's explanation been dismissed?
  const ageH = lastReliableAt ? (Date.now() - Date.parse(lastReliableAt)) / 3600e3 : null
  const gap = ageH != null && ageH >= GAP_HOURS
  const [gapAcked, setGapAcked] = useState<boolean | null>(null)
  useEffect(() => {
    if (!gap || !lastReliableAt) { setGapAcked(null); return }
    supabase.from('data_gap_events').select('acknowledged_at')
      .eq('patient_id', patientId).eq('last_reading_at', lastReliableAt).maybeSingle()
      .then(({ data }) => setGapAcked(!!data?.acknowledged_at))
  }, [gap, lastReliableAt, patientId])

  const ackGap = async () => {
    if (!lastReliableAt) return
    setGapAcked(true)
    const actor = currentActor()
    await supabase.from('data_gap_events').upsert({
      patient_id: patientId,
      last_reading_at: lastReliableAt,
      acknowledged_at: new Date().toISOString(),
      acknowledged_by: actor.id,
    }, { onConflict: 'patient_id,last_reading_at' })
  }

  const n = days ?? 0
  const done = n === 7

  return (
    <Card>
      <Pressable onPress={() => router.push('/insights')} accessibilityRole="button"
        accessibilityLabel={`${t('ind.weeklyA11y', { n: String(n) })}. ${done ? t('ind.weeklyReady') : t('ind.weeklyInProgress')}`}
        accessibilityHint={t('ind.viewTrends')}>
        <View style={styles.row}>
          <WeeklyRing days={n} />
          <View style={{ flex: 1, gap: 4 }}>
            <View style={styles.head}>
              <Headline style={{ flex: 1 }}>{t('ind.weeklyTitle')}</Headline>
              <ForwardChevron size={16} color={iOS.tertiaryLabel} />
            </View>
            {days == null ? (
              <Footnote color={iOS.secondaryLabel}>{t('loading')}</Footnote>
            ) : done ? (
              <Body>{t('ind.weeklyReady')}</Body>
            ) : (
              <>
                <Body>{t('ind.weeklyInProgress')}</Body>
                <Footnote color={iOS.secondaryLabel}>{t('ind.weeklyUnlock')}</Footnote>
              </>
            )}
            <AppText variant="subhead" weight="600" color={theme.brand.tintText} style={{ marginTop: 4 }}>
              {t('ind.viewTrends')}
            </AppText>
          </View>
        </View>
      </Pressable>

      {batteryPct != null && batteryPct > 0 && batteryPct < 20 ? (
        <View style={styles.inline}>
          <Ionicons name="battery-dead-outline" size={18} color={iOS.secondaryLabel} />
          <Footnote color={iOS.secondaryLabel} style={{ flex: 1 }}>{t('ind.batteryLow')}</Footnote>
        </View>
      ) : null}

      {gap && gapAcked === false ? (
        <View style={styles.gap} accessibilityLiveRegion="polite">
          <Headline>{t('ind.gapTitle')}</Headline>
          <Body style={{ marginTop: 4 }}>{t('ind.gapBody')}</Body>
          <View style={{ marginTop: 10, alignSelf: 'flex-start' }}>
            <Button size="sm" variant="tinted" onPress={ackGap}>{t('ind.gotIt')}</Button>
          </View>
        </View>
      ) : null}

      {!hasDevice && days != null ? (
        <View style={{ marginTop: 12, alignSelf: 'flex-start' }}>
          <Button size="sm" variant="tinted" icon="applewatch" onPress={() => router.push('/bracelet/connect')}>
            {t('ind.connectBraceletCta')}
          </Button>
        </View>
      ) : null}
    </Card>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  gap: { marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: iOS.fillSecondary },
})
