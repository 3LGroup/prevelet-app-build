/**
 * Records → Medication history (File 04 §05).
 *
 *  - Monthly adherence: Scheduled / On time / On-time adherence %, with the
 *    explicit numerators and denominators ("34 on-time / 40 scheduled = 85%
 *    …"). Late is taken, never "missed"; unanswered is "unconfirmed".
 *    Percentages are confirmation reports, not proof of ingestion.
 *  - A month picker for previous months.
 *  - Every course — current, temporary courses separately, past — with its
 *    dose history. Nothing vanishes from the record.
 *  - The per-dose log for the month, on demand (collapsed by default).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useLocalSearchParams } from 'expo-router'
import { AppText, Body, Card, Footnote, Headline, ListSection, MenuPicker, Screen, Title2, iOS, Callout } from '../../components/ui'
import { CourseRow, DoseHistoryList, Disclosure, HistoryRow } from '../../components/meds'
import { LAYOUT, TOUCH } from '../../constants/design'
import { useAuthStore } from '../../stores/authStore'
import { getActiveRole } from '../../lib/role'
import { t, fmtDate } from '../../lib/i18n'
import { adherenceSummary, dayHistory, weeklyAdherence, withScheduleHistory } from '../../lib/meds/doses'
import { adherenceText } from '../../lib/meds/format'
import { medFmt } from '../../lib/meds/fmt'
import { courseBucket, doseHistory } from '../../lib/meds/courses'
import { fetchChanges, fetchLogs, fetchMedications } from '../../lib/meds/api'
import type { Medication, MedicationChange, MedicationLog } from '../../types/database'

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
const fromKey = (k: string) => { const [y, m] = k.split('-').map(Number); return new Date(y, m - 1, 1) }

export default function MedicationHistoryScreen() {
  const params = useLocalSearchParams<{ patientId?: string }>()
  const { patient, profile } = useAuthStore()
  const viewerId = profile?.id ?? null
  const patientId = (getActiveRole() === 'caregiver' ? params.patientId : patient?.id) ?? null

  const [month, setMonth] = useState(() => monthKey(new Date()))
  const [meds, setMeds] = useState<Medication[]>([])
  const [changes, setChanges] = useState<MedicationChange[]>([])
  const [logs, setLogs] = useState<MedicationLog[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [showLog, setShowLog] = useState(false)
  const [openCourse, setOpenCourse] = useState<string | null>(null)

  const start = useMemo(() => fromKey(month), [month])
  const end = useMemo(() => new Date(start.getFullYear(), start.getMonth() + 1, 1), [start])

  const load = useCallback(async () => {
    if (!patientId) return
    try {
      const [m, c, l] = await Promise.all([fetchMedications(patientId), fetchChanges(patientId), fetchLogs(patientId, start, end)])
      setMeds(m.filter((x) => x.status !== 'entered_in_error'))
      setChanges(c)
      setLogs(l)
      setFailed(false)
    } catch (e) {
      console.warn('[meds] history not loaded:', (e as Error)?.message)
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }, [patientId, start, end])

  useEffect(() => { setLoading(true); load() }, [load])

  const now = new Date()
  // Past days use the schedule in force then: an edit never rewrites history.
  const histMeds = useMemo(() => withScheduleHistory(meds, changes), [meds, changes])
  const summary = useMemo(() => adherenceSummary(histMeds, logs, start, end, now), [histMeds, logs, start, end]) // eslint-disable-line react-hooks/exhaustive-deps
  const text = adherenceText(summary, medFmt)
  // The one adherence figure (founder, 14 Dec 2026, Q8): confirmed ÷ eligible scheduled doses, as in
  // Records, Weekly Insights and the physician export. The dose classifications stay below it.
  const adh = useMemo(() => weeklyAdherence(histMeds, logs, start, end, now), [histMeds, logs, start, end]) // eslint-disable-line react-hooks/exhaustive-deps

  const months = useMemo(() => {
    const out: { label: string; value: string }[] = []
    const d = new Date(); d.setDate(1)
    for (let i = 0; i < 12; i++) {
      out.push({ value: monthKey(d), label: fmtDate(d, { month: 'long', year: 'numeric' }) })
      d.setMonth(d.getMonth() - 1)
    }
    return out
  }, [])
  const monthLabel = fmtDate(start, { month: 'long', year: 'numeric' })

  // Courses: current (ongoing + as needed), temporary courses on their own, past.
  const temporary = meds.filter((m) => m.duration_type === 'temporary')
  const currentCourses = meds.filter((m) => m.duration_type !== 'temporary' && courseBucket(m, now) === 'current')
  const pastCourses = meds.filter((m) => m.duration_type !== 'temporary' && courseBucket(m, now) === 'past')

  // The month's per-dose log, day by day (only built when opened).
  const days = useMemo(() => {
    if (!showLog) return []
    const out: { day: Date; entries: ReturnType<typeof dayHistory> }[] = []
    const last = new Date(Math.min(end.getTime() - 1, Date.now()))
    for (let d = new Date(start); d.getTime() <= last.getTime(); d.setDate(d.getDate() + 1)) {
      const entries = dayHistory(histMeds, logs, new Date(d), new Date())
      if (entries.length) out.push({ day: new Date(d), entries })
    }
    return out.reverse()
  }, [showLog, meds, logs, start, end])

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false) }

  const courseList = (title: string, list: Medication[]) => list.length ? (
    <ListSection header={title} style={{ marginTop: 24 }}>
      {list.map((m) => {
        const open = openCourse === m.id
        return (
          <View key={m.id}>
            <Pressable
              onPress={() => setOpenCourse(open ? null : m.id)}
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              accessibilityHint={t('med.doseHistory')}
              style={styles.courseHead}
            >
              <View style={{ flex: 1 }}><CourseRow med={m} now={now} /></View>
              <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={iOS.secondaryLabel} />
            </Pressable>
            {open ? (
              <View style={styles.courseBody}>
                <DoseHistoryList entries={doseHistory(changes.filter((c) => c.medication_id === m.id))} />
              </View>
            ) : null}
          </View>
        )
      })}
    </ListSection>
  ) : null

  return (
    <Screen
      back
      title={t('med.historyTitle')}
      maxWidth={820}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={iOS.label} />}
    >
      <MenuPicker label={t('med.month')} options={months} value={month} onChange={(v) => { setMonth(v); setShowLog(false) }} />

      <Card style={{ marginTop: 16 }}>
        <Headline accessibilityRole="header">{t('med.adherenceTitle')}</Headline>
        <Footnote color={iOS.secondaryLabel}>{monthLabel}</Footnote>
        {loading ? (
          <Footnote color={iOS.secondaryLabel} style={{ marginTop: 12 }}>{t('med.loading')}</Footnote>
        ) : failed ? (
          <Body color={iOS.secondaryLabel} style={{ marginTop: 12 }}>{t('med.loadFailed')}</Body>
        ) : !text ? (
          <Body color={iOS.secondaryLabel} style={{ marginTop: 12 }}>{t('med.adhNone')}</Body>
        ) : (
          <>
            {adh ? (
              <View style={styles.tiles}>
                <Tile label={t('rec.adhScheduled')} value={String(adh.eligible)} />
                <Tile label={t('rec.adhConfirmed')} value={String(adh.confirmed)} />
                <Tile label={t('rec.adhPctAll')} value={`${adh.pct}%`} />
              </View>
            ) : null}
            <Body style={{ marginTop: 12 }}>{text.detail}</Body>
          </>
        )}
        {!loading && !failed && summary.prnLogged > 0 ? (
          <Footnote color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{t('med.adhPrn', { n: summary.prnLogged })}</Footnote>
        ) : null}
        <Callout color={iOS.secondaryLabel} style={{ marginTop: 10 }}>{t('med.adhFootnote')}</Callout>
      </Card>

      {courseList(t('med.currentMeds'), currentCourses)}
      {courseList(t('med.temporaryCourses'), temporary)}
      {courseList(t('med.pastMeds'), pastCourses)}
      {!loading && !meds.length ? <Body color={iOS.secondaryLabel} style={{ marginTop: 24 }}>{t('med.empty')}</Body> : null}

      <Card style={{ marginTop: 24 }}>
        <Disclosure label={t('med.doseLogFor', { month: monthLabel })} expanded={showLog} onToggle={() => setShowLog((v) => !v)} />
        {showLog ? (
          days.length ? days.map(({ day, entries }) => (
            <View key={day.toDateString()} style={{ marginTop: 12 }}>
              <AppText variant="footnote" weight="600" color={iOS.secondaryLabel}>
                {fmtDate(day, { weekday: 'long', day: 'numeric', month: 'long' })}
              </AppText>
              {entries.map((e) => <HistoryRow key={e.key} entry={e} viewerId={viewerId} />)}
            </View>
          )) : <Footnote color={iOS.secondaryLabel}>{t('med.doseLogEmpty')}</Footnote>
        ) : null}
      </Card>
    </Screen>
  )
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.tile} accessible accessibilityLabel={`${label}: ${value}`}>
      <Footnote color={iOS.secondaryLabel} center>{label}</Footnote>
      <Title2 center style={{ marginTop: 2 }}>{value}</Title2>
    </View>
  )
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  tile: { flexGrow: 1, flexBasis: 90, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 14, backgroundColor: iOS.fillSecondary, alignItems: 'center' },
  courseHead: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH.min, paddingEnd: LAYOUT.margin },
  courseBody: { paddingHorizontal: LAYOUT.margin, paddingBottom: 12 },
})
