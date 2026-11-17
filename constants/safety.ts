// Safety / escalation configuration (File 05 §3–§5).
// Centralised so the timeline is easy to audit. The server mirrors these in
// supabase/functions/mt4-ingest and escalate-falls — KEEP IN SYNC.

export const SAFETY = {
  // 0:00 → 0:30: a detected fall stays 'pending' while the wearer is asked
  // "Are you okay?". With no answer it escalates to every caregiver as a
  // Critical alert (escalate-falls, every 30 s; the client timer when open).
  FALL_WEARER_WINDOW_SEC: 30,

  // 2:00 from detection: nobody has said "I'm responding" → the unresolved
  // state with 997 guidance (once). Never restarted.
  CRITICAL_NO_ACK_SEC: 120,

  // @deprecated — the old 2-minute wearer window. Kept for the SOS sheet's
  // "no one has answered yet" hint only; falls use FALL_WEARER_WINDOW_SEC.
  FALL_ESCALATION_MINUTES: 2,

  // A location is "current" only this fresh; older is "Last known · time".
  LOCATION_CURRENT_MAX_AGE_MIN: 15,

  // A device reading delivered later than this is history, never an alert "now".
  READING_CURRENT_MAX_AGE_MIN: 15,

  // Emergency phone number (KSA: 997 ambulance). The app only opens the
  // dialer — it never dispatches anyone.
  EMERGENCY_NUMBER: '997',
} as const

export default SAFETY
