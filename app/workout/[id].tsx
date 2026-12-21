/**
 * One saved workout (founder's workout PDF, 21 Dec 2026, page 8: "Tap a row to view details"):
 * its type, day and time range, Band or Manual, and what was recorded (duration, calories, average
 * and highest heart rate, distance, steps), "—" for what wasn't. The person may delete a workout
 * they recorded or added; a band's own session comes back with the next sync, so it has no delete.
 */
import React, { useEffect, useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Screen, AppText, Body, Footnote, Button, Card, iOS } from '../../components/ui'
import { BigIcon, StatTile, dash, workoutTitle } from '../../components/workouts/WorkoutParts'
import { useTargetPatient } from '../../hooks/useTargetPatient'
import { supabase } from '../../lib/supabase'
import { t, fmtTime } from '../../lib/i18n'
import { confirmAction, notify } from '../../lib/account/notify'
import { dayLabel } from '../../lib/workouts/days'
import { WORKOUT_COLUMNS, sourceLabelKey, wholeMinutes, workoutLabel, type WorkoutRow } from '../../lib/workouts/workouts'

const km = (m: number) => (m / 1000).toFixed(m >= 10_000 ? 1 : 2)

export default function WorkoutDetail() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { patient, viewer } = useTargetPatient()
  const [w, setW] = useState<WorkoutRow | null | undefined>(undefined)

  useEffect(() => {
    if (!patient?.id || !id) return
    supabase.from('band_workouts').select(WORKOUT_COLUMNS).eq('id', id).eq('patient_id', patient.id).maybeSingle()
      .then(({ data }) => setW((data as WorkoutRow | null) ?? null))
  }, [id, patient?.id])

  if (!w) {
    return (
      <Screen back title={t('ind.wkDetail')} ground="home">
        <Body color={iOS.secondaryLabel}>{w === null ? t('ind.wkNotFound') : t('loading')}</Body>
      </Screen>
    )
  }

  const start = new Date(w.started_at)
  const end = w.ended_at ? new Date(w.ended_at) : new Date(start.getTime() + w.duration_seconds * 1000)
  const source = sourceLabelKey(w)
  const when = [`${dayLabel(start)} · ${fmtTime(start)} – ${fmtTime(end)}`, source ? t(source) : null].filter(Boolean).join(' · ')
  const mine = viewer === 'patient' && (w.source === 'app' || w.source === 'manual')
  const n = (v: number) => v.toLocaleString('en-US')

  const remove = async () => {
    const ok = await confirmAction({
      title: t('ind.wkDeleteTitle'), message: t('ind.wkDeleteBody'),
      confirmLabel: t('ind.wkDelete'), cancelLabel: t('ind.wkCancel'), destructive: true,
    })
    if (!ok || !w.id) return
    const { error } = await supabase.from('band_workouts').delete().eq('id', w.id)
    if (error) { notify(t('ind.wkDeleteFailed')); return }
    router.back()
  }

  return (
    <Screen back title={t('ind.wkDetail')} ground="home">
      <View style={{ gap: 16 }}>
        <View style={{ gap: 8, alignItems: 'center' }}>
          <BigIcon name={workoutLabel(w).icon} />
          <AppText weight="600" style={styles.name}>{workoutTitle(w)}</AppText>
          <Footnote color={iOS.secondaryLabel} style={{ textAlign: 'center' }}>{when}</Footnote>
        </View>
        <Card>
          <View style={{ gap: 12 }}>
            <View style={styles.pair}>
              <StatTile icon="stopwatch-outline" value={t('ind.actMinutes', { n: wholeMinutes(w.duration_seconds) })} label={t('ind.wkDuration')} />
              <StatTile icon="flame-outline" value={dash(w.calories, (v) => t('ind.actKcal', { n: n(v) }))} label={t('ind.wkCalories')} />
            </View>
            {/* A typed-in workout never has a heart rate, so those tiles aren't shown for it. */}
            {w.source !== 'manual' ? (
              <View style={styles.pair}>
                <StatTile icon="heart-outline" value={dash(w.avg_heart_rate, (v) => `${v} bpm`)} label={t('ind.wkAvgHeart')} />
                <StatTile icon="pulse-outline" value={dash(w.max_heart_rate, (v) => `${v} bpm`)} label={t('ind.wkMaxHeart')} />
              </View>
            ) : null}
            {w.distance_m != null || w.steps != null ? (
              <View style={styles.pair}>
                <StatTile icon="navigate-outline" value={dash(w.distance_m, (v) => t('ind.actKm', { n: km(v) }))} label={t('ind.wkDistance')} />
                <StatTile icon="footsteps-outline" value={dash(w.steps, n)} label={t('ind.wkSteps')} />
              </View>
            ) : null}
          </View>
        </Card>
        {mine ? <Button fullWidth variant="destructive" onPress={remove}>{t('ind.wkDelete')}</Button> : null}
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  name: { fontSize: 24, lineHeight: 30, color: iOS.label, textAlign: 'center' },
  pair: { flexDirection: 'row', gap: 12 },
})
