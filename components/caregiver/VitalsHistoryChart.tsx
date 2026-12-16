import React, { useEffect, useState, useCallback } from 'react'
import { View, Dimensions, Pressable, StyleSheet } from 'react-native'
import { LineChart } from 'react-native-chart-kit'
import { Ionicons } from '@expo/vector-icons'
import { iOS, radius } from '../ui/ios'
import { Headline, Footnote, Caption, AppText } from '../ui/Text'
import { Card } from '../ui/card'
import { supabase } from '../../lib/supabase'
import type { BraceletReading } from '../../types/database'
import { CHART_DIRECTION, WEB_LTR } from '../../lib/direction'
import { PLAIN, tintAlpha } from '../../constants/design'
import { t, fmtTime } from '../../lib/i18n'

interface VitalsHistoryChartProps {
  patientId: string
  hours?: number // How many hours of history to show (default: 24)
}

const CHART_WIDTH = Math.min(Dimensions.get('window').width - 76, 480)
const CHART_HEIGHT = 180

export function VitalsHistoryChart({ patientId, hours = 24 }: VitalsHistoryChartProps) {
  const [readings, setReadings] = useState<BraceletReading[]>([])
  const [loading, setLoading] = useState(true)
  const [activeChart, setActiveChart] = useState<'heartRate' | 'temperature' | 'bloodPressure'>('heartRate')

  const fetchReadings = useCallback(async () => {
    setLoading(true)
    try {
      const cutoffTime = new Date()
      cutoffTime.setHours(cutoffTime.getHours() - hours)

      const { data, error } = await supabase
        .from('bracelet_readings')
        .select('*')
        .eq('patient_id', patientId)
        .eq('quality', 'reliable')
        .gte('timestamp', cutoffTime.toISOString())
        .order('timestamp', { ascending: true })
        .limit(100) // Limit data points for performance

      if (error) {
        console.error('Failed to fetch vitals history:', error)
        return
      }

      setReadings(data || [])
    } catch (error) {
      console.error('Error fetching vitals:', error)
    } finally {
      setLoading(false)
    }
  }, [patientId, hours])

  useEffect(() => {
    fetchReadings()
  }, [fetchReadings])

  // Process data for charts
  const processChartData = useCallback(() => {
    if (readings.length === 0) {
      return {
        labels: [],
        heartRateData: [],
        temperatureData: [],
      }
    }

    // Sample data points if too many (max ~12 for readability)
    const maxPoints = 12
    const step = readings.length > maxPoints ? Math.floor(readings.length / maxPoints) : 1
    const sampledReadings = readings.filter((_, i) => i % step === 0).slice(-maxPoints)

    const labels = sampledReadings.map((r) => {
      const date = new Date(r.timestamp)
      return fmtTime(date, { hour: 'numeric', minute: '2-digit', hour12: true })
    })

    // Filter out null values and create arrays
    const heartRateData = sampledReadings.map((r) => r.heart_rate ?? 0)
    const temperatureData = sampledReadings.map((r) => r.body_temperature ?? 36.5)
    const systolicData = sampledReadings.map((r) => r.systolic ?? 120)

    return { labels, heartRateData, temperatureData, systolicData }
  }, [readings])

  const { labels, heartRateData, temperatureData, systolicData } = processChartData()

  const bloodPressureChartConfig = {
    backgroundColor: iOS.card,
    backgroundGradientFrom: PLAIN.card,
    backgroundGradientTo: PLAIN.card,
    backgroundGradientFromOpacity: 0,
    backgroundGradientToOpacity: 0,
    decimalPlaces: 0,
    color: (opacity = 1) => tintAlpha(opacity),
    labelColor: () => PLAIN.secondaryLabel,
    style: { borderRadius: radius.card },
    propsForDots: { r: '4', strokeWidth: '2', stroke: iOS.navy },
    propsForBackgroundLines: { strokeDasharray: '4', stroke: iOS.separator },
  }
  const validSys = readings.filter((r) => r.systolic != null).map((r) => r.systolic!)
  const validDia = readings.filter((r) => r.diastolic != null).map((r) => r.diastolic!)
  const bpStats = validSys.length > 0 ? {
    sysAvg: Math.round(validSys.reduce((a, b) => a + b, 0) / validSys.length),
    diaAvg: validDia.length ? Math.round(validDia.reduce((a, b) => a + b, 0) / validDia.length) : 0,
    sysMax: Math.max(...validSys),
    sysMin: Math.min(...validSys),
  } : null

  // Chart configuration
  const heartRateChartConfig = {
    backgroundColor: iOS.card,
    backgroundGradientFrom: PLAIN.card,
    backgroundGradientTo: PLAIN.card,
    backgroundGradientFromOpacity: 0,
    backgroundGradientToOpacity: 0,
    decimalPlaces: 0,
    // Periwinkle — the brand's designated chart colour. A per-metric hue
    // here would spend systemRed on 'this is a heart rate', and systemRed
    // has to keep meaning escalation.
    color: (opacity = 1) => tintAlpha(opacity),
    labelColor: () => PLAIN.secondaryLabel,
    style: { borderRadius: radius.card },
    propsForDots: { r: '4', strokeWidth: '2', stroke: iOS.periwinkle },
    propsForBackgroundLines: { strokeDasharray: '4', stroke: iOS.separator },
  }

  const temperatureChartConfig = {
    backgroundColor: iOS.card,
    backgroundGradientFrom: PLAIN.card,
    backgroundGradientTo: PLAIN.card,
    backgroundGradientFromOpacity: 0,
    backgroundGradientToOpacity: 0,
    decimalPlaces: 1,
    color: (opacity = 1) => tintAlpha(opacity),
    labelColor: () => PLAIN.secondaryLabel,
    style: { borderRadius: radius.card },
    propsForDots: { r: '4', strokeWidth: '2', stroke: iOS.periwinkle },
    propsForBackgroundLines: { strokeDasharray: '4', stroke: iOS.separator },
  }

  // Get stats
  const validHeartRates = readings.filter((r) => r.heart_rate !== null).map((r) => r.heart_rate!)
  const validTemperatures = readings.filter((r) => r.body_temperature !== null).map((r) => r.body_temperature!)

  const heartRateStats = validHeartRates.length > 0 ? {
    min: Math.min(...validHeartRates),
    max: Math.max(...validHeartRates),
    avg: Math.round(validHeartRates.reduce((a, b) => a + b, 0) / validHeartRates.length),
  } : null

  const temperatureStats = validTemperatures.length > 0 ? {
    min: Math.min(...validTemperatures).toFixed(1),
    max: Math.max(...validTemperatures).toFixed(1),
    avg: (validTemperatures.reduce((a, b) => a + b, 0) / validTemperatures.length).toFixed(1),
  } : null

  if (loading) {
    return (
      <Card>
        <View style={styles.emptyState}>
          <View style={styles.emptyIcon}>
            <Ionicons name="hourglass-outline" size={22} color={iOS.secondaryLabel} />
          </View>
          <Footnote color={iOS.secondaryLabel}>{t('cgc.loadingVitalsHistory')}</Footnote>
        </View>
      </Card>
    )
  }

  if (readings.length === 0) {
    return (
      <Card>
        <View style={styles.emptyState}>
          <View style={styles.emptyIcon}>
            <Ionicons name="pulse-outline" size={22} color={iOS.secondaryLabel} />
          </View>
          <Footnote color={iOS.secondaryLabel} center>
            {t('cgc.noVitalsForHours', { hours })}
          </Footnote>
        </View>
      </Card>
    )
  }

  const Tab = ({ id, icon, label, color }: { id: typeof activeChart; icon: keyof typeof Ionicons.glyphMap; label: string; color: string }) => {
    const active = activeChart === id
    return (
      <Pressable onPress={() => setActiveChart(id)} hitSlop={{ top: 5, bottom: 5 }} accessibilityRole="tab" accessibilityState={{ selected: active }}
        accessibilityLabel={label} style={[styles.tab, active ? styles.tabActive : null]}>
        <Ionicons name={icon} size={17} color={active ? color : iOS.secondaryLabel} />
        <AppText variant="footnote" weight="600" color={active ? color : iOS.secondaryLabel} style={{ marginStart: 6 }}>
          {label}
        </AppText>
      </Pressable>
    )
  }

  // A stat tile is a READING, not a state: it sits on systemFill and prints
  // in the label colour. Tinting it by metric is what made a normal heart
  // rate look like an alert.
  const StatTile = ({ label, value, unit, color }: { label: string; value: string | number; unit: string; color: string }) => (
    <View style={[styles.statTile, { backgroundColor: iOS.fill }]}>
      <Caption color={iOS.secondaryLabel}>{label}</Caption>
      <AppText variant="headline" weight="700" color={color}>{value}</AppText>
      <Caption color={iOS.secondaryLabel}>{unit}</Caption>
    </View>
  )

  return (
    <Card>
      <View style={styles.header}>
        <Headline color={iOS.label}>{t('cgc.vitalsHistory')}</Headline>
        <Footnote color={iOS.secondaryLabel}>{t('cgc.lastHours', { hours })}</Footnote>
      </View>

      {/* Chart Toggle */}
      <View style={styles.tabsRow}>
        <Tab id="heartRate" icon="heart" label={t('cgc.heartRate')} color={iOS.tint} />
        <Tab id="temperature" icon="thermometer" label={t('cgc.temperature')} color={iOS.tint} />
        <Tab id="bloodPressure" icon="fitness" label={t('cgc.bpShort')} color={iOS.navy} />
      </View>

      {/* Chart */}
      {/* Charts never mirror: a trend line reads left-to-right as
          time-forward in both RTL and LTR (Phase 8). */}
      {labels.length > 1 ? (
        <View {...WEB_LTR} style={[{ alignItems: 'center', marginLeft: -16 }, CHART_DIRECTION]}>
          <LineChart
            data={{
              labels: labels.length > 6 ? labels.filter((_, i) => i % 2 === 0) : labels,
              datasets: [
                {
                  data: (activeChart === 'heartRate' ? heartRateData : activeChart === 'bloodPressure' ? systolicData : temperatureData) as number[],
                  strokeWidth: 2,
                },
              ],
            }}
            width={CHART_WIDTH}
            height={CHART_HEIGHT}
            chartConfig={(activeChart === 'heartRate' ? heartRateChartConfig : activeChart === 'bloodPressure' ? bloodPressureChartConfig : temperatureChartConfig) as any}
            bezier
            style={{ borderRadius: radius.card }}
            withInnerLines
            withOuterLines={false}
            withVerticalLines={false}
            withHorizontalLabels
            withVerticalLabels
            segments={4}
            fromZero={false}
          />
        </View>
      ) : (
        <View style={styles.emptyState}>
          <Footnote color={iOS.secondaryLabel} center>{t('cgc.needTwoReadings')}</Footnote>
        </View>
      )}

      {/* Stats */}
      <View style={styles.statsRow}>
        {activeChart === 'heartRate' && heartRateStats && (
          <>
            <StatTile label={t('cgc.min')} value={heartRateStats.min} unit="bpm" color={iOS.label} />
            <StatTile label={t('cgc.average')} value={heartRateStats.avg} unit="bpm" color={iOS.label} />
            <StatTile label={t('cgc.max')} value={heartRateStats.max} unit="bpm" color={iOS.label} />
          </>
        )}
        {activeChart === 'temperature' && temperatureStats && (
          <>
            <StatTile label={t('cgc.min')} value={temperatureStats.min} unit="°C" color={iOS.label} />
            <StatTile label={t('cgc.average')} value={temperatureStats.avg} unit="°C" color={iOS.label} />
            <StatTile label={t('cgc.max')} value={temperatureStats.max} unit="°C" color={iOS.label} />
          </>
        )}
        {activeChart === 'bloodPressure' && bpStats && (
          <>
            <StatTile label={t('cgc.average')} value={`${bpStats.sysAvg}/${bpStats.diaAvg}`} unit="mmHg" color={iOS.navy} />
            <StatTile label={t('cgc.sysMax')} value={bpStats.sysMax} unit="mmHg" color={iOS.navy} />
            <StatTile label={t('cgc.sysMin')} value={bpStats.sysMin} unit="mmHg" color={iOS.navy} />
          </>
        )}
      </View>

      {/* Reading count */}
      <Caption color={iOS.secondaryLabel} center style={{ marginTop: 12 }}>
        {readings.length === 1 ? t('cgc.basedOnOneReading') : t('cgc.basedOnReadings', { count: readings.length })}
      </Caption>
    </Card>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  emptyState: { paddingVertical: 32, alignItems: 'center' },
  emptyIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: iOS.fill, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  tabsRow: { flexDirection: 'row', backgroundColor: iOS.fill, borderRadius: radius.button, padding: 3, marginBottom: 16 },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 34, borderRadius: radius.button - 2 },
  tabActive: { backgroundColor: iOS.card },
  statsRow: { flexDirection: 'row', gap: 8, marginTop: 16 },
  statTile: { flex: 1, borderRadius: radius.card, paddingVertical: 10, alignItems: 'center', gap: 2 },
})

export default VitalsHistoryChart
