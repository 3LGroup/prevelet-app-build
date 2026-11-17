import React, { useEffect, useState, useCallback } from 'react'
import { View, Dimensions, StyleSheet } from 'react-native'
import { LineChart } from 'react-native-chart-kit'
import { Ionicons } from '@expo/vector-icons'
import { Card, Headline, Body, Footnote, SecondaryText, iOS, iOSRadius as radius } from '../ui'
import { supabase } from '../../lib/supabase'
import { glucoseStatus, resolveThresholds } from '../../lib/glucose'
import type { GlucoseReading, GlucoseSettings } from '../../types/database'
import { CHART_DIRECTION } from '../../lib/direction'
import { PLAIN, tintAlpha } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t as tr, fmtTime } from '../../lib/i18n'

interface Props {
  patientId: string
  hours?: number
}

const CHART_WIDTH = Math.min(Dimensions.get('window').width - 60, 500)
const CHART_HEIGHT = 190

export function GlucoseHistoryChart({ patientId, hours = 24 }: Props) {
  const [readings, setReadings] = useState<GlucoseReading[]>([])
  const [settings, setSettings] = useState<GlucoseSettings | null>(null)
  const [loading, setLoading] = useState(true)

  const fetchData = useCallback(async () => {
    setLoading(true)
    try {
      const cutoff = new Date()
      cutoff.setHours(cutoff.getHours() - hours)
      const [{ data }, { data: s }] = await Promise.all([
        supabase.from('glucose_readings').select('*').eq('patient_id', patientId)
          .gte('measured_at', cutoff.toISOString()).order('measured_at', { ascending: true }).limit(200),
        supabase.from('glucose_settings').select('*').eq('patient_id', patientId).maybeSingle(),
      ])
      setReadings((data as GlucoseReading[]) || [])
      setSettings(s as GlucoseSettings | null)
    } finally {
      setLoading(false)
    }
  }, [patientId, hours])

  useEffect(() => { fetchData() }, [fetchData])

  const t = resolveThresholds(settings)
  const values = readings.map((r) => r.value_mgdl)
  const inRange = readings.filter((r) => glucoseStatus(r.value_mgdl, settings) === 'in_range').length
  const tir = readings.length ? Math.round((inRange / readings.length) * 100) : 0
  const avg = values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null
  const lows = readings.filter((r) => r.value_mgdl < t.low).length
  const highs = readings.filter((r) => r.value_mgdl > t.high).length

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
          <SecondaryText center>{tr('common.noGlucoseDataLastHours', { hours })}</SecondaryText>
        </View>
      </Card>
    )
  }

  return (
    <Card>
      <View style={styles.header}>
        <Headline>{tr('common.glucoseHistory')}</Headline>
        <Footnote color={iOS.secondaryLabel}>{tr('common.lastHoursShort', { hours })}</Footnote>
      </View>

      {/* Charts never mirror: a trend line reads left-to-right as
          time-forward in both RTL and LTR (Phase 8). */}
      {labels.length > 1 ? (
        <View style={[styles.chartWrap, CHART_DIRECTION]}>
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
        <View style={[styles.stat, styles.statGreen]}>
          <Footnote color={iOS.secondaryLabel} style={styles.statLabel}>{tr('common.timeInRange')}</Footnote>
          <Body weight="700" color={theme.status.greenText}>{tir}%</Body>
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
  statGreen: { backgroundColor: theme.status.greenWash },
  statNeutral: { backgroundColor: iOS.fillSecondary },
  statAmber: { backgroundColor: theme.status.amberWash },
  statLabel: { marginBottom: 4 },
  footerNote: { marginTop: 12 },
})
