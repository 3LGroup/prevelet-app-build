/**
 * The time of a value from a band's own record (BandDay): "HH:MM" (today, phone time; the VB10)
 * or an ISO instant (the B9). Null when it is neither. Pure, for the tests.
 */
export function recordTime(s: string | undefined, now: Date = new Date()): Date | null {
  if (!s) return null
  const hm = /^(\d{1,2}):(\d{2})$/.exec(s)
  if (hm) {
    const at = new Date(now)
    at.setHours(Number(hm[1]), Number(hm[2]), 0, 0)
    return at
  }
  if (!/^\d{4}-\d{2}-\d{2}T/.test(s)) return null
  const t = Date.parse(s)
  return Number.isFinite(t) ? new Date(t) : null
}
