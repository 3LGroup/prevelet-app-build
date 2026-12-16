import React, { useEffect, useState, useCallback } from 'react'
import { View, Dimensions, StyleSheet } from 'react-native'
import { LineChart } from 'react-native-chart-kit'
import { Ionicons } from '@expo/vector-icons'
import { Card, Headline, Body, Footnote, SecondaryText, iOS, iOSRadius as radius } from '../ui'
import { supabase } from '../../lib/supabase'
import { glucoseStatus, resolveThresholds } from '../../lib/glucose'
import type { GlucoseReading, GlucoseSettings } from '../../types/database'
import type { GlucoseSourceKind } from '../../lib/glucose/sources'
import { CHART_DIRECTION, WEB_LTR } from '../../lib/direction'
import { PLAIN, tintAlpha } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t as tr, fmtTime } from '../../lib/i18n'

interface Props {
  patientId: string
  /**
   * ONE source (founder, 6 Dec 2026: the three sources' trends and averages are kept
   * apart). There is no time in range here: TIR / TBR / TAR are CGM only and counted
   * over time (lib/glucose/cgm.ts), never over a mix of readings.
   */
  source: GlucoseSourceKind
  hours?: number
}

const CHART_WIDTH = Math.min(Dimensions.get('window').width - 60, 500)
const CHART_HEIGHT = 190

export function GlucoseHistoryChart({ patientId, source, hours = 24 }: Props) {
  const [readings, setReadings] = useState<GlucoseReading[]>([])
  const [settings, setSettings] = useState<GlucoseSettings | null>(null)
  const [loading, setLoading] = useState(true)

  const fetchData = useCallback(async () => {
    setLoading(true)
    try {
      const cutoff = new Date()
      cutoff.setHours(cutoff.getHours() - hours)
      const [{ data }, { data: s }] = await Promise.all([
        // Newest first, so a busy CGM day keeps its latest readings; drawn oldest first.
        supabase.from('glucose_readings').select('*').eq('patient_id', patientId).eq('reading_type', source)
          .gte('measured_at', cutoff.toISOString()).order('measured_at', { ascending: false }).limit(300),
        supabase.from('glucose_settings').select('*').eq('patient_id', patientId).maybeSingle(),
      ])
      setReadings(((data as GlucoseReading[]) || []).slice().reverse())
      setSettings(s as GlucoseSettings | null)
    } finally {
      setLoading(false)
    }
  }, [patientId, source, hours])

  useEffect(() => { fetchData() }, [fetchData])

  const t = resolveThresholds(settings)
  const values = readings.map((r) => r.value_mgdl)
  const avg = values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null
  const lows = readings.filter((r) => glucoseStatus(r.value_mgdl, settings) === 'low' || glucoseStatus(r.value_mgdl, settings) === 'urgent_low').length
  const highs = readings.filter((r) => glucoseStatus(r.value_mgdl, settings) === 'high' || glucoseStatus(r.value_mgdl, settings) === 'urgent_high').length
  const span = hours >= 48 ? tr('rec.lastDaysShort', { days: Math.round(hours / 24) }) : tr('common.lastHoursShort', { hours })

  // sample to ~12 points
  const maxPoints = 12
  const step = readings.length > maxPoints ? Math.floor(readings.length / maxPoints) : 1
  const sampled = readings.filter((_, i) => i % step === 0).slice(-maxPoints)
  const labels = sampled.map((r) => fmtTime(r.measured_at, { hour: 'numeric', hour12: true }))
  const data = sampled.map((r) => r.value_mgdl)

  const chartConfig = {
    backgroundGradientFrom: PLAIN.card,
    backgroundGradientTo: PLAIN.card,
    backgroundGradientFromOpacity: 0,
    backgroundGradientToOpacity: 0,
    decimalPlaces: 0,
    color: (o = 1) => tintAlpha(o, theme.brand.ink), // Deep Indigo line
    labelColor: () => PLAIN.secondaryLabel,
    propsForDots: { r: '4', strokeWidth: '2', stroke: iOS.tint }, // Indigo dots
    propsForBackgroundLines: { strokeDasharray: '4', stroke: iOS.separator },
  }

  if (loading) {
    return (
      <Card>
        <View style={styles.centerPad}>
          <SecondaryText>{tr('common.loadingGlucoseHistory')}</SecondaryText>
        </View>
      </Card>
    )
  }
  if (readings.length === 0) {
    return (
      <Card>
        <View style={styles.centerPad}>
          <View style={styles.emptyIcon}>
            <Ionicons name="water-outline" size={24} color={iOS.secondaryLabel} />
          </View>
          <SecondaryText center>{tr('rec.glucoseSourceNone')}</SecondaryText>
        </View>
      </Card>
    )
  }

  return (
    <Card>
      <View style={styles.header}>
        <Headline>{tr('common.glucoseHistory')}</Headline>
        <Footnote color={iOS.secondaryLabel}>{span}</Footnote>
      </View>

      {/* Charts never mirror: a trend line reads left-to-right as
          time-forward in both RTL and LTR (Phase 8). */}
      {labels.length > 1 ? (
        <View {...WEB_LTR} style={[styles.chartWrap, CHART_DIRECTION]}>
          <LineChart
            data={{ labels: labels.length > 6 ? labels.filter((_, i) => i % 2 === 0) : labels, datasets: [{ data, strokeWidth: 2 }] }}
            width={CHART_WIDTH} height={CHART_HEIGHT} chartConfig={chartConfig} bezier
            style={{ borderRadius: radius.card }} withInnerLines withOuterLines={false} withVerticalLines={false} segments={4} fromZero={false}
          />
        </View>
      ) : (
        <View style={styles.needMore}>
          <SecondaryText>{tr('common.needTwoReadingsToChart')}</SecondaryText>
        </View>
      )}

      <View style={styles.statsRow}>
        <View style={[styles.stat, styles.statNeutral]}>
          <Footnote color={iOS.secondaryLabel} style={styles.statLabel}>{tr('rec.glucoseReadingsStat')}</Footnote>
          <Body weight="700">{readings.length}</Body>
        </View>
        <View style={[styles.stat, styles.statNeutral]}>
          <Footnote color={iOS.secondaryLabel} style={styles.statLabel}>{tr('common.average')}</Footnote>
          <Body weight="700">{avg ?? '--'}</Body>
        </View>
        <View style={[styles.stat, styles.statAmber]}>
          <Footnote color={iOS.secondaryLabel} style={styles.statLabel}>{tr('common.lowsHighs')}</Footnote>
          <Body weight="700" color={iOS.link}>{lows}/{highs}</Body>
        </View>
      </View>
      <Footnote color={iOS.secondaryLabel} center style={styles.footerNote}>
        {readings.length === 1
          ? tr('common.targetRangeOneReading', { low: t.low, high: t.high })
          : tr('common.targetRangeReadings', { low: t.low, high: t.high, n: readings.length })}
      </Footnote>
    </Card>
  )
}

export default GlucoseHistoryChart

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  centerPad: { paddingVertical: 32, alignItems: 'center' },
  emptyIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: iOS.fillSecondary, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  chartWrap: { alignItems: 'center', marginLeft: -16 },
  needMore: { paddingVertical: 24, alignItems: 'center' },
  statsRow: { flexDirection: 'row', marginTop: 16, gap: 8 },
  stat: { flex: 1, borderRadius: radius.row, padding: 12, alignItems: 'center' },
  statNeutral: { backgroundColor: iOS.fillSecondary },
  statAmber: { backgroundColor: theme.status.amberWash },
  statLabel: { marginBottom: 4 },
  footerNote: { marginTop: 12 },
})
