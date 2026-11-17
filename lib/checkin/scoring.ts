/**
 * Monthly Health Review scoring — SILENT backend logic (File 04 §09). The
 * person never sees a score; it only chooses one short completion line.
 *
 *   concern-oriented (No / Sometimes / Often)  → 0 / 1 / 2
 *   positively worded (Good / Fair / Poor)     → 0 / 1 / 2 (reverse-scored)
 *   binary (No / Yes)                          → 0 / 2
 *   Concern Score = points / (2 × answered) × 100
 *
 * Outcome cut-offs are PROVISIONAL and live in config.ts (MONTHLY_OUTCOME).
 * Pure module.
 */
import type { MonthlyReview, MonthlyReviewAnswer } from '../../types/database'
import { MONTHLY_OUTCOME } from './config'
import { questionById, SCALE_OPTIONS, type MonthlyAnswerValue, type Scale } from './monthlyBank'

export type MonthlyOutcome = NonNullable<MonthlyReview['outcome']>

const POINTS: Record<Scale, Record<string, number>> = {
  frequency: { no: 0, sometimes: 1, often: 2 },
  quality: { good: 0, fair: 1, poor: 2 },
  binary: { no: 0, yes: 2 },
}

/** Points for one answer, or null when the id/answer isn't a valid bank pair. */
export function pointsFor(questionId: string, answer: string): number | null {
  const q = questionById(questionId)
  if (!q) return null
  if (!(SCALE_OPTIONS[q.scale] as readonly string[]).includes(answer)) return null
  return POINTS[q.scale][answer] ?? null
}

/** A saved answer. `note` is G4's optional explanation (extra jsonb field). */
export interface ScoredAnswer extends MonthlyReviewAnswer {
  note?: string
}

export interface ReviewScore {
  answers: ScoredAnswer[]
  points: number
  /** Answers that carry points (the denominator's "answered/scored questions"). */
  answered: number
  /** 0–100, one decimal; null when nothing was scored. */
  score: number | null
}

export function scoreReview(input: { id: string; answer: MonthlyAnswerValue | string; note?: string | null }[]): ReviewScore {
  let points = 0
  let answered = 0
  const answers: ScoredAnswer[] = input.map(({ id, answer, note }) => {
    const p = pointsFor(id, answer)
    if (p !== null) { points += p; answered++ }
    const row: ScoredAnswer = { id, answer, points: p }
    const n = (note ?? '').trim()
    if (n) row.note = n
    return row
  })
  const score = answered > 0 ? Math.round((points / (2 * answered)) * 1000) / 10 : null
  return { answers, points, answered, score }
}

/**
 * The outcome category. A high score on a FIRST occurrence is "watch"; it
 * becomes "consult" only when the previous review was also concerning
 * ("persistent"). A missing review is never treated as "No".
 */
export function outcomeFor(
  score: number | null,
  previousScore: number | string | null | undefined,
  cfg: { watchFrom: number; consultFrom: number; persistentPreviousFrom: number } = MONTHLY_OUTCOME,
): MonthlyOutcome {
  if (score === null || !Number.isFinite(score) || score < cfg.watchFrom) return 'no_concerns'
  if (score < cfg.consultFrom) return 'watch'
  const prev = previousScore === null || previousScore === undefined || previousScore === '' ? NaN : Number(previousScore)
  return Number.isFinite(prev) && prev >= cfg.persistentPreviousFrom ? 'consult' : 'watch'
}
