/**
 * Monthly Check-in Summary (founder's bilingual sheet, 15 Nov 2026; her 23 Nov
 * note: "We should've added the monthly summary we discussed"). The person's
 * own daily check-in answers this month beside the previous month.
 *
 * Laid out the way mood-diary apps show a month: a calendar of the days
 * checked in, then one share bar per question with a legend of the counts.
 * It states what was recorded: no score, no better / worse, no labels, no
 * notes. One hue in steps (never status colours), every segment named in the
 * legend with its count, so nothing is told by colour alone.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { useFocusEffect } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { AppText, Body, Button, Callout, Card, Footnote, Headline, Ring, Screen, Subhead, Title2, iOS } from '../../components/ui'
import { useAuthStore } from '../../stores/authStore'
import { loadMonthlySummary } from '../../lib/checkin/data'
import { DAILY_QUESTIONS } from '../../lib/checkin/daily'
import { daysIn, type MonthCounts, type MonthlySummary } from '../../lib/checkin/monthlySummary'
import { fmtDate, t } from '../../lib/i18n'
import { theme } from '../../lib/theme'
import { SPACE, tintAlpha } from '../../constants/design'

const monthName = (month: string) => fmtDate(new Date(`${month}-15T12:00:00`), { month: 'long', year: 'numeric' })

/** One hue, three steps: the first answer darkest. Labels carry the meaning. */
const SHADES = [theme.brand.tint, tintAlpha(0.55, theme.brand.tint), tintAlpha(0.3, theme.brand.tint)]

// ── Calendar ────────────────────────────────────────────────────────────────

function MonthCalendar({ c }: { c: MonthCounts }) {
  const [y, m] = c.month.split('-').map(Number)
  const first = new Date(y, m - 1, 1).getDay() // 0 = Sunday, the Saudi week start
  const total = daysIn(c.month)
  const done = new Set(c.days.map((d) => Number(d.slice(8, 10))))
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)]
  while (cells.length % 7) cells.push(null)
  const weekdays = Array.from({ length: 7 }, (_, i) => fmtDate(new Date(2026, 10, 1 + i), { weekday: 'narrow' })) // 1 Nov 2026 is a Sunday
  return (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={styles.week}>
        {weekdays.map((w, i) => <Footnote key={i} color={iOS.secondaryLabel} style={styles.cellText}>{w}</Footnote>)}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, r) => (
        <View key={r} style={styles.week}>
          {cells.slice(r * 7, r * 7 + 7).map((d, i) => (
            <View key={i} style={styles.cell}>
              {d == null ? null : (
                <View style={[styles.dot, done.has(d) ? styles.dotDone : d > c.possibleDays ? styles.dotFuture : styles.dotOpen]}>
                  <AppText style={[styles.dayNum, { color: done.has(d) ? theme.text.onTint : d > c.possibleDays ? iOS.tertiaryLabel : iOS.label }]}>{d}</AppText>
                </View>
              )}
            </View>
          ))}
        </View>
      ))}
    </View>
  )
}

function DaysCard({ s }: { s: MonthlySummary }) {
  const c = s.current
  const label = `${t('ci.summaryCompletedDays')}: ${t('ci.summaryDaysOf', { done: c.completedDays, total: c.possibleDays })}. ${t('ci.summaryPreviousMonth')}: ${t('ci.summaryDaysOf', { done: s.previous.completedDays, total: s.previous.possibleDays })}.`
  return (
    <Card>
      <View style={styles.row} accessible accessibilityLabel={label}>
        <Ring value={c.possibleDays ? c.completedDays / c.possibleDays : 0} size={76} thickness={8}>
          <Title2 weight="700">{c.completedDays}</Title2>
        </Ring>
        <View style={styles.gap16} />
        <View style={styles.flex}>
          <Headline>{t('ci.summaryCompletedDays')}</Headline>
          <Body color={iOS.label} style={styles.line}>{t('ci.summaryDaysOf', { done: c.completedDays, total: c.possibleDays })}</Body>
          <Footnote color={iOS.secondaryLabel} style={styles.line}>
            {t('ci.summaryPreviousMonth')}: {t('ci.summaryDaysOf', { done: s.previous.completedDays, total: s.previous.possibleDays })}
          </Footnote>
        </View>
      </View>
      <View style={styles.divider} />
      <MonthCalendar c={c} />
    </Card>
  )
}

// ── Share bars ──────────────────────────────────────────────────────────────

function ShareBar({ title, counts, options }: { title: string; counts: Record<string, number>; options: readonly string[] }) {
  const total = options.reduce((n, o) => n + (counts[o] ?? 0), 0)
  return (
    <View style={styles.barBlock}>
      <View style={styles.row}>
        <Footnote color={iOS.secondaryLabel} style={styles.flex}>{title}</Footnote>
        <Footnote color={iOS.secondaryLabel}>{total}</Footnote>
      </View>
      {total === 0 ? (
        <View style={[styles.bar, styles.barEmpty]} />
      ) : (
        <View style={styles.bar}>
          {options.map((o, i) => (counts[o] ?? 0) > 0 ? (
            <View key={o} style={{ flex: counts[o], backgroundColor: SHADES[i % SHADES.length] }} />
          ) : null)}
        </View>
      )}
    </View>
  )
}

function QuestionCard({ q, s }: { q: (typeof DAILY_QUESTIONS)[number]; s: MonthlySummary }) {
  const options = q.options as readonly string[]
  const now = s.current.answers[q.field]
  const before = s.previous.answers[q.field]
  return (
    <Card>
      <Headline accessibilityRole="header" style={styles.cardTitle}>{t(`ci.q_${q.field}`)}</Headline>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <ShareBar title={t('ci.summaryThisMonth')} counts={now} options={options} />
        <ShareBar title={t('ci.summaryPreviousMonth')} counts={before} options={options} />
      </View>

      <View style={[styles.row, styles.legendHead]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Footnote color={iOS.secondaryLabel} style={styles.flex}>{t('ci.summaryRecorded')}</Footnote>
        <Footnote color={iOS.secondaryLabel} style={styles.num}>{t('ci.summaryThisMonth')}</Footnote>
        <Footnote color={iOS.secondaryLabel} style={styles.num}>{t('ci.summaryPreviousMonth')}</Footnote>
      </View>
      {options.map((o, i) => {
        const label = t(`ci.a_${q.field}_${o}`)
        return (
          <View
            key={o}
            style={[styles.row, styles.legendRow]}
            accessible
            accessibilityLabel={`${label}. ${t('ci.summaryThisMonth')}: ${now[o] ?? 0}. ${t('ci.summaryPreviousMonth')}: ${before[o] ?? 0}.`}
          >
            <View style={[styles.swatch, { backgroundColor: SHADES[i % SHADES.length] }]} />
            <View style={styles.gap8} />
            <Body color={iOS.label} style={styles.flex}>{label}</Body>
            <Body weight="600" color={iOS.label} style={styles.num}>{now[o] ?? 0}</Body>
            <Body color={iOS.secondaryLabel} style={styles.num}>{before[o] ?? 0}</Body>
          </View>
        )
      })}
    </Card>
  )
}

// ── Screen ──────────────────────────────────────────────────────────────────

export default function CheckinSummaryScreen() {
  const patientId = useAuthStore((s) => s.patient?.id ?? null)
  const [summary, setSummary] = useState<MonthlySummary | null>(null)
  const [error, setError] = useState(false)
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])

  const load = useCallback(async () => {
    if (!patientId) return
    try {
      const s = await loadMonthlySummary(patientId)
      if (alive.current) { setSummary(s); setError(false) }
    } catch (e) {
      console.warn('[checkin] summary failed to load:', e)
      if (alive.current) setError(true)
    }
  }, [patientId])
  useFocusEffect(useCallback(() => { void load() }, [load]))

  return (
    <Screen back title={t('ci.summaryTitle')} maxWidth={640}>
      <View style={styles.stack}>
        {error ? (
          <Card>
            <Body color={iOS.label}>{t('ci.loadFailed')}</Body>
            <View style={styles.cta}>
              <Button variant="gray" onPress={() => { void load() }} fullWidth>{t('ci.tryAgain')}</Button>
            </View>
          </Card>
        ) : !summary ? (
          <ActivityIndicator color={iOS.secondaryLabel} accessibilityLabel={t('ci.loading')} style={styles.loading} />
        ) : summary.empty ? (
          <Card>
            <View style={styles.row}>
              <Ionicons name="calendar-outline" size={22} color={iOS.secondaryLabel} accessibilityElementsHidden importantForAccessibility="no" />
              <View style={styles.gap8} />
              <Headline style={styles.flex}>{t('ci.summaryEmpty')}</Headline>
            </View>
            <Body color={iOS.secondaryLabel} style={styles.line}>{t('ci.summaryEmptyBody')}</Body>
          </Card>
        ) : (
          <>
            <View>
              <Subhead weight="600" color={iOS.label}>{t('ci.summaryHeading')}</Subhead>
              <Callout color={iOS.secondaryLabel} style={styles.line}>{monthName(summary.current.month)}</Callout>
            </View>
            <DaysCard s={summary} />
            <Subhead weight="600" color={iOS.label} accessibilityRole="header">{t('ci.summaryDailyAnswers')}</Subhead>
            {DAILY_QUESTIONS.map((q) => <QuestionCard key={q.id} q={q} s={summary} />)}
          </>
        )}
        {summary && !error ? (
          <View style={styles.row}>
            <Ionicons name="information-circle-outline" size={18} color={iOS.secondaryLabel} accessibilityElementsHidden importantForAccessibility="no" />
            <View style={styles.gap8} />
            <Footnote color={iOS.secondaryLabel} style={styles.flex}>{t('ci.summaryNotAssessment')}</Footnote>
          </View>
        ) : null}
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  stack: { gap: SPACE[4] },
  cardTitle: { marginBottom: SPACE[3] },
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  gap8: { width: SPACE[2] },
  gap16: { width: SPACE[4] },
  line: { marginTop: SPACE[1] },
  cta: { marginTop: SPACE[4] },
  loading: { marginTop: SPACE[6] },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: iOS.separator, marginVertical: SPACE[4] },
  // calendar
  week: { flexDirection: 'row' },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 3 },
  cellText: { flex: 1, textAlign: 'center', marginBottom: SPACE[1] },
  dot: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: theme.brand.tint },
  dotOpen: { borderWidth: 1, borderColor: iOS.separator },
  dotFuture: {},
  dayNum: { fontSize: 14, fontWeight: '500' },
  // share bars
  barBlock: { marginBottom: SPACE[3] },
  bar: { flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', gap: 2, marginTop: SPACE[1] },
  barEmpty: { backgroundColor: iOS.fillSecondary },
  legendHead: { marginTop: SPACE[1], marginBottom: SPACE[1] },
  legendRow: { minHeight: 44 },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  num: { width: 84, textAlign: 'center' },
})
