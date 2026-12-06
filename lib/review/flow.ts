/**
 * Monthly Health Review questionnaire flow on the phone (master spec 03, 04.04, 05.02, 05.03).
 * Pure: it only walks what the server's `route` sent (items, their follow-up prompts, the
 * NO_PERIOD skips). The phone never evaluates a review (02, 13.03); the server does on submit.
 */
export interface ReviewItem {
  display_id: string
  kind: 'single' | 'shared' | 'merged' | 'followup'
  text_en: string
  text_ar: string
  answer_set_id: string
  sources: { question_id: string; context: string }[]
}
export interface ReviewPrompt {
  prompt_id: string
  for_display_id: string
  answer_set_id: string
  text_en: string
  text_ar: string
  /** Condition contexts to choose from (condition-attribution prompts only). */
  options?: string[]
  when_answers: string[]
  allow_unsure: boolean
}
export type Pair = { en: string; ar: string }
export interface ReviewRoute {
  status: 'OPEN'
  period: string
  submittedBy: 'INDIVIDUAL' | 'ADMIN_CAREGIVER'
  questionnaire_version: string
  items: ReviewItem[]
  prompts: ReviewPrompt[]
  noPeriod: { from: string[]; skips: string[] }
  labels: { answerSets: Record<string, string[]>; answers: Record<string, Pair>; conditions: Record<string, Pair> }
}
/** The saved draft, in the engine's shape (supabase/functions/_shared/review/engine.ts `Answers`). */
export interface ReviewAnswers {
  main: Record<string, string>
  rate?: string
  conditions?: Record<string, string[] | 'UNSURE'>
}

export type Step =
  | { kind: 'item'; key: string; item: ReviewItem }
  | { kind: 'rate'; key: string; prompt: ReviewPrompt }
  | { kind: 'conditions'; key: string; prompt: ReviewPrompt }

export const emptyAnswers = (): ReviewAnswers => ({ main: {} })

/** The steps the answers so far call for, in the server's order; a prompt follows its question. */
export function stepsFor(route: Pick<ReviewRoute, 'items' | 'prompts' | 'noPeriod'>, answers: ReviewAnswers): Step[] {
  const noPeriod = route.noPeriod.from.some((d) => answers.main[d] === 'NO_PERIOD')
  const out: Step[] = []
  for (const item of route.items) {
    if (noPeriod && route.noPeriod.skips.includes(item.display_id)) continue
    out.push({ kind: 'item', key: item.display_id, item })
    const a = answers.main[item.display_id]
    for (const p of route.prompts) {
      if (p.for_display_id !== item.display_id || !a || !p.when_answers.includes(a)) continue
      out.push(p.prompt_id === 'SH009_RATE'
        ? { kind: 'rate', key: p.prompt_id, prompt: p }
        : { kind: 'conditions', key: p.prompt_id, prompt: p })
    }
  }
  return out
}

export function isAnswered(step: Step, answers: ReviewAnswers): boolean {
  if (step.kind === 'item') return !!answers.main[step.item.display_id]
  if (step.kind === 'rate') return !!answers.rate
  const sel = answers.conditions?.[step.prompt.for_display_id]
  return sel === 'UNSURE' ? step.prompt.allow_unsure : Array.isArray(sel) && sel.length > 0
}

/** Every required answer is there (03.03: nothing is submitted with a gap). */
export const isComplete = (steps: Step[], answers: ReviewAnswers) => steps.every((s) => isAnswered(s, answers))

/** The first unanswered step, to resume a saved draft where it stopped (06.04). */
export function resumeIndex(steps: Step[], answers: ReviewAnswers): number {
  const i = steps.findIndex((s) => !isAnswered(s, answers))
  return i === -1 ? Math.max(0, steps.length - 1) : i
}

/**
 * Keeps only answers to steps that still apply: changing a question can close its prompt or
 * skip later items (NO_PERIOD), and a stale answer must never be stored as if it were given (03.04).
 */
export function pruneAnswers(route: Pick<ReviewRoute, 'items' | 'prompts' | 'noPeriod'>, answers: ReviewAnswers): ReviewAnswers {
  const steps = stepsFor(route, answers)
  const items = new Set(steps.filter((s) => s.kind === 'item').map((s) => s.key))
  const main: Record<string, string> = {}
  for (const [k, v] of Object.entries(answers.main)) if (items.has(k)) main[k] = v
  const out: ReviewAnswers = { main }
  if (answers.rate && steps.some((s) => s.kind === 'rate')) out.rate = answers.rate
  const conditions: Record<string, string[] | 'UNSURE'> = {}
  for (const s of steps) {
    if (s.kind !== 'conditions') continue
    const sel = answers.conditions?.[s.prompt.for_display_id]
    if (sel !== undefined) conditions[s.prompt.for_display_id] = sel
  }
  if (Object.keys(conditions).length) out.conditions = conditions
  return out
}

/** Choosing a condition (05.03): UNSURE stands alone; the conditions are any non-empty set. */
export function toggleCondition(current: string[] | 'UNSURE' | undefined, value: string): string[] | 'UNSURE' | undefined {
  if (value === 'UNSURE') return current === 'UNSURE' ? undefined : 'UNSURE'
  const list = Array.isArray(current) ? current : []
  const next = list.includes(value) ? list.filter((c) => c !== value) : [...list, value]
  return next.length ? next : undefined
}
