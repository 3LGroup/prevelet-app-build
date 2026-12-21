/**
 * Add Workout (founder's workout PDF, 21 Dec 2026, page 7): type, date, start and end time, the
 * duration worked out from them, optional calories, Save Workout / Cancel. Dates and times are
 * checked, an overlap with a saved workout is flagged before saving, the entry is labelled Manual,
 * and no heart rate is ever made up for it. The person only.
 */
import React, { useEffect, useMemo, useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { router } from 'expo-router'
import { Screen, Card, AppText, Body, Footnote, Input, Button, MenuPicker, iOS } from '../../components/ui'
import { DateField, TimeField } from '../../components/records/WhenFields'
import { workoutTitle } from '../../components/workouts/WorkoutParts'
import { useTargetPatient } from '../../hooks/useTargetPatient'
import { supabase } from '../../lib/supabase'
import { t, fmtTime } from '../../lib/i18n'
import { confirmAction } from '../../lib/account/notify'
import {
  CUSTOM_NAME_MAX, MANUAL_DAYS_BACK, WORKOUT_COLUMNS, WORKOUT_KINDS, checkManual, isWorkoutKind, kindKey, overlapping,
  wholeMinutes, type WorkoutKind, type WorkoutRow,
} from '../../lib/workouts/workouts'

/** Today at h:00 local, a starting point for the two times. */
const at = (h: number, m = 0) => { const d = new Date(); d.setHours(h, m, 0, 0); return d }

/** The same calendar day as `day`, at the time of day of `time`. */
const onDay = (day: Date, time: Date) => {
  const d = new Date(day)
  d.setHours(time.getHours(), time.getMinutes(), 0, 0)
  return d
}

export default function AddWorkout() {
  const { patient, viewer } = useTargetPatient()
  const [kind, setKind] = useState<WorkoutKind>('walking')
  const [customName, setCustomName] = useState('')
  const [day, setDay] = useState(() => new Date())
  // A recent half hour that has already ended: from the last full hour, or 8:00 AM her example.
  const [startT, setStartT] = useState(() => { const n = new Date(); return n.getHours() >= 1 ? at(n.getHours() - 1) : at(0) })
  const [endT, setEndT] = useState(() => { const n = new Date(); return n.getHours() >= 1 ? at(n.getHours() - 1, 30) : at(0, 30) })
  const [kcal, setKcal] = useState('')
  const [saving, setSaving] = useState(false)
  const [note, setNote] = useState('')
  const [saved, setSaved] = useState<WorkoutRow[]>([])

  const start = onDay(day, startT)
  const end = onDay(day, endT)
  const problem = checkManual({ kind, customName, start, end, kcal })
  const minutes = end > start ? wholeMinutes((end.getTime() - start.getTime()) / 1000) : null

  // The person's saved workouts around that day, to flag an overlap.
  useEffect(() => {
    if (!patient?.id) return
    const from = new Date(day); from.setHours(0, 0, 0, 0); from.setDate(from.getDate() - 1)
    const to = new Date(day); to.setHours(23, 59, 59, 999); to.setDate(to.getDate() + 1)
    supabase.from('band_workouts').select(WORKOUT_COLUMNS).eq('patient_id', patient.id)
      .gte('started_at', from.toISOString()).lte('started_at', to.toISOString())
      .then(({ data }) => setSaved((data as WorkoutRow[] | null) ?? []))
  }, [patient?.id, day.toDateString()]) // eslint-disable-line react-hooks/exhaustive-deps

  const kinds = useMemo(() => WORKOUT_KINDS.map((k) => ({ label: t(kindKey(k.key)), value: k.key })), [])

  const save = async () => {
    if (!patient?.id || viewer !== 'patient' || problem) return
    const clash = overlapping(saved, start, end)[0]
    if (clash) {
      const ok = await confirmAction({
        title: t('ind.wkOverlapTitle'),
        message: t('ind.wkOverlap', { name: workoutTitle(clash), time: fmtTime(new Date(clash.started_at)) }),
        confirmLabel: t('ind.wkSaveAnyway'), cancelLabel: t('ind.wkCancel'),
      })
      if (!ok) return
    }
    setSaving(true); setNote('')
    const { error } = await supabase.from('band_workouts').insert({
      patient_id: patient.id,
      source: 'manual',
      device_name: 'Manual',
      activity: kind,
      custom_name: kind === 'other' ? customName.trim() : null,
      started_at: start.toISOString(),
      ended_at: end.toISOString(),
      duration_seconds: Math.round((end.getTime() - start.getTime()) / 1000),
      calories: kcal.trim() ? Number(kcal.trim()) : null,
    })
    setSaving(false)
    if (error) { console.warn('[workout] not added:', error.message); setNote(t('ind.wkSaveFailed')); return }
    router.back()
  }

  const oldest = new Date(); oldest.setDate(oldest.getDate() - MANUAL_DAYS_BACK)

  return (
    <Screen back title={t('ind.wkAddTitle')} ground="home">
      <View style={{ gap: 16 }}>
        <Card>
          <View style={{ gap: 12 }}>
            <MenuPicker label={t('ind.wkType')} options={kinds} value={kind}
              onChange={(v) => { if (isWorkoutKind(v)) setKind(v) }} />
            {kind === 'other' ? (
              <Input label={t('ind.wkOtherName')} value={customName} onChangeText={setCustomName}
                maxLength={CUSTOM_NAME_MAX} autoCapitalize="sentences" />
            ) : null}
            <View style={styles.sep} />
            <DateField label={t('ind.wkDate')} value={day}
              onChange={(d) => setDay(d > new Date() ? new Date() : d < oldest ? oldest : d)} />
            <View style={styles.sep} />
            <TimeField label={t('ind.wkStartTime')} value={startT} onChange={setStartT} />
            <View style={styles.sep} />
            <TimeField label={t('ind.wkEndTime')} value={endT} onChange={setEndT} />
            <View style={[styles.sep, { marginBottom: 4 }]} />
            <View style={styles.duration} accessible accessibilityLabel={`${t('ind.wkDuration')}: ${minutes != null ? t('ind.actMinutes', { n: minutes }) : '—'}`}>
              <Body style={{ flex: 1 }}>{t('ind.wkDuration')}</Body>
              <AppText weight="600" style={{ fontSize: 17, color: iOS.label }}>{minutes != null ? t('ind.actMinutes', { n: minutes }) : '—'}</AppText>
            </View>
            <Input label={t('ind.wkKcalOptional')} value={kcal} onChangeText={(v) => setKcal(v.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad" maxLength={5} rightIcon="flame-outline" />
            <Footnote color={iOS.secondaryLabel}>{t('ind.wkKcalHint')}</Footnote>
          </View>
        </Card>
        {problem ? <Footnote color={iOS.secondaryLabel} accessibilityLiveRegion="polite">{t(`ind.wkErr_${problem}`)}</Footnote> : null}
        <Button fullWidth size="lg" icon="checkmark" disabled={!!problem} loading={saving} onPress={save}>{t('ind.wkSave')}</Button>
        <Button fullWidth size="lg" variant="outline" onPress={() => router.back()}>{t('ind.wkCancel')}</Button>
        {note ? <Footnote color={iOS.secondaryLabel} style={{ textAlign: 'center' }} accessibilityLiveRegion="polite">{note}</Footnote> : null}
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: iOS.separator },
  duration: { flexDirection: 'row', alignItems: 'center' },
})
