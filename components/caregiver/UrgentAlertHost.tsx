import { V1_SCOPE } from '../../lib/v1Scope'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { View, Modal, Vibration, Platform, Linking, AppState, StyleSheet, Pressable } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { supabase } from '../../lib/supabase'
import { onAlertEvent } from '../../lib/realtime-alerts'
import { callEmergency, respondToAlert } from '../../lib/alert-delivery'
import { showUrgentPopup } from '../../lib/helpTurn'
import { playAlertSound } from '../../lib/alert-sound'
import { locationLabel } from '../../lib/monitoring-labels'
import { logAudit } from '../../lib/audit'
import { useAuthStore } from '../../stores/authStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { FlashingOverlay } from '../common/FlashingOverlay'
import { Button, iOS, Title2, Subhead, Footnote, Body } from '../ui'
import { SYSTEM, TOUCH } from '../../constants/design'
import { SAFETY } from '../../constants/safety'
import { theme } from '../../lib/theme'
import { t, tg, fmtTime } from '../../lib/i18n'

/**
 * The caregiver urgent screen (File 05 §3–§4), mounted once at the app root so
 * it reaches the caregiver on every screen — not only on the Home tab.
 *
 * Intentionally minimal: person, issue, location (with its age) and the actions.
 *   Critical (fall)     → "I'm responding" · "Call 997" · Close
 *   Assistance (SOS)    → "I'm responding" · Close
 * The first "I'm responding" handles it for every caregiver (respond_to_alert
 * is atomic); others see who responded. There is no "Unable to respond"
 * (founder's caregiver handoff, 23 Nov 2026): Close only hides the pop-up on
 * this phone and records nothing, so the request keeps going to the others. A critical alert nobody has claimed by 2:00 shows the
 * no-response state with 997 guidance. No vitals; never dispatches anyone.
 *
 * Alerts are found by polling as well as realtime: a fall escalated by the
 * server cron is an UPDATE, which an INSERT subscription never sees.
 */
interface UrgentAlert {
  id: string
  patient_id: string
  category: 'assistance' | 'critical'
  reason: string
  created_at: string
  help_step?: number | null
  help_next_at?: string | null
  wearer_response?: string | null
  responder_id?: string | null
  no_ack_at?: string | null
  latitude?: number | null
  longitude?: number | null
  patient?: { profile_id?: string; profiles?: { name?: string | null; preferred_name?: string | null } | null } | null
}

const SELECT = 'id, patient_id, category, reason, created_at, help_step, help_next_at, wearer_response, responder_id, no_ack_at, latitude, longitude, patient:patients(profile_id, gender, profiles!patients_profile_id_fkey(name, preferred_name))'
const POLL_MS = 15_000
const WINDOW_MS = 60 * 60_000 // never page about history older than an hour

async function loadOpenUrgent(selfId: string): Promise<UrgentAlert[]> {
  const since = new Date(Date.now() - WINDOW_MS).toISOString()
  const { data, error } = await supabase
    .from('alerts').select(SELECT)
    .in('category', ['assistance', 'critical'])
    .in('state', ['escalated', 'open'])
    .is('responder_id', null) // only "I'm responding" closes it; a routine acknowledgement never does
    .gte('created_at', since)
    .order('created_at', { ascending: true })
  if (error) throw error
  // A help request goes to one caregiver at a time: only those asked so far.
  const { data: asked, error: askedError } = await supabase
    .from('notifications').select('params')
    .eq('recipient_id', selfId).eq('kind', 'help_request')
    .gte('created_at', since)
  const askedIds = askedError ? null : new Set((asked ?? []).map((n: any) => String(n.params?.alertId)))
  const now = Date.now()
  // RLS also returns the caller's OWN alerts when they monitor their health
  // too; their own help request is never shown back to them as a caregiver alert.
  return ((data ?? []) as unknown as UrgentAlert[])
    .filter((a) => a.patient?.profile_id !== selfId && showUrgentPopup(a, askedIds, now))
}

/**
 * Open the pop-up for one request (a person's card with the red help dot,
 * founder's handoff, 23 Nov 2026). It shows even if this caregiver's turn in
 * the one-at-a-time order hasn't come yet, or they had dismissed it.
 */
const openListeners = new Set<(id: string) => void>()
export function openUrgentAlert(alertId: string): void {
  openListeners.forEach((fn) => fn(alertId))
}

export function UrgentAlertHost() {
  const user = useAuthStore((s) => s.user)
  const role = useAuthStore((s) => s.profile?.role)
  const [queue, setQueue] = useState<UrgentAlert[]>([])
  const [busy, setBusy] = useState<'responding' | 'unable' | null>(null)
  const [handled, setHandled] = useState<{ name: string | null; at: string; mine: boolean } | null>(null)
  // The alert a response was given to stays on screen (with its outcome) until
  // Close — even after the poll drops it — and never leaks onto the next alert.
  const [pinned, setPinned] = useState<UrgentAlert | null>(null)
  const [now, setNow] = useState(Date.now())
  const dismissed = useRef(new Set<string>())
  const announced = useRef(new Set<string>())
  const visualAlerts = useSettingsStore((s) => s.visualAlerts)

  // Requests opened from a person's card: shown first, whatever the one-at-a-time turn.
  const forced = useRef(new Set<string>())
  const active = pinned
    ?? queue.find((a) => forced.current.has(a.id) && !dismissed.current.has(a.id))
    ?? queue.find((a) => !dismissed.current.has(a.id)) ?? null
  const enabled = !!user && role === 'caregiver'

  const refresh = useCallback(async () => {
    if (!enabled || !user) return
    try {
      const list = await loadOpenUrgent(user.id)
      const extra = [...forced.current].filter((id) => !list.some((a) => a.id === id))
      if (extra.length) {
        const { data } = await supabase.from('alerts').select(SELECT).in('id', extra)
          .in('state', ['escalated', 'open']).is('responder_id', null)
        const open = (data ?? []) as unknown as UrgentAlert[]
        for (const id of extra) if (!open.some((a) => a.id === id)) forced.current.delete(id)
        list.unshift(...open)
      }
      setQueue(list)
    } catch (e) {
      console.warn('[UrgentAlertHost] load failed:', e)
    }
  }, [enabled, user])

  // A card asked for one request: put it first and show it now.
  useEffect(() => {
    const open = (id: string) => {
      dismissed.current.delete(id)
      forced.current.add(id)
      void refresh()
    }
    openListeners.add(open)
    return () => { openListeners.delete(open) }
  }, [refresh])

  // Poll + realtime + coming back to the foreground.
  useEffect(() => {
    if (!enabled) return
    refresh()
    const poll = setInterval(refresh, POLL_MS)
    const off = onAlertEvent(() => { refresh() })
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refresh() })
    // The moment a help request reaches this caregiver's turn.
    const turn = supabase.channel(`help-turn:${user!.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${user!.id}` }, () => { refresh() })
      .subscribe()
    return () => { clearInterval(poll); off(); sub.remove(); supabase.removeChannel(turn) }
  }, [enabled, refresh, user])

  // A new urgent alert never waits behind one this caregiver already
  // answered: the "You responded" card gives way as soon as another arrives.
  useEffect(() => {
    if (!pinned) return
    if (queue.some((a) => a.id !== pinned.id && !dismissed.current.has(a.id))) {
      dismissed.current.add(pinned.id)
      setPinned(null)
      setHandled(null)
    }
  }, [queue, pinned])

  // Tick for the 2:00 milestone while an alert is open.
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [active])

  // Sound + vibration once per alert: distinct for Critical, gentler for Assistance.
  useEffect(() => {
    if (!active || announced.current.has(active.id)) return
    announced.current.add(active.id)
    playAlertSound(active.category === 'critical' ? 'high' : 'medium').catch(() => {})
    if (Platform.OS !== 'web') {
      Vibration.vibrate(active.category === 'critical' ? [0, 500, 200, 500, 200, 500] : [0, 300, 150, 300])
    }
  }, [active])

  const respond = async (response: 'responding' | 'unable') => {
    if (!active || busy) return
    setBusy(response)
    try {
      const res = await respondToAlert(active.id, response)
      if (!res) return // nothing saved: the screen stays so they can try again
      if (response === 'responding') {
        setPinned(active)
        setHandled({
          name: res.responder_name,
          at: res.responded_at ?? new Date().toISOString(),
          mine: res.claimed || res.responder_id === user?.id,
        })
      } else {
        dismissed.current.add(active.id)
        setHandled(null)
      }
      logAudit(response === 'responding' ? 'alert.respond' : 'alert.unable', { entity: 'alert', entityId: active.id, patientId: active.patient_id })
    } finally {
      setBusy(null)
      if (response === 'unable') refresh()
    }
  }

  const closeHandled = () => {
    if (active) dismissed.current.add(active.id)
    setPinned(null)
    setHandled(null)
    refresh()
  }

  if (!enabled || !active) return null

  const profile = active.patient?.profiles
  const name = (profile?.preferred_name || profile?.name?.split(' ')[0] || '').trim() || t('safety.someone')
  const critical = active.category === 'critical'
  const elapsed = now - Date.parse(active.created_at)
  const noResponse = critical && !handled && (!!active.no_ack_at || elapsed >= SAFETY.CRITICAL_NO_ACK_SEC * 1000)
  // The location was captured when the alert was raised.
  const loc = locationLabel(active.latitude, active.longitude, active.created_at, now)
  // Founder's designs (23 Nov 2026): Please Check In is red, Assistance Needed amber.
  // Amber is an icon tile and the top bar only, never text or a button fill.
  const accent = critical ? theme.notice.checkIn : theme.notice.assistance
  const buttonTint = critical ? SYSTEM.red : iOS.tint

  const openMap = () => {
    if (active.latitude == null || active.longitude == null) return
    const q = `${active.latitude},${active.longitude}`
    const url = Platform.OS === 'ios' ? `http://maps.apple.com/?q=${q}` : `https://www.google.com/maps/search/?api=1&query=${q}`
    Linking.openURL(url).catch(() => {})
  }

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => { /* stays until answered */ }}>
      <FlashingOverlay active={critical && visualAlerts && !handled} color={SYSTEM.red} />
      <View style={[styles.scrim, { backgroundColor: theme.surface.scrim }]}>
        <View style={[styles.card, { backgroundColor: iOS.sheet, borderTopColor: accent }]} accessibilityViewIsModal accessibilityLiveRegion="assertive">
          <View style={styles.kindRow}>
            <View style={[styles.kindTile, { backgroundColor: accent }]} accessibilityElementsHidden importantForAccessibility="no">
              <Ionicons name={critical ? 'warning' : 'hand-left'} size={20} color={theme.text.onTint} />
            </View>
            <Title2 style={{ flex: 1 }}>
              {critical ? t('safety.pleaseCheckIn') : t('safety.assistanceNeeded')}
            </Title2>
          </View>
          <Body style={{ marginTop: 12 }}>
            {critical ? tg('safety.checkInBody', { name }, (active.patient as { gender?: string | null } | null)?.gender) : t('safety.requestingAssistance', { name })}
          </Body>
          {critical ? (
            <Subhead color={iOS.secondaryLabel} style={{ marginTop: 4 }}>
              {active.wearer_response === 'need_help' ? t('safety.helpRequested') : t('safety.possibleFall')}
            </Subhead>
          ) : null}

          <Pressable
            onPress={loc.kind === 'unavailable' ? undefined : openMap}
            accessibilityRole={loc.kind === 'unavailable' ? 'text' : 'link'}
            style={styles.locRow}
          >
            <Ionicons name={loc.kind === 'unavailable' ? 'location-outline' : 'location'} size={18} color={iOS.secondaryLabel} />
            <Footnote color={loc.kind === 'unavailable' ? iOS.secondaryLabel : theme.brand.tintText} style={{ flex: 1 }}>
              {loc.text}{loc.kind !== 'unavailable' ? ` · ${t('safety.viewLocation')}` : ''}
            </Footnote>
          </Pressable>

          {noResponse ? (
            <View style={[styles.notice, { borderStartColor: SYSTEM.red }]} accessibilityRole="alert">
              <Subhead weight="600">{t('safety.noResponseTitle')}</Subhead>
              <Body color={iOS.secondaryLabel}>{t('safety.noResponseBody', { name })}</Body>
            </View>
          ) : null}

          {handled ? (
            <>
              <Subhead style={{ marginTop: 16 }}>
                {handled.mine
                  ? t('safety.handledByYou', { time: fmtTime(handled.at) })
                  : t('safety.handledBy', { name: handled.name || t('safety.someone'), time: fmtTime(handled.at) })}
              </Subhead>
              {critical && V1_SCOPE.emergency997 ? (
                <Button variant="gray" icon="phone.fill" iconColor={SYSTEM.red} onPress={callEmergency} fullWidth size="critical" className="mt-3">
                  {t('safety.call997')}
                </Button>
              ) : null}
              <Button variant="plain" onPress={closeHandled} fullWidth className="mt-2">{t('safety.close')}</Button>
            </>
          ) : (
            <View style={{ marginTop: 16, gap: 8 }}>
              <Button variant="filled" tint={buttonTint} onPress={() => respond('responding')} loading={busy === 'responding'} disabled={!!busy} fullWidth size="critical">
                {t('safety.imResponding')}
              </Button>
              {critical && V1_SCOPE.emergency997 ? (
                <Button variant="gray" icon="phone.fill" iconColor={SYSTEM.red} onPress={callEmergency} fullWidth size="critical">
                  {t('safety.call997')}
                </Button>
              ) : null}
              <Button variant="plain" onPress={closeHandled} disabled={!!busy} fullWidth>
                {t('safety.close')}
              </Button>
            </View>
          )}
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'center', paddingHorizontal: 16 },
  card: { width: '100%', maxWidth: 440, alignSelf: 'center', borderRadius: 16, padding: 20, borderTopWidth: 4 },
  kindRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  kindTile: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, minHeight: TOUCH.min },
  notice: { marginTop: 12, paddingStart: 12, borderStartWidth: 3 },
})

export default UrgentAlertHost
