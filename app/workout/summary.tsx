/**
 * Workout Summary (founder's workout PDF, 21 Dec 2026, page 6): the finished recording's type,
 * day and time range, duration, estimated calories, average and maximum heart rate from the band
 * ("—" when it sent none), then Save Workout, Resume Workout and Discard Workout (asked first).
 * Save writes once and returns to Activity; Back keeps the paused recording.
 */
import React, { useMemo, useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { router } from 'expo-router'
import { Screen, AppText, Body, Footnote, Button, Card, iOS } from '../../components/ui'
import { BigIcon, StatTile, dash, useBandDuring } from '../../components/workouts/WorkoutParts'
import { useWorkoutStore } from '../../stores/workoutStore'
import { supabase } from '../../lib/supabase'
import { t, fmtTime } from '../../lib/i18n'
import { confirmAction } from '../../lib/account/notify'
import { dayLabel } from '../../lib/workouts/days'
import { elapsedSeconds, kindIcon, kindKey, wholeMinutes } from '../../lib/workouts/workouts'

export default function WorkoutSummary() {
  const active = useWorkoutStore((s) => s.active)
  const resume = useWorkoutStore((s) => s.resume)
  const clear = useWorkoutStore((s) => s.clear)
  const [saving, setSaving] = useState(false)
  const [note, setNote] = useState('')

  const from = useMemo(() => (active ? new Date(active.startedAt) : null), [active?.startedAt]) // eslint-disable-line react-hooks/exhaustive-deps
  const end = useMemo(() => (active ? new Date(active.pausedAt ?? Date.now()) : null), [active?.pausedAt]) // eslint-disable-line react-hooks/exhaustive-deps
  const band = useBandDuring(active?.patientId ?? null, from, end)

  if (!active || !from || !end) {
    return <Screen back title={t('ind.wkSummary')} ground="home"><Body color={iOS.secondaryLabel}>{t('ind.wkNotFound')}</Body></Screen>
  }

  const name = active.kind === 'other' && active.customName ? active.customName : t(kindKey(active.kind))
  const seconds = Math.max(1, elapsedSeconds(active, end))
  const when = `${dayLabel(from)} · ${fmtTime(from)} – ${fmtTime(end)}`

  const save = async () => {
    setSaving(true); setNote('')
    const { error } = await supabase.from('band_workouts').insert({
      patient_id: active.patientId,
      source: 'app',
      device_name: 'Prevelet',
      activity: active.kind,
      custom_name: active.kind === 'other' ? active.customName : null,
      started_at: from.toISOString(),
      ended_at: end.getTime() > from.getTime() ? end.toISOString() : new Date(from.getTime() + seconds * 1000).toISOString(),
      duration_seconds: seconds,
      calories: band.calories,
      avg_heart_rate: band.avgHeart,
      max_heart_rate: band.maxHeart,
    })
    setSaving(false)
    if (error) { console.warn('[workout] not saved:', error.message); setNote(t('ind.wkSaveFailed')); return }
    // Leave first, then forget the recording, so the screens underneath never see it vanish.
    router.dismissTo('/activity')
    clear()
  }

  const discard = async () => {
    const ok = await confirmAction({
      title: t('ind.wkDiscardTitle'), message: t('ind.wkDiscardBody'),
      confirmLabel: t('ind.wkDiscard'), cancelLabel: t('ind.wkCancel'), destructive: true,
    })
    if (!ok) return
    // Leave first, then forget the recording, so the screens underneath never see it vanish.
    router.dismissTo('/activity')
    clear()
  }

  return (
    <Screen back title={t('ind.wkSummary')} ground="home">
      <View style={{ gap: 16 }}>
        <View style={{ gap: 8, alignItems: 'center' }}>
          <BigIcon name={kindIcon(active.kind)} />
          <AppText weight="600" style={styles.name}>{name}</AppText>
          <Footnote color={iOS.secondaryLabel}>{when}</Footnote>
        </View>
        <Card>
          <View style={styles.grid}>
            <View style={styles.pair}>
              <StatTile icon="stopwatch-outline" value={t('ind.actMinutes', { n: wholeMinutes(seconds) })} label={t('ind.wkDuration')} />
              <StatTile icon="flame-outline" value={dash(band.calories, (n) => t('ind.actKcal', { n }))} label={t('ind.wkCalories')} />
            </View>
            <View style={styles.pair}>
              <StatTile icon="heart-outline" value={dash(band.avgHeart, (n) => `${n} bpm`)} label={t('ind.wkAvgHeart')} />
              <StatTile icon="pulse-outline" value={dash(band.maxHeart, (n) => `${n} bpm`)} label={t('ind.wkMaxHeart')} />
            </View>
          </View>
        </Card>
        <Button fullWidth size="lg" icon="checkmark" loading={saving} onPress={save}>{t('ind.wkSave')}</Button>
        <Button fullWidth size="lg" variant="outline" icon="play"
          onPress={() => { resume(); router.back() }}>{t('ind.wkResumeWorkout')}</Button>
        <Button fullWidth variant="destructive" onPress={discard}>
          {t('ind.wkDiscard')}
        </Button>
        {note ? <Footnote color={iOS.secondaryLabel} style={{ textAlign: 'center' }} accessibilityLiveRegion="polite">{note}</Footnote> : null}
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  name: { fontSize: 24, lineHeight: 30, color: iOS.label, textAlign: 'center' },
  grid: { gap: 12 },
  pair: { flexDirection: 'row', gap: 12 },
})
