/**
 * Activity (founder's concept video, 15 Nov 2026), opened from Home's Activity
 * section:
 *   Today's Activity · a ring for the share of the daily step goal, today's
 *     steps, "Daily goal: n", Edit goal → slider → Save Goal (the person only;
 *     saved on the account, patients.step_goal).
 *   Activity Trends · Month / Week / Day bars; tap a bar to read it; the average
 *     steps per recorded day.
 *   Distance and calories today, and Workouts (the sessions started on the band's sport mode,
 *     newest first), from the VB10 (founder, 19 Dec 2026). Hidden while a band sends none.
 *
 * One read of the server's vitals_history (reliable readings, hour buckets,
 * 28 days = 672 rows, under the API's 1,000-row cap) feeds everything.
 * A caregiver opens it with ?patientId= and sees the same, without Edit goal.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { View, Pressable, RefreshControl, StyleSheet } from 'react-native'
import { Screen, Card, AppText, Body, Footnote, Button, Segmented, iOS } from '../components/ui'
import { ProgressRing } from '../components/ui/ProgressRing'
import { GoalSlider } from '../components/activity/GoalSlider'
import { StepBars, type Bar } from '../components/activity/StepBars'
import { HomeSectionTitle } from '../components/home/HomeSectionTitle'
import { IconTile } from '../components/activity/IconTile'
import { useTargetPatient } from '../hooks/useTargetPatient'
import { useCanEditCare } from '../hooks/useCanEditCare'
import { supabase } from '../lib/supabase'
import { theme } from '../lib/theme'
import { t, fmtDate, fmtTime, fmtDateTime } from '../lib/i18n'
import { sportIcon, sportKey } from '../lib/bands/sleepWorkouts'
import { safeZone } from '../lib/insights/weekly'
import { RANGE_LABEL_KEY } from '../lib/vitalsHistory'
import {
  STEP_GOAL_MIN, averageDaily, goalOf, sliderStart, clampGoal, dayBars, dayTotalsBars, goalProgress, localMidnight, stepsToday,
  weekAverageBars, type StepRow,
} from '../lib/activity'

const RANGES = ['Month', 'Week', 'Day'] as const // her order
const n = (v: number) => v.toLocaleString('en-US')
const km = (m: number) => (m / 1000).toFixed(m >= 10_000 ? 1 : 2)

/** A row of band_workouts (lib/bands/storeSleepWorkouts.ts). */
interface WorkoutRow {
  started_at: string
  sport_code: number
  duration_seconds: number
  steps: number | null
  distance_m: number | null
  calories: number | null
  avg_heart_rate: number | null
}

export default function ActivityScreen() {
  const { patient, viewer, refresh } = useTargetPatient()
  // The person, or the Care Admin and caregivers they allow (founder, 24 Nov 2026).
  const canEdit = useCanEditCare(patient?.id ?? null, viewer) === true
  const tz = safeZone(patient?.timezone)
  const [rows, setRows] = useState<StepRow[] | null>(null)
  const [range, setRange] = useState(1) // Week
  const [selected, setSelected] = useState<number | null>(null)
  const [editing, setEditing] = useState(false)
  // No default goal (founder, 14 Dec 2026, Q9): steps alone until one is set.
  const goal = goalOf(patient?.step_goal)
  const [draft, setDraft] = useState(goal ?? STEP_GOAL_MIN)
  const [saving, setSaving] = useState(false)
  const [note, setNote] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [moved, setMoved] = useState<{ distance_m: number | null; calories: number | null } | null>(null)
  const [workouts, setWorkouts] = useState<WorkoutRow[] | null>(null)

  const load = useCallback(async () => {
    if (!patient?.id) return
    const since = localMidnight(new Date(), tz, 27).toISOString()
    const [{ data, error }, today, sessions] = await Promise.all([
      supabase.rpc('vitals_history', { p_patient: patient.id, p_since: since, p_bucket: '1 hour', p_origin: since }),
      // Today's distance and calories: the band's latest running total since local midnight.
      supabase.from('bracelet_readings').select('distance_m, calories')
        .eq('patient_id', patient.id).gte('timestamp', localMidnight(new Date(), tz).toISOString())
        .not('steps', 'is', null).order('timestamp', { ascending: false }).limit(1),
      supabase.from('band_workouts')
        .select('started_at, sport_code, duration_seconds, steps, distance_m, calories, avg_heart_rate')
        .eq('patient_id', patient.id).gte('started_at', since)
        .order('started_at', { ascending: false }).limit(20),
    ])
    if (error) console.warn('[activity] not loaded:', error.message)
    setRows((data as StepRow[]) ?? [])
    setMoved((today.data?.[0] as { distance_m: number | null; calories: number | null } | undefined) ?? null)
    // Hidden when it can't be read (e.g. a server without the table yet).
    setWorkouts(sessions.error ? null : ((sessions.data as WorkoutRow[] | null) ?? []))
  }, [patient?.id, tz])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (goal != null) setDraft(goal) }, [goal])

  const now = new Date()
  const today = rows ? stepsToday(rows, now, tz) : 0
  const progress = goalProgress(today, goal)

  const bars: Bar[] = useMemo(() => {
    if (!rows) return []
    const key = RANGES[range]
    if (key === 'Day') {
      return dayBars(rows, now, tz, localMidnight(now, tz)).map((b) => {
        const time = fmtTime(new Date(b.start.getTime() + 2 * 3600e3), { hour: 'numeric', hour12: true })
        return { key: b.start.toISOString(), label: time, value: b.value, a11y: t('ind.actBarDay', { time, n: n(b.value) }) }
      })
    }
    if (key === 'Week') {
      return dayTotalsBars(rows, now, tz, 7).map((b) => {
        const day = fmtDate(b.start, { weekday: 'short' })
        return { key: b.start.toISOString(), label: day, value: b.value, a11y: t('ind.actBarWeek', { day, n: n(b.value) }) }
      })
    }
    return weekAverageBars(rows, now, tz).map((b) => {
      const date = fmtDate(b.start, { day: 'numeric', month: 'short' })
      return { key: b.start.toISOString(), label: date, value: b.value, a11y: t('ind.actBarMonth', { date, n: n(b.value) }) }
    })
  }, [rows, range, tz]) // eslint-disable-line react-hooks/exhaustive-deps
  const sel = selected ?? bars.length - 1
  const average = rows ? averageDaily(rows, now, tz, RANGES[range] === 'Month' ? 28 : 7) : null

  const saveGoal = async () => {
    if (!patient?.id) return
    setSaving(true); setNote('')
    const { error } = await supabase.from('patients').update({ step_goal: clampGoal(draft) }).eq('id', patient.id)
    setSaving(false)
    if (error) { setNote(t('ind.actSaveFailed')); return }
    await refresh()
    setEditing(false)
    setNote(t('ind.actSaved'))
  }

  return (
    <Screen back title={t('ind.vitalActivity')} ground="home"
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={iOS.label}
        onRefresh={async () => { setRefreshing(true); await Promise.all([load(), refresh()]); setRefreshing(false) }} />}>
      <View style={{ gap: 12 }}>
        {/* Today's Activity */}
        <Card>
          <HomeSectionTitle>{t('ind.actToday')}</HomeSectionTitle>
          <View style={styles.todayRow} accessible accessibilityLabel={goal != null && progress
            ? `${n(today)} ${t('ind.actStepsToday')}. ${t('ind.actDailyGoal', { n: n(goal) })}. ${t(viewer === 'patient' ? 'ind.actRingA11y' : 'ind.actRingA11yOther', { pct: progress.pct })}`
            : `${n(today)} ${t('ind.actStepsToday')}`}>
            {progress ? <ProgressRing share={progress.share} label={`${progress.pct}%`} /> : null}
            <View style={{ flex: 1, alignItems: progress ? 'flex-end' : 'flex-start' }}>
              <AppText weight="600" style={styles.big}>{n(today)}</AppText>
              <Body color={iOS.secondaryLabel}>{t('ind.actStepsToday')}</Body>
              {goal != null ? <Footnote color={iOS.secondaryLabel}>{t('ind.actDailyGoal', { n: n(goal) })}</Footnote> : null}
            </View>
          </View>
          {moved && (moved.distance_m != null || moved.calories != null) ? (
            <View style={styles.moved}>
              {moved.distance_m != null ? (
                <View style={styles.movedItem} accessible accessibilityLabel={`${t('ind.actDistance')}: ${t('ind.actKm', { n: km(moved.distance_m) })}`}>
                  <IconTile name="navigate-outline" />
                  <View style={{ flex: 1 }}>
                    <Footnote color={iOS.secondaryLabel}>{t('ind.actDistance')}</Footnote>
                    <AppText weight="600" style={styles.movedValue}>{t('ind.actKm', { n: km(moved.distance_m) })}</AppText>
                  </View>
                </View>
              ) : null}
              {moved.calories != null ? (
                <View style={styles.movedItem} accessible accessibilityLabel={`${t('ind.actCalories')}: ${t('ind.actKcal', { n: n(moved.calories) })}`}>
                  <IconTile name="flame-outline" />
                  <View style={{ flex: 1 }}>
                    <Footnote color={iOS.secondaryLabel}>{t('ind.actCalories')}</Footnote>
                    <AppText weight="600" style={styles.movedValue}>{t('ind.actKcal', { n: n(moved.calories) })}</AppText>
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}
          <View style={styles.goalRow}>
            {canEdit && !editing ? (
              <Pressable onPress={() => { setDraft(goal ?? sliderStart(average)); setEditing(true); setNote('') }} accessibilityRole="button" style={styles.editPill}>
                <AppText variant="subhead" weight="600" color={theme.brand.tintText}>{t(goal != null ? 'ind.actEditGoal' : 'ind.actSetGoal')}</AppText>
              </Pressable>
            ) : <View />}
            {goal != null ? <Footnote color={iOS.secondaryLabel}>{t('ind.actGoalProgress')}</Footnote> : null}
          </View>
          {editing ? (
            <View style={styles.editor}>
              <AppText weight="600" style={{ fontSize: 16, color: iOS.label, textAlign: 'right' }}>{t('ind.actGoalSteps', { n: n(draft) })}</AppText>
              <GoalSlider value={draft} onChange={setDraft} label={t('ind.actGoalA11y')} />
              <Button fullWidth onPress={saveGoal} disabled={saving}>{t('ind.actSaveGoal')}</Button>
            </View>
          ) : null}
          {note ? <Footnote color={iOS.secondaryLabel} style={{ marginTop: 8 }} accessibilityLiveRegion="polite">{note}</Footnote> : null}
        </Card>

        {/* Workouts: sessions started on the band's sport mode */}
        {workouts ? (
          <Card>
            <HomeSectionTitle>{t('ind.actWorkouts')}</HomeSectionTitle>
            {workouts.length ? workouts.map((w, i) => {
              const parts = [t('ind.actMinutes', { n: Math.max(1, Math.round(w.duration_seconds / 60)) })]
              if (w.distance_m) parts.push(t('ind.actKm', { n: km(w.distance_m) }))
              if (w.steps) parts.push(t('ind.actSteps', { n: n(w.steps) }))
              if (w.calories) parts.push(t('ind.actKcal', { n: n(w.calories) }))
              const line = parts.join(' · ')
              const when = fmtDateTime(new Date(w.started_at))
              return (
                <View key={w.started_at} style={[styles.workout, i > 0 ? styles.workoutRule : null]} accessible
                  accessibilityLabel={`${t(sportKey(w.sport_code))}, ${when}. ${line}${w.avg_heart_rate ? `. ${t('ind.actAvgHeart', { n: w.avg_heart_rate })}` : ''}`}>
                  <View style={styles.workoutRow}>
                    <IconTile name={sportIcon(w.sport_code) as React.ComponentProps<typeof IconTile>['name']} size={40} />
                    <View style={{ flex: 1 }}>
                      <View style={styles.workoutHead}>
                        <Body weight="600" style={{ flex: 1 }}>{t(sportKey(w.sport_code))}</Body>
                        <Footnote color={iOS.secondaryLabel}>{when}</Footnote>
                      </View>
                      <Footnote color={iOS.secondaryLabel}>{line}</Footnote>
                      {w.avg_heart_rate ? <Footnote color={iOS.secondaryLabel}>{t('ind.actAvgHeart', { n: w.avg_heart_rate })}</Footnote> : null}
                    </View>
                  </View>
                </View>
              )
            }) : (
              <Body color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{t('ind.actWorkoutsNone')}</Body>
            )}
          </Card>
        ) : null}

        {/* Activity Trends */}
        <Card>
          <HomeSectionTitle>{t('ind.actTrends')}</HomeSectionTitle>
          <Segmented options={RANGES.map((r) => t(RANGE_LABEL_KEY[r]))} selectedIndex={range}
            onChange={(i) => { setRange(i); setSelected(null) }} style={{ marginTop: 8 }} />
          {rows && bars.some((b) => b.value > 0) ? (
            <>
              <StepBars bars={bars} selected={sel} onSelect={setSelected} />
              <View style={styles.inspect}>
                <AppText weight="600" style={{ fontSize: 16, color: iOS.label }}>{bars[sel] ? t('ind.actGoalSteps', { n: n(bars[sel].value) }) : ''}</AppText>
                <Footnote color={iOS.secondaryLabel}>{t('ind.actSelectBar')}</Footnote>
              </View>
              {average != null ? (
                <View style={styles.average}>
                  <AppText weight="600" style={{ fontSize: 16, color: iOS.label }}>{t('ind.actAverage', { n: n(average) })}</AppText>
                  <Footnote color={iOS.secondaryLabel}>{t('ind.actRecorded')}</Footnote>
                </View>
              ) : null}
            </>
          ) : (
            <Body color={iOS.secondaryLabel} style={{ marginTop: 16 }}>{rows ? t('ind.activityNoData') : t('loading')}</Body>
          )}
        </Card>
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  movedItem: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  workoutRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  moved: {
    flexDirection: 'row', gap: 16, marginTop: 12, paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator,
  },
  movedValue: { fontSize: 20, lineHeight: 26, color: iOS.label },
  workout: { paddingVertical: 10, gap: 2 },
  workoutRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  workoutHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  todayRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 8 },
  big: { fontSize: 32, lineHeight: 38, color: iOS.label },
  goalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  editPill: {
    minHeight: 36, paddingHorizontal: 14, borderRadius: 999, justifyContent: 'center',
    borderWidth: 1, borderColor: theme.surface.separator,
  },
  editor: { marginTop: 12, padding: 12, borderRadius: 16, backgroundColor: iOS.fillSecondary, gap: 8 },
  inspect: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  average: { marginTop: 12, padding: 12, borderRadius: 16, backgroundColor: iOS.fillSecondary, alignItems: 'flex-end' },
})
