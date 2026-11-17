// Single owner of the realtime `alerts` channel.
//
// supabase-js keys channels by topic (RealtimeClient.channel() returns the
// cached channel for a topic), and a channel throws if you add
// postgres_changes/broadcast callbacks AFTER it has subscribed. So if several
// places call `supabase.channel('alerts')` — the caregiver dashboard AND the
// alerts tab both mount useRealtimeAlerts, plus a dozen `.send()` callers — the
// second consumer's `.on()` lands on an already-subscribed channel and crashes
// with "cannot add `postgres_changes` callbacks for realtime:alerts after
// `subscribe()`".
//
// Fix: this module is the ONLY code that touches `supabase.channel('alerts')`.
// It registers its listeners exactly once, before subscribing. Consumers add JS
// callbacks via onAlertEvent(); senders broadcast via broadcastAlert(). Nobody
// else creates the channel, so the collision can't happen.

import { supabase } from './supabase'
import type { Alert } from '../types/database'

export interface AlertBroadcast {
  patient_id: string
  severity?: string
  reason?: string
  [key: string]: unknown
}

/** `full` is true for a complete row (postgres_changes), false for a broadcast partial. */
type AlertListener = (alert: Partial<Alert>, full: boolean) => void

const listeners = new Set<AlertListener>()
let channel: ReturnType<typeof supabase.channel> | null = null

function dispatch(alert: Partial<Alert>, full: boolean) {
  listeners.forEach((cb) => {
    try { cb(alert, full) } catch { /* one listener must not break the others */ }
  })
}

function ensureChannel() {
  if (channel) return channel
  const ch = supabase.channel('alerts')
  // Reliable path: any INSERT into alerts (gateway OR app), RLS-gated per row.
  ch.on(
    'postgres_changes',
    { event: 'INSERT', schema: 'public', table: 'alerts' },
    (payload) => dispatch(payload.new as Partial<Alert>, true),
  )
  // Instant path: in-app broadcast (partial payload → consumer fetches the row).
  ch.on('broadcast', { event: 'new_alert' }, (payload) =>
    dispatch((payload.payload ?? {}) as Partial<Alert>, false),
  )
  ch.subscribe()
  channel = ch
  return ch
}

/**
 * Register a callback for incoming alerts. Returns an unsubscribe function.
 * Safe to call from any number of components — they all share one channel.
 */
export function onAlertEvent(cb: AlertListener): () => void {
  ensureChannel()
  listeners.add(cb)
  return () => { listeners.delete(cb) }
}

/**
 * Best-effort broadcast of a new alert to other connected clients. The DB insert
 * + postgres_changes is the reliable path; this just makes delivery instant.
 */
export async function broadcastAlert(payload: AlertBroadcast): Promise<void> {
  try {
    await ensureChannel().send({ type: 'broadcast', event: 'new_alert', payload })
  } catch {
    /* best-effort */
  }
}
