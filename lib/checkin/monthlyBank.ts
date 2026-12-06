/**
 * Monthly Health Review — the fixed question bank (File 04 §10, p.15).
 *
 * Question ids are STABLE: they are saved in monthly_reviews.answers and used
 * to compare one month with the next. Never renumber or reuse an id; retire
 * one and bump MONTHLY_BANK_VERSION instead. The bank is approved content
 * only — no AI-generated questions.
 *
 * `en` is the English source wording (it is also what an English physician
 * report would print). The app displays t('ci.mq_<id>') and, where present,
 * t('ci.mq_<id>_ex') — lib/strings/checkin.ts. A unit test keeps the two in
 * step. Arabic wording there is PROVISIONAL pending the File 06 localization
 * table.
 *
 * Pure module: no React Native, no Supabase.
 */
import { conditionOption } from '../../supabase/functions/_shared/review/conditions'
import { MAX_CONDITION_ITEMS } from './config'

export const MONTHLY_BANK_VERSION = 'monthly-bank-v1'

/**
 * Answer scales. `frequency` and `binary` are concern-oriented; `quality` is
 * positively worded and is reverse-scored (Good = 0 … Poor = 2). No "Prefer
 * not to answer" in the monthly review.
 */
export const SCALE_OPTIONS = {
  frequency: ['no', 'sometimes', 'often'],
  quality: ['good', 'fair', 'poor'],
  binary: ['no', 'yes'],
} as const

export type Scale = keyof typeof SCALE_OPTIONS
export type MonthlyAnswerValue = (typeof SCALE_OPTIONS)[Scale][number]

export type CoreId = 'G1' | 'G2' | 'G3' | 'G4' | 'G5'

export type ConditionGroup =
  | 'diabetes' | 'hypertension' | 'heart_disease' | 'cancer' | 'ckd' | 'asthma_copd' | 'thyroid'

/** The seven groups, in the bank's order — also the tie-break when choosing. */
export const CONDITION_GROUPS: readonly ConditionGroup[] = [
  'diabetes', 'hypertension', 'heart_disease', 'cancer', 'ckd', 'asthma_copd', 'thyroid',
]

export interface MonthlyQuestion {
  id: string
  scale: Scale
  /** English source wording (File 04 p.15). Display goes through t(). */
  en: string
  /** Plain-language examples, shown beneath the prompt in smaller type. */
  enExamples?: string
  group?: ConditionGroup
  /** Order within its group (1 = first choice). */
  rank?: number
  /** G4: an optional explanatory note. */
  allowsNote?: boolean
  /** Repeats a core question — never selected (File 04: don't ask "new symptoms" twice). */
  duplicatesCore?: CoreId
  /** Only asked when the patient is known to have this (e.g. a rescue inhaler). */
  requires?: 'rescue_inhaler'
}

/** The five core questions, asked every month. */
export const CORE_QUESTIONS: readonly MonthlyQuestion[] = [
  { id: 'G1', scale: 'quality', en: 'How would you describe your health over the past month?' },
  { id: 'G2', scale: 'frequency', en: 'Have you had difficulty carrying out your usual daily activities?' },
  { id: 'G3', scale: 'quality', en: 'How has your sleep been over the past month?' },
  { id: 'G4', scale: 'frequency', en: 'Have you experienced any new or worsening symptoms this month?', allowsNote: true },
  // Frequency-scale semantics for G5 are subject to final clinical wording review (File 06).
  { id: 'G5', scale: 'frequency', en: 'Is there anything about your health you would like to discuss with a healthcare professional?' },
]

/**
 * Seven condition groups × three items. Every item refers to the PAST MONTH
 * (the review screen says so above them) and is answered No / Sometimes / Often.
 */
export const CONDITION_QUESTIONS: readonly MonthlyQuestion[] = [
  { id: 'DM1', group: 'diabetes', rank: 1, scale: 'frequency', en: 'Low blood sugar symptoms?', enExamples: 'shaking, sweating, dizziness, sudden hunger' },
  { id: 'DM2', group: 'diabetes', rank: 2, scale: 'frequency', en: 'Difficulty keeping glucose in your personal target range?' },
  { id: 'DM3', group: 'diabetes', rank: 3, scale: 'frequency', en: 'Has diabetes management affected daily activities?' },

  { id: 'HTN1', group: 'hypertension', rank: 1, scale: 'frequency', en: 'BP readings higher than usual/personal target?' },
  { id: 'HTN2', group: 'hypertension', rank: 2, scale: 'frequency', en: 'Difficulty following BP medication or clinician plan?' },
  { id: 'HTN3', group: 'hypertension', rank: 3, scale: 'frequency', en: 'New/unusual symptoms?', enExamples: 'headache, dizziness, blurred vision', duplicatesCore: 'G4' },

  { id: 'HD1', group: 'heart_disease', rank: 1, scale: 'frequency', en: 'Breathlessness during normal activities?' },
  { id: 'HD2', group: 'heart_disease', rank: 2, scale: 'frequency', en: 'Swelling of feet or legs?' },
  { id: 'HD3', group: 'heart_disease', rank: 3, scale: 'frequency', en: 'Daily activities harder than previously?', enExamples: 'walking, climbing stairs' },

  { id: 'CA1', group: 'cancer', rank: 1, scale: 'frequency', en: 'New or worsening symptoms?', enExamples: 'pain, nausea, appetite loss', duplicatesCore: 'G4' },
  { id: 'CA2', group: 'cancer', rank: 2, scale: 'frequency', en: 'Suspected treatment-related effects?', enExamples: 'fatigue, nausea, skin change' },
  { id: 'CA3', group: 'cancer', rank: 3, scale: 'frequency', en: 'Difficulty with usual activities?', duplicatesCore: 'G2' },

  { id: 'CKD1', group: 'ckd', rank: 1, scale: 'frequency', en: 'Unusual swelling?', enExamples: 'feet, legs, face' },
  { id: 'CKD2', group: 'ckd', rank: 2, scale: 'frequency', en: 'Changes in urine?', enExamples: 'amount, color, smell, foam' },
  { id: 'CKD3', group: 'ckd', rank: 3, scale: 'frequency', en: 'Difficulty following kidney treatment plan?' },

  { id: 'RSP1', group: 'asthma_copd', rank: 1, scale: 'frequency', en: 'Daytime breathing difficulty?', enExamples: 'shortness of breath, wheezing' },
  { id: 'RSP2', group: 'asthma_copd', rank: 2, scale: 'frequency', en: 'Breathing symptoms disturbing sleep?', enExamples: 'cough/waking breathlessness' },
  // File 04: "(only where applicable)" — asked only when a rescue inhaler is known.
  { id: 'RSP3', group: 'asthma_copd', rank: 3, scale: 'frequency', en: 'Rescue inhaler used more than usual?', requires: 'rescue_inhaler' },

  { id: 'THY1', group: 'thyroid', rank: 1, scale: 'frequency', en: 'More tired than usual?', enExamples: 'persistent despite rest' },
  { id: 'THY2', group: 'thyroid', rank: 2, scale: 'frequency', en: 'Unusual weight change?', enExamples: 'without known lifestyle changes' },
  { id: 'THY3', group: 'thyroid', rank: 3, scale: 'frequency', en: 'Increased sensitivity to heat or cold?' },
]

export const MONTHLY_BANK: readonly MonthlyQuestion[] = [...CORE_QUESTIONS, ...CONDITION_QUESTIONS]

const BY_ID = new Map(MONTHLY_BANK.map((q) => [q.id, q]))

export function questionById(id: string): MonthlyQuestion | undefined {
  return BY_ID.get(id)
}

export function isConditionQuestion(id: string): boolean {
  return !!BY_ID.get(id)?.group
}

// ── Conditions → groups ─────────────────────────────────────────────────────

/**
 * patients.chronic_illnesses holds chronic_illness_options names ("Diabetes",
 * "Heart Disease", "Hypertension", "COPD", "Cancer", "Kidney Disease", …);
 * older rows and free-text "Other" entries (other_conditions) vary, so match
 * loosely, in English and Arabic. Unmatched conditions (Stroke History,
 * Arthritis, Parkinson's, Osteoporosis) have no group in this bank.
 */
const GROUP_PATTERNS: readonly [ConditionGroup, RegExp][] = [
  ['diabetes', /diabet|\bdm\b|\bt[12]d\b|سكر/i],
  ['hypertension', /hypertens|high blood pressure|\bhtn\b|ضغط الدم المرتفع|ارتفاع ضغط/i],
  ['heart_disease', /heart|cardiac|coronary|\bcad\b|\bchf\b|angina|arrhythm|atrial fib|قلب/i],
  ['cancer', /cancer|oncolog|tumou?r|lymphoma|leuk[a]?emia|carcinoma|سرطان|أورام|ورم/i],
  ['ckd', /kidney|renal|\bckd\b|dialysis|الكلى|كلوي/i],
  ['asthma_copd', /asthma|copd|chronic obstructive|emphysema|chronic bronchitis|ربو|انسداد رئوي/i],
  ['thyroid', /(?<!para)thyroid|hashimoto|graves|(?<!جارات ال)درق/i],
]

/** The patient's registered conditions as bank groups, in bank order. */
export function conditionGroupsFor(p: {
  chronic_illnesses?: string[] | null
  other_conditions?: string[] | null
  dialysis?: boolean | null
}): ConditionGroup[] {
  const names = [...(p.chronic_illnesses ?? []), ...(p.other_conditions ?? [])]
    .filter((s): s is string => typeof s === 'string')
    // Only the 30 pathways are followed (founder, 6 Dec 2026): a list option with no pathway
    // (Prediabetes, Pulmonary Hypertension, Hyperparathyroidism…) or a history item is recorded only.
    // Older generic names and free text still match loosely, as before.
    .filter((s) => { const o = conditionOption(s); return !o || !!o.module })
    .map((s) => s.replace(/_/g, ' '))
  const found = new Set<ConditionGroup>()
  for (const n of names) for (const [g, re] of GROUP_PATTERNS) if (re.test(n)) found.add(g)
  if (p.dialysis) found.add('ckd')
  return CONDITION_GROUPS.filter((g) => found.has(g))
}

// ── Selection ───────────────────────────────────────────────────────────────

export interface SelectionInput {
  /** The patient's groups (conditionGroupsFor). */
  groups: readonly ConditionGroup[]
  /** Question ids answered in the previous review — preferred, for comparability. */
  previousIds?: readonly string[]
  /** Applicability flags that are known to hold, e.g. 'rescue_inhaler'. */
  flags?: readonly string[]
  max?: number
}

const bankIndex = (q: MonthlyQuestion) => MONTHLY_BANK.indexOf(q)

/** A group's selectable items: no core duplicates, applicability met, by rank. */
export function conditionCandidates(group: ConditionGroup, flags: readonly string[] = []): MonthlyQuestion[] {
  return CONDITION_QUESTIONS
    .filter((q) => q.group === group && !q.duplicatesCore && (!q.requires || flags.includes(q.requires)))
    .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
}

/**
 * At most `max` (3) condition items IN TOTAL across all registered conditions.
 * Deterministic:
 *   1. Coverage — up to `max` groups get one item each. Groups asked last
 *      month come first, then bank order. Within a group a previously asked
 *      item wins, then rank.
 *   2. Comparability — remaining slots go to last month's other items.
 *   3. Fill — then round-robin, the group with the fewest items first.
 * Returned in bank order.
 */
export function selectConditionItems(input: SelectionInput): MonthlyQuestion[] {
  const max = input.max ?? MAX_CONDITION_ITEMS
  const prev = new Set(input.previousIds ?? [])
  const flags = input.flags ?? []
  const pools = new Map<ConditionGroup, MonthlyQuestion[]>()
  for (const g of CONDITION_GROUPS) {
    if (!input.groups.includes(g)) continue
    const pool = conditionCandidates(g, flags)
      // previously asked first, then rank (sort is stable)
      .sort((a, b) => Number(prev.has(b.id)) - Number(prev.has(a.id)))
    if (pool.length) pools.set(g, pool)
  }
  const wasAsked = (g: ConditionGroup) => pools.get(g)!.some((q) => prev.has(q.id))
  const order = [...pools.keys()].sort((a, b) =>
    Number(wasAsked(b)) - Number(wasAsked(a)) || CONDITION_GROUPS.indexOf(a) - CONDITION_GROUPS.indexOf(b))

  const picked: MonthlyQuestion[] = []
  const has = (q: MonthlyQuestion) => picked.includes(q)
  const count = (g: ConditionGroup) => picked.filter((q) => q.group === g).length

  // 1 · coverage
  for (const g of order) {
    if (picked.length >= max) break
    picked.push(pools.get(g)![0])
  }
  // 2 · last month's other items
  for (const g of order) {
    for (const q of pools.get(g)!) {
      if (picked.length >= max) break
      if (prev.has(q.id) && !has(q)) picked.push(q)
    }
  }
  // 3 · round-robin fill
  while (picked.length < max) {
    const next = order
      .filter((g) => pools.get(g)!.some((q) => !has(q)))
      .sort((a, b) => count(a) - count(b) || order.indexOf(a) - order.indexOf(b))[0]
    if (!next) break
    picked.push(pools.get(next)!.find((q) => !has(q))!)
  }
  return picked.sort((a, b) => bankIndex(a) - bankIndex(b))
}

/**
 * The month's questions: G1–G4, then the condition items, then G5 — the
 * open "anything to discuss" question closes the review.
 */
export function selectMonthlyQuestions(input: SelectionInput): MonthlyQuestion[] {
  const core = (id: CoreId) => BY_ID.get(id)!
  return [core('G1'), core('G2'), core('G3'), core('G4'), ...selectConditionItems(input), core('G5')]
}
