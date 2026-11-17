/**
 * Whose turn a help request is (V1 push #12: one caregiver at a time). The push
 * already follows the order; this decides the in-app pop-up, which would
 * otherwise interrupt every caregiver with the app open.
 *
 * A help request must never be lost to this filter, so it shows whenever the
 * order can't be relied on. Anything but a help request always shows: a fall
 * goes to every caregiver at once.
 */
export const HELP_START_GRACE_MS = 60_000

export interface HelpAlert {
  id: string
  category: string
  created_at: string
  help_step?: number | null
  help_next_at?: string | null
}

export function showUrgentPopup(alert: HelpAlert, askedAlertIds: Set<string> | null, nowMs: number): boolean {
  if (alert.category !== 'assistance') return true
  // Couldn't read who was asked: better a pop-up out of turn than a missed one.
  if (askedAlertIds === null) return true
  if (askedAlertIds.has(alert.id)) return true
  // The server hasn't started asking: only wait a moment before showing it.
  if (!alert.help_step) return nowMs - Date.parse(alert.created_at) > HELP_START_GRACE_MS
  // Everyone in the order has been asked: anyone still here can answer.
  return alert.help_next_at == null
}
