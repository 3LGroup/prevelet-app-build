/**
 * Saved alert reasons → a string key + values, so the text is translated at
 * DISPLAY (CLAUDE.md: never translate what is saved). The saved reason is
 * English free text written by the code that raised the alert; this table
 * recognises the shapes that code writes. Anything unrecognised returns null
 * and is shown as saved.
 *
 * File 04: a dose is never "missed". Old rows saved as "Missed dose: …" read
 * as a dose that was not confirmed.
 *
 * Pure (no i18n, no React Native) so it runs under `node --test`; the strings
 * are lib/strings/alertReasons.ts (alr.*), read by lib/clinical-display.ts.
 */
export interface ReasonLabel {
  /** String key; with `count`, a tCount base (One/Two/Few/Many forms). */
  key: string
  params?: Record<string, string | number>
  count?: number
}

type Rule = [RegExp, (m: RegExpMatchArray) => ReasonLabel]

const RULES: Rule[] = [
  [/^(\d+) missed tasks? today\.?$/i, (m) => ({ key: 'alr.missedTasks', count: Number(m[1]) })],
  [/^missed (?:dose|medication):\s*(.+?)(?:\s+has not been taken yet)?\.?$/i, (m) => ({ key: 'alr.doseNotConfirmed', params: { dose: m[1] } })],
  [/^critical medication skipped:\s*(.+?)\.?$/i, (m) => ({ key: 'alr.criticalSkipped', params: { med: m[1] } })],
  [/^critical heart rate:\s*(\d+) bpm\.?$/i, (m) => ({ key: 'alr.hrCritical', params: { v: m[1] } })],
  [/^abnormal heart rate:\s*(\d+) bpm\.?$/i, (m) => ({ key: 'alr.hrAbnormal', params: { v: m[1] } })],
  [/^elevated temperature:\s*([\d.]+)\s*°C\.?$/i, (m) => ({ key: 'alr.tempHigh', params: { v: m[1] } })],
  [/^hypertensive crisis:\s*(\d+\/\d+) mmHg\.?$/i, (m) => ({ key: 'alr.bpCrisis', params: { v: m[1] } })],
  [/^low blood pressure:\s*(\d+\/\d+) mmHg\.?$/i, (m) => ({ key: 'alr.bpLow', params: { v: m[1] } })],
  [/^high blood pressure:\s*(\d+\/\d+) mmHg\.?$/i, (m) => ({ key: 'alr.bpHigh', params: { v: m[1] } })],
  [/^low blood oxygen:\s*(\d+)%\.?$/i, (m) => ({ key: 'alr.spo2Low', params: { v: m[1] } })],
  [/^below-normal blood oxygen:\s*(\d+)%\.?$/i, (m) => ({ key: 'alr.spo2BelowNormal', params: { v: m[1] } })],
  [/^no bracelet update for (\d+) hours?(?:\(s\))?\.?$/i, (m) => ({ key: 'alr.noUpdateHours', count: Number(m[1]) })],
  [/^severe low blood sugar:\s*(\d+) mg\/dL/i, (m) => ({ key: 'alr.glucoseSevereLow', params: { v: m[1] } })],
  [/^low blood sugar:\s*(\d+) mg\/dL and dropping fast\.?$/i, (m) => ({ key: 'alr.glucoseLowFalling', params: { v: m[1] } })],
  [/^low blood sugar:\s*(\d+) mg\/dL\.?$/i, (m) => ({ key: 'alr.glucoseLow', params: { v: m[1] } })],
  [/^very high blood sugar:\s*(\d+) mg\/dL\.?$/i, (m) => ({ key: 'alr.glucoseVeryHigh', params: { v: m[1] } })],
  [/^high blood sugar:\s*(\d+) mg\/dL and rising fast\.?$/i, (m) => ({ key: 'alr.glucoseHighRising', params: { v: m[1] } })],
  [/^high blood sugar:\s*(\d+) mg\/dL\.?$/i, (m) => ({ key: 'alr.glucoseHigh', params: { v: m[1] } })],
  [/^patient with cognitive impairment is outside\.?$/i, () => ({ key: 'alr.outsideCognitive' })],
  [/^caregiver safety override active\.?$/i, () => ({ key: 'alr.overrideActive' })],
  [/^sos cancelled\b/i, () => ({ key: 'alr.sosCancelled' })],
  [/^(.+?) pressed the emergency sos button\.?$/i, (m) => (/^patient$/i.test(m[1]) ? { key: 'alr.sos' } : { key: 'alr.sosBy', params: { who: m[1] } })],
  [/^emergency sos pressed\.?$/i, () => ({ key: 'alr.sos' })],
  [/^emergency:\s*(.+?) requested immediate help\.?$/i, (m) => ({ key: 'alr.helpRequestedBy', params: { name: m[1] } })],
  [/^emergency help requested\.?$/i, () => ({ key: 'alr.helpRequested' })],
]

/** The message part of a saved reason: clinical alerts are "<code> | <message>". */
export function splitReason(reason: string | null | undefined): { code: string | null; message: string } {
  const r = String(reason ?? '')
  const m = r.match(/^([a-z0-9_]+) \| ([\s\S]*)$/)
  return m ? { code: m[1], message: m[2] } : { code: null, message: r }
}

/** The label for a saved reason's message, or null when it is not recognised. */
export function reasonLabel(message: string): ReasonLabel | null {
  const s = message.trim()
  for (const [re, make] of RULES) {
    const m = s.match(re)
    if (m) return make(m)
  }
  return null
}

/**
 * The saved English message for English-only outputs (the physician report),
 * with File 04's dose wording: an old "Missed dose: …" reads as not confirmed.
 */
export function englishReason(message: string): string {
  const m = message.trim().match(/^missed (?:dose|medication):\s*(.+?)(?:\s+has not been taken yet)?\.?$/i)
  return m ? `Dose not confirmed: ${m[1]}` : message
}
