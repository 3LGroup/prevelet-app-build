/**
 * The cards of a caregiver's patient dashboard (File 02 §5): Overview,
 * Vitals & Trends, Medical Records, Check-ins, Location and Care Team.
 * Medications and Tasks reuse HomeMedicationCard / MedicationManager /
 * TaskManager; app/patient/[id] lays them all out.
 *
 * Honesty rules (File 03a §02, File 05 §8–9): a status is never "Stable" on
 * stale or missing data (lib/monitoring-status), an old reading is never shown
 * as current, and a location is "Current" only while it is fresh.
 */
import React, { useCallback, useEffect, useState } from 'react'
import { View, Pressable, Linking, Platform, StyleSheet, ActivityIndicator, Switch, Alert as RNAlert } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Card, AppText, Headline, Body, Footnote, SecondaryText, Badge, iOS, ForwardChevron, Callout } from '../ui'
import { MetricTile } from './health-ui'
import { PrimaryCaregiverToggle } from './PrimaryCaregiverToggle'
import { exportHealthRecord } from '../common'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/authStore'
import { alertText } from '../../lib/clinical-display'
import { formatRelativeTime } from '../../lib/utils'
import { t, tCount, fmtDate, fmtWhen } from '../../lib/i18n'
import { STATUS, TOUCH, BRAND, tintAlpha } from '../../constants/design'
import { theme } from '../../lib/theme'
import { mapsLink } from '../../services/location'
import { formatGlucose } from '../../lib/glucose'
import { isDailyCheckinDone, fetchLastReview } from '../../lib/checkin/data'
import { monthlyStatus } from '../../lib/checkin/schedule'
import { removeCaregiver, setCaregiverEditAccess, setCaregiverOrder, setCaregiverRole } from '../../lib/care-team'
import { STATUS_ICON, STATUS_TONE, type MonitoringStatus } from '../../lib/monitoring-status'
import { statusLabel, lastUpdatedText, locationLabel } from '../../lib/monitoring-labels'
import type { Alert, BraceletReading, CareTeamMember, Reminder } from '../../types/database'
import { displayTitle, kindLabel } from '../../lib/reminders/format'
import { checkInLine } from '../../lib/checkin/daily'

/** Statuses backed by a recent reliable reading — the only ones that show values. */
const FRESH: ReadonlySet<MonitoringStatus> = new Set(['stable', 'learning', 'review'])

const toneColor = (s: MonitoringStatus) => {
  const tone = STATUS_TONE[s]
  return tone === 'neutral' ? iOS.secondaryLabel : STATUS[tone]
}

// ─── Shell ───────────────────────────────────────────────────────────────────

/** One dashboard card: a symbol, a title, an optional trailing link. */
export function DashCard({ icon, title, action, children }: {
  icon: keyof typeof Ionicons.glyphMap
  title: string
  action?: { label: string; onPress: () => void }
  children: React.ReactNode
}) {
  return (
    <Card>
      <View style={styles.cardHead}>
        <View style={styles.cardIcon}>
          <Ionicons name={icon} size={17} color={BRAND.indigo} />
        </View>
        <Headline style={{ flex: 1 }} numberOfLines={2}>{title}</Headline>
        {action ? (
          <Pressable onPress={action.onPress} accessibilityRole="button" hitSlop={8} style={styles.headAction}>
            <Footnote weight="600" color={theme.brand.tintText}>{action.label}</Footnote>
          </Pressable>
        ) : null}
      </View>
      {children}
    </Card>
  )
}

/** A tappable row inside a card that opens another screen. */
function LinkRow({ icon, label, onPress, trailing }: {
  icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; trailing?: React.ReactNode
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={styles.linkRow}>
      <Ionicons name={icon} size={18} color={iOS.secondaryLabel} style={{ marginEnd: 10 }} />
      <Body style={{ flex: 1 }}>{label}</Body>
      {trailing ?? <ForwardChevron size={16} color={iOS.quaternary} />}
    </Pressable>
  )
}

/** A label / value line. */
function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.line}>
      <SecondaryText style={{ flex: 1 }}>{label}</SecondaryText>
      <Body weight="500" style={{ flexShrink: 1 }}>{value}</Body>
    </View>
  )
}

// ─── Overview ────────────────────────────────────────────────────────────────

function formatResponseTime(createdAt: string, acknowledgedAt: string): string {
  const ms = new Date(acknowledgedAt).getTime() - new Date(createdAt).getTime()
  if (ms < 0) return '--'
  const mins = Math.round(ms / 60000)
  if (mins < 1) return t('cg.underAMinute')
  if (mins < 60) return t('cg.durationMinutes', { mins })
  return t('cg.durationHoursMinutes', { h: Math.floor(mins / 60), m: mins % 60 })
}

export function OverviewCard({
  patientId, status, lastReliableAt, admitted, alerts, openCount, pendingTasks, nextCheckIn, lastCheckIn, onAcknowledge,
}: {
  patientId: string
  status: MonitoringStatus
  lastReliableAt: string | null
  admitted: boolean
  /** The newest alerts, open and acknowledged. */
  alerts: Alert[]
  openCount: number
  pendingTasks: number
  nextCheckIn: string | null
  lastCheckIn: string | null
  onAcknowledge: (alertId: string) => void
}) {
  const [showHistory, setShowHistory] = useState(false)
  const open = alerts.filter((a) => !a.acknowledged && a.state !== 'pending')
  const updated = lastUpdatedText(lastReliableAt)
  const checkIn = checkInLine(nextCheckIn, lastCheckIn)

  return (
    <DashCard icon="pulse-outline" title={t('cgd.overview')}>
      {/* Status — always an icon and a label, never colour alone. */}
      <View style={styles.statusRow} accessible accessibilityLabel={admitted ? t('cgc.inHospital') : `${statusLabel(status)}. ${updated ?? ''}`}>
        <Ionicons
          name={(admitted ? 'bed-outline' : STATUS_ICON[status]) as any}
          size={22}
          color={admitted ? iOS.secondaryLabel : toneColor(status)}
          style={{ marginEnd: 10 }}
        />
        <View style={{ flex: 1 }}>
          <Body weight="600">{admitted ? t('cgc.inHospital') : statusLabel(status)}</Body>
          <Footnote color={iOS.secondaryLabel}>
            {status === 'no_device' && !lastReliableAt ? t('cgd.readingsSoon') : updated ?? t('cgd.noRecentReadings')}
          </Footnote>
        </View>
      </View>

      {/* What needs a look */}
      {open.length > 0 ? (
        <View style={styles.section}>
          <Footnote weight="600" color={iOS.secondaryLabel} style={{ marginBottom: 4 }}>
            {tCount('cgd.needsLook', openCount || open.length)}
          </Footnote>
          {open.slice(0, 3).map((a) => (
            <View key={a.id} style={styles.alertRow}>
              <View style={{ flex: 1, marginEnd: 8 }}>
                <Body>{alertText(a.reason)}</Body>
                <Footnote color={iOS.secondaryLabel}>{formatRelativeTime(a.created_at)}</Footnote>
              </View>
              <Pressable
                onPress={() => onAcknowledge(a.id)}
                accessibilityRole="button"
                accessibilityLabel={t('cg.acknowledgeAlertReason', { reason: alertText(a.reason) })}
                style={styles.ackBtn}
              >
                <Body weight="600" color={theme.brand.tintText}>{t('cg.acknowledge')}</Body>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      {/* Upcoming needs */}
      <View style={styles.section}>
        {checkIn ? <Line label={t(checkIn.kind === 'next' ? 'cgd.nextCheckIn' : 'cgd.lastCheckin')} value={fmtWhen(checkIn.at)} /> : null}
        <Line
          label={t('cgd.tasksLabel')}
          value={pendingTasks > 0 ? tCount('cgd.tasksPending', pendingTasks) : t('cgd.nothingScheduled')}
        />
      </View>

      {/* Deeper detail */}
      <View style={styles.section}>
        {/* No "Clinical detail" (founder, 24 Nov 2026): its scores and risk are off in V1.
            app/clinical/[id] is kept, unlinked, for when they come back. */}
        <LinkRow icon="options-outline" label={t('cg.alertSettings')} onPress={() => router.push(`/thresholds/${patientId}` as any)} />
        {alerts.length > 0 ? (
          <LinkRow
            icon="time-outline"
            label={showHistory ? t('cgd.hideAlertHistory') : t('cg.alertHistory')}
            onPress={() => setShowHistory((v) => !v)}
            trailing={<Ionicons name={showHistory ? 'chevron-up' : 'chevron-down'} size={16} color={iOS.quaternary} />}
          />
        ) : null}
      </View>

      {showHistory ? (
        <View>
          {alerts.map((a, i) => (
            <View key={a.id} style={[{ paddingVertical: 10, opacity: a.acknowledged ? 0.7 : 1 }, i < alerts.length - 1 ? styles.sep : null]}>
              <Body>{alertText(a.reason)}</Body>
              <Footnote color={iOS.secondaryLabel}>
                {formatRelativeTime(a.created_at)}
                {a.acknowledged && a.acknowledged_at ? ` · ${t('cg.respondedIn', { duration: formatResponseTime(a.created_at, a.acknowledged_at) })}` : ''}
              </Footnote>
            </View>
          ))}
        </View>
      ) : null}
    </DashCard>
  )
}

// ─── Vitals & Trends ─────────────────────────────────────────────────────────

export function VitalsCard({ reading, status, lastReliableAt, onSeeAll }: {
  reading: BraceletReading | null; status: MonitoringStatus; lastReliableAt: string | null
  /** Opens All vitals for this patient. */
  onSeeAll?: () => void
}) {
  const fresh = FRESH.has(status) && !!reading
  const updated = lastUpdatedText(lastReliableAt ?? reading?.timestamp)
  return (
    <DashCard icon="heart-outline" title={t('cgd.vitals')} action={onSeeAll ? { label: t('ind.seeAllVitals'), onPress: onSeeAll } : undefined}>
      {fresh && reading ? (
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <MetricTile icon={<Ionicons name="heart-outline" size={15} color={iOS.label} />} label={t('cg.heartRate')} value={`${reading.heart_rate ?? '--'}`} unit="bpm" color={iOS.label} />
            <MetricTile icon={<Ionicons name="pulse-outline" size={15} color={iOS.label} />} label={t('cg.bp')} value={reading.systolic && reading.diastolic ? `${reading.systolic}/${reading.diastolic}` : '--'} color={iOS.label} />
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <MetricTile icon={<Ionicons name="water-outline" size={15} color={iOS.label} />} label="SpO₂" value={`${reading.spo2 ?? '--'}`} unit="%" color={iOS.label} />
            <MetricTile icon={<Ionicons name="thermometer-outline" size={15} color={iOS.label} />} label={t('cg.temp')} value={`${reading.body_temperature ?? '--'}`} unit="°C" color={iOS.label} />
          </View>
          {updated ? <Footnote color={iOS.secondaryLabel}>{updated}</Footnote> : null}
        </View>
      ) : (
        <View style={{ paddingVertical: 4 }}>
          <Body>{status === 'no_device' && !lastReliableAt ? t('cgd.readingsSoon') : t('cgd.noRecentReadings')}</Body>
          {updated ? <Footnote color={iOS.secondaryLabel} style={{ marginTop: 2 }}>{updated}</Footnote> : null}
        </View>
      )}
    </DashCard>
  )
}

// ─── Medical Records ─────────────────────────────────────────────────────────

interface RecordsSummary {
  labs: number; lastLab: string | null
  visits: number; lastVisit: string | null
  glucose: { value_mgdl: number; measured_at: string } | null
}

/**
 * The person's reminders on their caregiver dashboard (founder's caregiver
 * handoff, 23 Nov 2026, full dashboard: Reminders). The next few active ones,
 * named as on the person's own Reminders tab; caregivers read them here.
 */
export function RemindersCard({ patientId, refreshKey }: { patientId: string; refreshKey: number }) {
  const [rows, setRows] = useState<Reminder[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    ;(async () => {
      const { data, error } = await supabase.from('reminders').select('*').eq('patient_id', patientId)
        .eq('status', 'active').eq('enabled', true).limit(50)
      if (!live) return
      if (error) { setFailed(true); setRows([]); return }
      setFailed(false)
      const when = (r: Reminder) => r.appointment_at ?? r.due_at ?? '9999'
      setRows(((data as Reminder[]) ?? []).sort((a, b) => (when(a) < when(b) ? -1 : 1)).slice(0, 3))
    })()
    return () => { live = false }
  }, [patientId, refreshKey])

  return (
    <DashCard icon="alarm-outline" title={t('cgd.reminders')}>
      {rows == null ? (
        <SecondaryText>{t('cg.loading')}</SecondaryText>
      ) : failed ? (
        <SecondaryText>{t('cgd.remindersUnavailable')}</SecondaryText>
      ) : rows.length === 0 ? (
        <Body>{t('cgd.remindersNone')}</Body>
      ) : (
        rows.map((r, i) => {
          const at = r.appointment_at ?? r.due_at
          return (
            <View key={r.id} style={[styles.reminderRow, i < rows.length - 1 ? styles.sep : null]}>
              <Body weight="600" numberOfLines={1}>{displayTitle(r)}</Body>
              <Footnote color={iOS.secondaryLabel} numberOfLines={1}>
                {[kindLabel(r.kind), at ? fmtDate(at, { weekday: 'short', day: 'numeric', month: 'short' }) : null].filter(Boolean).join(' · ')}
              </Footnote>
            </View>
          )
        })
      )}
    </DashCard>
  )
}

export function RecordsCard({ patientId, refreshKey }: { patientId: string; refreshKey: number }) {
  const [sum, setSum] = useState<RecordsSummary | null>(null)
  const [failed, setFailed] = useState(false)
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    let live = true
    ;(async () => {
      const [labs, visits, glucose] = await Promise.all([
        supabase.from('lab_reports').select('report_date, created_at', { count: 'exact' }).eq('patient_id', patientId)
          .order('created_at', { ascending: false }).limit(1),
        supabase.from('encounters').select('visit_at, admitted_on, created_at', { count: 'exact' }).eq('patient_id', patientId)
          .order('created_at', { ascending: false }).limit(1),
        supabase.from('glucose_readings').select('value_mgdl, measured_at').eq('patient_id', patientId)
          .order('measured_at', { ascending: false }).limit(1).maybeSingle(),
      ])
      if (!live) return
      if (labs.error || visits.error) { setFailed(true); return }
      const lab = (labs.data as any[])?.[0]
      const visit = (visits.data as any[])?.[0]
      setFailed(false)
      setSum({
        labs: labs.count ?? 0, lastLab: lab ? (lab.report_date ?? lab.created_at) : null,
        visits: visits.count ?? 0, lastVisit: visit ? (visit.visit_at ?? visit.admitted_on ?? visit.created_at) : null,
        glucose: (glucose.data as any) ?? null,
      })
    })()
    return () => { live = false }
  }, [patientId, refreshKey])

  const doExport = async () => {
    if (exporting) return
    setExporting(true)
    const ok = await exportHealthRecord(patientId)
    setExporting(false)
    if (!ok) { if (Platform.OS === 'web') window.alert(t('common.exportFailed')); else RNAlert.alert(t('common.exportFailed')) }
  }

  const when = (iso: string | null) => (iso ? fmtDate(iso, { day: 'numeric', month: 'short', year: 'numeric' }) : '')

  return (
    <DashCard icon="folder-outline" title={t('cgd.records')}>
      {failed ? (
        <SecondaryText>{t('cgd.recordsUnavailable')}</SecondaryText>
      ) : !sum ? (
        <SecondaryText>{t('cg.loading')}</SecondaryText>
      ) : sum.labs + sum.visits === 0 && !sum.glucose ? (
        <Body>{t('cgd.recordsEmpty')}</Body>
      ) : (
        <View>
          <Line label={t('cgd.labReports')} value={sum.labs ? `${sum.labs} · ${when(sum.lastLab)}` : '—'} />
          <Line label={t('cgd.visits')} value={sum.visits ? `${sum.visits} · ${when(sum.lastVisit)}` : '—'} />
          {sum.glucose ? (
            <Line label={t('cgd.lastGlucose')} value={`${formatGlucose(sum.glucose.value_mgdl)} · ${formatRelativeTime(sum.glucose.measured_at)}`} />
          ) : null}
        </View>
      )}
      {/* A caregiver adds records from their own phone (File 02 §5); each
          write is attributed to them. */}
      <View style={styles.section}>
        <LinkRow icon="create-outline" label={t('cgd.addObservation')}
          onPress={() => router.push({ pathname: '/medical/observations', params: { patientId } } as any)} />
        <LinkRow icon="medkit-outline" label={t('cgd.addVisit')}
          onPress={() => router.push({ pathname: '/medical/visits', params: { patientId } } as any)} />
        <LinkRow icon="document-text-outline" label={t('cgd.addLab')}
          onPress={() => router.push({ pathname: '/medical/labs', params: { patientId } } as any)} />
        <LinkRow
          icon="share-outline"
          label={t('export_health_record')}
          onPress={doExport}
          trailing={exporting ? <ActivityIndicator size="small" color={iOS.secondaryLabel} /> : undefined}
        />
      </View>
    </DashCard>
  )
}

// ─── Check-ins ───────────────────────────────────────────────────────────────

export function CheckinsCard({ patientId, lastCheckIn, refreshKey, timezone, monthlyDueOn, createdAt }: {
  patientId: string; lastCheckIn: string | null; refreshKey: number
  /** The patient's IANA zone — "today" is their calendar day. */
  timezone?: string | null
  monthlyDueOn?: string | null
  createdAt?: string | null
}) {
  const [today, setToday] = useState<boolean | null>(null)
  const [lastReview, setLastReview] = useState<string | null | undefined>(undefined)
  const [reviewDue, setReviewDue] = useState(false)

  useEffect(() => {
    let live = true
    isDailyCheckinDone(patientId, new Date(), timezone).then((d) => { if (live) setToday(d) })
    fetchLastReview(patientId)
      .then((r) => {
        if (!live) return
        setLastReview(r?.submitted_at ?? null)
        setReviewDue(monthlyStatus({ dueOn: monthlyDueOn ?? null, createdAt: createdAt ?? null, lastCycleDueOn: r?.cycle_due_on ?? null }).status === 'due')
      })
      .catch(() => { if (live) setLastReview(null) })
    return () => { live = false }
  }, [patientId, refreshKey, timezone, monthlyDueOn, createdAt])

  return (
    <DashCard icon="clipboard-outline" title={t('cgd.checkins')}>
      <View style={styles.statusRow}>
        <Ionicons
          name={today ? 'checkmark-circle' : 'ellipse-outline'}
          size={20}
          color={today ? STATUS.normal : iOS.secondaryLabel}
          style={{ marginEnd: 10 }}
        />
        <Body style={{ flex: 1 }}>
          {today == null ? t('cg.loading') : today ? t('cgd.checkinDoneToday') : t('cgd.checkinNotYet')}
        </Body>
      </View>
      <View style={styles.section}>
        <Line label={t('cgd.lastCheckin')} value={lastCheckIn ? fmtWhen(lastCheckIn) : t('cgd.never')} />
        {lastReview !== undefined ? (
          <Line label={t('cgd.lastMonthlyReview')} value={lastReview ? fmtDate(lastReview, { day: 'numeric', month: 'short', year: 'numeric' }) : t('cgd.never')} />
        ) : null}
      </View>
      {/* An unanswered check-in is not "no symptoms" (File 03a §02). */}
      {today === false ? <Callout color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{t('cgd.checkinNotAnswered')}</Callout> : null}
      {/* Help answer from this phone (File 02 §11): the screen asks whether
          the answers were told or observed. */}
      {today === false || reviewDue ? (
        <View style={styles.section}>
          {today === false ? (
            <LinkRow icon="chatbubble-ellipses-outline" label={t('cgd.helpCheckin')}
              onPress={() => router.push({ pathname: '/checkins/daily', params: { patientId } } as any)} />
          ) : null}
          {reviewDue ? (
            <LinkRow icon="calendar-outline" label={t('cgd.helpMonthly')}
              onPress={() => router.push({ pathname: '/checkins/monthly', params: { patientId } } as any)} />
          ) : null}
        </View>
      ) : null}
    </DashCard>
  )
}

// ─── Location ────────────────────────────────────────────────────────────────

export function LocationCard({ lat, lng, at }: { lat: number | null; lng: number | null; at: string | null }) {
  const loc = locationLabel(lat, lng, at)
  return (
    <DashCard icon="location-outline" title={t('cgd.location')}>
      <View style={styles.statusRow}>
        <Ionicons
          name={loc.kind === 'current' ? 'navigate-circle-outline' : loc.kind === 'last_known' ? 'time-outline' : 'help-circle-outline'}
          size={20}
          color={iOS.secondaryLabel}
          style={{ marginEnd: 10 }}
        />
        <Body style={{ flex: 1 }}>{loc.text}</Body>
      </View>
      {loc.kind !== 'unavailable' && lat != null && lng != null ? (
        <View style={styles.section}>
          <LinkRow icon="map-outline" label={t('cgd.openInMaps')} onPress={() => { Linking.openURL(mapsLink(lat, lng)).catch(() => {}) }} />
        </View>
      ) : null}
      {/* Never imply live tracking the bracelet cannot supply (File 02 §10). */}
      <Callout color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{t('cgd.locationNote')}</Callout>
    </DashCard>
  )
}

// ─── Care Team ───────────────────────────────────────────────────────────────

/** Ask before a change to the care team (Alert.alert does nothing on web). */
function confirmThen(title: string, message: string, action: string, go: () => void) {
  if (Platform.OS === 'web') { if (window.confirm(message)) go(); return }
  RNAlert.alert(title, message, [
    { text: t('cancel'), style: 'cancel' },
    { text: action, style: 'destructive', onPress: go },
  ])
}

export function CareTeamPanel({ patientId, patientName, refreshKey }: {
  patientId: string; patientName: string; refreshKey: number
}) {
  const me = useAuthStore((s) => s.user?.id)
  const [members, setMembers] = useState<CareTeamMember[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  // A Care Admin manages the team; anyone can step away themself (remove_caregiver).
  const iAmAdmin = !!members?.some((m) => m.caregiver_id === me && m.role === 'care_admin')

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('get_care_team', { p_patient_id: patientId })
    if (error) { setFailed(true); setMembers([]); return }
    setFailed(false)
    setMembers(((data as any[]) ?? []).map((r) => ({
      caregiver_id: r.caregiver_id, name: r.name, email: null, linked_at: r.linked_at,
      is_primary: r.is_primary, role: r.role, relationship: r.relationship, can_edit_care: !!r.can_edit_care,
    })))
  }, [patientId])

  useEffect(() => { load() }, [load, refreshKey])

  const stopCaring = () => {
    if (!me) return
    confirmThen(t('cgd.stopCaring', { name: patientName }), t('cgd.stopCaringConfirm', { name: patientName }), t('cgd.stopCaringAction'), async () => {
      setBusy(true)
      const res = await removeCaregiver(patientId, me)
      setBusy(false)
      if (!res.ok) { setMessage(t(res.errorKey === 'team.errGeneric' ? 'team.removeFailed' : res.errorKey)); return }
      router.replace('/(caregiver)')
    })
  }

  const removeMember = (m: CareTeamMember) => {
    const name = m.name || t('team.caregiverFallback')
    confirmThen(t('team.remove'), t('cgd.removeMemberConfirm', { name, patient: patientName }), t('team.remove'), async () => {
      setBusy(true)
      const res = await removeCaregiver(patientId, m.caregiver_id)
      setBusy(false)
      setMessage(res.ok ? null : t(res.errorKey === 'team.errGeneric' ? 'team.removeFailed' : res.errorKey))
      load()
    })
  }

  // The Care Admin lets another caregiver edit medicines and tasks (founder, 23 Nov 2026).
  const toggleEdit = async (m: CareTeamMember, allow: boolean) => {
    setBusy(true)
    const res = await setCaregiverEditAccess(patientId, m.caregiver_id, allow)
    setBusy(false)
    setMessage(res.ok ? null : t('cgd.editAccessFailed'))
    load()
  }

  // Help asks caregivers in this order, the primary first (founder, 24 Nov 2026).
  const move = async (index: number, by: -1 | 1) => {
    if (!members) return
    const rest = members.filter((x) => !x.is_primary)
    const from = rest.findIndex((x) => x.caregiver_id === members[index].caregiver_id)
    const to = from + by
    if (from < 0 || to < 0 || to >= rest.length) return
    const next = [...rest]
    ;[next[from], next[to]] = [next[to], next[from]]
    setMembers([...members.filter((x) => x.is_primary), ...next])
    setBusy(true)
    const res = await setCaregiverOrder(patientId, next.map((x) => x.caregiver_id))
    setBusy(false)
    setMessage(res.ok ? null : t('cgd.orderFailed'))
    load()
  }

  const toggleRole = async (m: CareTeamMember) => {
    setBusy(true)
    const res = await setCaregiverRole(patientId, m.caregiver_id, m.role === 'care_admin' ? 'caregiver' : 'care_admin')
    setBusy(false)
    setMessage(res.ok ? null : t(res.errorKey === 'team.errGeneric' ? 'cgd.roleFailed' : res.errorKey))
    load()
  }

  return (
    <DashCard icon="people-outline" title={t('cgd.careTeam')}>
      {members == null ? (
        <SecondaryText>{t('cg.loading')}</SecondaryText>
      ) : failed ? (
        <SecondaryText>{t('cgd.careTeamUnavailable')}</SecondaryText>
      ) : members.length === 0 ? (
        <Body>{t('team.empty')}</Body>
      ) : (
        members.map((m, i) => (
          <View key={m.caregiver_id} style={[styles.memberRow, i < members.length - 1 ? styles.sep : null]}>
            <View style={styles.avatar}>
              <AppText variant="headline" color={theme.brand.tintText}>{m.name?.[0]?.toUpperCase() || '?'}</AppText>
            </View>
            <View style={{ flex: 1 }}>
              <Body weight="600" numberOfLines={1}>
                {m.caregiver_id === me ? t('cgd.you', { name: m.name || t('team.caregiverFallback') }) : m.name || t('team.caregiverFallback')}
              </Body>
              <Footnote color={iOS.secondaryLabel} numberOfLines={1}>
                {[members.length > 1 ? t('cgd.helpOrderN', { n: String(i + 1) }) : null, m.relationship, m.linked_at ? t('team.since', { date: fmtDate(m.linked_at, { month: 'short', day: 'numeric', year: 'numeric' }) }) : null,
                  m.role !== 'care_admin' && m.can_edit_care ? t('cgd.canEditShort') : null]
                  .filter(Boolean).join(' · ')}
              </Footnote>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Badge variant={m.role === 'care_admin' ? 'default' : 'secondary'} size="sm">
                {m.role === 'care_admin' ? t('team.roleAdmin') : t('team.roleCaregiver')}
              </Badge>
              {iAmAdmin && m.caregiver_id !== me ? (
                <View style={{ flexDirection: 'row', gap: 16 }}>
                  <Pressable onPress={() => toggleRole(m)} disabled={busy} accessibilityRole="button" hitSlop={4} style={styles.memberAction}
                    accessibilityLabel={`${m.role === 'care_admin' ? t('cgd.makeCaregiver') : t('cgd.makeAdmin')} ${m.name ?? ''}`}>
                    <Footnote weight="600" color={theme.brand.tintText}>{m.role === 'care_admin' ? t('cgd.makeCaregiver') : t('cgd.makeAdmin')}</Footnote>
                  </Pressable>
                  <Pressable onPress={() => removeMember(m)} disabled={busy} accessibilityRole="button" hitSlop={4} style={styles.memberAction}
                    accessibilityLabel={`${t('team.remove')} ${m.name ?? ''}`}>
                    <Footnote weight="600" color={theme.brand.tintText}>{t('team.remove')}</Footnote>
                  </Pressable>
                </View>
              ) : null}
              {iAmAdmin && !m.is_primary && members.filter((x) => !x.is_primary).length > 1 ? (
                <View style={{ flexDirection: 'row' }}>
                  <Pressable onPress={() => { void move(i, -1) }} disabled={busy || i <= members.filter((x) => x.is_primary).length}
                    accessibilityRole="button" accessibilityLabel={`${t('cgd.moveUp')} ${m.name ?? ''}`} style={styles.orderBtn}>
                    <Ionicons name="chevron-up" size={18} color={theme.brand.tintText} />
                  </Pressable>
                  <Pressable onPress={() => { void move(i, 1) }} disabled={busy || i >= members.length - 1}
                    accessibilityRole="button" accessibilityLabel={`${t('cgd.moveDown')} ${m.name ?? ''}`} style={styles.orderBtn}>
                    <Ionicons name="chevron-down" size={18} color={theme.brand.tintText} />
                  </Pressable>
                </View>
              ) : null}
              {iAmAdmin && m.caregiver_id !== me && m.role !== 'care_admin' ? (
                <View style={styles.editAccess}>
                  <Footnote color={iOS.secondaryLabel}>{t('cgd.canEdit')}</Footnote>
                  <Switch
                    value={!!m.can_edit_care}
                    onValueChange={(v) => { void toggleEdit(m, v) }}
                    disabled={busy}
                    trackColor={{ false: iOS.fill, true: iOS.tint }}
                    thumbColor={theme.surface.solid}
                    accessibilityLabel={t('cgd.canEditA11y', { name: m.name ?? t('team.caregiverFallback') })}
                  />
                </View>
              ) : null}
            </View>
          </View>
        ))
      )}
      {members && members.length > 1 ? <Footnote color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{t('cgd.helpOrderHint')}</Footnote> : null}
      {message ? <Footnote color={theme.status.redText} style={{ marginTop: 8 }}>{message}</Footnote> : null}
      <View style={styles.section}>
        <PrimaryCaregiverToggle patientId={patientId} />
        {members && members.some((m) => m.caregiver_id === me) ? (
          <LinkRow icon="exit-outline" label={t('cgd.stopCaring', { name: patientName })} onPress={stopCaring}
            trailing={busy ? <ActivityIndicator size="small" color={iOS.secondaryLabel} /> : <View />} />
        ) : null}
      </View>
    </DashCard>
  )
}

const styles = StyleSheet.create({
  editAccess: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  reminderRow: { paddingVertical: 8 },
  cardHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 12, minHeight: TOUCH.min },
  cardIcon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: tintAlpha(0.12), marginEnd: 10 },
  headAction: { minHeight: TOUCH.min, justifyContent: 'center', paddingStart: 12 },
  statusRow: { flexDirection: 'row', alignItems: 'center' },
  section: { marginTop: 12, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  line: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH.min, gap: 12 },
  linkRow: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH.min },
  alertRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  ackBtn: { minHeight: TOUCH.min, justifyContent: 'center', paddingStart: 8 },
  sep: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: iOS.separator },
  memberRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 12 },
  memberAction: { minHeight: TOUCH.min, justifyContent: 'center' },
  orderBtn: { minWidth: TOUCH.min, minHeight: TOUCH.min, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: tintAlpha(0.12) },
})
