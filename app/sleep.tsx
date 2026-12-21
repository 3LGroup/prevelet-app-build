/**
 * Sleep (founder's 15 Nov video), opened from Home's Sleep section:
 *   Last Night · her dark card (21 Dec 2026): the sleep the band recorded; with the VB10 one bar of
 *     light and deep sleep with its legend, and a small line with times woken, fell asleep and
 *     woke up (founder, 19 Dec 2026; the band's own quality grade is left out until she decides
 *     on it); and below it the person's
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
import { TOUCH, tintAlpha } from '../constants/design'
import { t, fmtDate, fmtTime, fmtWhen } from '../lib/i18n'
import { safeZone } from '../lib/insights/weekly'
import { RANGE_LABEL_KEY } from '../lib/vitalsHistory'
import { dayKey, localMidnight } from '../lib/activity'
import { nightlySleep, averageSleep, sleepWeekBars, parseHHMM, type SleepRow } from '../lib/sleep/cycles'
import { fmtSleep } from '../lib/sleep/format'
import { lastNightSleep } from '../lib/vitalFreshness'

/** A row of band_sleep_nights (lib/bands/storeSleepWorkouts.ts). */
interface NightDetail {
  night: string
  deep_minutes: number | null
  light_minutes: number | null
  wake_count: number | null
  fell_asleep_at: string | null
  woke_up_at: string | null
}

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
  const [detail, setDetail] = useState<NightDetail | null>(null)

  const load = useCallback(async () => {
    if (!patient?.id) return
    const since = localMidnight(new Date(), tz, 27).toISOString()
    const [{ data, error }, nights] = await Promise.all([
      supabase.rpc('vitals_history', { p_patient: patient.id, p_since: since, p_bucket: '1 hour', p_origin: since }),
      supabase.from('band_sleep_nights')
        .select('night, deep_minutes, light_minutes, wake_count, fell_asleep_at, woke_up_at')
        .eq('patient_id', patient.id).order('night', { ascending: false }).limit(1),
    ])
    if (error) console.warn('[sleep] not loaded:', error.message)
    setRows((data as SleepRow[]) ?? [])
    // Only last night (filed under the day it ended); older nights stay in the trends.
    const n = (nights.data?.[0] as NightDetail | undefined) ?? null
    setDetail(n && n.night === dayKey(new Date(), tz) ? n : null)
  }, [patient?.id, tz])
  useEffect(() => { load() }, [load])

  const now = new Date()
  const key = (d: Date) => dayKey(d, tz)
  // Only last night under "Last Night"; older nights are in the trends below.
  const last = lastNightSleep((rows ?? []).map((r) => ({ at: r.bucket, minutes: r.sleep_minutes })), now, tz)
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
        <LastNightCard minutes={last?.minutes ?? null} at={last?.at ?? null} detail={last ? detail : null}
          bed={bed} wake={wake} loaded={rows != null} />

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

/**
 * Last Night as the founder drew it (21 Dec 2026): a dark card with the total, one bar split
 * into light and deep sleep with its legend, and under it a small line with times woken,
 * fell asleep and woke up (her answer the same day: "keep a small line under light and deep
 * sleep"). Only what the band recorded; nothing is drawn for a value it didn't send.
 */
function LastNightCard({ minutes, at, detail, bed, wake, loaded }: {
  minutes: number | null
  at: Date | string | null
  detail: NightDetail | null
  bed: { h: number; m: number } | null
  wake: { h: number; m: number } | null
  loaded: boolean
}) {
  const deep = detail?.deep_minutes ?? null
  const light = detail?.light_minutes ?? null
  const split = deep != null && light != null && deep + light > 0
  const line: string[] = []
  if (detail?.wake_count != null) line.push(`${t('ind.sleepWoken')}: ${detail.wake_count}`)
  if (detail?.fell_asleep_at) line.push(`${t('ind.sleepFellAsleep')} ${fmtTime(new Date(detail.fell_asleep_at))}`)
  if (detail?.woke_up_at) line.push(`${t('ind.sleepWokeUp')} ${fmtTime(new Date(detail.woke_up_at))}`)
  return (
    <View style={styles.night}>
      <View style={styles.nightHead}>
        <View style={{ flex: 1 }}>
          <AppText weight="600" style={styles.nightTitle} accessibilityRole="header">{t('ind.sleepLastNight')}</AppText>
          {minutes != null ? (
            <View accessible accessibilityLabel={`${t('ind.sleepEstimated')}: ${fmtSleep(minutes)}${at ? `. ${t('ind.sleepRecordedOn', { when: fmtWhen(new Date(at)) })}` : ''}`}>
              <AppText weight="600" style={styles.nightBig}>{fmtSleep(minutes)}</AppText>
              <Footnote color={ON_INK_DIM}>{t('ind.sleepEstimated')}</Footnote>
            </View>
          ) : (
            <Body color={ON_INK_DIM} style={{ marginTop: 8 }}>{loaded ? t('ind.sleepNoData') : t('loading')}</Body>
          )}
        </View>
        <View style={styles.moon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Ionicons name="moon-outline" size={26} color={ON_INK} />
        </View>
      </View>

      {minutes != null && split ? (
        <View style={styles.split}>
          <View style={styles.bar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={{ flex: light!, backgroundColor: LIGHT_SLEEP }} />
            <View style={{ flex: deep!, backgroundColor: DEEP_SLEEP }} />
          </View>
          {([['ind.sleepLight', light!, LIGHT_SLEEP], ['ind.sleepDeep', deep!, DEEP_SLEEP]] as const).map(([key, value, color]) => (
            <View key={key} style={styles.legend} accessible accessibilityLabel={`${t(key)}: ${fmtSleep(value)}`}>
              <View style={[styles.dot, { backgroundColor: color }]} />
              <Body color={ON_INK} style={{ flex: 1 }}>{t(key)}</Body>
              <AppText weight="600" style={styles.legendValue}>{fmtSleep(value)}</AppText>
            </View>
          ))}
        </View>
      ) : null}

      {minutes != null && line.length ? (
        <Footnote color={ON_INK_DIM} style={{ marginTop: 12 }}>{line.join(' · ')}</Footnote>
      ) : null}

      {bed && wake ? (
        <View style={styles.times}>
          <View accessible accessibilityLabel={`${t('ind.sleepWakeTime')} (${t('ind.sleepPlanned')}): ${clock(wake)}`}>
            <Footnote color={ON_INK_DIM}>{t('ind.sleepWakeTime')} · {t('ind.sleepPlanned')}</Footnote>
            <AppText weight="600" style={styles.time}>{clock(wake)}</AppText>
          </View>
          <View accessible accessibilityLabel={`${t('ind.sleepBedtime')} (${t('ind.sleepPlanned')}): ${clock(bed)}`} style={{ alignItems: 'flex-end' }}>
            <Footnote color={ON_INK_DIM}>{t('ind.sleepBedtime')} · {t('ind.sleepPlanned')}</Footnote>
            <AppText weight="600" style={styles.time}>{clock(bed)}</AppText>
          </View>
        </View>
      ) : null}
    </View>
  )
}

// The dark plate and its two sleep tones come from the theme (no colour literals here).
const ON_INK = theme.brand.onInk
const ON_INK_DIM = theme.brand.onInkDim
const LIGHT_SLEEP = theme.brand.tintPale
const DEEP_SLEEP = theme.brand.tintSoft

const styles = StyleSheet.create({
  night: { borderRadius: 24, padding: 20, backgroundColor: theme.brand.ink },
  nightHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  nightTitle: { fontSize: 17, lineHeight: 22, color: ON_INK },
  nightBig: { fontSize: 36, lineHeight: 44, color: ON_INK, marginTop: 8 },
  moon: {
    width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center',
    backgroundColor: tintAlpha(0.1, theme.brand.onInk),
  },
  split: { marginTop: 16, gap: 8 },
  bar: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2, marginBottom: 4 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  legendValue: { fontSize: 17, color: ON_INK },
  time: { fontSize: 20, lineHeight: 26, color: ON_INK },
  times: {
    flexDirection: 'row', justifyContent: 'space-between', marginTop: 16, paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.surface.inkSeparator,
  },
  plannerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: TOUCH.min },
  plannerIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: iOS.fillSecondary },
  inspect: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  inspectValue: { fontSize: 16, color: iOS.label },
  average: { marginTop: 12, padding: 12, borderRadius: 16, backgroundColor: iOS.fillSecondary, alignItems: 'flex-end' },
})
