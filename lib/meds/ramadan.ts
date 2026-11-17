/**
 * Ramadan Mode (File 04 §03) — pure date math and timing PROPOSALS.
 *
 * Shortly before Ramadan (and during it) a person with scheduled medications
 * gets ONE optional offer. If they plan to fast we show their schedules and a
 * proposed timing around suhoor / iftar. We NEVER change a dose or the number
 * of doses a day, never apply anything automatically, and send anything
 * higher-risk (three or more doses a day, insulin, sulfonylureas, critical
 * medications) to their doctor or pharmacist with no proposal at all.
 *
 * Dates: the Umm al-Qura calendar via Intl (the Saudi civil calendar), falling
 * back to Intl's 'islamic' and then to the arithmetic (tabular) calendar if
 * the device's Intl has no Hijri support. Any of them is close enough to time
 * an offer that opens 14 days early.
 */
import type { Medication, RamadanModeState } from '../../types/database'
import { hasFastingRisk } from './knowledge'
import { isPrn, isCurrent } from './doses'

export interface HijriDate { year: number; month: number; day: number }
export type HijriReader = (d: Date) => HijriDate | null

/** The offer opens this many days before the first day of Ramadan. Provisional. */
export const OFFER_DAYS_BEFORE = 14
/** Starting suggestions the person adjusts to their city — not prayer times. */
export const DEFAULT_SUHOOR = '04:00'
export const DEFAULT_IFTAR = '18:00'

/** A reader backed by Intl, or null when this runtime can't do that calendar. */
export function intlHijriReader(calendar: 'islamic-umalqura' | 'islamic'): HijriReader | null {
  try {
    const fmt = new Intl.DateTimeFormat(`en-u-ca-${calendar}`, { day: 'numeric', month: 'numeric', year: 'numeric' })
    if (!fmt.resolvedOptions().calendar?.startsWith('islamic')) return null
    const read: HijriReader = (d) => {
      const parts = fmt.formatToParts(d)
      const num = (type: string) => parseInt(parts.find((p) => p.type === type)?.value ?? '', 10)
      const out = { year: num('year'), month: num('month'), day: num('day') }
      return Number.isFinite(out.year) && Number.isFinite(out.month) && Number.isFinite(out.day) ? out : null
    }
    // Sanity check: a Hijri year is ~1400s, not the Gregorian year echoed back.
    const probe = read(new Date(2026, 0, 15, 12))
    return probe && probe.year > 1400 && probe.year < 1500 && probe.month >= 1 && probe.month <= 12 ? read : null
  } catch {
    return null
  }
}

/** The arithmetic (tabular, civil) Islamic calendar — the last-resort fallback. */
export function tabularHijri(d: Date): HijriDate {
  const y = d.getFullYear(); const m = d.getMonth() + 1; const day = d.getDate()
  const a = Math.floor((14 - m) / 12)
  const y2 = y + 4800 - a
  const m2 = m + 12 * a - 3
  const jd = day + Math.floor((153 * m2 + 2) / 5) + 365 * y2 + Math.floor(y2 / 4) - Math.floor(y2 / 100) + Math.floor(y2 / 400) - 32045
  let l = jd - 1948440 + 10632
  const n = Math.floor((l - 1) / 10631)
  l = l - 10631 * n + 354
  const j = Math.floor((10985 - l) / 5316) * Math.floor((50 * l) / 17719) + Math.floor(l / 5670) * Math.floor((43 * l) / 15238)
  l = l - Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) - Math.floor(j / 16) * Math.floor((15238 * j) / 43) + 29
  const month = Math.floor((24 * l) / 709)
  const hDay = l - Math.floor((709 * month) / 24)
  const year = 30 * n + j - 30
  return { year, month, day: hDay }
}

let cachedReader: HijriReader | null = null
/** Umm al-Qura → islamic → tabular. */
export function defaultHijriReader(): HijriReader {
  if (!cachedReader) cachedReader = intlHijriReader('islamic-umalqura') ?? intlHijriReader('islamic') ?? tabularHijri
  return cachedReader
}

export interface RamadanPeriod {
  /** Hijri year. */
  year: number
  /** Local midnight of the first day. */
  start: Date
  /** Local midnight of the last day. */
  end: Date
}

const noon = (d: Date, plusDays = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + plusDays, 12)
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

/**
 * The Ramadan we're in, or else the next one. Walks day by day (≤ 400 steps)
 * because Intl only converts Gregorian → Hijri.
 */
export function ramadanAround(now: Date, read: HijriReader = defaultHijriReader()): RamadanPeriod | null {
  const month = (d: Date) => read(d)?.month ?? (tabularHijri(d).month)
  let i = 0
  if (month(noon(now)) === 9) {
    while (i > -31 && month(noon(now, i - 1)) === 9) i--
  } else {
    while (i < 400 && month(noon(now, i)) !== 9) i++
    if (i >= 400) return null
  }
  const start = noon(now, i)
  let len = 1
  while (len < 31 && month(noon(start, len)) === 9) len++
  const year = (read(start) ?? tabularHijri(start)).year
  return { year, start: midnight(start), end: midnight(noon(start, len - 1)) }
}

export type RamadanPhase = 'before' | 'during' | 'outside'

/** 'before' = within OFFER_DAYS_BEFORE of the first day; 'during' = in it. */
export function ramadanPhase(now: Date, period: RamadanPeriod | null, offerDays = OFFER_DAYS_BEFORE): { phase: RamadanPhase; daysUntil: number | null } {
  if (!period) return { phase: 'outside', daysUntil: null }
  const today = midnight(now).getTime()
  const days = Math.round((period.start.getTime() - today) / 864e5)
  if (today >= period.start.getTime() && today <= period.end.getTime()) return { phase: 'during', daysUntil: 0 }
  if (days > 0 && days <= offerDays) return { phase: 'before', daysUntil: days }
  return { phase: 'outside', daysUntil: days > 0 ? days : null }
}

/** Current medications with a schedule (PRN has nothing to retime). */
export function scheduledCurrentMeds(meds: Medication[], now: Date = new Date()): Medication[] {
  return meds.filter((m) => isCurrent(m, now) && !isPrn(m) && (m.times?.length ?? 0) > 0)
}

/**
 * Whether the one offer card shows: in the window (or forced for a preview),
 * with scheduled medications, and not dismissed or declined for this year.
 * A "yes" keeps the card (with the proposals) until it's hidden.
 */
export function shouldShowRamadanCard(opts: {
  now: Date
  period: RamadanPeriod | null
  state: RamadanModeState | null | undefined
  hasScheduledMeds: boolean
  force?: boolean
}): boolean {
  const { now, period, state, hasScheduledMeds, force } = opts
  if (!hasScheduledMeds || !period) return false
  const inWindow = force || ramadanPhase(now, period).phase !== 'outside'
  if (!inWindow) return false
  if (state && state.year === period.year && (state.dismissed || state.fasting === false)) return false
  return true
}

/**
 * After Ramadan: times that were changed for it are offered back, once.
 * `period` is ramadanAround(now) — once the fasting month has passed it is
 * next year's Ramadan, so an answer from an earlier year means "it's over".
 */
export function ramadanRestoreDue(state: RamadanModeState | null | undefined, period: RamadanPeriod | null): boolean {
  if (!state?.applied || !Object.keys(state.applied).length || state.restored_at) return false
  return !!period && state.year < period.year
}

/**
 * What "Restore usual times" would change: each still-current medication
 * whose timing was changed for Ramadan, back to its usual times. Never a
 * different number of doses — a course edited since then is left alone.
 */
export function ramadanRestorePlan(meds: Medication[], applied: Record<string, string[]> | undefined, now: Date = new Date()): { med: Medication; times: string[] }[] {
  if (!applied) return []
  return meds
    .filter((m) => isCurrent(m, now) && Array.isArray(applied[m.id]))
    .filter((m) => (m.times?.length ?? 0) === applied[m.id].length && (m.times ?? []).join(',') !== applied[m.id].join(','))
    .map((m) => ({ med: m, times: applied[m.id] }))
}

export type RamadanProposal =
  | { kind: 'proposal'; slots: ('suhoor' | 'iftar')[]; times: string[] }
  | { kind: 'ask'; reason: 'frequency' | 'fasting_risk' | 'critical' }
  | { kind: 'none' }

/**
 * A PROPOSED timing for one medication — never applied by itself. The number
 * of doses a day is unchanged: once daily → at iftar; twice daily → suhoor
 * and iftar. Three or more a day, insulin / sulfonylureas, or a medication
 * marked critical → "Please ask your doctor or pharmacist" with no proposal.
 */
export function proposeRamadanTiming(
  med: Pick<Medication, 'name' | 'times' | 'is_critical' | 'drug_class' | 'duration_type' | 'frequency'>,
  times: { suhoor: string; iftar: string } = { suhoor: DEFAULT_SUHOOR, iftar: DEFAULT_IFTAR },
): RamadanProposal {
  if (isPrn(med) || !(med.times?.length)) return { kind: 'none' }
  if (hasFastingRisk(med)) return { kind: 'ask', reason: 'fasting_risk' }
  if (med.is_critical) return { kind: 'ask', reason: 'critical' }
  const n = med.times.length
  if (n === 1) return { kind: 'proposal', slots: ['iftar'], times: [times.iftar] }
  if (n === 2) return { kind: 'proposal', slots: ['suhoor', 'iftar'], times: [times.suhoor, times.iftar] }
  return { kind: 'ask', reason: 'frequency' }
}
