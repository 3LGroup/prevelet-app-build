/**
 * Home's last two sections, after Tasks (founder's handoff, 15 Nov 2026,
 * Home "Section order": Weekly → Vitals → Medications → Tasks → Activity → Sleep).
 *
 * Each shows what the band recorded and opens the trends, where its time shows
 * (no "Updated" line on Home: 16 Nov 2026 review).
 * No goal, active minutes or distance yet: her sheet says those need the
 * device data confirmed first. Only reliable readings count, as everywhere.
 *
 * The caregiver's dashboard shows the same two with `patientId` (22 Nov 2026):
 * they open that person's Activity and Sleep screens.
 */
import React from 'react'
import { View, Pressable, StyleSheet } from 'react-native'
import { router } from 'expo-router'
import { Card, AppText, Footnote, iOS, ForwardChevron } from '../ui'
import { HomeSectionTitle } from './HomeSectionTitle'
import { ProgressRing } from '../ui/ProgressRing'
import { goalOf, goalProgress } from '../../lib/activity'
import { theme } from '../../lib/theme'
import { t, fmtWhen } from '../../lib/i18n'
import { fmtSleep } from '../../lib/sleep/format'
import type { BraceletReading } from '../../types/database'

type Row = BraceletReading & { quality?: string | null }

const reliable = (r: Row) => (r.quality ?? 'reliable') === 'reliable'

/** Today's step count: the largest count reported since local midnight. */
export function stepsToday(rows: Row[], now = new Date()): { value: number; at: string } | null {
  const midnight = new Date(now); midnight.setHours(0, 0, 0, 0)
  const today = rows.filter((r) => reliable(r) && r.steps != null && Date.parse(r.timestamp) >= midnight.getTime())
  if (!today.length) return null
  return { value: Math.max(...today.map((r) => Number(r.steps))), at: today[0].timestamp }
}

/** The newest recorded sleep. */
export function latestSleep(rows: Row[]): { minutes: number; at: string } | null {
  const r = rows.find((x) => reliable(x) && x.sleep_minutes != null && x.sleep_minutes > 0)
  return r ? { minutes: Number(r.sleep_minutes), at: r.timestamp } : null
}

/** The route, for another person when a caregiver opens it. */
const to = (pathname: string, patientId?: string) => (patientId ? { pathname, params: { patientId } } : pathname)

function Section({ title, label, value, unit, at, empty, href = '/insights', patientId }: {
  title: string; label: string; value: string | null; unit?: string; at: string | null; empty: string; href?: string; patientId?: string
}) {
  return (
    <Card>
      <Pressable onPress={() => router.push(to(href, patientId) as any)} accessibilityRole="button"
        accessibilityLabel={`${title}. ${value ? `${label}: ${value} ${unit ?? ''}` : empty}`} accessibilityHint={t('ind.viewTrends')}>
        <HomeSectionTitle trailing={<ForwardChevron size={14} color={iOS.tertiaryLabel} />}>{title}</HomeSectionTitle>
        {value ? (
          <>
            <AppText weight="500" style={styles.label}>{label}</AppText>
            <View style={styles.valueRow}>
              <AppText weight="600" style={styles.value}>{value}</AppText>
              {unit ? <AppText weight="400" style={styles.unit}>{unit}</AppText> : null}
            </View>
          </>
        ) : (
          <Footnote color={iOS.secondaryLabel}>{empty}</Footnote>
        )}
        <AppText variant="subhead" weight="600" color={theme.brand.tintText} style={{ marginTop: 8 }}>{t('ind.viewTrends')}</AppText>
      </Pressable>
    </Card>
  )
}

/**
 * Home's Activity: today's steps against the daily goal, as on her Activity
 * screen (concept video, 15 Nov 2026). Opens Activity, with the goal and trends.
 */
export function ActivitySection({ rows, goal, patientId }: { rows: Row[]; goal?: number | null; patientId?: string }) {
  const s = stepsToday(rows)
  // No default goal (founder, 14 Dec 2026, Q9): steps alone until one is set.
  const g = goalOf(goal)
  const steps = s?.value ?? 0
  const p = goalProgress(steps, g)
  const words = g != null
    ? `${steps.toLocaleString('en-US')} ${t('ind.actStepsToday')}. ${t('ind.actDailyGoal', { n: g.toLocaleString('en-US') })}`
    : `${steps.toLocaleString('en-US')} ${t('ind.actStepsToday')}`
  return (
    <Card>
      <Pressable onPress={() => router.push(to('/activity', patientId) as any)} accessibilityRole="button"
        accessibilityLabel={p ? `${t('ind.vitalActivity')}. ${words}. ${t(patientId ? 'ind.actRingA11yOther' : 'ind.actRingA11y', { pct: p.pct })}` : `${t('ind.vitalActivity')}. ${words}`}>
        <HomeSectionTitle trailing={<ForwardChevron size={14} color={iOS.tertiaryLabel} />}>{t('ind.vitalActivity')}</HomeSectionTitle>
        <View style={styles.activityRow}>
          {p ? <ProgressRing share={p.share} label={`${p.pct}%`} size={72} /> : null}
          <View style={{ flex: 1 }}>
            <View style={styles.valueRow}>
              <AppText weight="600" style={styles.value}>{steps.toLocaleString('en-US')}</AppText>
              <AppText weight="400" style={styles.unit}>{t('ind.actStepsToday')}</AppText>
            </View>
            {g != null ? <Footnote color={iOS.secondaryLabel}>{t('ind.actDailyGoal', { n: g.toLocaleString('en-US') })}</Footnote> : null}
          </View>
        </View>
      </Pressable>
    </Card>
  )
}

export function SleepSection({ rows, patientId }: { rows: Row[]; patientId?: string }) {
  const s = latestSleep(rows)
  return (
    <Section title={t('ind.vitalSleep')} label={t('ind.sleepRecorded')}
      value={s ? fmtSleep(s.minutes) : null} at={s?.at ?? null}
      empty={t('ind.sleepNoData')} href="/sleep" patientId={patientId} />
  )
}

const styles = StyleSheet.create({
  label: { fontSize: 12, color: iOS.secondaryLabel, marginTop: 2 },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4, marginTop: 2 },
  value: { fontSize: 28, lineHeight: 34, color: iOS.label },
  unit: { fontSize: 12, color: iOS.secondaryLabel },
  activityRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 4 },
})
