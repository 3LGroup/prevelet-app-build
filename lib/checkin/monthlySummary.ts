/**
 * Monthly Check-in Summary (founder's bilingual sheet, 15 Nov 2026, "non-medical
 * summary": established). Counts of the person's own daily check-in answers for
 * this calendar month, beside the previous month. Pure: no React Native, no
 * Supabase, so it unit-tests under node.
 *
 * It states what was recorded and nothing more: no score, no "better / worse",
 * no normal or abnormal label. The screen says "This summary is not a medical
 * assessment". Notes are never shown here.
 */
import type { DailyCheckin } from '../../types/database'
import { DAILY_QUESTIONS, type DailyField } from './daily'

export type SummaryRow = Pick<DailyCheckin, 'local_date' | 'feeling' | 'energy' | 'unusual'>

export interface MonthCounts {
  /** 'YYYY-MM' */
  month: string
  /** Days with a check-in. */
  completedDays: number
  /** Their date keys ('YYYY-MM-DD'), sorted, for the calendar. */
  days: string[]
  /** Days the month offered so far (today included for the current month). */
  possibleDays: number
  /** field → answer → count. Every option is present, zero included. */
  answers: Record<DailyField, Record<string, number>>
}

export interface MonthlySummary {
  current: MonthCounts
  previous: MonthCounts
  /** Nothing recorded in either month: show "No monthly summary available". */
  empty: boolean
}

/** 'YYYY-MM' of a 'YYYY-MM-DD' key. */
export const monthOf = (dateKey: string) => dateKey.slice(0, 7)

/** The month before 'YYYY-MM'. */
export function previousMonth(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}

/** First day ('YYYY-MM-01') of the month before the one holding `todayKey`. */
export const summaryWindowStart = (todayKey: string) => `${previousMonth(monthOf(todayKey))}-01`

export function daysIn(month: string): number {
  const [y, m] = month.split('-').map(Number)
  return new Date(y, m, 0).getDate()
}

function count(rows: SummaryRow[], month: string, possibleDays: number): MonthCounts {
  const inMonth = rows.filter((r) => monthOf(r.local_date) === month)
  const answers = {} as MonthCounts['answers']
  for (const q of DAILY_QUESTIONS) {
    const tally: Record<string, number> = {}
    for (const o of q.options) tally[o] = 0
    for (const r of inMonth) {
      const v = r[q.field]
      if (v != null && v in tally) tally[v] += 1
    }
    answers[q.field] = tally
  }
  // One check-in per local day, but count days, not rows, in case of a duplicate.
  const days = [...new Set(inMonth.map((r) => r.local_date))].sort()
  return { month, completedDays: days.length, days, possibleDays, answers }
}

/** This month so far (through `todayKey`) and the whole previous month. */
export function summarizeMonths(rows: SummaryRow[], todayKey: string): MonthlySummary {
  const month = monthOf(todayKey)
  const prev = previousMonth(month)
  const current = count(rows, month, Number(todayKey.slice(8, 10)))
  const previous = count(rows, prev, daysIn(prev))
  return { current, previous, empty: current.completedDays === 0 && previous.completedDays === 0 }
}
