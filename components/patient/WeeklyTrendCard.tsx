import React from 'react'
import { View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Card, iOS, Subhead, Body, Footnote } from '../ui'
import { useWeeklyTrend } from '../../hooks/useWeeklyTrend'
import type { MetricTrend } from '../../lib/trend-engine'
import type { Patient } from '../../types/database'
import { t } from '../../lib/i18n'

/**
 * lib/trend-engine writes its patient lines in English (they are shared with
 * the caregiver side); translate the known ones at display time, and show any
 * other line as written.
 */
const TREND_TEXT: Record<string, string> = {
  'One of your readings has been drifting this week.': 'home.trendOneDrifting',
  'A few of your readings have been drifting this week.': 'home.trendFewDrifting',
  'Your readings are trending nicely this week.': 'home.trendImproving',
  'Your readings have been steady this week.': 'home.trendSteady',
  'Your oxygen levels have improved this week.': 'home.hintOxygenImproved',
  'Your oxygen levels have dipped a little this week.': 'home.hintOxygenDipped',
  'Your blood pressure has been creeping up this week.': 'home.hintBpRising',
  'Your blood pressure has settled this week.': 'home.hintBpSettled',
  "You've been running a little warm this week.": 'home.hintTempWarm',
  'Your temperature has settled this week.': 'home.hintTempSettled',
  'Your heart rate has been more unsettled this week.': 'home.hintHrUnsettled',
  'Your heart rate has steadied this week.': 'home.hintHrSteadied',
}
const trendText = (s: string) => (TREND_TEXT[s] ? t(TREND_TEXT[s]) : s)

function metricIcon(m: MetricTrend): keyof typeof Ionicons.glyphMap {
  if (m.key === 'spo2') return 'trending-down-outline'
  if (m.key === 'heart_rate') return 'pulse-outline'
  return 'trending-up-outline'
}

/**
 * Patient view: "This week's trend" — plain-language, no raw numbers. Self-hides
 * until there's enough data to judge. When a metric drifts the wrong way it lists
 * it and nudges toward a doctor consult (the hook also alerts the caregiver).
 */
export function WeeklyTrendCard({ patient }: { patient: Patient | null }) {
  const { trend } = useWeeklyTrend({ patient, emitAlerts: true })
  if (!trend || trend.overall === 'insufficient') return null

  const concerning = trend.hasConcerningTrend
  const color = concerning ? iOS.amber : trend.overall === 'improving' ? iOS.green : iOS.secondaryLabel
  const headerIcon: keyof typeof Ionicons.glyphMap = concerning
    ? 'alert-circle-outline'
    : trend.overall === 'improving'
      ? 'trending-up-outline'
      : 'pulse-outline'

  return (
    <Card>
      <View className="flex-row items-center mb-1">
        <Ionicons name={headerIcon} size={17} color={color} />
        <Subhead weight="600" style={{ marginStart: 8 }}>{t('home.thisWeeksTrend')}</Subhead>
      </View>
      <Body weight="600" color={color} style={{ fontSize: 17 }}>
        {trendText(trend.summary)}
      </Body>

      {concerning && (
        <View style={{ marginTop: 8, gap: 6 }}>
          {trend.concerning.map((m) => (
            <View key={m.key} className="flex-row items-center">
              <Ionicons name={metricIcon(m)} size={15} color={iOS.amber} />
              <Footnote color={iOS.label} style={{ marginStart: 8, flex: 1 }}>{trendText(m.patientHint)}</Footnote>
            </View>
          ))}
          <Footnote color={iOS.secondaryLabel} style={{ marginTop: 2 }}>
            {t('home.chatWithDoctor')}
          </Footnote>
        </View>
      )}
    </Card>
  )
}

export default WeeklyTrendCard
