/**
 * Pieces shared by the workout screens (founder's workout PDF, 21 Dec 2026): the ticking clock,
 * the band's values during a recording, the stat tiles, the big type icon, the status chip and
 * one saved-workout row (Activity's Today list and Workout History).
 */
import React, { useEffect, useState } from 'react'
import { View, Pressable, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { AppText, Body, Footnote, iOS, ForwardChevron } from '../ui'
import { supabase } from '../../lib/supabase'
import { theme } from '../../lib/theme'
import { t, fmtTime } from '../../lib/i18n'
import { TOUCH, tintAlpha } from '../../constants/design'
import {
  bandDuring, sourceLabelKey, wholeMinutes, workoutLabel, type BandSample, type WorkoutRow,
} from '../../lib/workouts/workouts'

type IconName = React.ComponentProps<typeof Ionicons>['name']

/** Re-renders every `ms` while `on` (the clock on the recording screens). */
export function useNow(ms = 1000, on = true): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    if (!on) return
    setNow(new Date())
    const id = setInterval(() => setNow(new Date()), ms)
    return () => clearInterval(id)
  }, [ms, on])
  return now
}

/**
 * What the band recorded between `from` and `to` (now while `to` is null): calories, average,
 * highest and latest heart rate. Read again every 30 s during a recording. Null values stay null:
 * the screens show "—" (page 3: "never substitute zero").
 */
export function useBandDuring(patientId: string | null, from: Date | null, to: Date | null) {
  const [samples, setSamples] = useState<BandSample[]>([])
  const fromIso = from?.toISOString() ?? null
  const toIso = to?.toISOString() ?? null
  useEffect(() => {
    if (!patientId || !fromIso) return
    let gone = false
    const read = async () => {
      // From an hour before the start: the band's day total just before it gives the calorie baseline.
      const since = new Date(Date.parse(fromIso) - 3600e3).toISOString()
      let q = supabase.from('bracelet_readings').select('timestamp, heart_rate, calories')
        .eq('patient_id', patientId).gte('timestamp', since)
        .or('quality.is.null,quality.eq.reliable')
        .order('timestamp', { ascending: true }).limit(1000)
      if (toIso) q = q.lte('timestamp', toIso)
      const { data, error } = await q
      if (error) console.warn('[workout] band values not read:', error.message)
      if (!gone && data) setSamples(data as BandSample[])
    }
    read()
    if (toIso) return () => { gone = true }
    const id = setInterval(read, 30_000)
    return () => { gone = true; clearInterval(id) }
  }, [patientId, fromIso, toIso])
  return from ? bandDuring(samples, from, to ?? new Date()) : { calories: null, avgHeart: null, maxHeart: null, lastHeart: null }
}

/** "—" for a value the band didn't send, never 0. */
export const dash = (v: number | null | undefined, fmt: (n: number) => string): string => (v == null ? '—' : fmt(v))

/** A soft tile with an icon, a value and its label (recording and summary). */
export function StatTile({ icon, value, label }: { icon: IconName; value: string; label: string }) {
  return (
    <View style={styles.tile} accessible accessibilityLabel={`${label}: ${value}`}>
      <Ionicons name={icon} size={22} color={theme.brand.tintText} />
      <AppText weight="600" style={styles.tileValue}>{value}</AppText>
      <Footnote color={iOS.secondaryLabel}>{label}</Footnote>
    </View>
  )
}

/** The workout type's icon on its soft square, large (recording and summary). */
export function BigIcon({ name }: { name: string }) {
  return (
    <View style={styles.bigIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Ionicons name={name as IconName} size={40} color={theme.brand.tintText} />
    </View>
  )
}

/** "● Recording" / "Paused": a label, never colour alone. */
export function StatusChip({ paused }: { paused: boolean }) {
  return (
    <View style={styles.chip} accessible accessibilityLabel={t(paused ? 'ind.wkPaused' : 'ind.wkRecording')}>
      {paused ? null : <View style={styles.chipDot} />}
      <AppText weight="600" style={styles.chipText}>{t(paused ? 'ind.wkPaused' : 'ind.wkRecording')}</AppText>
    </View>
  )
}

/** The workout's name in the app's language (or the name typed for "Other"). */
export function workoutTitle(w: WorkoutRow): string {
  const l = workoutLabel(w)
  return l.name ?? t(l.key as string)
}

/** One saved workout (page 8): icon, name, time range · Band / Manual, minutes · kcal, chevron. */
export function WorkoutListRow({ w, onPress, rule, day }: { w: WorkoutRow; onPress: () => void; rule?: boolean; day?: string }) {
  const l = workoutLabel(w)
  const name = workoutTitle(w)
  const start = new Date(w.started_at)
  const end = w.ended_at ? new Date(w.ended_at) : new Date(start.getTime() + w.duration_seconds * 1000)
  const range = `${fmtTime(start)} – ${fmtTime(end)}`
  const source = sourceLabelKey(w)
  const when = [day, range, source ? t(source) : null].filter(Boolean).join(' · ')
  const minutes = t('ind.actMinutes', { n: wholeMinutes(w.duration_seconds) })
  const kcal = w.calories != null ? t('ind.actKcal', { n: w.calories.toLocaleString('en-US') }) : null
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      accessibilityLabel={[name, when, minutes, kcal].filter(Boolean).join('. ')}
      style={[styles.row, rule ? styles.rule : null]}>
      <View style={styles.rowIcon}>
        <Ionicons name={l.icon as IconName} size={24} color={theme.brand.tintText} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Body weight="600">{name}</Body>
        <Footnote color={iOS.secondaryLabel}>{when}</Footnote>
        <View style={styles.rowStats}>
          <Footnote color={theme.brand.tintText}>{minutes}</Footnote>
          {kcal ? (
            <>
              <Footnote color={theme.brand.tintText}>·</Footnote>
              <Ionicons name="flame-outline" size={14} color={theme.brand.tintText} />
              <Footnote color={theme.brand.tintText}>{kcal}</Footnote>
            </>
          ) : null}
        </View>
      </View>
      <ForwardChevron size={16} color={iOS.tertiaryLabel} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  tile: { flex: 1, padding: 16, borderRadius: 16, backgroundColor: iOS.fillSecondary, gap: 6 },
  tileValue: { fontSize: 24, lineHeight: 30, color: iOS.label, marginTop: 6 },
  bigIcon: {
    width: 96, height: 96, borderRadius: 28, alignItems: 'center', justifyContent: 'center',
    backgroundColor: iOS.fillSecondary, alignSelf: 'center',
  },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center',
    paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, backgroundColor: tintAlpha(0.12),
  },
  chipDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.brand.tint },
  chipText: { fontSize: 14, color: theme.brand.tintText },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: TOUCH.min },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  rowIcon: {
    width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    backgroundColor: iOS.fillSecondary,
  },
  rowStats: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
})
