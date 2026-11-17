import { useEffect, useRef, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { broadcastAlert } from '../lib/realtime-alerts'
import { notificationService } from '../services/notifications'
import { SAFETY } from '../constants/safety'
import { requestAlertDelivery } from '../lib/alert-delivery'
import type { Alert } from '../types/database'
import { t } from '../lib/i18n'

/**
 * Two-stage fall verification — WEARER side.
 *
 * When a fall creates a `pending` alert for this care dependent, we:
 *   1. surface an in-app "Are you okay?" modal + a local push notification, and
 *   2. start a fallback timer until escalate_at.
 *
 * Wearer responses:
 *   - "I'm okay"    -> alert resolved, caregivers never bothered.
 *   - "I need help" -> escalate immediately (Critical push to every caregiver).
 * If they don't respond within 30 s (escalate_at), the client fallback
 * escalates it. The server (supabase/functions/escalate-falls, every 30 s) is
 * the authoritative path when the app is closed, and sends every push.
 */
export function useFallCheck(patientId?: string) {
  const [pendingAlert, setPendingAlert] = useState<Alert | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const notifiedIdRef = useRef<string | null>(null)

  const escalate = useCallback(async (alert: Alert, wearer: 'need_help' | 'none') => {
    const { error } = await supabase
      .from('alerts')
      .update({
        state: 'escalated',
        category: 'critical',
        wearer_response: wearer,
        ...(wearer === 'need_help' ? { responded_at: new Date().toISOString() } : {}),
      })
      .eq('id', alert.id)
      .eq('state', 'pending') // only escalate if still pending (avoid double-escalation)
    if (error) {
      console.warn('[FallCheck] escalate failed:', error)
      return
    }
    // Push every caregiver now (server), and update open caregiver apps.
    requestAlertDelivery()
    await broadcastAlert({ patient_id: alert.patient_id, severity: 'high', reason: alert.reason })
    setPendingAlert(null)
  }, [])

  const resolveOk = useCallback(async (alertId: string) => {
    await supabase
      .from('alerts')
      .update({ state: 'resolved', acknowledged: true, wearer_response: 'ok', responded_at: new Date().toISOString() })
      .eq('id', alertId)
      .eq('state', 'pending') // too late once it escalated: caregivers were already told
  }, [])

  const respondOk = useCallback(async () => {
    if (!pendingAlert) return
    if (timerRef.current) clearTimeout(timerRef.current)
    await resolveOk(pendingAlert.id)
    setPendingAlert(null)
  }, [pendingAlert, resolveOk])

  const respondNeedHelp = useCallback(async () => {
    if (!pendingAlert) return
    if (timerRef.current) clearTimeout(timerRef.current)
    await escalate(pendingAlert, 'need_help')
  }, [pendingAlert, escalate])

  // Present a pending fall: modal + local notification + fallback timer
  const present = useCallback((alert: Alert) => {
    setPendingAlert(alert)
    if (notifiedIdRef.current !== alert.id) {
      notifiedIdRef.current = alert.id
      notificationService.notify({
        title: t('common.areYouOkay'),
        body: t('common.possibleFallBody'),
        categoryId: 'fall_check',
        data: { type: 'fall_check', alertId: alert.id },
        safety: true,
      }).catch(() => {})
    }
    // Fallback timer (client) until escalate_at
    if (timerRef.current) clearTimeout(timerRef.current)
    const ms = alert.escalate_at
      ? new Date(alert.escalate_at).getTime() - Date.now()
      : SAFETY.FALL_WEARER_WINDOW_SEC * 1000
    timerRef.current = setTimeout(() => {
      escalate(alert, 'none').catch(() => {})
    }, Math.max(0, ms))
  }, [escalate])

  // Look for an existing pending fall + subscribe to new ones
  useEffect(() => {
    if (!patientId) return
    let mounted = true

    const fetchPending = async () => {
      const { data } = await supabase
        .from('alerts')
        .select('*')
        .eq('patient_id', patientId)
        .eq('state', 'pending')
        .eq('acknowledged', false)
        .order('created_at', { ascending: false })
        .limit(1)
      if (mounted && data && data[0]) present(data[0] as Alert)
    }
    fetchPending()

    const channel = supabase
      .channel(`fallcheck-${patientId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'alerts', filter: `patient_id=eq.${patientId}` },
        (payload) => {
          const a = payload.new as Alert
          if (a.state === 'pending' && !a.acknowledged) present(a)
        }
      )
      .subscribe()

    // Polling fallback in case realtime isn't enabled on the table
    const poll = setInterval(fetchPending, 15000)

    return () => {
      mounted = false
      clearInterval(poll)
      if (timerRef.current) clearTimeout(timerRef.current)
      supabase.removeChannel(channel)
    }
  }, [patientId, present])

  // The "Are you okay?" notification's own buttons (lock screen / banner).
  // They answer by alert id, so they work even when the modal isn't showing.
  useEffect(() => {
    if (!patientId) return
    const handle = async (response: any) => {
      const data = response?.notification?.request?.content?.data
      if (data?.type !== 'fall_check' || !data.alertId) return
      const action = response.actionIdentifier
      if (action === 'IM_OK') {
        if (timerRef.current) clearTimeout(timerRef.current)
        await resolveOk(data.alertId)
        setPendingAlert((a) => (a?.id === data.alertId ? null : a))
      } else if (action === 'NEED_HELP') {
        if (timerRef.current) clearTimeout(timerRef.current)
        const { data: row } = await supabase.from('alerts').select('*').eq('id', data.alertId).maybeSingle()
        if (row) await escalate(row as Alert, 'need_help')
      }
      // A plain tap just opens the app, where the pending fall's modal shows.
    }
    const sub = notificationService.addNotificationResponseListener((r) => { handle(r).catch(() => {}) })
    // An answer given while the app was closed arrives as the last response.
    notificationService.getLastResponse().then((r) => { if (r) handle(r).catch(() => {}) }).catch(() => {})
    return () => sub.remove()
  }, [patientId, escalate, resolveOk])

  return { pendingAlert, respondOk, respondNeedHelp }
}

export default useFallCheck
