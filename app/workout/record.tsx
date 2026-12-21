/**
 * Recording and Paused (founder's workout PDF, 21 Dec 2026, pages 3 and 5): the type's icon and
 * name, "● Recording" or "Paused", the duration, estimated calories and heart rate from the band
 * ("—" when it sends none, never 0), Pause / Resume and Finish Workout.
 * Back and Minimize leave the screen with the timer running (page 4: Activity shows Return to
 * Workout). Paused time doesn't count. Finish pauses and opens the summary, where Back returns here.
 */
import React, { useMemo } from 'react'
import { View, StyleSheet } from 'react-native'
import { router } from 'expo-router'
import { Screen, AppText, Body, Footnote, Button, BarButton, Card, iOS } from '../../components/ui'
import { BigIcon, StatTile, StatusChip, dash, useBandDuring, useNow } from '../../components/workouts/WorkoutParts'
import { useWorkoutStore } from '../../stores/workoutStore'
import { t } from '../../lib/i18n'
import { elapsedSeconds, fmtClock, kindIcon, kindKey } from '../../lib/workouts/workouts'

export default function RecordWorkout() {
  const active = useWorkoutStore((s) => s.active)
  const pause = useWorkoutStore((s) => s.pause)
  const resume = useWorkoutStore((s) => s.resume)
  const paused = !!active && !active.runningSince
  const now = useNow(1000, !!active && !paused)

  const from = useMemo(() => (active ? new Date(active.startedAt) : null), [active?.startedAt]) // eslint-disable-line react-hooks/exhaustive-deps
  const to = useMemo(() => (paused && active?.pausedAt ? new Date(active.pausedAt) : null), [paused, active?.pausedAt]) // eslint-disable-line react-hooks/exhaustive-deps
  const band = useBandDuring(active?.patientId ?? null, from, to)

  const minimize = useMemo(() => (
    <BarButton label={t('ind.wkMinimize')} accessibilityLabel={t('ind.wkMinimize')} onPress={() => router.back()} />
  ), [])

  // Nothing being recorded (saved or discarded from the summary).
  if (!active) return <Screen back title="" ground="home"><Body color={iOS.secondaryLabel}>{t('ind.wkNotFound')}</Body></Screen>

  const name = active.kind === 'other' && active.customName ? active.customName : t(kindKey(active.kind))
  const seconds = elapsedSeconds(active, now)

  return (
    <Screen back title="" headerRight={minimize} ground="home">
      <View style={{ gap: 16 }}>
        <View style={{ gap: 10, alignItems: 'center' }}>
          <BigIcon name={kindIcon(active.kind)} />
          <AppText weight="600" style={styles.name} accessibilityRole="header">{name}</AppText>
          <StatusChip paused={paused} />
        </View>

        <Card>
          <View accessible accessibilityLabel={`${t('ind.wkDuration')}: ${fmtClock(seconds)}`} style={{ alignItems: 'center' }}>
            <AppText weight="700" style={styles.clock}>{fmtClock(seconds)}</AppText>
            <Body color={iOS.secondaryLabel}>{t('ind.wkDuration')}</Body>
          </View>
          <View style={styles.tiles}>
            <StatTile icon="flame-outline" value={dash(band.calories, (n) => t('ind.actKcal', { n }))} label={t('ind.wkCalories')} />
            <StatTile icon="pulse-outline" value={dash(band.lastHeart, (n) => `${n} bpm`)}
              label={t(paused ? 'ind.wkLastHeart' : 'ind.wkHeart')} />
          </View>
        </Card>

        {paused ? (
          <Button fullWidth size="lg" icon="play" onPress={resume}>{t('ind.wkResume')}</Button>
        ) : (
          <Button fullWidth size="lg" icon="pause" onPress={pause}>{t('ind.wkPause')}</Button>
        )}
        <Button fullWidth size="lg" variant="outline" icon="square"
          onPress={() => { pause(); router.push('/workout/summary') }}>{t('ind.wkFinish')}</Button>
        <Footnote color={iOS.secondaryLabel} style={{ textAlign: 'center' }}>
          {t(paused ? 'ind.wkPausedHint' : 'ind.wkMinimizeHint')}
        </Footnote>
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  name: { fontSize: 24, lineHeight: 30, color: iOS.label, textAlign: 'center' },
  clock: { fontSize: 56, lineHeight: 64, color: iOS.label, fontVariant: ['tabular-nums'] },
  tiles: { flexDirection: 'row', gap: 12, marginTop: 16 },
})
