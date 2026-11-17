/**
 * Weekly Insights on the Insights screen (founder's handoff, 15 Nov 2026):
 * "Current week averages withheld until 7/7; previously completed weeks
 * viewable", "Display informational trends and last-week comparison".
 *
 * A week is Sunday to Saturday on the person's clock, and a day counts when
 * the band recorded something reliable (lib/insights/weekly.ts). The current
 * week shows its ring and, only at 7/7, its averages against the week before.
 * Earlier complete weeks open from Past Weeks. Directions are plain words
 * (Increased / Decreased / No Change), never a verdict, and the card says
 * "Informational trends only".
 */
import React, { useCallback, useEffect, useState } from 'react'
import { View, Pressable, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Card, AppText, Body, Footnote, Headline, iOS } from '../ui'
import { WeeklyRing } from '../ui/WeeklyRing'
import { supabase } from '../../lib/supabase'
import { theme } from '../../lib/theme'
import { t, fmtDate } from '../../lib/i18n'
import {
  safeZone, weekStart, weekSummaries, compareWeeks, type WeekStats, type WeeklyRow, type Change,
} from '../../lib/insights/weekly'

const WEEKS = 5 // this week + 4 before: at most 840 hour buckets, under the API's 1,000-row cap

function useWeeks(patientId: string | undefined, timezone: string | null | undefined, refreshKey?: number) {
  const tz = safeZone(timezone)
  const [weeks, setWeeks] = useState<WeekStats[] | null>(null)
  const load = useCallback(async () => {
    if (!patientId) return
    const now = new Date()
    let since = weekStart(now, tz)
    for (let i = 1; i < WEEKS; i++) since = weekStart(new Date(since.getTime() - 1), tz)
    const { data, error } = await supabase.rpc('vitals_history', {
      p_patient: patientId, p_since: since.toISOString(), p_bucket: '1 hour', p_origin: since.toISOString(),
    })
    if (error) console.warn('[weekly-summary] not loaded:', error.message)
    setWeeks(weekSummaries((data as WeeklyRow[]) ?? [], now, tz, WEEKS))
  }, [patientId, tz])
  useEffect(() => { load() }, [load, refreshKey])
  return weeks
}

const CHANGE_KEY: Record<Change, string> = {
  increased: 'ind.wiIncreased', decreased: 'ind.wiDecreased', unchanged: 'ind.wiUnchanged',
}

const range = (w: WeekStats) => `${fmtDate(w.start)} – ${fmtDate(w.end)}`

/** One week's averages, each against the week before it. */
function Averages({ week, before }: { week: WeekStats; before: WeekStats | undefined }) {
  const a = week.avg, b = before?.avg
  const rows: { label: string; value: string | null; change: Change | null }[] = [
    { label: t('ind.vitalHeartRate'), value: a.hr != null ? `${Math.round(a.hr)} bpm` : null, change: compareWeeks(a.hr, b?.hr ?? null) },
    { label: t('ind.vitalBloodPressure'),
      value: a.sys != null ? `${Math.round(a.sys)}${a.dia != null ? `/${Math.round(a.dia)}` : ''} mmHg` : null,
      change: compareWeeks(a.sys, b?.sys ?? null) },
    { label: t('ind.vitalOxygen'), value: a.spo2 != null ? `${Math.round(a.spo2)}%` : null, change: compareWeeks(a.spo2, b?.spo2 ?? null) },
    { label: t('ind.vitalSleep'),
      value: a.sleep != null ? t('ind.wiSleepAvg', { h: Math.floor(a.sleep / 60), m: Math.round(a.sleep % 60) }) : null,
      change: compareWeeks(a.sleep, b?.sleep ?? null) },
    { label: t('ind.vitalActivity'),
      value: a.steps != null ? t('ind.wiStepsAvg', { n: Math.round(a.steps).toLocaleString('en-US') }) : null,
      change: compareWeeks(a.steps, b?.steps ?? null) },
  ]
  return (
    <View style={{ marginTop: 10 }}>
      <AppText weight="600" style={styles.colHead}>{t('ind.wiWeeklyAverage')} · {t('ind.wiComparison')}</AppText>
      {rows.map((r) => (
        <View key={r.label} style={styles.avgRow} accessible
          accessibilityLabel={`${r.label}: ${r.value ?? t('ind.wiNotEnough')}${r.value && r.change ? `, ${t(CHANGE_KEY[r.change])}` : ''}`}>
          <Body style={{ flex: 1 }}>{r.label}</Body>
          <View style={{ alignItems: 'flex-end' }}>
            <AppText weight="600" style={{ fontSize: 16, color: iOS.label }}>{r.value ?? '—'}</AppText>
            <Footnote color={iOS.secondaryLabel}>
              {r.value ? (r.change ? t(CHANGE_KEY[r.change]) : '') : t('ind.wiNotEnough')}
            </Footnote>
          </View>
        </View>
      ))}
    </View>
  )
}

export function WeeklySummary({ patientId, timezone, refreshKey }: {
  patientId: string | undefined
  timezone?: string | null
  refreshKey?: number
}) {
  const weeks = useWeeks(patientId, timezone, refreshKey)
  const [openWeek, setOpenWeek] = useState<number | null>(null)
  const [showPast, setShowPast] = useState(false)
  if (!weeks) {
    return <Card><Headline>{t('ind.wiTitle')}</Headline><Footnote color={iOS.secondaryLabel}>{t('loading')}</Footnote></Card>
  }
  const current = weeks[0]
  const past = weeks.slice(1).map((w, i) => ({ w, i: i + 1 })).filter((x) => x.w.complete)

  return (
    <Card>
      <Headline accessibilityRole="header">{t('ind.wiTitle')}</Headline>

      {/* This week: the ring, and the averages only at 7/7 */}
      <View style={styles.current}>
        <WeeklyRing days={current.days} />
        <View style={{ flex: 1, gap: 2 }}>
          <AppText weight="600" style={{ fontSize: 14, color: iOS.label }}>{t('ind.wiCurrentWeek')} · {range(current)}</AppText>
          <Footnote color={iOS.secondaryLabel}>{t('ind.wiCompletedDays')}: {current.days}/7</Footnote>
          <Body>{current.complete ? t('ind.weeklyReady') : t('ind.weeklyInProgress')}</Body>
          {!current.complete ? <Footnote color={iOS.secondaryLabel}>{t('ind.weeklyUnlock')}</Footnote> : null}
        </View>
      </View>
      {current.complete ? <Averages week={current} before={weeks[1]} /> : null}

      {/* Earlier complete weeks stay viewable */}
      <Pressable onPress={() => setShowPast((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: showPast }}
        aria-expanded={showPast} style={styles.link}>
        <AppText variant="subhead" weight="600" color={theme.brand.tintText} style={{ flex: 1 }}>
          {t(past.length === 1 && past[0].i === 1 ? 'ind.wiViewPrevious' : 'ind.wiViewPast')}
        </AppText>
        <Ionicons name={showPast ? 'chevron-up' : 'chevron-down'} size={16} color={theme.brand.tintText} />
      </Pressable>
      {showPast ? (
        past.length === 0 ? (
          <Footnote color={iOS.secondaryLabel}>{t('ind.wiNoPast')}</Footnote>
        ) : past.map(({ w, i }) => (
          <View key={i} style={styles.pastWeek}>
            <Pressable onPress={() => setOpenWeek(openWeek === i ? null : i)} accessibilityRole="button"
              accessibilityState={{ expanded: openWeek === i }} aria-expanded={openWeek === i} style={styles.pastHead}>
              <Body weight="600" style={{ flex: 1 }}>{i === 1 ? t('ind.wiPreviousWeek') : range(w)}</Body>
              <Footnote color={iOS.secondaryLabel}>7/7</Footnote>
              <Ionicons name={openWeek === i ? 'chevron-up' : 'chevron-down'} size={16} color={iOS.secondaryLabel} />
            </Pressable>
            {openWeek === i ? <Averages week={w} before={weeks[i + 1]} /> : null}
          </View>
        ))
      ) : null}

      <Footnote color={iOS.secondaryLabel} style={{ marginTop: 10 }}>{t('ind.wiInformational')}</Footnote>
    </Card>
  )
}

const styles = StyleSheet.create({
  current: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 12 },
  colHead: { fontSize: 12, color: iOS.secondaryLabel, marginBottom: 4 },
  avgRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator,
  },
  link: { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginTop: 8 },
  pastWeek: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  pastHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
})
