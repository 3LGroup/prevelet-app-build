/**
 * Sleep (founder's 15 Nov video), opened from Home's Sleep section:
 *   Last Night · the sleep the band recorded and when, and below it the person's
 *     planned Bedtime and Wake-up Time (the band sends no real bed or wake times,
 *     so they are labelled "Planned" and hidden until a schedule is saved).
 *   Sleep Planner · "Set your preferred sleep schedule" → app/sleep-planner.tsx
 *     (the Individual only: the alarm belongs to the phone it rings on).
 *   Sleep Trends · Month / Week bars (oldest → newest, charts don't mirror), tap a
 *     bar to read it, "Selected period", and "Average sleep · From available
 *     recordings". No good / bad labels.
 * One read of vitals_history (reliable readings, hour buckets, 28 days = 672 rows,
 * under the API's 1,000-row cap). A caregiver opens it with ?patientId=.
 * Arabic wording is a draft for Dr. Lama.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { View, Pressable, RefreshControl, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { Screen, Card, AppText, Body, Footnote, Segmented, iOS, ForwardChevron } from '../components/ui'
import { StepBars, type Bar } from '../components/activity/StepBars'
import { HomeSectionTitle } from '../components/home/HomeSectionTitle'
import { useTargetPatient } from '../hooks/useTargetPatient'
import { useCanEditCare } from '../hooks/useCanEditCare'
import { supabase } from '../lib/supabase'
import { theme } from '../lib/theme'
import { TOUCH } from '../constants/design'
import { t, fmtDate, fmtTime, fmtWhen } from '../lib/i18n'
import { safeZone } from '../lib/insights/weekly'
import { RANGE_LABEL_KEY } from '../lib/vitalsHistory'
import { dayKey, localMidnight } from '../lib/activity'
import { nightlySleep, averageSleep, sleepWeekBars, parseHHMM, type SleepRow } from '../lib/sleep/cycles'
import { fmtSleep } from '../lib/sleep/format'

const RANGES = ['Month', 'Week'] as const // her order
const clock = (x: { h: number; m: number }) => fmtTime(new Date(2000, 0, 1, x.h, x.m))

export default function SleepScreen() {
  const { patient, viewer, params } = useTargetPatient()
  // The person, or the Care Admin and caregivers they allow (founder, 24 Nov 2026).
  const canEdit = useCanEditCare(patient?.id ?? null, viewer) === true
  const tz = safeZone(patient?.timezone)
  const [rows, setRows] = useState<SleepRow[] | null>(null)
  const [range, setRange] = useState(1) // Week
  const [selected, setSelected] = useState<number | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    if (!patient?.id) return
    const since = localMidnight(new Date(), tz, 27).toISOString()
    const { data, error } = await supabase.rpc('vitals_history', {
      p_patient: patient.id, p_since: since, p_bucket: '1 hour', p_origin: since,
    })
    if (error) console.warn('[sleep] not loaded:', error.message)
    setRows((data as SleepRow[]) ?? [])
  }, [patient?.id, tz])
  useEffect(() => { load() }, [load])

  const now = new Date()
  const key = (d: Date) => dayKey(d, tz)
  const last = useMemo(() => {
    const r = (rows ?? []).filter((x) => Number(x.sleep_minutes ?? 0) > 0)
      .sort((a, b) => Date.parse(b.bucket) - Date.parse(a.bucket))[0]
    return r ? { minutes: Number(r.sleep_minutes), at: r.bucket } : null
  }, [rows])
  const bed = parseHHMM(patient?.sleep_bedtime)
  const wake = parseHHMM(patient?.sleep_wake_time)

  // Week: the last 7 nights. Month: the last 4 weeks, each its average.
  const week = useMemo(() => nightlySleep(rows ?? [], now, 7, key), [rows, tz]) // eslint-disable-line react-hooks/exhaustive-deps
  const month = useMemo(() => sleepWeekBars(rows ?? [], now, key), [rows, tz]) // eslint-disable-line react-hooks/exhaustive-deps
  const series = RANGES[range] === 'Week' ? week : month
  const bars: Bar[] = series.map((n) => {
    const label = RANGES[range] === 'Week' ? fmtDate(n.start, { weekday: 'short' }) : fmtDate(n.start, { day: 'numeric', month: 'short' })
    const value = n.value > 0 ? fmtSleep(n.value) : t('ind.sleepNoRecording')
    return { key: n.start.toISOString(), label, value: n.value, a11y: t('ind.sleepBarA11y', { day: label, value }) }
  })
  // At first, the newest bar that has a recording.
  const newest = series.map((n) => n.value > 0).lastIndexOf(true)
  const sel = selected ?? (newest >= 0 ? newest : bars.length - 1)
  const average = averageSleep(RANGES[range] === 'Week' ? week : nightlySleep(rows ?? [], now, 28, key))

  return (
    <Screen back title={t('ind.vitalSleep')} ground="home"
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={iOS.label}
        onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false) }} />}>
      <View style={{ gap: 12 }}>
        {/* Last Night */}
        <Card>
          <HomeSectionTitle>{t('ind.sleepLastNight')}</HomeSectionTitle>
          {last ? (
            <View accessible accessibilityLabel={`${t('ind.sleepRecorded')}: ${fmtSleep(last.minutes)}. ${t('ind.sleepRecordedOn', { when: fmtWhen(last.at) })}`}>
              <AppText weight="600" style={styles.big}>{fmtSleep(last.minutes)}</AppText>
              <Footnote color={iOS.secondaryLabel}>{t('ind.sleepRecorded')} · {t('ind.sleepRecordedOn', { when: fmtWhen(last.at) })}</Footnote>
            </View>
          ) : (
            <Body color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{rows ? t('ind.sleepNoData') : t('loading')}</Body>
          )}
          {bed && wake ? (
            <View style={styles.times}>
              <View accessible accessibilityLabel={`${t('ind.sleepWakeTime')} (${t('ind.sleepPlanned')}): ${clock(wake)}`}>
                <Footnote color={iOS.secondaryLabel}>{t('ind.sleepWakeTime')} · {t('ind.sleepPlanned')}</Footnote>
                <AppText weight="600" style={styles.time}>{clock(wake)}</AppText>
              </View>
              <View accessible accessibilityLabel={`${t('ind.sleepBedtime')} (${t('ind.sleepPlanned')}): ${clock(bed)}`} style={{ alignItems: 'flex-end' }}>
                <Footnote color={iOS.secondaryLabel}>{t('ind.sleepBedtime')} · {t('ind.sleepPlanned')}</Footnote>
                <AppText weight="600" style={styles.time}>{clock(bed)}</AppText>
              </View>
            </View>
          ) : null}
        </Card>

        {/* Sleep Planner */}
        {canEdit ? (
          <Card>
            <Pressable onPress={() => router.push({ pathname: '/sleep-planner', params } as never)} accessibilityRole="button"
              accessibilityLabel={`${t('ind.sleepPlanner')}. ${t('ind.sleepPlannerHint')}`} style={styles.plannerRow}>
              <View style={styles.plannerIcon}><Ionicons name="calendar-outline" size={20} color={theme.brand.tintText} /></View>
              <View style={{ flex: 1 }}>
                <Body weight="600">{t('ind.sleepPlanner')}</Body>
                <Footnote color={iOS.secondaryLabel}>{t('ind.sleepPlannerHint')}</Footnote>
              </View>
              <ForwardChevron size={16} color={iOS.tertiaryLabel} />
            </Pressable>
          </Card>
        ) : null}

        {/* Sleep Trends */}
        <Card>
          <HomeSectionTitle>{t('ind.sleepTrends')}</HomeSectionTitle>
          <Segmented options={RANGES.map((r) => t(RANGE_LABEL_KEY[r]))} selectedIndex={range}
            onChange={(i) => { setRange(i); setSelected(null) }} style={{ marginTop: 8 }} />
          {rows && series.some((n) => n.value > 0) ? (
            <>
              <StepBars bars={bars} selected={sel} onSelect={setSelected} />
              <View style={styles.inspect}>
                <AppText weight="600" style={styles.inspectValue}>
                  {series[sel]?.value ? fmtSleep(series[sel].value) : t('ind.sleepNoRecording')}
                </AppText>
                <Footnote color={iOS.secondaryLabel}>{t('ind.sleepSelectedPeriod')}</Footnote>
              </View>
              {average != null ? (
                <View style={styles.average}>
                  <AppText weight="600" style={styles.inspectValue}>{t('ind.sleepAverage', { value: fmtSleep(average) })}</AppText>
                  <Footnote color={iOS.secondaryLabel}>{t('ind.sleepAverageNote')}</Footnote>
                </View>
              ) : null}
            </>
          ) : (
            <Body color={iOS.secondaryLabel} style={{ marginTop: 16 }}>{rows ? t('ind.sleepNoData') : t('loading')}</Body>
          )}
        </Card>
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  big: { fontSize: 32, lineHeight: 38, color: iOS.label, marginTop: 4 },
  time: { fontSize: 20, lineHeight: 26, color: iOS.label },
  times: {
    flexDirection: 'row', justifyContent: 'space-between', marginTop: 12, paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator,
  },
  plannerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: TOUCH.min },
  plannerIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: iOS.fillSecondary },
  inspect: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  inspectValue: { fontSize: 16, color: iOS.label },
  average: { marginTop: 12, padding: 12, borderRadius: 16, backgroundColor: iOS.fillSecondary, alignItems: 'flex-end' },
})
