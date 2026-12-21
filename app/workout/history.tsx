/**
 * Workout History (founder's workout PDF, 21 Dec 2026, page 8: "View Workout History"): every saved
 * workout, newest first, under its day, a band copy of a session recorded in the app shown once.
 * Tapping one opens its details. A caregiver opens it with ?patientId= and reads the same.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { View, RefreshControl } from 'react-native'
import { router } from 'expo-router'
import { Screen, Card, Body, Footnote, iOS } from '../../components/ui'
import { WorkoutListRow } from '../../components/workouts/WorkoutParts'
import { useTargetPatient } from '../../hooks/useTargetPatient'
import { supabase } from '../../lib/supabase'
import { t } from '../../lib/i18n'
import { safeZone } from '../../lib/insights/weekly'
import { dayKey } from '../../lib/activity'
import { dayLabel } from '../../lib/workouts/days'
import { WORKOUT_COLUMNS, mergeWorkouts, type WorkoutRow } from '../../lib/workouts/workouts'

export default function WorkoutHistory() {
  const { patient, params } = useTargetPatient()
  const tz = safeZone(patient?.timezone)
  const [rows, setRows] = useState<WorkoutRow[] | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    if (!patient?.id) return
    const { data, error } = await supabase.from('band_workouts').select(WORKOUT_COLUMNS)
      .eq('patient_id', patient.id).order('started_at', { ascending: false }).limit(300)
    if (error) console.warn('[workouts] history not loaded:', error.message)
    setRows(mergeWorkouts((data as WorkoutRow[] | null) ?? []))
  }, [patient?.id])
  useEffect(() => { load() }, [load])

  const days = useMemo(() => {
    const out: { key: string; label: string; items: WorkoutRow[] }[] = []
    for (const w of rows ?? []) {
      const at = new Date(w.started_at)
      const key = dayKey(at, tz)
      const last = out[out.length - 1]
      if (last && last.key === key) last.items.push(w)
      else out.push({ key, label: dayLabel(at), items: [w] })
    }
    return out
  }, [rows, tz])

  return (
    <Screen back title={t('ind.wkHistoryTitle')} ground="home"
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={iOS.label}
        onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false) }} />}>
      <View style={{ gap: 12 }}>
        {rows == null ? <Body color={iOS.secondaryLabel}>{t('loading')}</Body> : null}
        {rows && !rows.length ? <Card><Body color={iOS.secondaryLabel}>{t('ind.wkHistoryNone')}</Body></Card> : null}
        {days.map((d) => (
          <Card key={d.key}>
            <Footnote color={iOS.secondaryLabel} accessibilityRole="header">{d.label}</Footnote>
            {d.items.map((w, i) => (
              <WorkoutListRow key={w.id ?? w.started_at} w={w} rule={i > 0}
                onPress={() => w.id && router.push({ pathname: '/workout/[id]', params: { ...params, id: w.id } } as never)} />
            ))}
          </Card>
        ))}
      </View>
    </Screen>
  )
}
