/**
 * The repeat-test library — File 06 §8 "Simple optional repeat-test
 * reminders" (Clinical Intelligence handoff, 10 Oct 2026).
 *
 * These are SELECTABLE intervals, not statements that every adult should have
 * these tests this often. Nothing here is ever scheduled without the person
 * choosing "Remind me" and confirming the interval (no auto-enrolment). When a
 * diagnosis or care plan is known, the clinician's schedule overrides these.
 *
 * Every number lives here so the set can be re-reviewed in one place
 * (File 06 §10). `code` is the reminder's `test_code`: keep it STABLE — the
 * future home-lab booking partner (not V1) keys on it.
 *
 * Pure module (no React Native imports) so it runs under `npm test`. Display
 * names and the clinical notes are i18n keys (lib/strings/reminders.ts, EN +
 * AR); `name` is the English canonical name that is SAVED as the reminder's
 * title (saved values are never translated — the physician report is English).
 */

export type ConditionTag = 'diabetes' | 'ckd' | 'thyroid' | 'lipids'

export interface LabTest {
  /** Stable test_code. */
  code: string
  /** English canonical name, saved as `reminders.title`. */
  name: string
  /** The intervals File 06 lists for this test, in months ("6 or 12" → [6, 12]). */
  intervals: readonly number[]
  /** Preselected interval; the person always confirms it. */
  defaultInterval: number
  /** i18n key of the display name (EN + AR). */
  nameKey: string
  /** i18n key of the "why this interval" note — the File 06 clinical qualification. */
  noteKey: string
  /** Conditions for which the test is offered under "Suggested for you". */
  suggestFor: readonly ConditionTag[]
}

const test = (
  code: string, name: string, intervals: number[], defaultInterval: number, suggestFor: ConditionTag[] = [],
): LabTest => ({
  code, name, intervals, defaultInterval, suggestFor,
  nameKey: `rem.lab.${code}`,
  noteKey: `rem.labNote.${code}`,
})

/** File 06 §8, in the table's order. */
export const LAB_CATALOG: readonly LabTest[] = [
  test('hba1c', 'HbA1c', [6], 6, ['diabetes']),
  test('tsh', 'Thyroid function (TSH)', [6], 6, ['thyroid']),
  test('cbc', 'Complete Blood Count (CBC)', [6, 12], 12),
  test('kidney_function', 'Kidney function', [12], 12, ['ckd', 'diabetes']),
  test('liver_function', 'Liver function', [12], 12),
  test('lipid_profile', 'Cholesterol / lipid profile', [12], 12, ['lipids']),
  test('vitamin_d', 'Vitamin D', [12], 12),
  test('vitamin_b12', 'Vitamin B12', [12], 12),
  test('iron_ferritin', 'Iron / ferritin', [6, 12], 12),
]

export function labTest(code: string | null | undefined): LabTest | undefined {
  if (!code) return undefined
  return LAB_CATALOG.find((t) => t.code === code)
}

/**
 * Is this schedule "based on reviewed guidance"? Only when the test is from
 * the library AND the person kept one of its listed intervals. A custom test
 * or a custom interval is the person's own schedule.
 */
export function isGuidanceInterval(code: string | null | undefined, months: number | null | undefined): boolean {
  const t = labTest(code)
  return !!t && months != null && t.intervals.includes(months)
}

/**
 * Condition tags from the patient's recorded conditions (free text from
 * onboarding — "Diabetes", "Kidney Disease", "Heart Disease", "Other" entries
 * — in English or Arabic) and the dialysis flag.
 */
const CONDITION_PATTERNS: Record<ConditionTag, RegExp> = {
  diabetes: /diabet|سكري|السكر/i,
  ckd: /kidney(?! stones)|renal|\bckd\b|nephro|dialysis|الكلى|كلوي|غسيل/i,
  thyroid: /(?<!para)thyroid|hashimoto|(?<!جارات ال)درق/i,
  lipids: /cholesterol|lipid|heart|cardiac|coronary|كوليسترول|كولسترول|الدهون|القلب/i,
}

export function conditionTags(conditions: readonly string[], opts: { dialysis?: boolean } = {}): Set<ConditionTag> {
  const tags = new Set<ConditionTag>()
  for (const c of conditions) {
    for (const tag of Object.keys(CONDITION_PATTERNS) as ConditionTag[]) {
      if (CONDITION_PATTERNS[tag].test(c)) tags.add(tag)
    }
  }
  if (opts.dialysis) tags.add('ckd')
  return tags
}

/**
 * "Suggested for you": library tests the person's conditions warrant, minus
 * any test they already have a reminder for and any suggestion they already
 * acted on (added or dismissed). Empty when nothing warrants it — the section
 * is then not shown at all.
 */
export function suggestedTests(
  conditions: readonly string[],
  existingCodes: ReadonlySet<string>,
  handledCodes: ReadonlySet<string>,
  opts: { dialysis?: boolean; max?: number } = {},
): LabTest[] {
  const tags = conditionTags(conditions, opts)
  if (tags.size === 0) return []
  return LAB_CATALOG
    .filter((t) => t.suggestFor.some((c) => tags.has(c)))
    .filter((t) => !existingCodes.has(t.code) && !handledCodes.has(t.code))
    .slice(0, opts.max ?? 3)
}
