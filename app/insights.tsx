/**
 * Insights — the brand board's Insights screen.
 *
 *   Insights                                   (avatar)
 *   [ Day | Week | Month ]                     native segmented control
 *   ♥ Heart Rate · Average 72 bpm              line chart
 *   ☾ Sleep · 7h 24m               ↑ 12%       bar chart
 *   + blood oxygen and steps, which the band also reports
 *
 * Every figure comes from the wearer's own bracelet_readings, bucketed for
 * the chosen range. Charts are Swift Charts on iOS (NativeChart). When a
 * metric has no readings in the range the card says so instead of drawing an
 * empty axis.
 */
import { V1_SCOPE } from '../lib/v1Scope'
import React, { useCallback, useEffect, useState, useMemo } from 'react'
import { View, Pressable, RefreshControl, StyleSheet } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import {
  Screen, AppText, Footnote, Caption, Headline, iOS, Glass, Segmented, NativeChart,
  type ChartPoint,
  BarButton, Callout } from '../components/ui'
import { useAuthStore } from '../stores/authStore'
import { useInsights, renderInsight } from '../components/home/InsightsCardV1'
import { WeeklyTrendCard } from '../components/patient'
import { PatientOutlook } from '../components/common'
import { useHealthOutlook } from '../hooks'
import { adherenceSummary, missedDoses } from '../lib/meds/doses'
import { medTitle } from '../lib/meds/format'
import type { Medication, MedicationLog } from '../types/database'
import { ListSection, Row as ListRow, Body } from '../components/ui'
import { supabase } from '../lib/supabase'
import { BRAND, PLAIN, SHADOW, SYSTEM } from '../constants/design'
import { theme } from '../lib/theme'
// `t` is a local timestamp name below, so the translator is `tr` here.
import { t as tr, fmtDateTime } from '../lib/i18n'
import { useVitalsHistory } from '../hooks/useVitalsHistory'
import { WeeklySummary } from '../components/insights/WeeklySummary'
import { RANGE_LABEL_KEY, VITAL_RANGES } from '../lib/vitalsHistory'

function fmtSleep(min: number) { return tr('patient.sleepDuration', { h: Math.floor(min / 60), m: Math.round(min % 60) }) }

export default function InsightsScreen() {
  const { patient, profile } = useAuthStore()
  const [range, setRange] = useState(1)          // Week, as on the board
  const [refreshing, setRefreshing] = useState(false)
  const [adherence, setAdherence] = useState<{ taken: number; scheduled: number; missed: number } | null>(null)
  // Doses with no answer 24 h after their time, this week (16 Nov 2026 review).
  const [missed, setMissed] = useState<{ key: string; title: string; at: Date }[]>([])
  const [refreshKey, setRefreshKey] = useState(0)
  const insight = useInsights(patient?.id, refreshKey)
  const outlook = useHealthOutlook(patient)

  const load = useCallback(async () => {
    if (!patient) return
    // Documented medication adherence over the last 7 days.
    const weekAgo = new Date(Date.now() - 7 * 86400e3)
    const [{ data: meds }, { data: logs }] = await Promise.all([
      supabase.from('medications').select('*').eq('patient_id', patient.id),
      supabase.from('medication_logs').select('*').eq('patient_id', patient.id).gte('scheduled_time', weekAgo.toISOString()),
    ])
    const now = new Date()
    const tz = patient.timezone ?? undefined
    const sum = adherenceSummary((meds as Medication[]) || [], (logs as MedicationLog[]) || [], weekAgo, now, now, tz)
    setAdherence(sum.scheduled > 0 ? { taken: sum.taken, scheduled: sum.scheduled, missed: sum.missed } : null)
    setMissed(missedDoses((meds as Medication[]) || [], (logs as MedicationLog[]) || [], weekAgo, now, now, tz)
      .map((d) => ({ key: d.key, title: medTitle(d.medication), at: d.scheduled })))
  }, [patient])

  useEffect(() => { load() }, [load])

  // Reliable readings only, bucketed by the server (File 06 §3). Sleep and steps
  // accumulate through a day, so a bucket takes its largest.
  const history = useVitalsHistory(patient?.id, VITAL_RANGES[range])
  const hr = history.chart('heart_rate')
  const sys = history.chart('systolic')
  const spo2 = history.chart('spo2')
  const sleep = history.chart('sleep_minutes', 1 / 60)
  const steps = history.chart('steps')

  const hrAvg = hr.length ? Math.round(hr.reduce((a, p) => a + p.y, 0) / hr.length) : null
  const lastSleep = sleep.length ? sleep[sleep.length - 1].y * 60 : null
  const prevSleep = sleep.length > 1 ? sleep.slice(0, -1).reduce((a, p) => a + p.y * 60, 0) / (sleep.length - 1) : null
  const sleepDelta = lastSleep != null && prevSleep ? Math.round(((lastSleep - prevSleep) / prevSleep) * 100) : null

  const first = (profile?.name || '?')[0]?.toUpperCase()

  const profileButton = useMemo(
    () => <BarButton label={first} onPress={() => router.navigate('/(patient)/profile')} accessibilityLabel={tr('patient.profileA11y')} />,
    [first],
  )

  return (
    <Screen
      back
      title={tr('patient.insightsTitle')}
      ground="home"
      headerRight={profileButton}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={iOS.label}
        onRefresh={async () => { setRefreshing(true); await Promise.all([load(), history.reload()]); setRefreshKey((k) => k + 1); await outlook.refresh(); setRefreshing(false) }} />}
    >
      {/* Weekly Insights: this week's ring; its averages only at 7/7; earlier weeks */}
      <View style={{ marginBottom: 16 }}>
        <WeeklySummary patientId={patient?.id} timezone={patient?.timezone} refreshKey={refreshKey} />
      </View>

      {/* The pattern summary — the same cautious sentence as the Home card. */}
      <Glass material="thick" radius={26} border={false} style={[styles.card, SHADOW.card]}>
        <View style={{ padding: 16, gap: 6 }}>
          <Headline>{tr('ind.insightsTitle')}</Headline>
          {insight ? renderInsight(insight).map((l, i) => <Body key={i}>{l}</Body>) : <Footnote color={iOS.secondaryLabel}>{tr('loading')}</Footnote>}
          {insight?.bpRepeatedlyElevated && insight.status !== 'insufficient' ? (
            <Footnote color={iOS.label}>{tr('ind.insightBpCheck')}</Footnote>
          ) : null}
          <Callout color={iOS.secondaryLabel}>{tr('ind.insightsSourceNote')}</Callout>
        </View>
      </Glass>

      <Segmented options={VITAL_RANGES.map((r) => tr(RANGE_LABEL_KEY[r]))} selectedIndex={range} onChange={setRange} style={{ marginBottom: 16 }} />

      <MetricCard
        icon="heart" tint={BRAND.indigo} title={tr('patient.heartRate')}
        subtitle={hrAvg != null ? tr('patient.insightsAvgBpm', { value: hrAvg }) : tr('patient.insightsNoHr')}
        data={hr} type="line"
      />
      <MetricCard
        icon="pulse" tint={SYSTEM.red} title={tr('ind.vitalBloodPressure')}
        subtitle={sys.length ? tr('ind.insightsAvgSys', { value: Math.round(sys.reduce((a, p) => a + p.y, 0) / sys.length) }) : tr('ind.insightsNoBp')}
        data={sys} type="line"
      />
      <MetricCard
        icon="moon" tint={PLAIN.tint} title={tr('patient.sleep')}
        subtitle={lastSleep != null ? fmtSleep(lastSleep) : tr('patient.insightsNoSleep')}
        badge={sleepDelta != null && sleepDelta !== 0 ? sleepDelta : undefined}
        data={sleep} type="bar"
      />
      <MetricCard
        icon="water" tint={theme.status.teal} title={tr('patient.bloodOxygen')}
        subtitle={spo2.length ? tr('patient.insightsAvgPct', { value: Math.round(spo2.reduce((a, p) => a + p.y, 0) / spo2.length) }) : tr('patient.insightsNoOxygen')}
        data={spo2} type="line"
      />
      <MetricCard
        icon="walk" tint={SYSTEM.orange} title={tr('patient.steps')}
        subtitle={steps.length ? tr('patient.insightsStepsRecent', { value: Math.round(steps[steps.length - 1].y).toLocaleString('en-US') }) : tr('patient.insightsNoSteps')}
        data={steps} type="bar"
      />

      {/* Documented medication adherence — confirmations, not proof of intake. */}
      <ListSection header={tr('ind.insightsMedsHeader')} footer={tr('ind.insightsMedsFooter')}>
        <ListRow
          label={adherence ? tr('ind.insightsMedsLine', { taken: adherence.taken, scheduled: adherence.scheduled, missed: adherence.missed }) : tr('ind.insightsMedsNone')}
          icon="medical-outline"
          onPress={() => router.push('/medical/medications' as any)}
        />
      </ListSection>

      {/* Missed this week: each dose with no answer within 24 hours, newest first. */}
      {missed.length ? (
        <ListSection header={tr('ind.insightsMissedHeader')}>
          {missed.slice(0, 14).map((d) => (
            <ListRow key={d.key} label={d.title} subtitle={`${fmtDateTime(d.at, { weekday: 'short', hour: 'numeric', minute: '2-digit' })} · ${tr('med.histMissed')}`}
              icon="close-circle-outline" />
          ))}
        </ListSection>
      ) : null}

      {/* Moved here from Home: the week's trend and the gentle outlook. */}
      <View style={{ marginTop: 20, gap: 20 }}>
        <WeeklyTrendCard patient={patient} />
        {V1_SCOPE.predictiveInsights ? <PatientOutlook forecast={outlook.forecast} loading={outlook.loading} /> : null}
      </View>

      <View style={{ marginTop: 20 }}>
        <ListSection>
          <ListRow label={tr('home.care')} subtitle={tr('home.careSubtitle')} icon="heart-outline" onPress={() => router.push('/care')} />
        </ListSection>
      </View>
    </Screen>
  )
}

function MetricCard({
  icon, tint, title, subtitle, badge, data, type,
}: {
  icon: keyof typeof Ionicons.glyphMap
  tint: string
  title: string
  subtitle: string
  badge?: number
  data: ChartPoint[]
  type: 'line' | 'bar'
}) {
  return (
    <Glass material="thick" radius={26} border={false} style={[styles.card, SHADOW.card]}>
      <View style={{ padding: 16 }}>
        <View style={styles.head}>
          <View style={[styles.disc, { backgroundColor: `${tint}22` }]}>
            <Ionicons name={icon} size={17} color={tint} />
          </View>
          <View style={{ flex: 1, marginStart: 10 }}>
            <Headline>{title}</Headline>
            <Footnote color={iOS.secondaryLabel}>{subtitle}</Footnote>
          </View>
          {badge != null ? (
            <View style={styles.badge}>
              <Ionicons name={badge > 0 ? 'arrow-up' : 'arrow-down'} size={12}
                color={badge > 0 ? theme.status.greenText : SYSTEM.red} />
              <Caption weight="700" color={badge > 0 ? theme.status.greenText : SYSTEM.red} style={{ marginStart: 2 }}>
                {Math.abs(badge)}%
              </Caption>
            </View>
          ) : null}
        </View>
        {data.length ? (
          <NativeChart data={data} type={type} height={type === 'bar' ? 140 : 160} style={{ marginTop: 12 }} />
        ) : (
          <View style={styles.empty}>
            <Callout color={iOS.tertiaryLabel}>{tr('patient.insightsEmptyChart')}</Callout>
          </View>
        )}
      </View>
    </Glass>
  )
}

const styles = StyleSheet.create({
  avatar: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  card: { marginBottom: 14 },
  head: { flexDirection: 'row', alignItems: 'center' },
  disc: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  badge: { flexDirection: 'row', alignItems: 'center' },
  empty: { height: 80, alignItems: 'center', justifyContent: 'center' },
})
