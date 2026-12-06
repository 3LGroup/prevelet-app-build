/**
 * A band's own stored readings, saved in full (1 Dec 2026: "why not all the vitals are synced").
 *
 * The app reads a band live only while it is open, but the bands also measure by themselves and
 * keep the results (the VB10's 5-minute heart-rate slots and its blood pressure log, the B9's
 * minute records). On every sync the app now saves everything the band kept that isn't saved yet,
 * instead of only the newest value. Pure functions, no app imports: the tests run under node.
 */

export interface HistoryPoint {
  /** ISO instant the band measured it. */
  at: string
  heart_rate?: number
  systolic?: number
  diastolic?: number
  spo2?: number
  body_temperature?: number
}

export type HistoryVital = 'heart_rate' | 'systolic' | 'spo2' | 'body_temperature'
export const HISTORY_VITALS: readonly HistoryVital[] = ['heart_rate', 'systolic', 'spo2', 'body_temperature']

/** Human ranges (the same bounds as the band adapters); anything else is noise and never saved. */
const RANGE: Record<HistoryVital, [number, number]> = {
  heart_rate: [30, 220],
  systolic: [70, 250],
  spo2: [70, 100],
  body_temperature: [30, 43],
}
const DIASTOLIC: [number, number] = [40, 150]

const ok = (v: unknown, [lo, hi]: [number, number]): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi

/** A point with only its plausible values (blood pressure needs both numbers, systolic the higher). */
export function cleanPoint(p: HistoryPoint): HistoryPoint | null {
  const t = Date.parse(p.at)
  if (!Number.isFinite(t)) return null
  const out: HistoryPoint = { at: new Date(t).toISOString() }
  if (ok(p.heart_rate, RANGE.heart_rate)) out.heart_rate = Math.round(p.heart_rate)
  if (ok(p.systolic, RANGE.systolic) && ok(p.diastolic, DIASTOLIC) && p.systolic > p.diastolic) {
    out.systolic = Math.round(p.systolic)
    out.diastolic = Math.round(p.diastolic)
  }
  if (ok(p.spo2, RANGE.spo2)) out.spo2 = Math.round(p.spo2)
  if (ok(p.body_temperature, RANGE.body_temperature)) out.body_temperature = Math.round(p.body_temperature * 10) / 10
  return HISTORY_VITALS.some((k) => out[k] != null) ? out : null
}

/**
 * "yyyy-MM-dd" + "HH:MM" on the phone's clock (the VB10's slots) as an ISO instant, or null.
 */
export function localSlot(date: string, time: string): string | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  const hm = /^(\d{1,2}):(\d{2})$/.exec(time)
  if (!d || !hm) return null
  const at = new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(hm[1]), Number(hm[2]), 0, 0)
  return Number.isFinite(at.getTime()) ? at.toISOString() : null
}

/**
 * The VB10's stored entries from its native module ({ date, time, heartRate | systolic + diastolic |
 * spo2 | temperature }) as HistoryPoints; anything malformed is skipped. SpO2 and temperature come
 * from the band's automatic measuring (2 Dec 2026).
 */
export function fromSlots(raw: unknown): HistoryPoint[] {
  if (!Array.isArray(raw)) return []
  const out: HistoryPoint[] = []
  for (const e of raw) {
    if (!e || typeof e !== 'object') continue
    const r = e as Record<string, unknown>
    const at = typeof r.date === 'string' && typeof r.time === 'string' ? localSlot(r.date, r.time) : null
    if (!at) continue
    const p = cleanPoint({
      at,
      heart_rate: typeof r.heartRate === 'number' ? r.heartRate : undefined,
      systolic: typeof r.systolic === 'number' ? r.systolic : undefined,
      diastolic: typeof r.diastolic === 'number' ? r.diastolic : undefined,
      spo2: typeof r.spo2 === 'number' ? r.spo2 : undefined,
      body_temperature: typeof r.temperature === 'number' ? r.temperature : undefined,
    })
    if (p) out.push(p)
  }
  return out
}

export interface SavedRow {
  timestamp: string
  heart_rate?: number | null
  systolic?: number | null
  spo2?: number | null
  body_temperature?: number | null
}

/**
 * The points not saved yet. A vital already saved for this band at the same instant is dropped
 * (so a sync can run any number of times), as are duplicates inside the batch and anything in the
 * future (a band whose clock runs ahead). Oldest first.
 */
export function newHistoryPoints(points: HistoryPoint[], saved: SavedRow[], now: number = Date.now()): HistoryPoint[] {
  const have = new Map<number, Set<HistoryVital>>()
  const mark = (t: number, k: HistoryVital) => {
    if (!have.has(t)) have.set(t, new Set())
    have.get(t)!.add(k)
  }
  for (const r of saved) {
    const t = Date.parse(r.timestamp)
    if (!Number.isFinite(t)) continue
    for (const k of HISTORY_VITALS) if (r[k] != null) mark(t, k)
  }
  const out: HistoryPoint[] = []
  for (const raw of points) {
    const p = cleanPoint(raw)
    if (!p) continue
    const t = Date.parse(p.at)
    if (t > now + 60_000) continue
    const keep: HistoryPoint = { at: p.at }
    for (const k of HISTORY_VITALS) {
      if (p[k] == null || have.get(t)?.has(k)) continue
      keep[k] = p[k]
      if (k === 'systolic') keep.diastolic = p.diastolic
      mark(t, k)
    }
    if (HISTORY_VITALS.some((k) => keep[k] != null)) out.push(keep)
  }
  return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
}

/**
 * Is a failed save worth trying again later? Yes when the server could not be reached or answered
 * with something other than the database (1 Dec 2026: the office server's tunnel was down and
 * Cloudflare's HTML page came back, "JSON Parse error: Unexpected character: <"). No when the
 * database itself refused the row (a Postgres or PostgREST error code): retrying can't fix that.
 */
export function isTransientError(e: unknown): boolean {
  if (!e) return false
  const err = e as { code?: unknown; message?: unknown; status?: unknown }
  const code = typeof err.code === 'string' ? err.code : ''
  if (/^(PGRST|[0-9A-Z]{5}$)/.test(code) && !/^(PGRST000|PGRST001|PGRST002|08\w{3}|57P0\d)$/.test(code)) return false
  const msg = `${typeof err.message === 'string' ? err.message : String(e)}`.toLowerCase()
  if (typeof err.status === 'number' && (err.status === 0 || err.status >= 500)) return true
  return /network|fetch|timed? ?out|timeout|json parse|unexpected (character|token)|failed to|offline|connect|socket|5\d\d|gateway|unavailable/.test(msg)
}
