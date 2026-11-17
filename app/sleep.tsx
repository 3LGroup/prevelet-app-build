/**
 * Sleep (17 Nov 2026), opened from Home's Sleep section. Three parts:
 *   Last Night · the sleep the band recorded and when.
 *   This Week  · seven nights as bars (oldest → newest, charts don't mirror) and
 *                the average of the nights with a recording. No good / bad labels.
 *   Plan Your Sleep · a bedtime / wake-up planner in 90-minute cycles
 *                (lib/sleep/cycles.ts), with a wake-up alarm and a bedtime
 *                reminder on this phone (lib/sleep/alarm.ts).
 * The band sends only the night's total (no stages, no bed or wake times).
 * A caregiver opens it with ?patientId= and sees the first two parts only:
 * an alarm belongs to the phone it rings on.
 * Wording is a draft for Dr. Lama to approve.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { View, Pressable, RefreshControl, StyleSheet, Platform } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Screen, Card, AppText, Body, Footnote, Button, Segmented, DateWheel, iOS } from '../components/ui'
import { StepBars, type Bar } from '../components/activity/StepBars'
import { HomeSectionTitle } from '../components/home/HomeSectionTitle'
import { useTargetPatient } from '../hooks/useTargetPatient'
import { useSettingsStore } from '../stores/settingsStore'
import { supabase } from '../lib/supabase'
import { theme } from '../lib/theme'
import { TOUCH } from '../constants/design'
import { t, fmtDate, fmtTime, fmtWhen } from '../lib/i18n'
import { safeZone } from '../lib/insights/weekly'
import { dayKey, localMidnight } from '../lib/activity'
import { bedtimesFor, wakeTimesFrom, nextAt, nightlySleep, averageSleep, type SleepRow, type SleepSuggestion } from '../lib/sleep/cycles'
import { fmtSleep } from '../lib/sleep/format'
import {
  alarmSupport, setWakeAlarm, cancelWakeAlarm, setBedtimeReminder, cancelBedtimeReminder, type AlarmResult,
} from '../lib/sleep/alarm'

const clock = (h: number, m: number) => fmtTime(new Date(2000, 0, 1, h, m))

export default function SleepScreen() {
  const { patient, viewer } = useTargetPatient()
  const tz = safeZone(patient?.timezone)
  const [rows, setRows] = useState<SleepRow[] | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    if (!patient?.id) return
    const since = localMidnight(new Date(), tz, 6).toISOString()
    const { data, error } = await supabase.rpc('vitals_history', {
      p_patient: patient.id, p_since: since, p_bucket: '1 hour', p_origin: since,
    })
    if (error) console.warn('[sleep] not loaded:', error.message)
    setRows((data as SleepRow[]) ?? [])
  }, [patient?.id, tz])
  useEffect(() => { load() }, [load])

  const now = new Date()
  const last = useMemo(() => {
    const r = (rows ?? []).filter((x) => Number(x.sleep_minutes ?? 0) > 0)
      .sort((a, b) => Date.parse(b.bucket) - Date.parse(a.bucket))[0]
    return r ? { minutes: Number(r.sleep_minutes), at: r.bucket } : null
  }, [rows])
  const nights = useMemo(() => nightlySleep(rows ?? [], now, 7, (d) => dayKey(d, tz)), [rows, tz]) // eslint-disable-line react-hooks/exhaustive-deps
  const bars: Bar[] = nights.map((n) => {
    const day = fmtDate(n.start, { weekday: 'short' })
    const value = n.value > 0 ? fmtSleep(n.value) : t('ind.sleepNoRecording')
    return { key: n.start.toISOString(), label: day, value: n.value, a11y: t('ind.sleepBarA11y', { day, value }) }
  })
  // At first, the newest night that has a recording.
  const newest = nights.map((n) => n.value > 0).lastIndexOf(true)
  const sel = selected ?? (newest >= 0 ? newest : bars.length - 1)
  const average = averageSleep(nights)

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
              <AppText weight="500" style={styles.label}>{t('ind.sleepRecorded')}</AppText>
              <AppText weight="600" style={styles.big}>{fmtSleep(last.minutes)}</AppText>
              <Footnote color={iOS.secondaryLabel}>{t('ind.sleepRecordedOn', { when: fmtWhen(last.at) })}</Footnote>
            </View>
          ) : (
            <Body color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{rows ? t('ind.sleepNoData') : t('loading')}</Body>
          )}
        </Card>

        {/* This Week */}
        <Card>
          <HomeSectionTitle>{t('ind.sleepWeek')}</HomeSectionTitle>
          {rows && nights.some((n) => n.value > 0) ? (
            <>
              <StepBars bars={bars} selected={sel} onSelect={setSelected} />
              <View style={styles.inspect}>
                <AppText weight="600" style={styles.inspectValue}>
                  {nights[sel]?.value ? fmtSleep(nights[sel].value) : t('ind.sleepNoRecording')}
                </AppText>
                <Footnote color={iOS.secondaryLabel}>{t('ind.sleepSelectBar')}</Footnote>
              </View>
              {average != null ? (
                <View style={styles.average}>
                  <AppText weight="600" style={styles.inspectValue}>{t('ind.sleepAverage', { value: fmtSleep(average) })}</AppText>
                  <Footnote color={iOS.secondaryLabel}>{t('ind.sleepAverageNote')}</Footnote>
                </View>
              ) : null}
            </>
          ) : (
            <Body color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{rows ? t('ind.sleepNoData') : t('loading')}</Body>
          )}
        </Card>

        {viewer === 'patient' ? <SleepPlanner /> : null}
      </View>
    </Screen>
  )
}

/** Plan Your Sleep: bedtimes for a wake-up time, or wake-up times from now. */
function SleepPlanner() {
  const support = alarmSupport()
  const alarm = useSettingsStore((s) => s.sleepAlarm)
  const bedtime = useSettingsStore((s) => s.bedtimeReminder)
  const [mode, setMode] = useState(0) // 0 = Wake Up At, 1 = Going to Bed Now
  const [wake, setWake] = useState(() => nextAt(alarm?.hour ?? 6, alarm?.minute ?? 30, new Date()))
  const [repeats, setRepeats] = useState(alarm?.repeats ?? true)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [nowTick, setNowTick] = useState(() => new Date())

  // "Going to bed now" follows the clock.
  useEffect(() => {
    if (mode !== 1) return
    setNowTick(new Date())
    const id = setInterval(() => setNowTick(new Date()), 30_000)
    return () => clearInterval(id)
  }, [mode])

  const suggestions: SleepSuggestion[] = mode === 0 ? bedtimesFor(wake) : wakeTimesFrom(nowTick)

  const report = (r: AlarmResult, okText: string) => {
    if (r === 'set') setNote(okText)
    else if (r === 'denied') setNote(t('ind.sleepAlarmDenied'))
    else if (r === 'failed') setNote(t('ind.sleepAlarmFailed'))
  }
  const doAlarm = async (d: Date) => {
    setBusy(true); setNote('')
    const r = await setWakeAlarm(d.getHours(), d.getMinutes(), repeats)
    setBusy(false)
    report(r, t('ind.sleepAlarmSaved', { time: clock(d.getHours(), d.getMinutes()) }))
  }
  const doBedtime = async (d: Date) => {
    setBusy(true); setNote('')
    const r = await setBedtimeReminder(d.getHours(), d.getMinutes())
    setBusy(false)
    report(r, t('ind.sleepBedtimeSaved', { time: clock(d.getHours(), d.getMinutes()) }))
  }
  const shift = (min: number) => setWake((w) => nextAt(new Date(w.getTime() + min * 60_000).getHours(), new Date(w.getTime() + min * 60_000).getMinutes(), new Date()))
  const canAct = support !== 'none'

  return (
    <Card>
      <HomeSectionTitle>{t('ind.sleepPlan')}</HomeSectionTitle>

      {/* What is set on this phone */}
      {alarm || bedtime ? (
        <View style={styles.setBox}>
          {alarm ? (
            <View style={styles.setRow}>
              <Ionicons name="alarm-outline" size={22} color={theme.brand.tintText} />
              <Body style={{ flex: 1 }}>
                {t('ind.sleepAlarmAt', { time: clock(alarm.hour, alarm.minute) })} · {alarm.repeats ? t('ind.sleepRepeatDaily') : t('ind.sleepAlarmOnce')}
              </Body>
              <Pressable onPress={() => { cancelWakeAlarm(); setNote('') }} accessibilityRole="button" style={styles.textBtn}>
                <AppText variant="subhead" weight="600" color={theme.status.redText}>{t('ind.sleepAlarmCancel')}</AppText>
              </Pressable>
            </View>
          ) : null}
          {bedtime ? (
            <View style={styles.setRow}>
              <Ionicons name="moon-outline" size={22} color={theme.brand.tintText} />
              <Body style={{ flex: 1 }}>{t('ind.sleepBedtimeAt', { time: clock(bedtime.hour, bedtime.minute) })}</Body>
              <Pressable onPress={() => { cancelBedtimeReminder(); setNote('') }} accessibilityRole="button" style={styles.textBtn}>
                <AppText variant="subhead" weight="600" color={theme.status.redText}>{t('ind.sleepBedtimeCancel')}</AppText>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      <Segmented options={[t('ind.sleepModeWake'), t('ind.sleepModeNow')]} selectedIndex={mode}
        onChange={(i) => { setMode(i); setNote('') }} style={{ marginTop: 12 }} />

      {mode === 0 ? (
        <View style={{ marginTop: 16 }}>
          <Body weight="600">{t('ind.sleepWakeQuestion')}</Body>
          {Platform.OS === 'ios' ? (
            <DateWheel mode="hourAndMinute" value={wake}
              onChange={(d) => setWake(nextAt(d.getHours(), d.getMinutes(), new Date()))} />
          ) : (
            <View style={styles.stepper}>
              <Pressable onPress={() => shift(-15)} accessibilityRole="button" accessibilityLabel={t('ind.sleepEarlier')} style={styles.stepBtn}>
                <Ionicons name="remove" size={24} color={theme.brand.tintText} />
              </Pressable>
              <AppText weight="600" style={styles.big} accessibilityLiveRegion="polite">{fmtTime(wake)}</AppText>
              <Pressable onPress={() => shift(15)} accessibilityRole="button" accessibilityLabel={t('ind.sleepLater')} style={styles.stepBtn}>
                <Ionicons name="add" size={24} color={theme.brand.tintText} />
              </Pressable>
            </View>
          )}
          {canAct ? (
            <>
              <RepeatToggle value={repeats} onChange={setRepeats} />
              <Button fullWidth onPress={() => doAlarm(wake)} disabled={busy} loading={busy}>
                {`${t('ind.sleepSetAlarm')} · ${fmtTime(wake)}`}
              </Button>
            </>
          ) : null}
          <Body color={iOS.secondaryLabel} style={{ marginTop: 16 }}>{t('ind.sleepBedtimesHint')}</Body>
        </View>
      ) : (
        <View style={{ marginTop: 16 }}>
          <Body color={iOS.secondaryLabel}>{t('ind.sleepWakeHint')}</Body>
          {canAct ? <RepeatToggle value={repeats} onChange={setRepeats} /> : null}
        </View>
      )}

      {/* The suggestions */}
      <View style={{ gap: 8, marginTop: 8 }}>
        {suggestions.map((s) => (
          <View key={s.at.toISOString()} style={styles.suggestion}
            accessible={!canAct} accessibilityLabel={`${fmtTime(s.at)}, ${t('ind.sleepOfSleep', { value: fmtSleep(s.sleepMinutes) })}`}>
            <View style={{ flex: 1 }}>
              <AppText weight="600" style={styles.time}>{fmtTime(s.at)}</AppText>
              <Footnote color={iOS.secondaryLabel}>{t('ind.sleepOfSleep', { value: fmtSleep(s.sleepMinutes) })}</Footnote>
            </View>
            {canAct ? (
              <Pressable
                onPress={() => (mode === 0 ? doBedtime(s.at) : doAlarm(s.at))}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={`${mode === 0 ? t('ind.sleepRemindMe') : t('ind.sleepSetAlarm')} ${fmtTime(s.at)}`}
                style={styles.pill}
              >
                <Ionicons name={mode === 0 ? 'moon-outline' : 'alarm-outline'} size={18} color={theme.brand.tintText} />
                <AppText variant="subhead" weight="600" color={theme.brand.tintText}>
                  {mode === 0 ? t('ind.sleepRemindMe') : t('ind.sleepSetAlarm')}
                </AppText>
              </Pressable>
            ) : null}
          </View>
        ))}
      </View>

      {note ? <Body style={{ marginTop: 12 }} accessibilityLiveRegion="polite">{note}</Body> : null}

      <Footnote color={iOS.secondaryLabel} style={{ marginTop: 12 }}>{t('ind.sleepCyclesNote')}</Footnote>
      {support === 'notification' ? <Footnote color={iOS.secondaryLabel} style={{ marginTop: 6 }}>{t('ind.sleepSilentNote')}</Footnote> : null}
      {support === 'clock' ? <Footnote color={iOS.secondaryLabel} style={{ marginTop: 6 }}>{t('ind.sleepClockNote')}</Footnote> : null}
      {support === 'none' ? <Footnote color={iOS.secondaryLabel} style={{ marginTop: 6 }}>{t('ind.sleepWebNote')}</Footnote> : null}
    </Card>
  )
}

function RepeatToggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable onPress={() => onChange(!value)} accessibilityRole="checkbox" accessibilityState={{ checked: value }}
      aria-checked={value} style={styles.repeat}>
      <View style={[styles.box, value ? { backgroundColor: iOS.tint, borderColor: iOS.tint } : { borderColor: iOS.secondaryLabel }]}>
        {value ? <Ionicons name="checkmark" size={18} color={theme.text.onTint} /> : null}
      </View>
      <Body>{t('ind.sleepRepeatDaily')}</Body>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  label: { fontSize: 14, color: iOS.secondaryLabel, marginTop: 4 },
  big: { fontSize: 32, lineHeight: 38, color: iOS.label },
  time: { fontSize: 22, lineHeight: 28, color: iOS.label },
  inspect: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  inspectValue: { fontSize: 16, color: iOS.label },
  average: { marginTop: 12, padding: 12, borderRadius: 16, backgroundColor: iOS.fillSecondary, alignItems: 'flex-end' },
  setBox: { marginTop: 8, padding: 12, borderRadius: 16, backgroundColor: iOS.fillSecondary, gap: 4 },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: TOUCH.min },
  textBtn: { minHeight: TOUCH.min, justifyContent: 'center', paddingHorizontal: 4 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, marginBottom: 4 },
  stepBtn: {
    width: TOUCH.critical, height: TOUCH.critical, borderRadius: TOUCH.critical / 2, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: theme.surface.separator,
  },
  repeat: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: TOUCH.min, marginVertical: 8 },
  box: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  suggestion: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14,
    borderRadius: 16, backgroundColor: iOS.fillSecondary,
  },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: TOUCH.min, paddingHorizontal: 14, borderRadius: 999,
    borderWidth: 1, borderColor: theme.surface.separator,
  },
})
