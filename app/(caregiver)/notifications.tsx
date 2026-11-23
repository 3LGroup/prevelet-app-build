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
 *     "Resolved by {name}".
 *
 * Falls and help requests still interrupt on every screen (UrgentAlertHost).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  View, SectionList, Pressable, Modal, Animated, PanResponder, RefreshControl, Linking, StyleSheet, Platform, Vibration,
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
import { groupByDay, isMeaningful, isUnread, isResolved, resolverId, type DayBucket } from '../../lib/caregiverInbox'
import { fmtDate, fmtTime, fmtDateTime, t } from '../../lib/i18n'
import { IS_RTL } from '../../lib/locale'
import { theme } from '../../lib/theme'
import { TOUCH, tintAlpha } from '../../constants/design'
import type { Alert, CareActivity } from '../../types/database'
import { anchorDirection, isolateFor } from '../../supabase/functions/_shared/notificationCopy'

const LAVENDER = tintAlpha(0.1, theme.brand.tint)

/** The notice kind as her designs show it (23 Nov 2026): Regular periwinkle,
 *  Assistance Needed amber, Please Check In red. Decorative: the words say it. */
function KindTile({ color, icon }: { color: string; icon: 'notifications' | 'hand-left' | 'warning' }) {
  return (
    <View style={[styles.tile, { backgroundColor: color }]} accessibilityElementsHidden importantForAccessibility="no">
      <Ionicons name={icon} size={16} color={theme.text.onTint} />
    </View>
  )
}
const DAYS = 30

const actKey = (id: string) => `act:${id}`
const alertKey = (id: string) => `alert:${id}`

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
    case 'medication_confirmed': return byPatient ? t('cgc.actMedConfirmedSelf', { patient }) : t('cgc.actMedConfirmedBy', { patient, caregiver: actor })
    case 'medication_skipped': return byPatient ? t('cgc.actMedSkippedSelf', { patient }) : t('cgc.actMedSkippedBy', { patient, caregiver: actor })
    case 'medication_schedule_updated': return byPatient ? t('cgc.actScheduleUpdatedSelf', { patient }) : t('cgc.actScheduleUpdatedBy', { patient, caregiver: actor })
    case 'daily_checkin_completed': return t('cgc.actCheckin', { patient })
    case 'appointment_added': return t('cgc.actAppointment', { patient })
    case 'lab_uploaded': return t('cgc.actLab', { patient })
    default: return t('cgc.actGeneric', { patient })
  }
}

const CHANGE_KEY: Record<string, string> = {
  created: 'cgd.chgCreated', dose_changed: 'cgd.chgDose', schedule_changed: 'cgd.chgTimes', usual_times: 'cgd.chgTimes',
  ramadan_times: 'cgd.chgRamadan', edited: 'cgd.chgEdited', stopped: 'cgd.chgStopped', completed: 'cgd.chgCompleted',
  entered_in_error: 'cgd.chgRemoved',
}

/** The inline details, when there is more to say than the line itself. */
function activityDetails(a: CareActivity): string[] {
  const p = a.payload ?? {}
  const out: string[] = []
  if (a.kind === 'medication_schedule_updated') {
    if (typeof p.name === 'string' && p.name) out.push(t('cgd.detMedicine', { name: p.name }))
    const changes = typeof p.change === 'string' ? p.change.split(',').filter(Boolean) : []
    const words = [...new Set(changes.map((c) => (CHANGE_KEY[c] ? t(CHANGE_KEY[c]) : null)).filter(Boolean))]
    if (words.length) out.push(t('cgd.detChanged', { what: words.join(', ') }))
  } else if (a.kind === 'appointment_added') {
    if (typeof p.title === 'string' && p.title) out.push(p.title)
    if (typeof p.appointment_at === 'string') out.push(fmtDateTime(p.appointment_at))
  }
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
  const [team, setTeam] = useState<Record<string, string>>({})
  const [expanded, setExpanded] = useState<string | null>(null)
  const [detail, setDetail] = useState<Alert | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)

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
    const [actRes, alertRes, teamRes] = await Promise.all([
      supabase.from('care_activity').select('*').eq('patient_id', person).gte('created_at', since)
        .order('created_at', { ascending: false }).limit(200),
      supabase.from('alerts').select('*').eq('patient_id', person).neq('state', 'pending').gte('created_at', since)
        .order('created_at', { ascending: false }).limit(200),
      supabase.rpc('get_care_team', { p_patient_id: person }),
    ])
    setLoadError(!!(actRes.error || alertRes.error))
    if (!actRes.error) setActs((actRes.data as CareActivity[]) ?? [])
    if (!alertRes.error) setAlerts((alertRes.data as Alert[]) ?? [])
    const tm: Record<string, string> = {}
    for (const r of ((teamRes.data as { caregiver_id: string; name: string | null }[] | null) ?? [])) if (r.name) tm[r.caregiver_id] = r.name
    setTeam(tm)
    setLoading(false)
  }, [person])
  useEffect(() => { setLoading(true); void load() }, [load])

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

  const regular = useMemo(() => acts.filter((a) => !hidden[actKey(a.id)]), [acts, hidden])
  const unreadRegular = regular.some((a) => isUnread(actKey(a.id), a.created_at, read, readSince))
  const unreadAttention = alerts.some((a) => isUnread(alertKey(a.id), a.created_at, read, readSince))

  const sections = useMemo(
    () => (tab === 'regular' ? groupByDay(regular) : groupByDay(alerts)) as { key: string; bucket: DayBucket; data: any[] }[],
    [tab, regular, alerts],
  )

  const personName = person ? names[person]?.name ?? t('cgc.patientFallback') : ''
  // Joined to other words by hand, so isolated like t() does (founder, 23 Nov 2026).
  const personInText = isolateFor(personName, IS_RTL)
  const resolverName = (a: Alert) => {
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
    const by = resolverName(a)
    const status = resolved ? (by ? t('cgd.resolvedBy', { name: by }) : t('cgd.resolved')) : t('cgd.open')
    return (
      <Pressable
        onPress={() => { markRead(key); setDetail(a) }}
        accessibilityRole="button"
        accessibilityLabel={`${unread ? t('cgd.unread') + '. ' : ''}${personName}, ${title}. ${status}. ${fmtTime(a.created_at)}`}
        style={[styles.row, { backgroundColor: iOS.card }]}
      >
        <View style={styles.rowTop}>
          <KindTile
            color={resolved ? iOS.quaternary : help ? theme.notice.assistance : theme.notice.checkIn}
            icon={help ? 'hand-left' : 'warning'}
          />
          <Body weight={unread ? '600' : '500'} color={iOS.label} style={styles.flex} numberOfLines={2}>{anchorDirection(`${personInText} · ${title}`, IS_RTL)}</Body>
          <Footnote color={iOS.secondaryLabel} style={styles.time}>{fmtTime(a.created_at)}</Footnote>
        </View>
        <Footnote color={iOS.secondaryLabel} style={styles.sub}>
          {resolved && (a.caregiver_responded_at || a.acknowledged_at) ? `${status} · ${fmtTime((a.caregiver_responded_at || a.acknowledged_at)!)}` : status}
        </Footnote>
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
        renderItem={({ item }) => (tab === 'regular' ? renderRegular(item as CareActivity) : renderAttention(item as Alert))}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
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
