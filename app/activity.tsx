/**
 * Activity (founder's concept video, 15 Nov 2026), opened from Home's Activity
 * section:
 *   Today's Activity · a ring for the share of the daily step goal, today's
 *     steps, "Daily goal: n", Edit goal → slider → Save Goal (the person only;
 *     saved on the account, patients.step_goal).
 *   Activity Trends · Month / Week / Day bars; tap a bar to read it; the average
 *     steps per recorded day.
 *   Distance and calories today from the VB10 (founder, 19 Dec 2026; kept under the steps, her
 *     answer of 21 Dec 2026). Hidden while a band sends none.
 *   Workouts (founder's workout PDF, 21 Dec 2026): today's workouts (recorded in the app, added
 *     by hand, or started on the band), "+ Add workout", Start Workout, Add Previous Workout,
 *     the minimized recording with Return to Workout, and View Workout History. app/workout/*.
 *
 * One read of the server's vitals_history (reliable readings, hour buckets,
 * 28 days = 672 rows, under the API's 1,000-row cap) feeds everything.
 * A caregiver opens it with ?patientId= and sees the same, without Edit goal.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { View, Pressable, RefreshControl, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router, useFocusEffect } from 'expo-router'
import { Screen, Card, AppText, Body, Footnote, Button, Segmented, iOS, ForwardChevron } from '../components/ui'
import { ProgressRing } from '../components/ui/ProgressRing'
import { GoalSlider } from '../components/activity/GoalSlider'
import { StepBars, type Bar } from '../components/activity/StepBars'
import { HomeSectionTitle } from '../components/home/HomeSectionTitle'
import { IconTile } from '../components/activity/IconTile'
import { useTargetPatient } from '../hooks/useTargetPatient'
import { useCanEditCare } from '../hooks/useCanEditCare'
import { supabase } from '../lib/supabase'
import { theme } from '../lib/theme'
import { t, fmtDate, fmtTime } from '../lib/i18n'
import { StatusChip, WorkoutListRow, useBandDuring, useNow } from '../components/workouts/WorkoutParts'
import { useWorkoutStore } from '../stores/workoutStore'
import { WORKOUT_COLUMNS, elapsedSeconds, fmtClock, kindIcon, kindKey, mergeWorkouts, type ActiveWorkout, type WorkoutRow } from '../lib/workouts/workouts'
import { safeZone } from '../lib/insights/weekly'
import { RANGE_LABEL_KEY } from '../lib/vitalsHistory'
import {
  STEP_GOAL_MIN, averageDaily, goalOf, sliderStart, clampGoal, dayBars, dayTotalsBars, dayKey, goalProgress, localMidnight, stepsToday,
  weekAverageBars, type StepRow,
} from '../lib/activity'

const RANGES = ['Month', 'Week', 'Day'] as const // her order
const n = (v: number) => v.toLocaleString('en-US')
const km = (m: number) => (m / 1000).toFixed(m >= 10_000 ? 1 : 2)

export default function ActivityScreen() {
  const { patient, viewer, refresh, params } = useTargetPatient()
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
      supabase.from('band_workouts').select(WORKOUT_COLUMNS)
        .eq('patient_id', patient.id).gte('started_at', since)
        .order('started_at', { ascending: false }).limit(100),
    ])
    if (error) console.warn('[activity] not loaded:', error.message)
    setRows((data as StepRow[]) ?? [])
    setMoved((today.data?.[0] as { distance_m: number | null; calories: number | null } | undefined) ?? null)
    // Hidden when it can't be read (e.g. a server without the table yet).
    setWorkouts(sessions.error ? null : mergeWorkouts((sessions.data as WorkoutRow[] | null) ?? []))
  }, [patient?.id, tz])
  // Again on return from a workout screen (a saved or deleted workout).
  useFocusEffect(useCallback(() => { load() }, [load]))
  useEffect(() => { if (goal != null) setDraft(goal) }, [goal])

  const now = new Date()
  const today = rows ? stepsToday(rows, now, tz) : 0
  // Workouts are recorded and added by the person only; caregivers read them.
  const own = viewer === 'patient'
  const active = useWorkoutStore((st) => st.active)
  const recording = own && active && active.patientId === patient?.id ? active : null
  const todayKey = dayKey(now, tz)
  const todays = (workouts ?? []).filter((w) => dayKey(new Date(w.started_at), tz) === todayKey)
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

        {/* Workouts (founder's workout PDF, 21 Dec 2026): recording, today's list, start / add */}
        {workouts ? (
          <Card>
            <HomeSectionTitle trailing={recording ? (
              <StatusChip paused={!recording.runningSince} />
            ) : own ? (
              <Pressable onPress={() => router.push('/workout/add')} accessibilityRole="button" hitSlop={8} style={styles.addLink}>
                <Ionicons name="add" size={20} color={theme.brand.tintText} />
                <AppText variant="subhead" weight="600" color={theme.brand.tintText}>{t('ind.wkAdd')}</AppText>
              </Pressable>
            ) : undefined}>{t('ind.actWorkouts')}</HomeSectionTitle>

            {recording ? (
              <RecordingRow active={recording} />
            ) : todays.length ? (
              <>
                <Footnote color={iOS.secondaryLabel} style={{ marginTop: 4 }}>{t('ind.wkToday')}</Footnote>
                {todays.map((w, i) => (
                  <WorkoutListRow key={w.id ?? w.started_at} w={w} rule={i > 0}
                    onPress={() => w.id && router.push({ pathname: '/workout/[id]', params: { ...params, id: w.id } } as never)} />
                ))}
                {own ? <Button fullWidth variant="outline" icon="play" onPress={() => router.push('/workout/choose')}>{t('ind.wkStart')}</Button> : null}
              </>
            ) : (
              <View style={{ gap: 12, marginTop: 4 }}>
                <Body color={iOS.secondaryLabel}>{t('ind.wkNoneToday')}</Body>
                {own ? (
                  <>
                    <Button fullWidth size="lg" icon="play" onPress={() => router.push('/workout/choose')}>{t('ind.wkStart')}</Button>
                    <Button fullWidth size="lg" variant="outline" icon="clock.arrow.circlepath" onPress={() => router.push('/workout/add')}>{t('ind.wkAddPrevious')}</Button>
                  </>
                ) : null}
              </View>
            )}
            {!recording && workouts.length ? (
              <Pressable onPress={() => router.push({ pathname: '/workout/history', params } as never)} accessibilityRole="button" style={styles.historyLink}>
                <AppText variant="subhead" weight="600" color={theme.brand.tintText}>{t('ind.wkHistory')}</AppText>
                <ForwardChevron size={14} color={theme.brand.tintText} />
              </Pressable>
            ) : null}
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

/** The minimized recording (page 4): type, running time and estimated calories, Return to Workout. */
function RecordingRow({ active }: { active: ActiveWorkout }) {
  const paused = !active.runningSince
  const now = useNow(1000, !paused)
  const from = useMemo(() => new Date(active.startedAt), [active.startedAt])
  const to = useMemo(() => (paused && active.pausedAt ? new Date(active.pausedAt) : null), [paused, active.pausedAt])
  const band = useBandDuring(active.patientId, from, to)
  const name = active.kind === 'other' && active.customName ? active.customName : t(kindKey(active.kind))
  const line = [fmtClock(elapsedSeconds(active, now)), band.calories != null ? t('ind.wkEstimated', { n: band.calories }) : null].filter(Boolean).join(' · ')
  return (
    <View style={{ gap: 12, marginTop: 8 }}>
      <View style={styles.workoutRow} accessible accessibilityLabel={`${name}. ${line}`}>
        <IconTile name={kindIcon(active.kind) as React.ComponentProps<typeof IconTile>['name']} size={52} />
        <View style={{ flex: 1, gap: 2 }}>
          <Body weight="600">{name}</Body>
          <Footnote color={iOS.secondaryLabel}>{line}</Footnote>
        </View>
      </View>
      <Button fullWidth size="lg" icon="chevron.up" onPress={() => router.push('/workout/record')}>{t('ind.wkReturn')}</Button>
    </View>
  )
}

const styles = StyleSheet.create({
  addLink: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 },
  historyLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, marginTop: 4 },
  movedItem: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  workoutRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  moved: {
    flexDirection: 'row', gap: 16, marginTop: 12, paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator,
  },
  movedValue: { fontSize: 20, lineHeight: 26, color: iOS.label },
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
