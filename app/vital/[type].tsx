import React, { useEffect, useMemo, useState } from 'react'
import { View, ScrollView, Dimensions, StyleSheet, Platform } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { LineChart } from 'react-native-chart-kit'
import { useLocalSearchParams, Stack } from 'expo-router'
import { supabase } from '../../lib/supabase'
import { useTargetPatient } from '../../hooks/useTargetPatient'
import { iOS, AppText, Title2, Subhead, Body, Footnote } from '../../components/ui'
import { CHART_DIRECTION } from '../../lib/direction'
import { tintAlpha } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t, fmtTime } from '../../lib/i18n'
import { formatRelativeTime } from '../../lib/utils'

// Her one warm canvas (15 Nov 2026 handoff: "Avoid dark headers", "Use #F9F7FC
// behind all content"): the vital detail is light like every other screen.
const MUTE = theme.text.secondary
const INSIGHT_TEXT = theme.text.primary
const GROUND = theme.brand.canvas

// label / inline are translation keys, resolved at render. normalText is a key
// too, except the pure number + unit ranges, which are shown as written.
// `inline` is the name as it reads mid-sentence ("Your heart rate is…").
type Cfg = {
  label: string
  inline: string
  unit: string
  field: 'heart_rate' | 'systolic' | 'spo2' | 'body_temperature'
  normal: (v: number) => boolean
  normalText: string
  format: (r: any) => string
}

const CONFIG: Record<string, Cfg> = {
  heart_rate: { label: 'patient.heartRate', inline: 'patient.vitalHeartRateInline', unit: 'bpm', field: 'heart_rate', normal: (v) => v >= 60 && v <= 100, normalText: '60–100 bpm', format: (r) => `${r.heart_rate}` },
  blood_pressure: { label: 'patient.bloodPressure', inline: 'patient.vitalBloodPressureInline', unit: 'mmHg', field: 'systolic', normal: (v) => v < 140, normalText: 'patient.vitalNormalBelow140', format: (r) => `${r.systolic}/${r.diastolic}` },
  spo2: { label: 'patient.vitalOxygen', inline: 'patient.vitalOxygenInline', unit: '%', field: 'spo2', normal: (v) => v >= 95, normalText: 'patient.vitalNormalAtOrAbove95', format: (r) => `${r.spo2}` },
  temperature: { label: 'patient.temperature', inline: 'patient.vitalTemperatureInline', unit: '°C', field: 'body_temperature', normal: (v) => v >= 36.1 && v <= 37.5, normalText: '36.1–37.5°C', format: (r) => `${r.body_temperature}` },
}

export default function VitalDetail() {
  const { type } = useLocalSearchParams<{ type: string }>()
  // A caregiver opens it from All vitals with ?patientId= (22 Nov 2026); RLS decides what they read.
  const { patient, viewer, displayName } = useTargetPatient()
  const forCaregiver = viewer === 'caregiver'
  const cfg = CONFIG[String(type)] ?? CONFIG.heart_rate
  const [rows, setRows] = useState<any[]>([])
  // The newest reading of any age — the headline when nothing came in today,
  // so this page agrees with Home ("68 bpm, 1 day ago") instead of "--".
  const [lastEver, setLastEver] = useState<any | null>(null)

  useEffect(() => {
    if (!patient) return
    ;(async () => {
      const since = new Date(Date.now() - 24 * 3600e3).toISOString()
      const { data } = await supabase
        .from('bracelet_readings')
        .select('heart_rate, systolic, diastolic, spo2, body_temperature, timestamp')
        .eq('patient_id', patient.id)
        .eq('quality', 'reliable')
        .gte('timestamp', since)
        .not(cfg.field, 'is', null)
        .order('timestamp', { ascending: true })
      setRows((data as any[]) || [])
      if (!data || data.length === 0) {
        const { data: last } = await supabase
          .from('bracelet_readings')
          .select('heart_rate, systolic, diastolic, spo2, body_temperature, timestamp')
          .eq('patient_id', patient.id)
          .eq('quality', 'reliable')
          .not(cfg.field, 'is', null)
          .order('timestamp', { ascending: false })
          .limit(1)
          .maybeSingle()
        setLastEver(last ?? null)
      }
    })()
  }, [patient, type])

  const latest = rows[rows.length - 1] ?? lastEver
  const fromToday = rows.length > 0
  const currentVal = latest ? (latest[cfg.field] as number) : null
  const isNormal = currentVal != null ? cfg.normal(currentVal) : true

  // Downsample to ~12 points; label a few time ticks along the day.
  const series = rows.map((r) => r[cfg.field] as number)
  const step = Math.max(1, Math.floor(series.length / 12))
  const pts: number[] = []
  const times: string[] = []
  for (let i = 0; i < rows.length; i += step) {
    pts.push(series[i])
    times.push(rows[i].timestamp)
  }
  const labels = pts.map((_, i) => {
    if (pts.length < 2) return ''
    if (i === 0 || i === pts.length - 1 || i === Math.floor(pts.length / 2)) {
      // The real time of that reading (readings can all fall in one hour).
      return fmtTime(times[i])
    }
    return ''
  })

  const width = Dimensions.get('window').width - 32

  const label = t(cfg.label)
  const inline = t(cfg.inline)
  const normalText = cfg.normalText.startsWith('patient.') ? t(cfg.normalText) : cfg.normalText
  const rangeText = !forCaregiver
    ? t(isNormal ? 'patient.vitalInRange' : 'patient.vitalOutOfRange', { vital: inline })
    : displayName
      ? t(isNormal ? 'patient.vitalInRangeFor' : 'patient.vitalOutOfRangeFor', { vital: inline, name: displayName })
      : t(isNormal ? 'patient.vitalInRangeOther' : 'patient.vitalOutOfRangeOther', { vital: inline })
  // An older reading is shown for reference only: no verdict on it (File 06 —
  // stale data is never "normal"), and the page says nothing new came in.
  const insight = currentVal == null || !fromToday ? t('patient.vitalNoReadings24h') : rangeText

  const statusColor = !fromToday ? MUTE : isNormal ? iOS.tint : iOS.amber

  // Stable identity — see components/ui/Screen.tsx.
  const barOptions = useMemo(() => ({
    title: label,
    headerTintColor: theme.brand.tintText,
    headerTitleStyle: { color: theme.text.primary },
    headerLargeTitleStyle: { color: theme.text.primary },
    // iOS draws the bar over the ground itself (a background there hides the
    // large title); elsewhere the bar takes the canvas.
    headerStyle: Platform.OS === 'ios' ? undefined : { backgroundColor: GROUND },
    contentStyle: { backgroundColor: GROUND },
  }), [label])

  return (
    <View style={styles.root}>
      {/* The native navigation bar (nativeHeader, app/_layout): the vital's
          name is its large title. */}
      <Stack.Screen options={barOptions} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <Subhead color={MUTE}>
            {fromToday || !latest ? t('patient.today') : t('patient.vitalLastReading', { time: formatRelativeTime(latest.timestamp) })}
          </Subhead>

          <View style={styles.valueRow}>
            <AppText style={styles.valueText}>
              {currentVal != null ? cfg.format(latest) : '--'}
            </AppText>
            <Subhead color={MUTE} style={{ marginBottom: 8, marginStart: 8 }}>{cfg.unit}</Subhead>
          </View>
          <Body weight="600" color={statusColor} style={{ marginTop: 2 }}>
            {currentVal == null ? '--' : !fromToday ? t('patient.vitalNotCurrent') : isNormal ? t('patient.statusNormal') : t('patient.statusOutOfRange')}
          </Body>
          {/* The band measures heart rate; the rest are its estimates (File 06 §1). */}
          {currentVal != null && cfg.field !== 'heart_rate' ? (
            <Subhead color={MUTE} style={{ marginTop: 2 }}>{t('ind.estimated')}</Subhead>
          ) : null}
        </View>

        {/* Chart */}
        <View style={[{ marginTop: 24 }, CHART_DIRECTION]}>
          {pts.length > 1 ? (
            <LineChart
              data={{ labels, datasets: [{ data: pts }] }}
              width={width}
              height={220}
              withInnerLines={false}
              withOuterLines={false}
              withShadow={false}
              withDots={false}
              bezier
              chartConfig={{
                backgroundGradientFrom: GROUND,
                backgroundGradientTo: GROUND,
                decimalPlaces: 0,
                color: (o = 1) => tintAlpha(Math.max(o, 0.9), theme.brand.tint),
                labelColor: () => MUTE,
                propsForBackgroundLines: { stroke: 'transparent' },
              }}
              style={{ paddingRight: 36 }}
            />
          ) : (
            <View style={styles.emptyChart}>
              <Subhead color={theme.text.primary} center>{t(forCaregiver ? 'patient.vitalChartBuildingOther' : 'patient.vitalChartBuilding', { vital: inline })}</Subhead>
              <Subhead color={MUTE} center style={{ marginTop: 6, paddingHorizontal: 32 }}>
                {t('patient.vitalChartHint')}
              </Subhead>
            </View>
          )}
        </View>

        {/* Insights */}
        <View style={styles.insightsWrap}>
          <Title2 color={theme.text.primary}>{t('patient.insightsTitle')}</Title2>
          <View style={styles.insightRow}>
            <Body color={INSIGHT_TEXT} style={{ flex: 1, paddingEnd: 16, lineHeight: 23 }}>{insight}</Body>
            <View style={styles.insightIconTile}>
              <Ionicons name={!fromToday ? 'time-outline' : isNormal ? 'heart-outline' : 'alert-outline'} size={24} color={theme.brand.tint} />
            </View>
          </View>
          <Footnote color={MUTE} style={{ marginTop: 16 }}>{t('patient.vitalNormalRange', { range: normalText })}</Footnote>
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: GROUND },
  scrollContent: { paddingBottom: 40 },
  header: { paddingHorizontal: 20 },
  valueRow: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 24 },
  valueText: { color: theme.text.primary, fontSize: 60, lineHeight: 64, fontWeight: '700' },
  emptyChart: { height: 220, alignItems: 'center', justifyContent: 'center' },
  insightsWrap: { paddingHorizontal: 20, marginTop: 32 },
  insightRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  insightIconTile: { backgroundColor: theme.surface.fill, overflow: 'hidden', width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
})
