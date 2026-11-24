/**
 * The in-app notification history (V1 push copy: "All notifications remain
 * visible in-app even if device push is disabled"). Rows come from the server
 * outbox (`notifications`, RLS: your own rows only); the text is rendered here
 * in the app language from the same copy the server pushes
 * (supabase/functions/_shared/notificationCopy.ts → t('notif.…')).
 */
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { t, tg, LANG } from '../i18n'
import { varsFor } from '../../supabase/functions/_shared/notificationCopy'

export interface NotificationRow {
  id: string
  patient_id: string | null
  kind: string
  audience: 'patient' | 'caregiver'
  params: Record<string, unknown>
  category: 'routine' | 'assistance'
  created_at: string
  read_at: string | null
}

/** Title and body in the app language; `patientName` is how this reader knows the patient. */
export function notificationText(n: NotificationRow, patientName?: string | null, gender?: string | null): { title: string; body: string } {
  const vars = varsFor(n.params ?? {}, LANG === 'ar' ? 'ar' : 'en', patientName ?? t('cgc.patientFallback')) as Record<string, string>
  const base = `notif.${n.kind}.${n.audience}`
  // The female Arabic of a notice about a woman (founder, 24 Nov 2026), like the push.
  return { title: tg(`${base}.title`, vars, gender), body: tg(`${base}.body`, vars, gender) }
}

const PAGE = 100

/** The signed-in person's notifications, newest first, kept live. */
export function useNotificationHistory(userId: string | null | undefined) {
  const [rows, setRows] = useState<NotificationRow[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!userId) { setRows([]); setLoading(false); return }
    const { data } = await supabase.from('notifications')
      .select('id, patient_id, kind, audience, params, category, created_at, read_at')
      .eq('recipient_id', userId)
      .order('created_at', { ascending: false })
      .limit(PAGE)
    setRows((data as NotificationRow[]) ?? [])
    setLoading(false)
  }, [userId])

  useEffect(() => {
    load()
    if (!userId) return
    const channel = supabase.channel(`notifications:${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${userId}` },
        () => { load() })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [userId, load])

  const markAllRead = useCallback(async () => {
    if (!userId) return
    const now = new Date().toISOString()
    setRows((r) => r.map((x) => (x.read_at ? x : { ...x, read_at: now })))
    await supabase.from('notifications').update({ read_at: now }).eq('recipient_id', userId).is('read_at', null)
  }, [userId])

  return { rows, loading, reload: load, markAllRead, unread: rows.filter((r) => !r.read_at).length }
}

/** Unread count only (the bell). */
export function useUnreadNotifications(userId: string | null | undefined): number {
  const [count, setCount] = useState(0)
  useEffect(() => {
    if (!userId) return
    let alive = true
    const load = async () => {
      const { count: c } = await supabase.from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('recipient_id', userId).is('read_at', null)
      if (alive) setCount(c ?? 0)
    }
    load()
    const channel = supabase.channel(`notifications-unread:${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${userId}` },
        () => { load() })
      .subscribe()
    return () => { alive = false; supabase.removeChannel(channel) }
  }, [userId])
  return count
}
