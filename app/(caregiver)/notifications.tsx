/**
 * The caregiver's Notifications tab (founder's caregiver handoff, 23 Nov 2026).
 *
 *   - ONE person at a time, chosen in a small dropdown that the phone remembers.
 *   - Two tabs: Regular (care activity) and Attention (alerts and help
 *     requests). A small violet dot on a tab says it holds something unread for
 *     that person; no counts, and no "Mark all as read".
 *   - An item is unread until the caregiver taps it. Today / Yesterday / date
 *     headings inside each tab.
 *   - Regular: one compact row per event, never grouped; tapping never leaves
 *     the screen, it expands inline when there is more to say. Meaningful care
 *     changes (medicines, appointments, records) sit on the soft lavender card
 *     and name who made them. Swipe to delete (this phone only).
 *   - Attention: newest first whatever the status; an amber or red marker with
 *     words; tapping opens the details. A resolved request stays, with
 *     "Resolved by {name}". The Monthly Health Review's completion notice (V1
 *     review 13.05, ATTENTION_NEEDED) is here too and opens the stored result.
 *
 * Falls and help requests still interrupt on every screen (UrgentAlertHost).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  View, SectionList, Pressable, Modal, Animated, PanResponder, RefreshControl, Linking, StyleSheet, Platform, Vibration, Switch,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router, useLocalSearchParams } from 'expo-router'
import { Screen, AppText, Body, Footnote, Subhead, Button, iOS } from '../../components/ui'
import { loadPeopleNames, type PeopleNames } from '../../components/caregiver/ActivityFeed'
import { openUrgentAlert } from '../../components/caregiver/UrgentAlertHost'
import { NotificationBell } from '../../components/notifications/NotificationBell'
import { useAuthStore } from '../../stores/authStore'
import { useInboxStore } from '../../stores/inboxStore'
import { useRealtimeAlerts } from '../../hooks'
import { supabase } from '../../lib/supabase'
import { alertText } from '../../lib/clinical-display'
import { mapsLink } from '../../services/location'
import { groupByDay, isMeaningful, isUnread, isResolved, noticeClass, resolverId, type DayBucket } from '../../lib/caregiverInbox'
import { fmtDate, fmtTime, fmtDateTime, t, tg } from '../../lib/i18n'
import { IS_RTL } from '../../lib/locale'
import { theme } from '../../lib/theme'
import { TOUCH, tintAlpha } from '../../constants/design'
import type { Alert, CareActivity } from '../../types/database'
import { anchorDirection, isolateFor } from '../../supabase/functions/_shared/notificationCopy'
import { readDiff, repeatChoice, isSupersededNotice, type Change } from '../../lib/careChanges'
import { taskName } from '../../lib/taskName'
import { formatRelativeTime } from '../../lib/utils'
import { notificationText, type NotificationRow } from '../../lib/notifications/history'
import { REVIEW_COMPLETION_KINDS, reviewResultHref } from '../../lib/review/links'

const LAVENDER = tintAlpha(0.1, theme.brand.tint)

/** The notice kind as her designs show it (23 Nov 2026): Regular periwinkle,
 *  Assistance Needed amber, Please Check In red. Decorative: the words say it. */
function KindTile({ color, icon }: { color: string; icon: 'notifications' | 'hand-left' | 'warning' | 'clipboard' }) {
  return (
    <View style={[styles.tile, { backgroundColor: color }]} accessibilityElementsHidden importantForAccessibility="no">
      <Ionicons name={icon} size={16} color={theme.text.onTint} />
    </View>
  )
}
const DAYS = 30

const actKey = (id: string) => `act:${id}`
const alertKey = (id: string) => `alert:${id}`
const reviewKey = (id: string) => `review:${id}`
/** A review completion notice in the Attention list, beside the alerts. */
type ReviewNotice = { id: string; created_at: string; review: NotificationRow }
const isReviewNotice = (x: unknown): x is ReviewNotice => !!x && typeof x === 'object' && 'review' in x

function heading(b: DayBucket): string {
  return b.kind === 'today' ? t('cgd.today') : b.kind === 'yesterday' ? t('cgd.yesterday') : fmtDate(b.date, { weekday: 'long', day: 'numeric', month: 'long' })
}

// ─── Regular: the words of one care event ──────────────────────────────────

function activityLine(a: CareActivity, names: PeopleNames): string {
  const p = names[a.patient_id]
  const patient = p?.name ?? t('cgc.patientFallback')
  const byPatient = !!a.actor_id && a.actor_id === p?.profileId
  const actor = a.actor_name || t('cgc.actCaregiverFallback')
  switch (a.kind) {
    case 'medication_confirmed': return byPatient ? tg('cgc.actMedConfirmedSelf', { patient }, p?.gender) : t('cgc.actMedConfirmedBy', { patient, caregiver: actor })
    case 'medication_skipped': return byPatient ? tg('cgc.actMedSkippedSelf', { patient }, p?.gender) : t('cgc.actMedSkippedBy', { patient, caregiver: actor })
    case 'medication_schedule_updated': return byPatient ? tg('cgc.actScheduleUpdatedSelf', { patient }, p?.gender) : t('cgc.actScheduleUpdatedBy', { patient, caregiver: actor })
    case 'daily_checkin_completed': return tg('cgc.actCheckin', { patient }, p?.gender)
    case 'appointment_added': return t('cgc.actAppointment', { patient })
    case 'lab_uploaded': return t('cgc.actLab', { patient })
    case 'task_completed': return byPatient ? tg('cgc.actTaskCompletedSelf', { patient }, p?.gender) : t('cgc.actTaskCompletedBy', { patient, caregiver: actor })
    case 'appointment_booked': return byPatient ? tg('cgc.actBookedSelf', { patient }, p?.gender) : t('cgc.actBookedBy', { patient, caregiver: actor })
    case 'appointment_attended': return byPatient ? tg('cgc.actAttendedSelf', { patient }, p?.gender) : t('cgc.actAttendedBy', { patient, caregiver: actor })
    case 'appointment_not_attended': return byPatient ? tg('cgc.actNotAttendedSelf', { patient }, p?.gender) : t('cgc.actNotAttendedBy', { patient, caregiver: actor })
    case 'task_updated': {
      const c = CHANGE_VERB[String(a.payload?.change)] ?? 'Edited'
      return byPatient ? tg(`cgc.actTask${c}Self`, { patient }, p?.gender) : t(`cgc.actTask${c}By`, { patient, caregiver: actor })
    }
    case 'reminder_updated': {
      const c = CHANGE_VERB[String(a.payload?.change)] ?? 'Edited'
      return byPatient ? tg(`cgc.actReminder${c}Self`, { patient }, p?.gender) : t(`cgc.actReminder${c}By`, { patient, caregiver: actor })
    }
    case 'record_added':
      return a.payload?.record === 'visit' ? t('cgc.actVisit', { patient }) : t('cgc.actObservation', { patient })
    case 'record_updated': return t('cgc.actRecordUpdated', { patient }) // Q11: "Medical Record Updated"
    case 'reading_entered': {
      const reading = t(READING_KEY[String(a.payload?.reading)] ?? 'cgd.readingGeneric')
      return byPatient ? tg('cgc.actReadingSelf', { patient, reading }, p?.gender) : t('cgc.actReadingBy', { patient, caregiver: actor, reading })
    }
    default: return t('cgc.actGeneric', { patient })
  }
}

const CHANGE_KEY: Record<string, string> = {
  created: 'cgd.chgCreated', dose_changed: 'cgd.chgDose', schedule_changed: 'cgd.chgTimes', usual_times: 'cgd.chgTimes',
  ramadan_times: 'cgd.chgRamadan', edited: 'cgd.chgEdited', stopped: 'cgd.chgStopped', completed: 'cgd.chgCompleted',
  entered_in_error: 'cgd.chgRemoved',
}

const CHANGE_VERB: Record<string, 'Added' | 'Edited' | 'Removed'> = { created: 'Added', edited: 'Edited', removed: 'Removed' }
const READING_KEY: Record<string, string> = { glucose: 'cgd.readingGlucose', hba1c: 'cgd.readingHba1c', weight: 'cgd.readingWeight' }
const READING_UNIT: Record<string, string> = { glucose: 'mg/dL', hba1c: '%', weight: 'kg' }
const TASK_TYPE_KEYS: Record<string, string> = {
  medication: 'cgc.taskMedication', food: 'cgc.taskFood', hydration: 'cgc.taskHydration', toileting: 'cgc.taskToileting',
  symptom_check: 'cgc.taskSymptomCheck', exercise: 'cgc.taskExercise', rest: 'cgc.taskRest', personal: 'cgc.taskPersonal',
}
const taskTypeLabel = (type: string) => (TASK_TYPE_KEYS[type] ? t(TASK_TYPE_KEYS[type]) : type.replace('_', ' '))

/** 'HH:MM' on the reader's clock. */
function clock(hm: string): string {
  const [h, m] = hm.split(':').map(Number)
  if (!Number.isFinite(h)) return hm
  const d = new Date()
  d.setHours(h, Number.isFinite(m) ? m : 0, 0, 0)
  return fmtTime(d)
}

/** 'YYYY-MM-DD' as a local calendar day (never shifted by the time zone). */
function day(ymd: string): string {
  const [y, mo, d] = ymd.slice(0, 10).split('-').map(Number)
  return y ? fmtDate(new Date(y, (mo || 1) - 1, d || 1), { day: 'numeric', month: 'short', year: 'numeric' }) : ymd
}

/** One raw value, in the reader's words. */
function valueText(f: string, v: string | null): string {
  if (v === null) return '—'
  switch (f) {
    case 'times': return v.split(',').filter(Boolean).map(clock).join(', ') || '—'
    case 'due_at': case 'appointment_at': return Number.isNaN(Date.parse(v)) ? v : fmtDateTime(v)
    case 'start_date': case 'end_date': case 'report_date': return day(v)
    case 'repeat': { const c = repeatChoice(v); return c ? t(`med.repeat_${c}`) : v }
    case 'booked': case 'enabled': return v === 'true' ? t('cgd.yes') : t('cgd.no')
    case 'task_type': return taskTypeLabel(v)
    default: return v
  }
}

/** "Dose: 800 mg → 500 mg", or "Dose: 500 mg" for something new. */
function changeLine(c: Change): string {
  const label = t(`cgd.f_${c.f}`)
  if (c.from === null) return `${label}: ${valueText(c.f, c.to)}`
  return `${label}: ${valueText(c.f, c.from)} → ${valueText(c.f, c.to)}`
}

/** The inline details, when there is more to say than the line itself. */
function activityDetails(a: CareActivity): string[] {
  const p = (a.payload ?? {}) as Record<string, any>
  const out: string[] = []
  const diff = readDiff(p)
  if (a.kind === 'medication_schedule_updated') {
    // A renamed medicine shows its names in the diff instead.
    if (typeof p.name === 'string' && p.name && !diff.some((c) => c.f === 'name')) out.push(t('cgd.detMedicine', { name: p.name }))
    if (typeof p.change === 'string' && ['stopped', 'completed', 'entered_in_error'].includes(p.change)) {
      out.push(t('cgd.detChanged', { what: t(CHANGE_KEY[p.change]) }))
    } else if (!Array.isArray(p.diff) && typeof p.change === 'string') {
      // Notices written before 24 Nov: which fields changed, no values.
      const words = [...new Set(p.change.split(',').filter(Boolean).map((c: string) => (CHANGE_KEY[c] ? t(CHANGE_KEY[c]) : null)).filter(Boolean))]
      if (words.length) out.push(t('cgd.detChanged', { what: words.join(', ') }))
    }
  } else if (a.kind === 'task_updated') {
    const type = String(p.type ?? '')
    out.push(t('cgd.detTask', { name: taskName({ type, description: p.description ?? null }, taskTypeLabel(type)) }))
  } else if (a.kind === 'reminder_updated') {
    if (typeof p.title === 'string' && p.title) out.push(p.title)
  } else if (a.kind === 'appointment_added') {
    if (typeof p.title === 'string' && p.title) out.push(p.title)
    if (typeof p.appointment_at === 'string') out.push(fmtDateTime(p.appointment_at))
  } else if (a.kind === 'lab_uploaded') {
    if (typeof p.file_name === 'string' && p.file_name) out.push(p.file_name)
    if (typeof p.report_date === 'string' && p.report_date) out.push(t('cgd.detReportDate', { date: day(p.report_date) }))
  } else if (a.kind === 'record_updated') {
    if (typeof p.file_name === 'string' && p.file_name) out.push(p.file_name)
  } else if (a.kind === 'record_added') {
    // Named by the imported file when there is one (founder, 24 Nov 2026).
    const name = (typeof p.file_name === 'string' && p.file_name) || (typeof p.title === 'string' && p.title) || ''
    if (name) out.push(name)
    if (typeof p.at === 'string' && !Number.isNaN(Date.parse(p.at))) out.push(fmtDateTime(p.at))
  } else if (a.kind === 'reading_entered') {
    const unit = READING_UNIT[String(p.reading)] ?? ''
    if (p.value !== null && p.value !== undefined) out.push(`${Number(p.value)} ${unit}`.trim())
    if (typeof p.at === 'string' && !Number.isNaN(Date.parse(p.at))) out.push(fmtDateTime(p.at))
  }
  for (const c of diff) out.push(changeLine(c))
  if (out.length && a.actor_name) out.push(t('cgd.detBy', { name: a.actor_name }))
  return out
}

// ─── Swipe to delete (Regular only) ────────────────────────────────────────

const REVEAL = 88

function SwipeRow({ children, onDelete }: { children: React.ReactNode; onDelete: () => void }) {
  const x = useRef(new Animated.Value(0)).current
  // Swipe toward the reading start: left in English, right in Arabic.
  const sign = IS_RTL ? 1 : -1
  const open = useRef(false)
  // The red Delete strip exists only while a row is being swiped or is open,
  // so it never shows through a resting card's rounded corners.
  const [reveal, setReveal] = useState(false)
  const settle = (to: number) => {
    open.current = to !== 0
    Animated.timing(x, { toValue: to, duration: 180, useNativeDriver: Platform.OS !== 'web' }).start(() => {
      if (to === 0) setReveal(false)
    })
  }
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderGrant: () => setReveal(true),
    onPanResponderMove: (_e, g) => {
      const base = open.current ? sign * REVEAL : 0
      const v = base + g.dx
      x.setValue(sign < 0 ? Math.max(-REVEAL * 1.2, Math.min(0, v)) : Math.min(REVEAL * 1.2, Math.max(0, v)))
    },
    onPanResponderRelease: (_e, g) => {
      const moved = (open.current ? sign * REVEAL : 0) + g.dx
      settle(Math.abs(moved) > REVEAL / 2 && Math.sign(moved) === sign ? sign * REVEAL : 0)
    },
    onPanResponderTerminate: () => settle(open.current ? sign * REVEAL : 0),
  }), [x, sign])
  return (
    <View style={styles.swipeWrap}>
      {reveal ? (
        <Pressable
          onPress={onDelete}
          accessibilityRole="button"
          accessibilityLabel={t('cgd.delete')}
          style={styles.deleteBtn}
        >
          <Ionicons name="trash-outline" size={20} color={theme.text.onTint} />
          <Footnote color={theme.text.onTint} weight="600">{t('cgd.delete')}</Footnote>
        </Pressable>
      ) : null}
      <Animated.View
        {...pan.panHandlers}
        style={[styles.swipeFace, { transform: [{ translateX: x }] }]}
        accessibilityActions={[{ name: 'delete', label: t('cgd.delete') }]}
        onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'delete') onDelete() }}
      >
        {children}
      </Animated.View>
    </View>
  )
}

// ─── The screen ────────────────────────────────────────────────────────────

type Tab = 'regular' | 'attention'

export default function NotificationsScreen() {
  const { user } = useAuthStore()
  const { personId, setPerson, readSince, read, hidden, startReading, markRead, hide } = useInboxStore()
  const [ids, setIds] = useState<string[]>([])
  const [names, setNames] = useState<PeopleNames>({})
  // A tapped alert notice opens straight on Attention.
  const params = useLocalSearchParams<{ view?: string }>()
  const [tab, setTab] = useState<Tab>(params.view === 'alerts' ? 'attention' : 'regular')
  useEffect(() => { if (params.view === 'alerts') setTab('attention') }, [params.view])
  const [acts, setActs] = useState<CareActivity[]>([])
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [reviewNotices, setReviewNotices] = useState<ReviewNotice[]>([])
  const [team, setTeam] = useState<Record<string, string>>({})
  // "Resolved by" only when several people care for this person (founder, 24 Nov 2026).
  const [teamSize, setTeamSize] = useState(0)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [detail, setDetail] = useState<Alert | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  // Regular notices on this phone too, for this person (founder, 24 Nov 2026: off by default).
  const [regularPush, setRegularPush] = useState<boolean | null>(null)

  useEffect(() => { startReading() }, [startReading])

  // The people this caregiver is linked to; the filter always has one chosen.
  useEffect(() => {
    if (!user) return
    supabase.from('caregiver_patients').select('patient_id').eq('caregiver_id', user.id).then(({ data }) => {
      const list = (data ?? []).map((r: any) => r.patient_id as string)
      setIds(list)
      loadPeopleNames(list).then(setNames).catch(() => {})
      if (!list.length) setLoading(false)
    })
  }, [user])
  const person = personId && ids.includes(personId) ? personId : ids[0] ?? null

  const load = useCallback(async () => {
    if (!person) return
    const since = new Date(Date.now() - DAYS * 864e5).toISOString()
    const [actRes, alertRes, teamRes, reviewRes] = await Promise.all([
      supabase.from('care_activity').select('*').eq('patient_id', person).gte('created_at', since)
        .order('created_at', { ascending: false }).limit(200),
      supabase.from('alerts').select('*').eq('patient_id', person).neq('state', 'pending').gte('created_at', since)
        .order('created_at', { ascending: false }).limit(200),
      supabase.rpc('get_care_team', { p_patient_id: person }),
      user
        ? supabase.from('notifications').select('id, patient_id, kind, audience, params, category, created_at, read_at')
          .eq('recipient_id', user.id).eq('patient_id', person).in('kind', [...REVIEW_COMPLETION_KINDS]).gte('created_at', since)
          .order('created_at', { ascending: false }).limit(50)
        : Promise.resolve({ data: [], error: null }),
    ])
    setLoadError(!!(actRes.error || alertRes.error))
    // A change notice never goes to the person who made it (V1 backend spec 4.5).
    if (!actRes.error) setActs(((actRes.data as CareActivity[]) ?? []).filter((a) => !user || a.actor_id !== user.id))
    if (!alertRes.error) setAlerts((alertRes.data as Alert[]) ?? [])
    if (!reviewRes.error) setReviewNotices(((reviewRes.data as NotificationRow[] | null) ?? []).map((n) => ({ id: `n:${n.id}`, created_at: n.created_at, review: n })))
    const tm: Record<string, string> = {}
    for (const r of ((teamRes.data as { caregiver_id: string; name: string | null }[] | null) ?? [])) if (r.name) tm[r.caregiver_id] = r.name
    setTeam(tm)
    setTeamSize(((teamRes.data as unknown[] | null) ?? []).length)
    setLoading(false)
  }, [person, user])
  useEffect(() => { setLoading(true); void load() }, [load])

  useEffect(() => {
    if (!person || !user) return
    setRegularPush(null)
    supabase.from('caregiver_patients').select('regular_push').eq('patient_id', person).eq('caregiver_id', user.id).maybeSingle()
      .then(({ data }) => setRegularPush(!!(data as { regular_push?: boolean } | null)?.regular_push))
  }, [person, user])
  const toggleRegularPush = async (on: boolean) => {
    if (!person) return
    const was = regularPush
    setRegularPush(on)
    const { error } = await supabase.rpc('set_regular_push', { p_patient_id: person, p_on: on })
    if (error) setRegularPush(was)
  }

  // New alerts and care activity arrive live.
  const watched = useMemo(() => (person ? [person] : []), [person])
  useRealtimeAlerts({
    patientIds: watched,
    onNewAlert: useCallback(() => { if (Platform.OS !== 'web') Vibration.vibrate([0, 200, 100, 200]); void load() }, [load]),
  })
  useEffect(() => {
    if (!person) return
    const ch = supabase.channel(`inbox-activity:${person}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'care_activity', filter: `patient_id=eq.${person}` }, () => { void load() })
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [person, load])

  const regular = useMemo(() => acts.filter((a) => !hidden[actKey(a.id)] && !isSupersededNotice(a as any)), [acts, hidden])
  const unreadRegular = regular.some((a) => isUnread(actKey(a.id), a.created_at, read, readSince))
  // Alerts and the review's completion notices, newest first.
  const attention = useMemo(
    () => [...alerts, ...reviewNotices].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)),
    [alerts, reviewNotices],
  )
  const unreadAttention = alerts.some((a) => isUnread(alertKey(a.id), a.created_at, read, readSince))
    || reviewNotices.some((n) => !n.review.read_at && isUnread(reviewKey(n.review.id), n.created_at, read, readSince))

  const sections = useMemo(
    () => (tab === 'regular' ? groupByDay(regular) : groupByDay(attention)) as { key: string; bucket: DayBucket; data: any[] }[],
    [tab, regular, attention],
  )

  const personName = person ? names[person]?.name ?? t('cgc.patientFallback') : ''
  // Joined to other words by hand, so isolated like t() does (founder, 23 Nov 2026).
  const personInText = isolateFor(personName, IS_RTL)
  const resolverName = (a: Alert) => {
    if (teamSize <= 1) return null
    const id = resolverId(a)
    return id ? team[id] ?? (id === user?.id ? t('cgd.youShort') : null) : null
  }

  const renderRegular = (a: CareActivity) => {
    const key = actKey(a.id)
    const unread = isUnread(key, a.created_at, read, readSince)
    const details = activityDetails(a)
    const open = expanded === a.id
    const text = activityLine(a, names)
    return (
      <SwipeRow onDelete={() => hide(key)}>
        <Pressable
          onPress={() => { markRead(key); if (details.length) setExpanded(open ? null : a.id) }}
          accessibilityRole="button"
          accessibilityState={details.length ? { expanded: open } : undefined}
          accessibilityLabel={`${unread ? t('cgd.unread') + '. ' : ''}${text}. ${fmtTime(a.created_at)}`}
          style={[styles.row, { backgroundColor: isMeaningful(a.kind) ? LAVENDER : iOS.card }]}
        >
          <View style={styles.rowTop}>
            <KindTile color={theme.notice.regular} icon="notifications" />
            {unread ? <View style={styles.dot} /> : null}
            <Body weight={unread ? '600' : '400'} color={iOS.label} style={styles.flex} numberOfLines={open ? undefined : 2}>{text}</Body>
            <Footnote color={iOS.secondaryLabel} style={styles.time}>{fmtTime(a.created_at)}</Footnote>
          </View>
          {details.length && !open ? <Footnote color={iOS.secondaryLabel} style={styles.hint}>{t('cgd.tapToExpand')}</Footnote> : null}
          {open ? details.map((d, i) => <Subhead key={i} color={iOS.label} style={styles.detail}>{d}</Subhead>) : null}
        </Pressable>
      </SwipeRow>
    )
  }

  const renderAttention = (a: Alert) => {
    const key = alertKey(a.id)
    const unread = isUnread(key, a.created_at, read, readSince)
    const resolved = isResolved(a)
    const help = a.category === 'assistance'
    const title = help ? t('cgd.assistanceNeeded') : alertText(a.reason)
    // Her Step 27 rows (24 Nov 2026): "Sara requested assistance · 16 min ago".
    const line = help ? tg('cgd.helpRowRequested', { name: personName }, person ? names[person]?.gender : null) : anchorDirection(`${personInText} · ${title}`, IS_RTL)
    const ago = formatRelativeTime(a.created_at)
    const by = resolverName(a)
    const status = resolved ? (by ? t('cgd.resolvedBy', { name: by }) : t('cgd.resolved')) : t('cgd.open')
    return (
      <Pressable
        // No details screen (founder, 25 Nov 2026): an Attention row only says resolved or not,
        // and "Resolved by {name}" when there is more than one caregiver. An open help request
        // opens the respond pop-up; only an open check-in notice keeps the sheet (Acknowledge).
        onPress={() => {
          markRead(key)
          if (resolved) return
          if (help) openUrgentAlert(a.id)
          else setDetail(a)
        }}
        accessibilityRole="button"
        accessibilityLabel={`${unread ? t('cgd.unread') + '. ' : ''}${help ? line : `${personName}, ${title}`}. ${status}. ${ago}`}
        style={[styles.row, { backgroundColor: iOS.card }]}
      >
        <View style={styles.rowTop}>
          <KindTile
            color={resolved ? iOS.quaternary : noticeClass(a) === 'urgent' ? theme.notice.urgent : theme.notice.attention}
            icon={help ? 'hand-left' : 'warning'}
          />
          <Body weight={unread ? '600' : '500'} color={iOS.label} style={styles.flex} numberOfLines={2}>{line}</Body>
          <Footnote color={iOS.secondaryLabel} style={styles.time}>{ago}</Footnote>
        </View>
        <Footnote color={iOS.secondaryLabel} style={styles.sub}>
          {resolved && (a.caregiver_responded_at || a.acknowledged_at) ? `${status} · ${fmtTime((a.caregiver_responded_at || a.acknowledged_at)!)}` : status}
        </Footnote>
      </Pressable>
    )
  }

  const renderReviewNotice = ({ review: n }: ReviewNotice) => {
    const key = reviewKey(n.id)
    const unread = !n.read_at && isUnread(key, n.created_at, read, readSince)
    const { title, body } = notificationText(n, personName, person ? names[person]?.gender : null)
    const reviewId = typeof n.params?.reviewId === 'string' ? n.params.reviewId : null
    const ago = formatRelativeTime(n.created_at)
    return (
      <Pressable
        onPress={() => {
          markRead(key)
          if (!n.read_at) supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n.id).then(() => {}, () => {})
          if (reviewId) router.push(reviewResultHref(reviewId, person) as any)
        }}
        accessibilityRole="button"
        accessibilityLabel={`${unread ? t('cgd.unread') + '. ' : ''}${title}. ${body}. ${ago}`}
        style={[styles.row, { backgroundColor: iOS.card }]}
      >
        <View style={styles.rowTop}>
          <KindTile color={theme.notice.attention} icon="clipboard" />
          <Body weight={unread ? '600' : '500'} color={iOS.label} style={styles.flex} numberOfLines={2}>{title}</Body>
          <Footnote color={iOS.secondaryLabel} style={styles.time}>{ago}</Footnote>
        </View>
        <Footnote color={iOS.secondaryLabel} style={styles.sub}>{body}</Footnote>
      </Pressable>
    )
  }

  const TabButton = ({ id, label, dot }: { id: Tab; label: string; dot: boolean }) => {
    const on = tab === id
    return (
      <Pressable
        onPress={() => { setTab(id); setExpanded(null) }}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        accessibilityLabel={dot ? `${label}, ${t('cgd.hasUnread')}` : label}
        style={[styles.tab, on ? styles.tabOn : null]}
      >
        <AppText weight={on ? '600' : '500'} color={on ? iOS.label : iOS.secondaryLabel} style={styles.tabText}>{label}</AppText>
        {dot ? <View style={[styles.dot, styles.tabDot]} /> : null}
      </Pressable>
    )
  }

  const headerRight = useMemo(() => (
    <View style={styles.headerRight}>
      {ids.length > 0 ? (
        <Pressable
          onPress={() => setPickerOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={t('cgd.personFilterA11y', { name: personName })}
          style={styles.pill}
        >
          <AppText weight="600" color={theme.brand.tintText} numberOfLines={1} style={styles.pillText}>{personName}</AppText>
          <Ionicons name="chevron-down" size={16} color={theme.brand.tintText} />
        </Pressable>
      ) : null}
      <NotificationBell />
    </View>
  ), [ids.length, personName])

  return (
    <Screen title={t('cgd.tabNotifications')} scroll={false} headerRight={headerRight}>
      <View style={styles.tabs} accessibilityRole="tablist">
        <TabButton id="regular" label={t('cgd.segUpdates')} dot={unreadRegular} />
        <TabButton id="attention" label={t('cgc.segAlerts')} dot={unreadAttention} />
      </View>

      <SectionList
        style={styles.flex}
        sections={sections}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <Footnote color={iOS.secondaryLabel} weight="600" style={styles.heading} accessibilityRole="header">{heading((section as any).bucket)}</Footnote>
        )}
        renderItem={({ item }) => (tab === 'regular' ? renderRegular(item as CareActivity) : isReviewNotice(item) ? renderReviewNotice(item) : renderAttention(item as Alert))}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        ListHeaderComponent={tab === 'regular' && person && regularPush !== null ? (
          <View style={[styles.row, styles.pushRow, { backgroundColor: iOS.card }]}>
            <View style={styles.flex}>
              <Body color={iOS.label}>{t('cgd.regularPush')}</Body>
              <Footnote color={iOS.secondaryLabel}>{t('cgd.regularPushSub')}</Footnote>
            </View>
            <Switch value={regularPush} onValueChange={toggleRegularPush} accessibilityLabel={t('cgd.regularPush')} />
          </View>
        ) : null}
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={iOS.secondaryLabel}
          onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false) }} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Body color={iOS.secondaryLabel} style={{ textAlign: 'center' }}>
              {loading ? t('loading') : loadError ? t('cg.couldntLoadAlerts') : ids.length === 0 ? t('cg.noPatientsYet')
                : tab === 'regular' ? t('cgc.actNone') : t('cgd.attentionNone')}
            </Body>
          </View>
        }
      />

      {/* The person filter: a small menu of everyone this caregiver looks after. */}
      <Modal visible={pickerOpen} transparent animationType="fade" onRequestClose={() => setPickerOpen(false)}>
        <Pressable style={styles.scrim} onPress={() => setPickerOpen(false)} accessibilityRole="button" accessibilityLabel={t('close')}>
          <View style={styles.menu}>
            {ids.map((id) => {
              const on = id === person
              return (
                <Pressable
                  key={id}
                  onPress={() => { setPerson(id); setPickerOpen(false); setExpanded(null) }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={styles.menuRow}
                >
                  <Body weight={on ? '600' : '400'} color={iOS.label} style={styles.flex}>{names[id]?.name ?? t('cgc.patientFallback')}</Body>
                  {on ? <Ionicons name="checkmark" size={20} color={theme.brand.tintText} /> : null}
                </Pressable>
              )
            })}
          </View>
        </Pressable>
      </Modal>

      {/* Attention details. */}
      <Modal visible={!!detail} transparent animationType="fade" onRequestClose={() => setDetail(null)}>
        <View style={styles.scrimCenter}>
          {detail ? (() => {
            const resolved = isResolved(detail)
            const help = detail.category === 'assistance' || detail.category === 'critical'
            const by = resolverName(detail)
            return (
              <View style={styles.sheet}>
                <Footnote color={iOS.secondaryLabel} weight="600">{anchorDirection(`${personInText} · ${fmtDateTime(detail.created_at)}`, IS_RTL)}</Footnote>
                <AppText variant="title3" weight="600" style={{ marginTop: 6 }}>
                  {detail.category === 'assistance' ? t('cgd.assistanceNeeded') : alertText(detail.reason)}
                </AppText>
                {detail.category === 'assistance' ? <Body color={iOS.label} style={{ marginTop: 6 }}>{alertText(detail.reason)}</Body> : null}
                <Subhead color={iOS.secondaryLabel} style={{ marginTop: 10 }}>
                  {resolved ? (by ? t('cgd.resolvedBy', { name: by }) : t('cgd.resolved')) : t('cgd.open')}
                </Subhead>
                {detail.latitude != null && detail.longitude != null ? (
                  <Pressable onPress={() => Linking.openURL(mapsLink(detail.latitude!, detail.longitude!)).catch(() => {})} style={styles.linkRow} accessibilityRole="link">
                    <Ionicons name="location-outline" size={16} color={iOS.link} />
                    <Subhead color={iOS.link} weight="600" style={{ marginStart: 4 }}>{t('cg.viewLocation')}</Subhead>
                  </Pressable>
                ) : null}
                <View style={{ height: 16 }} />
                {!resolved && help ? (
                  <Button onPress={() => { const id = detail.id; setDetail(null); openUrgentAlert(id) }} fullWidth>{t('cgd.respond')}</Button>
                ) : null}
                {!resolved && !help ? (
                  <Button onPress={async () => {
                    const id = detail.id
                    const { error } = await supabase.from('alerts')
                      .update({ acknowledged: true, acknowledged_at: new Date().toISOString(), acknowledged_by: user?.id }).eq('id', id)
                    if (!error) { setDetail(null); void load() }
                  }} fullWidth>{t('cg.acknowledge')}</Button>
                ) : null}
                <View style={{ height: 8 }} />
                <Button variant="gray" onPress={() => { const pid = detail.patient_id; setDetail(null); router.push(`/patient/${pid}` as never) }} fullWidth>
                  {t('cg.viewPatient')}
                </Button>
                <Button variant="plain" onPress={() => setDetail(null)} fullWidth>{t('close')}</Button>
              </View>
            )
          })() : null}
        </View>
      </Modal>
    </Screen>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: TOUCH.min, paddingHorizontal: 14,
    borderRadius: 999, backgroundColor: tintAlpha(0.12, theme.brand.tint), maxWidth: 180,
  },
  pillText: { fontSize: 15, flexShrink: 1 },
  tabs: { flexDirection: 'row', gap: 20, marginBottom: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: iOS.separator },
  tab: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH.min, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: theme.brand.tint },
  tabText: { fontSize: 16 },
  tabDot: { marginStart: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.brand.tint, marginEnd: 8 },
  heading: { marginTop: 16, marginBottom: 8 },
  row: { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, minHeight: TOUCH.min },
  rowTop: { flexDirection: 'row', alignItems: 'center' },
  time: { marginStart: 10 },
  hint: { marginTop: 2 },
  sub: { marginTop: 4, marginStart: 36 },
  detail: { marginTop: 6 },
  pushRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  tile: { width: 28, height: 28, borderRadius: 7, alignItems: 'center', justifyContent: 'center', marginEnd: 8 },
  swipeFace: { backgroundColor: theme.surface.solid, borderRadius: 14 },
  swipeWrap: { borderRadius: 14, overflow: 'hidden' },
  deleteBtn: {
    position: 'absolute', top: 0, bottom: 0, end: 0, width: REVEAL + 14, paddingStart: 14,
    alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: theme.status.redText,
  },
  empty: { paddingVertical: 48, paddingHorizontal: 24 },
  scrim: { flex: 1, backgroundColor: theme.surface.scrim, alignItems: 'flex-end', paddingTop: 96, paddingHorizontal: 16 },
  menu: { minWidth: 220, maxWidth: 320, borderRadius: 14, backgroundColor: iOS.sheet, paddingVertical: 6 },
  menuRow: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH.min, paddingHorizontal: 16 },
  scrimCenter: { flex: 1, backgroundColor: theme.surface.scrim, alignItems: 'center', justifyContent: 'center', padding: 20 },
  sheet: { width: '100%', maxWidth: 440, borderRadius: 20, backgroundColor: iOS.sheet, padding: 20 },
  linkRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10, minHeight: TOUCH.min },
})
