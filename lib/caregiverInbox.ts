/**
 * The caregiver Notifications tab's rules (founder's caregiver handoff, 23 Nov
 * 2026), kept pure so they are tested without React:
 *   - two tabs, Regular and Needs Attention, filtered to ONE person;
 *   - unread until the caregiver taps and opens an item (no "mark all");
 *   - Today / Yesterday / earlier date headings inside each tab;
 *   - meaningful care-related changes get the soft lavender card;
 *   - Needs Attention is newest first whatever the status, and a resolved
 *     request stays there with who resolved it.
 */
import { localDateKey, addDays } from './dates'

/** Care-activity kinds that are a meaningful change (lavender) rather than routine (white). */
const MEANINGFUL = new Set(['medication_schedule_updated', 'appointment_added', 'lab_uploaded', 'task_updated', 'record_updated', 'reminder_updated', 'record_added', 'reading_entered'])
export const isMeaningful = (kind: string) => MEANINGFUL.has(kind)

export type DayBucket = { kind: 'today' } | { kind: 'yesterday' } | { kind: 'date'; date: Date }

export function dayBucket(iso: string, now: Date = new Date()): DayBucket {
  const key = localDateKey(new Date(iso))
  if (key === localDateKey(now)) return { kind: 'today' }
  if (key === localDateKey(addDays(now, -1))) return { kind: 'yesterday' }
  return { kind: 'date', date: new Date(iso) }
}

/** Items (newest first) split under day headings, keeping order. */
export function groupByDay<T extends { created_at: string }>(items: T[], now: Date = new Date()): { key: string; bucket: DayBucket; data: T[] }[] {
  const out: { key: string; bucket: DayBucket; data: T[] }[] = []
  for (const it of items) {
    const key = localDateKey(new Date(it.created_at))
    const last = out[out.length - 1]
    if (last && last.key === key) last.data.push(it)
    else out.push({ key, bucket: dayBucket(it.created_at, now), data: [it] })
  }
  return out
}

/**
 * Unread: created after this phone started keeping read state, and not yet
 * opened. Items from before then count as read, so a first visit is not a wall
 * of dots.
 */
export function isUnread(key: string, createdAt: string, read: Record<string, number>, readSince: string | null): boolean {
  if (read[key]) return false
  if (!readSince) return false
  return createdAt > readSince
}

/** Keep a persisted map from growing without end: the newest `max` entries. */
export function capMap(map: Record<string, number>, max = 800): Record<string, number> {
  const keys = Object.keys(map)
  if (keys.length <= max) return map
  const keep = keys.sort((a, b) => map[b] - map[a]).slice(0, max)
  return Object.fromEntries(keep.map((k) => [k, map[k]]))
}

export interface AttentionLike {
  acknowledged: boolean
  state?: string | null
  responder_id?: string | null
  acknowledged_by?: string | null
  category?: string | null
  severity?: string | null
  /** false = shown in the app only, never pushed. */
  push?: boolean | null
}

export const isResolved = (a: AttentionLike) => a.acknowledged || !!a.responder_id || a.state === 'resolved'
/** Who resolved it: the caregiver who said "I'm responding", else who acknowledged. */
export const resolverId = (a: AttentionLike) => a.responder_id ?? a.acknowledged_by ?? null
/**
 * The notice class of an Attention row (V1 backend spec 4): Urgent for a help request,
 * a fall or a high alert, Attention otherwise. Always shown with words.
 */
export const noticeClass = (a: AttentionLike): 'urgent' | 'attention' => (attentionTone(a) === 'red' ? 'urgent' : 'attention')

export type CardNotice = 'urgent' | 'attention' | 'regular'
/** An open help request older than this no longer lights the card (founder, 23 Nov 2026: old test alerts). */
export const CARD_URGENT_WINDOW_MS = 60 * 60_000
/**
 * The dot on a caregiver Home card: the highest pending class, urgent red, attention
 * amber, regular purple, none no dot (V1 backend spec 4). An unconfirmed dose is
 * Regular, never red. Resolved alerts don't count; urgent ones only within the hour.
 */
export function cardNotice(alerts: (AttentionLike & { created_at: string })[], lateDose: boolean, now = Date.now()): CardNotice | null {
  const open = alerts.filter((a) => !isResolved(a) && a.state !== 'pending')
  if (open.some((a) => noticeClass(a) === 'urgent' && now - Date.parse(a.created_at) <= CARD_URGENT_WINDOW_MS)) return 'urgent'
  // Attention is a notice that reaches the phone (spec 4 class table); an in-app-only
  // alert (push = false) never lights the card amber.
  if (open.some((a) => noticeClass(a) === 'attention' && a.push !== false)) return 'attention'
  return lateDose ? 'regular' : null
}

/** Red for a help request or a high alert, amber otherwise. Always shown with words. */
export const attentionTone = (a: AttentionLike): 'red' | 'amber' =>
  a.category === 'assistance' || a.category === 'critical' || a.severity === 'high' ? 'red' : 'amber'
