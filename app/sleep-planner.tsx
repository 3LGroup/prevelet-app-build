/**
 * Sleep Planner (founder's 15 Nov video), opened from Sleep:
 *   Your Sleep Schedule · Bedtime, Wake-up Time (the iPhone's own time wheel),
 *     Planned time in bed.
 *   Sleep Cycles · the Sleepytime idea built in: bedtimes for the wake-up time,
 *     and wake-up times for going to bed now, in 90-minute cycles plus 15 minutes
 *     to fall asleep (lib/sleep/cycles.ts). Tapping one fills the time.
 *   Enable sleep schedule · a daily wake-up alarm at the wake-up time (a real
 *     AlarmKit alarm on iOS 26+, lib/sleep/alarm.ts). Bedtime reminder · a daily
 *     notification at the bedtime.
 *   Save Schedule · the two times on the account (patients.sleep_bedtime /
 *     sleep_wake_time), the alarm and reminder on this phone.
 * The Individual only. Wording in Arabic and the cycle lines are drafts.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { View, Pressable, Switch, StyleSheet, Platform } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Screen, Card, AppText, Body, Footnote, Button, DateWheel, iOS } from '../components/ui'
import { HomeSectionTitle } from '../components/home/HomeSectionTitle'
import { useTargetPatient } from '../hooks/useTargetPatient'
import { useSettingsStore } from '../stores/settingsStore'
import { supabase } from '../lib/supabase'
import { theme } from '../lib/theme'
import { TOUCH } from '../constants/design'
import { t, tg, fmtTime } from '../lib/i18n'
import { bedtimesFor, wakeTimesFrom, nextAt, parseHHMM, toHHMM, timeInBed } from '../lib/sleep/cycles'
import { fmtSleep } from '../lib/sleep/format'
import {
  alarmSupport, setWakeAlarm, cancelWakeAlarm, setBedtimeReminder, cancelBedtimeReminder,
} from '../lib/sleep/alarm'

type HM = { h: number; m: number }
const asDate = (x: HM) => new Date(2000, 0, 1, x.h, x.m)
const clock = (x: HM) => fmtTime(asDate(x))

/** One time: the native wheel on iOS; 15-minute steps elsewhere. */
function TimeField({ label, icon, value, onChange, wheelKey }: {
  label: string; icon: keyof typeof Ionicons.glyphMap; value: HM; onChange: (v: HM) => void
  /** Bumped when a cycle chip sets the time: the native wheel only reads its first value. */
  wheelKey: number
}) {
  const step = (by: number) => {
    const total = ((value.h * 60 + value.m + by) % 1440 + 1440) % 1440
    onChange({ h: Math.floor(total / 60), m: total % 60 })
  }
  return (
    <View style={styles.field}>
      <View style={styles.fieldHead}>
        <Ionicons name={icon} size={20} color={theme.brand.tintText} />
        <Body weight="600" style={{ flex: 1 }}>{label}</Body>
        <AppText weight="600" style={styles.fieldValue}>{clock(value)}</AppText>
      </View>
      {Platform.OS === 'ios' ? (
        <DateWheel key={wheelKey} mode="hourAndMinute" value={asDate(value)} onChange={(d) => onChange({ h: d.getHours(), m: d.getMinutes() })} />
      ) : (
        <View style={styles.stepper}>
          <Pressable onPress={() => step(-15)} accessibilityRole="button" accessibilityLabel={`${label} · ${t('ind.sleepEarlier')}`} style={styles.stepBtn}>
            <Ionicons name="remove" size={22} color={theme.brand.tintText} />
          </Pressable>
          <AppText weight="600" style={styles.big} accessibilityLiveRegion="polite">{clock(value)}</AppText>
          <Pressable onPress={() => step(15)} accessibilityRole="button" accessibilityLabel={`${label} · ${t('ind.sleepLater')}`} style={styles.stepBtn}>
            <Ionicons name="add" size={22} color={theme.brand.tintText} />
          </Pressable>
        </View>
      )}
    </View>
  )
}

function Chip({ label, sub, onPress, a11y }: { label: string; sub: string; onPress: () => void; a11y: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y} style={styles.chip}>
      <AppText weight="600" style={{ fontSize: 17, color: iOS.label }}>{label}</AppText>
      <Footnote color={iOS.secondaryLabel}>{sub}</Footnote>
    </Pressable>
  )
}

export default function SleepPlannerScreen() {
  // The person's own planner, or (with ?patientId=) a caregiver with edit access setting
  // the person's schedule (founder, 24 Nov 2026). The alarm and the bedtime reminder
  // live on the person's own phone, so a caregiver sets the times only.
  const { patient, viewer, refresh } = useTargetPatient()
  const forOther = viewer === 'caregiver'
  const alarm = useSettingsStore((s) => s.sleepAlarm)
  const reminder = useSettingsStore((s) => s.bedtimeReminder)
  const support = alarmSupport()

  const [bed, setBed] = useState<HM>(() => parseHHMM(patient?.sleep_bedtime) ?? { h: 22, m: 30 })
  const [wake, setWake] = useState<HM>(() => parseHHMM(patient?.sleep_wake_time) ?? { h: 6, m: 30 })
  // A caregiver's copy of the person arrives after the first frame: start from their saved times.
  const seeded = useRef(false)
  useEffect(() => {
    if (seeded.current || !patient) return
    seeded.current = true
    const b = parseHHMM(patient.sleep_bedtime), w = parseHHMM(patient.sleep_wake_time)
    if (b) { setBed(b); setBedKey((k) => k + 1) }
    if (w) { setWake(w); setWakeKey((k) => k + 1) }
  }, [patient])
  const [enable, setEnable] = useState(!!alarm)
  const [remind, setRemind] = useState(!!reminder)
  const [busy, setBusy] = useState(false)
  const [bedKey, setBedKey] = useState(0)
  const [wakeKey, setWakeKey] = useState(0)
  const [note, setNote] = useState('')
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(id) }, [])

  const inBed = timeInBed(bed, wake)
  const bedtimes = useMemo(() => bedtimesFor(nextAt(wake.h, wake.m, new Date())), [wake])
  const wakeTimes = useMemo(() => wakeTimesFrom(now), [now])

  const save = async () => {
    if (!patient?.id) return
    setBusy(true); setNote('')
    const { error } = await supabase.from('patients')
      .update({ sleep_bedtime: toHHMM(bed.h, bed.m), sleep_wake_time: toHHMM(wake.h, wake.m) }).eq('id', patient.id)
    if (error) { setBusy(false); setNote(t('ind.sleepSaveFailed')); return }
    const notes: string[] = []
    if (support !== 'none' && !forOther) {
      // Android's Clock app keeps an alarm we set there; the app can't remove it.
      const oldClock = alarm?.kind === 'clock' && (!enable || alarm.hour !== wake.h || alarm.minute !== wake.m)
      if (enable) {
        const r = await setWakeAlarm(wake.h, wake.m, true)
        if (r === 'denied') notes.push(t('ind.sleepAlarmDenied'))
        else if (r === 'failed') notes.push(t('ind.sleepAlarmFailed'))
      } else if (alarm) await cancelWakeAlarm()
      if (oldClock) notes.push(tg('ind.sleepClockOld', undefined, patient?.gender))
      if (remind) {
        const r = await setBedtimeReminder(bed.h, bed.m)
        if (r === 'denied') notes.push(t('ind.sleepAlarmDenied'))
      } else if (reminder) await cancelBedtimeReminder()
    }
    await refresh()
    setBusy(false)
    setNote([t('ind.sleepSaved'), ...notes].join(' '))
  }

  return (
    <Screen back title={t('ind.sleepPlanner')} ground="home">
      <View style={{ gap: 12 }}>
        {/* Your Sleep Schedule */}
        <Card>
          <HomeSectionTitle>{t('ind.sleepSchedule')}</HomeSectionTitle>
          <TimeField label={t('ind.sleepBedtime')} icon="moon-outline" value={bed} wheelKey={bedKey} onChange={(v) => { setBed(v); setNote('') }} />
          <View style={styles.sep} />
          <TimeField label={t('ind.sleepWakeTime')} icon="sunny-outline" value={wake} wheelKey={wakeKey} onChange={(v) => { setWake(v); setNote('') }} />
          <View style={styles.inBed} accessible accessibilityLabel={`${t('ind.sleepTimeInBed')}: ${fmtSleep(inBed)}`}>
            <Footnote color={iOS.secondaryLabel}>{t('ind.sleepTimeInBed')}</Footnote>
            <AppText weight="600" style={styles.big}>{fmtSleep(inBed)}</AppText>
          </View>
        </Card>

        {/* Sleep Cycles (the Sleepytime idea) */}
        <Card>
          <HomeSectionTitle>{t('ind.sleepCycles')}</HomeSectionTitle>
          <Body color={iOS.secondaryLabel} style={{ marginTop: 4 }}>{t('ind.sleepForWake', { time: clock(wake) })}</Body>
          <View style={styles.chips}>
            {bedtimes.map((s) => (
              <Chip key={s.at.toISOString()} label={fmtTime(s.at)} sub={t('ind.sleepOfSleep', { value: fmtSleep(s.sleepMinutes) })}
                a11y={t('ind.sleepUseBedtime', { time: fmtTime(s.at) })}
                onPress={() => { setBed({ h: s.at.getHours(), m: s.at.getMinutes() }); setBedKey((k) => k + 1); setNote('') }} />
            ))}
          </View>
          <Body color={iOS.secondaryLabel} style={{ marginTop: 16 }}>{t('ind.sleepIfNow')}</Body>
          <View style={styles.chips}>
            {wakeTimes.map((s) => (
              <Chip key={s.at.toISOString()} label={fmtTime(s.at)} sub={t('ind.sleepOfSleep', { value: fmtSleep(s.sleepMinutes) })}
                a11y={t('ind.sleepUseWake', { time: fmtTime(s.at) })}
                onPress={() => { setWake({ h: s.at.getHours(), m: s.at.getMinutes() }); setWakeKey((k) => k + 1); setNote('') }} />
            ))}
          </View>
          <Footnote color={iOS.secondaryLabel} style={{ marginTop: 12 }}>{t('ind.sleepCyclesNote')}</Footnote>
        </Card>

        {/* Alarm and reminder (the person's own phone), then Save */}
        <Card>
          {forOther ? <Footnote color={iOS.secondaryLabel}>{t('ind.sleepOtherPhone')}</Footnote> : null}
          {forOther ? null : <>
          <View style={styles.toggle}>
            <View style={{ flex: 1 }}>
              <Body weight="600">{t('ind.sleepEnableSchedule')}</Body>
              <Footnote color={iOS.secondaryLabel}>{t('ind.sleepEnableScheduleHint')}</Footnote>
            </View>
            <Switch value={enable} onValueChange={setEnable} disabled={support === 'none'}
              accessibilityLabel={t('ind.sleepEnableSchedule')}
              trackColor={{ false: iOS.fill, true: iOS.tint }} thumbColor={theme.surface.solid} />
          </View>
          <View style={styles.sep} />
          <View style={styles.toggle}>
            <View style={{ flex: 1 }}>
              <Body weight="600">{t('ind.sleepBedtimeReminder')}</Body>
              <Footnote color={iOS.secondaryLabel}>{t('ind.sleepBedtimeReminderHint')}</Footnote>
            </View>
            <Switch value={remind} onValueChange={setRemind} disabled={support === 'none'}
              accessibilityLabel={t('ind.sleepBedtimeReminder')}
              trackColor={{ false: iOS.fill, true: iOS.tint }} thumbColor={theme.surface.solid} />
          </View>
          {support === 'notification' ? <Footnote color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{t('ind.sleepSilentNote')}</Footnote> : null}
          {support === 'clock' ? <Footnote color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{t('ind.sleepClockNote')}</Footnote> : null}
          {support === 'none' ? <Footnote color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{t('ind.sleepWebNote')}</Footnote> : null}
          </>}
          <View style={{ marginTop: 16 }}>
            <Button fullWidth onPress={save} disabled={busy} loading={busy}>{t('ind.sleepSave')}</Button>
          </View>
          {note ? <Body style={{ marginTop: 12 }} accessibilityLiveRegion="polite">{note}</Body> : null}
        </Card>
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  field: { marginTop: 8 },
  fieldHead: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: TOUCH.min },
  fieldValue: { fontSize: 17, color: iOS.label },
  big: { fontSize: 28, lineHeight: 34, color: iOS.label },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  stepBtn: {
    width: TOUCH.critical, height: TOUCH.critical, borderRadius: TOUCH.critical / 2, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: theme.surface.separator,
  },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: iOS.separator, marginVertical: 8 },
  inBed: { marginTop: 12, padding: 12, borderRadius: 16, backgroundColor: iOS.fillSecondary, alignItems: 'flex-end' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: {
    minHeight: 56, minWidth: 96, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, justifyContent: 'center',
    backgroundColor: iOS.fillSecondary,
  },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
})
