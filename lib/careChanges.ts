/**
 * Change notices with what changed, old -> new (founder, 24 Nov 2026: "yes for
 * every change, the notification is expandable, e.g. Ibuprofen -> Panadol,
 * 800mg -> 500mg, or 11/07 appointment -> 5/07 appointment").
 *
 * The database writes medicine, task, record and reading notices
 * (migration 20261124000000_care_activity_changes); the app writes reminder
 * notices (lib/reminders/api.ts). Both carry payload.diff = Change[] with raw
 * values, which the Notifications tab labels and formats in the reader's
 * language. Pure: no i18n or Supabase imports, so the node tests load it.
 */

export type Change = { f: string; from: string | null; to: string | null }

/** What a person sets on a reminder: a change to any of these is a notice. */
export const REMINDER_FIELDS = ['title', 'specialty', 'location', 'due_at', 'appointment_at', 'booked', 'enabled'] as const

const text = (v: unknown): string | null =>
  v === null || v === undefined || v === '' ? null : typeof v === 'string' ? v : String(v)

/** Each listed field whose value differs, as raw text (booleans 'true' / 'false'). */
export function diffFields<T extends Record<string, unknown>>(before: T, after: T, fields: readonly string[]): Change[] {
  const out: Change[] = []
  for (const f of fields) {
    const a = text(before[f])
    const b = text(after[f])
    // The same instant written two ways ("…Z" / "+00:00") is no change.
    if (a !== null && b !== null && !Number.isNaN(Date.parse(a)) && /\d{4}-\d\d-\d\dT/.test(a) && Date.parse(a) === Date.parse(b)) continue
    if (a !== b) out.push({ f, from: a, to: b })
  }
  return out
}

/** A diff read back from a payload: only well-formed entries. */
export function readDiff(payload: Record<string, unknown> | null | undefined): Change[] {
  const d = payload?.diff
  if (!Array.isArray(d)) return []
  return d.filter((c): c is Change => !!c && typeof (c as Change).f === 'string')
    .map((c) => ({ f: c.f, from: text(c.from), to: text(c.to) }))
}

/**
 * The database took over these notices at this moment. App builds from before
 * it still write their own, detail-less copy of the same change: hide those so
 * a change is never listed twice. Older rows stay as they were.
 */
export const DATABASE_NOTICES_SINCE = '2026-11-24T07:30:00Z'

export function isSupersededNotice(a: { kind: string; payload?: Record<string, unknown> | null; created_at: string }): boolean {
  if (Date.parse(a.created_at) < Date.parse(DATABASE_NOTICES_SINCE)) return false
  const p = a.payload ?? {}
  if (a.kind === 'medication_schedule_updated') return !Array.isArray(p.diff)
  if (a.kind === 'lab_uploaded') return !('file_name' in p)
  return false
}

/** 'n:unit' -> the medicine form's choice id, or null when it isn't one of them. */
export function repeatChoice(v: string | null): 'daily' | 'weekly' | 'biweekly' | 'monthly' | null {
  if (!v) return null
  const [n, unit] = v.split(':')
  const key = `${Number(n) || 1}:${unit || 'day'}`
  return ({ '1:day': 'daily', '1:week': 'weekly', '2:week': 'biweekly', '1:month': 'monthly' } as const)[key as '1:day'] ?? null
}
