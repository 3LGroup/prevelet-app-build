/**
 * 01 · Blood Glucose (File 04 §06, File 06 §2.6).
 *
 * Enter Manually (reading · meal context · when) and Connect Sensor side by
 * side on wide screens, stacked on a phone. The history shows ONE source at a time
 * (founder, 6 Dec 2026: manual, Bluetooth meter and CGM stay identifiable and their
 * calculations separate): its chart, its 7 day average and its readings; the CGM
 * adds its 14 day summary (lib/glucose/cgm.ts, behind CGM_METRICS_ENABLED). A saved manual reading is
 * interpreted on screen at once (lib/clinical/v1Rules) — and a reading entered
 * late for an earlier time is never described as happening now.
 *
 * A caregiver opens it with ?patientId= from All vitals (22 Nov 2026): the history and
 * Enter Manually for that person (migration 20261122010000: a manual reading, stamped
 * with who entered it). The sensor and the Home switch stay the person's own.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { View, RefreshControl, StyleSheet, Platform, Switch } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import {
  Screen, Card, Button, SectionLabel, AppText, NumberWheel, Segmented, iOS, iOSRadius as radius,
} from '../../components/ui'
import { GlucoseHistoryChart } from '../../components/common'
import { Notice, type NoticeTone } from '../../components/records/Notice'
import { CgmSummaryCard } from '../../components/records/CgmSummaryCard'
import { DateTimeFields } from '../../components/records/WhenFields'
import { useAuthStore } from '../../stores/authStore'
import { useTargetPatient } from '../../hooks/useTargetPatient'
import { useGlucoseMeter, useResponsive } from '../../hooks'
import { supabase } from '../../lib/supabase'
import { processGlucoseReading } from '../../lib/glucose-ingest'
import { classifyGlucose, isHistoricalEntry, glucoseTone, V1_RULES, type VitalResponse } from '../../lib/clinical/v1Rules'
import { MEAL_CONTEXTS, GLUCOSE_MIN, GLUCOSE_MAX, isFutureTime } from '../../lib/records/summaries'
import { GLUCOSE_SOURCES, glucoseSourceKind, type GlucoseSourceKind } from '../../lib/glucose/sources'
import { CGM_METRICS_ENABLED } from '../../lib/glucose/cgm'
import { loadSourceSummary } from '../../lib/glucose/cgmData'
import type { GlucoseContext, GlucoseReading } from '../../types/database'
import { glucosePeriod, type GlucosePeriodChoice } from '../../lib/records/glucoseReport'
import { exportGlucoseReport } from '../../lib/records/reportData'
import { t, fmtWhen } from '../../lib/i18n'
import { TOUCH } from '../../constants/design'
import { theme } from '../../lib/theme'

const LIST_MAX = 30

const CONTEXT_KEY: Record<string, string> = {
  pre_meal: 'rec.ctxBefore', post_meal: 'rec.ctxAfter', fasting: 'rec.ctxFasting', random: 'rec.ctxOther',
  bedtime: 'rec.ctxBedtime', exercise: 'rec.ctxExercise',
}
const SOURCE: Record<GlucoseSourceKind, { key: string; icon: keyof typeof Ionicons.glyphMap }> = {
  manual: { key: 'rec.srcManual', icon: 'create-outline' },
  bgm: { key: 'rec.srcMeter', icon: 'water-outline' },
  cgm: { key: 'rec.srcSensor', icon: 'radio-outline' },
}
/** The chart's span: a CGM day is dense, hand and meter readings are a few a day. */
const CHART_HOURS: Record<GlucoseSourceKind, number> = { manual: 168, bgm: 168, cgm: 24 }
type SourceTrend = { count: number; average: number | null; lowest: number | null; highest: number | null }
const TONE: Record<'normal' | 'elevated' | 'high', NoticeTone> = { normal: 'success', elevated: 'warning', high: 'urgent' }

interface SavedResult { v1: VitalResponse; value: number; historical: boolean }

export default function GlucoseScreen() {
  const { isWide } = useResponsive()
  const { patient, viewer, displayName } = useTargetPatient()
  const me = useAuthStore((s) => s.profile?.id)
  const personName = displayName ?? t('cg.patient')
  const forCaregiver = viewer === 'caregiver'
  const [readings, setReadings] = useState<GlucoseReading[]>([])
  /** The source the history shows; null until the newest reading picks it. */
  const [source, setSource] = useState<GlucoseSourceKind | null>(null)
  const [trend, setTrend] = useState<SourceTrend | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [chartKey, setChartKey] = useState(0)

  const [value, setValue] = useState<number | null>(null)
  const [mealIdx, setMealIdx] = useState(3)
  /** null = "now"; a Date = an earlier time the person chose. */
  const [when, setWhen] = useState<Date | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [saved, setSaved] = useState<SavedResult | null>(null)

  // Glucose-only export (founder, 23 Nov 2026): summary, trend and readings, not the full report.
  const [exportIdx, setExportIdx] = useState(0)
  const [exporting, setExporting] = useState(false)
  const [exportMsg, setExportMsg] = useState<'ready' | 'failed' | null>(null)
  const runExport = async () => {
    if (!patient) return
    setExportMsg(null); setExporting(true)
    try {
      await exportGlucoseReport(patient, glucosePeriod(EXPORT_PERIODS[exportIdx].id))
      setExportMsg('ready')
    } catch (e) {
      console.warn('[glucose] export failed:', e)
      setExportMsg('failed')
    } finally {
      setExporting(false)
    }
  }

  const [homeBusy, setHomeBusy] = useState(false)
  const [homeError, setHomeError] = useState(false)

  // First look: the history opens on the source of the newest reading.
  useEffect(() => {
    if (!patient || source) return
    let live = true
    supabase.from('glucose_readings').select('reading_type').eq('patient_id', patient.id)
      .order('measured_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => { if (live) setSource(glucoseSourceKind((data as { reading_type?: string } | null)?.reading_type)) })
    return () => { live = false }
  }, [patient, source])

  const load = useCallback(async () => {
    if (!patient || !source) return
    const now = new Date()
    const [list, week] = await Promise.all([
      supabase.from('glucose_readings').select('*').eq('patient_id', patient.id).eq('reading_type', source)
        .order('measured_at', { ascending: false }).limit(LIST_MAX),
      // The last 7 days of this source only, counted in SQL (no row cap).
      loadSourceSummary(patient.id, source, new Date(now.getTime() - 7 * 864e5), new Date(now.getTime() + 60_000))
        .then((v) => ({ v, error: null }), (error) => ({ v: null, error })),
    ])
    setLoadError(!!(list.error || week.error))
    if (!list.error) setReadings((list.data as GlucoseReading[]) ?? [])
    setTrend(week.v)
  }, [patient, source])

  useEffect(() => { load() }, [load])

  /** After a new reading: the list, the trend line and the chart. */
  const reload = useCallback(async () => {
    await load()
    setChartKey((k) => k + 1)
  }, [load])

  const meter = useGlucoseMeter({ patient: forCaregiver ? null : patient, onReadingGenerated: reload })

  const onRefresh = async () => { setRefreshing(true); await reload(); setRefreshing(false) }

  const save = async () => {
    if (!patient || value == null) return
    setFormError(null); setSaved(null)
    if (!(value >= GLUCOSE_MIN && value <= GLUCOSE_MAX)) { setFormError(t('rec.glucoseOutOfBounds', { min: GLUCOSE_MIN, max: GLUCOSE_MAX })); return }
    const at = when ?? new Date()
    if (isFutureTime(at)) { setFormError(t('rec.timeInFuture')); return }
    setSaving(true)
    try {
      const res = await processGlucoseReading(patient, {
        value_mgdl: value,
        context: MEAL_CONTEXTS[mealIdx].context as GlucoseContext,
        reading_type: 'manual',
        source: 'manual',
        measured_at: at.toISOString(),
      })
      const historical = isHistoricalEntry(at)
      // The pipeline's own classification knows about a confirming repeat (≥300).
      const fromPipeline = (res as { v1?: VitalResponse } | undefined)?.v1
      setSaved({ v1: fromPipeline ?? classifyGlucose(value, { historical }), value, historical })
      setWhen(null)
      if (source !== 'manual') setSource('manual') // show where it went
      else await reload()
    } catch {
      // The pipeline can fail AFTER the reading was stored (alerts, tier
      // update). Never ask for a re-entry that would duplicate the reading.
      const { data } = await supabase.from('glucose_readings').select('id')
        .eq('patient_id', patient.id).eq('measured_at', at.toISOString()).eq('value_mgdl', value).limit(1)
      if (data && data.length > 0) {
        setSaved({ v1: classifyGlucose(value, { historical: isHistoricalEntry(at) }), value, historical: isHistoricalEntry(at) })
        setWhen(null)
        await reload()
      } else {
        setFormError(t('rec.saveFailed'))
      }
    } finally {
      setSaving(false)
    }
  }

  const setOnHome = async (on: boolean) => {
    if (!patient) return
    setHomeBusy(true); setHomeError(false)
    const { error } = await supabase.from('patients').update({ glucose_on_home: on }).eq('id', patient.id)
    if (error) setHomeError(true)
    else await useAuthStore.getState().fetchPatient()
    setHomeBusy(false)
  }

  const mealLabels = useMemo(() => MEAL_CONTEXTS.map((m) => t(`rec.meal_${m.id}`)), [])

  const manualCard = (
    <Card style={{ flex: isWide ? 1 : undefined }}>
      <AppText variant="headline" color={iOS.label}>{t('rec.enterManually')}</AppText>
      <AppText variant="subhead" color={iOS.secondaryLabel} style={{ marginTop: 2 }}>{t('rec.readingLabel')}</AppText>
      <NumberWheel
        value={value}
        onChange={(v) => { setValue(v); setSaved(null) }}
        min={GLUCOSE_MIN}
        max={GLUCOSE_MAX}
        step={1}
        initial={110}
        unit="mg/dL"
        accessibilityLabel={t('rec.readingA11y')}
      />
      <AppText variant="subhead" color={iOS.secondaryLabel} style={{ marginTop: 8, marginBottom: 6 }}>{t('rec.mealContext')}</AppText>
      <Segmented options={mealLabels} selectedIndex={mealIdx} onChange={setMealIdx} />

      <View style={{ marginTop: 12 }}>
        {when ? (
          <>
            <DateTimeFields dateLabel={t('rec.measuredDate')} timeLabel={t('rec.measuredTime')} value={when} onChange={setWhen} />
            <Button variant="plain" size="sm" onPress={() => setWhen(null)}>{t('rec.useNow')}</Button>
          </>
        ) : (
          <View style={styles.nowRow}>
            <AppText variant="body" color={iOS.label} style={{ flex: 1 }}>{t('rec.measuredNow')}</AppText>
            <Button variant="plain" size="sm" onPress={() => setWhen(new Date())} accessibilityLabel={t('rec.chooseEarlierA11y')}>
              {t('rec.chooseEarlier')}
            </Button>
          </View>
        )}
      </View>

      {formError ? <Notice tone="warning" body={formError} style={{ marginTop: 8 }} /> : null}
      <View style={{ marginTop: 12 }}>
        <Button onPress={save} loading={saving} disabled={value == null || !patient} fullWidth>{t('rec.saveReading')}</Button>
      </View>

      {saved ? (
        <Notice
          tone={TONE[glucoseTone(saved.v1)]}
          title={t('rec.glucoseSavedTitle', { value: Math.round(saved.value) })}
          body={forCaregiver
            ? t(saved.v1.caregiverFyi && !saved.historical ? 'rec.glucoseSavedOtherFyi' : 'rec.glucoseSavedOther', { name: personName })
            : saved.v1.wearerKey ? t(saved.v1.wearerKey) : t('rec.glucoseSavedBody')}
          style={{ marginTop: 12 }}
        />
      ) : null}
    </Card>
  )

  const sensorCard = (
    <Card style={{ flex: isWide ? 1 : undefined }}>
      <AppText variant="headline" color={iOS.label}>{t('rec.connectSensor')}</AppText>
      <AppText variant="body" color={iOS.secondaryLabel} style={{ marginTop: 4 }}>{t('rec.connectSensorBody')}</AppText>
      {Platform.OS !== 'web' ? (
        <>
          <View style={styles.sensorState} accessible accessibilityRole="text">
            <Ionicons
              name={meter.state === 'connected' ? 'checkmark-circle' : meter.state === 'error' ? 'alert-circle' : meter.state === 'connecting' ? 'sync-outline' : 'ellipse-outline'}
              size={20}
              color={meter.state === 'connected' ? iOS.green : meter.state === 'error' ? iOS.orange : iOS.secondaryLabel}
            />
            <View style={{ width: 8 }} />
            <AppText variant="callout" color={iOS.label} style={{ flex: 1 }}>
              {meter.state === 'connected'
                ? (meter.deviceName ? t('rec.sensorConnectedTo', { name: meter.deviceName }) : t('rec.sensorConnected'))
                : meter.state === 'connecting' ? t('rec.sensorConnecting')
                : meter.state === 'error' ? t('rec.sensorError')
                : t('rec.sensorNotConnected')}
            </AppText>
          </View>
          <Button
            variant={meter.state === 'connected' ? 'gray' : 'tinted'}
            onPress={meter.state === 'connected' ? meter.disconnect : meter.connect}
            loading={meter.state === 'connecting'}
            fullWidth
          >
            {meter.state === 'connected' ? t('rec.sensorDisconnect') : t('rec.setUpSensor')}
          </Button>
        </>
      ) : null}
    </Card>
  )

  return (
    <Screen
      back
      title={t('rec.glucoseTitle')}
      subtitle={forCaregiver ? undefined : t('rec.rowGlucoseSub')}
      maxWidth={980}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={iOS.label} />}
    >
      {forCaregiver ? manualCard : (
        <View style={isWide ? styles.sideBySide : null}>
          {manualCard}
          <View style={isWide ? { width: 16 } : { height: 16 }} />
          {sensorCard}
        </View>
      )}

      {/* History, one source at a time: chart, its trend line, then its saved readings. */}
      <View style={{ marginTop: 28 }}>
        <SectionLabel>{t('rec.history')}</SectionLabel>
        <Segmented
          options={GLUCOSE_SOURCES.map((k) => t(SOURCE[k].key))}
          selectedIndex={Math.max(0, GLUCOSE_SOURCES.indexOf(source ?? 'manual'))}
          onChange={(i) => setSource(GLUCOSE_SOURCES[i])}
        />
        <AppText variant="subhead" color={iOS.secondaryLabel} style={styles.trend}>{t(`rec.srcAbout_${source ?? 'manual'}`)}</AppText>
        <View style={{ height: 12 }} />
        {patient && source ? <GlucoseHistoryChart key={`${chartKey}-${source}`} patientId={patient.id} source={source} hours={CHART_HOURS[source]} /> : null}
        <AppText variant="callout" color={iOS.secondaryLabel} style={styles.trend}>
          {trend && trend.count > 0
            ? t('rec.glucoseTrend', { avg: trend.average ?? 0, count: trend.count, low: trend.lowest ?? 0, high: trend.highest ?? 0 })
            : t('rec.glucoseTrendNone')}
        </AppText>
        {CGM_METRICS_ENABLED && patient && source === 'cgm' ? (
          <View style={{ marginTop: 16 }}><CgmSummaryCard patientId={patient.id} refreshKey={chartKey} insights={!forCaregiver} /></View>
        ) : null}
      </View>

      {/* Export the glucose summary and trend on their own. */}
      <View style={{ marginTop: 20 }}>
        <SectionLabel>{t('rec.glucoseExportTitle')}</SectionLabel>
        <Card>
          <AppText variant="body" color={iOS.label}>{forCaregiver ? t('rec.glucoseExportBodyOther') : t('rec.glucoseExportBody')}</AppText>
          <View style={{ height: 12 }} />
          <Segmented
            options={EXPORT_PERIODS.map((p) => t(p.key))}
            selectedIndex={exportIdx}
            onChange={(i) => { setExportIdx(i); setExportMsg(null) }}
          />
          <AppText variant="subhead" color={iOS.secondaryLabel} style={{ marginTop: 10 }}>{t('rec.exportEnglishNote')}</AppText>
          {exportMsg === 'failed' ? <Notice tone="warning" body={t('rec.exportFailed')} style={{ marginTop: 12 }} /> : null}
          {exportMsg === 'ready' ? <Notice tone="success" body={t('rec.glucoseExportReady')} style={{ marginTop: 12 }} /> : null}
          <View style={{ height: 16 }} />
          <Button variant="filled" icon="square.and.arrow.down" fullWidth loading={exporting} disabled={!patient} onPress={runExport}>
            {t('rec.exportPdf')}
          </Button>
        </Card>
      </View>

      <View style={{ marginTop: 20 }}>
        <SectionLabel>{t('rec.savedReadings')}</SectionLabel>
        {loadError ? <Notice tone="warning" body={t('rec.loadFailed')} style={{ marginBottom: 12 }} /> : null}
        <View style={styles.list}>
          {readings.length === 0 ? (
            <AppText variant="body" color={iOS.secondaryLabel} style={{ padding: 16 }}>{t('rec.glucoseEmpty')}</AppText>
          ) : readings.map((r, i) => {
            const src = SOURCE[glucoseSourceKind(r.reading_type)]
            const v = Number(r.value_mgdl)
            const low = v < V1_RULES.glucose.low, high = v > V1_RULES.glucose.high
            const ctx = r.context ? (CONTEXT_KEY[r.context] ? t(CONTEXT_KEY[r.context]) : r.context) : null
            // Someone else entered it (a caregiver, or the person when a caregiver looks).
            const by = r.actor_name && r.actor_id && r.actor_id !== me ? t('rec.enteredBy', { name: r.actor_name }) : null
            return (
              <View key={r.id} style={[styles.row, i > 0 ? styles.rowSep : null]} accessible
                accessibilityLabel={[`${Math.round(v)} mg/dL`, low ? t('rec.glucoseTagLow') : high ? t('rec.glucoseTagHigh') : null, ctx, t(src.key), by, fmtWhen(r.measured_at)].filter(Boolean).join(', ')}>
                <View style={styles.valueCol}>
                  <AppText variant="title3" color={iOS.label} style={{ fontVariant: ['tabular-nums'] }}>{Math.round(v)}</AppText>
                  <AppText variant="caption1" color={iOS.secondaryLabel}>mg/dL</AppText>
                </View>
                <View style={{ width: 12 }} />
                <View style={{ flex: 1 }}>
                  <AppText variant="callout" color={iOS.label}>{fmtWhen(r.measured_at)}</AppText>
                  <View style={styles.metaRow}>
                    <Ionicons name={src.icon} size={14} color={iOS.secondaryLabel} />
                    <View style={{ width: 4 }} />
                    <AppText variant="subhead" color={iOS.secondaryLabel}>{[t(src.key), ctx, by].filter(Boolean).join(' · ')}</AppText>
                  </View>
                </View>
                {low || high ? (
                  <View style={styles.tag}>
                    <Ionicons name={low ? 'arrow-down-circle' : 'arrow-up-circle'} size={16} color={theme.status.elevated} />
                    <View style={{ width: 4 }} />
                    <AppText variant="subhead" color={iOS.label}>{low ? t('rec.glucoseTagLow') : t('rec.glucoseTagHigh')}</AppText>
                  </View>
                ) : null}
              </View>
            )
          })}
        </View>
        {readings.length >= LIST_MAX ? (
          <AppText variant="subhead" color={iOS.secondaryLabel} style={styles.foot}>{t('rec.glucoseListLimit', { n: LIST_MAX })}</AppText>
        ) : null}
      </View>

      {/* Home card — optional, never automatic; removing it never erases readings. */}
      {forCaregiver ? null : <View style={{ marginTop: 20 }}>
        <View style={[styles.list, styles.switchRow]}>
          <AppText variant="body" color={iOS.label} style={{ flex: 1 }}>{t('rec.glucoseOnHome')}</AppText>
          <Switch
            value={patient?.glucose_on_home === true}
            onValueChange={setOnHome}
            disabled={homeBusy || !patient}
            trackColor={{ false: iOS.fill, true: iOS.tint }}
            thumbColor={theme.surface.solid}
            accessibilityLabel={t('rec.glucoseOnHome')}
          />
        </View>
        <AppText variant="subhead" color={iOS.secondaryLabel} style={styles.foot}>{t('rec.glucoseOnHomeNote')}</AppText>
        {homeError ? <Notice tone="warning" body={t('rec.saveFailed')} style={{ marginTop: 8 }} /> : null}
      </View>}
    </Screen>
  )
}

const EXPORT_PERIODS: { id: GlucosePeriodChoice; key: string }[] = [
  { id: '14d', key: 'rec.period14d' },
  { id: '30d', key: 'rec.period30d' },
  { id: '90d', key: 'rec.period3m' },
]

const styles = StyleSheet.create({
  sideBySide: { flexDirection: 'row', alignItems: 'flex-start' },
  nowRow: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH.min },
  sensorState: { flexDirection: 'row', alignItems: 'center', marginVertical: 14, minHeight: 24 },
  trend: { marginTop: 10, marginStart: 4 },
  list: { backgroundColor: iOS.card, borderRadius: radius.card, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, minHeight: 56 },
  rowSep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  valueCol: { width: 64, alignItems: 'flex-start' },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  tag: { flexDirection: 'row', alignItems: 'center', marginStart: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, minHeight: 56 },
  foot: { marginTop: 6, marginHorizontal: 16 },
})
