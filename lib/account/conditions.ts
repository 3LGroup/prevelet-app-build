/**
 * Health conditions — display labels, assisted search and the diabetes check.
 *
 * `chronic_illness_options.name` (English) is what is SAVED in
 * `patients.chronic_illnesses` and what the risk engine reads, so it never
 * changes. The person sees a plain-language label in the app language
 * (`acct.cond_<slug>`), and search also matches everyday words in both
 * languages ("sugar", "سكر", "blood pressure", "ضغط"…) — the "assisted
 * search / terminology matching" of File 01 §02.
 */
import { t } from '../i18n'

/** 'Heart Disease' → 'heart_disease', "Parkinson's" → 'parkinson_s'. */
export function conditionSlug(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
}

/** The plain-language label for a saved condition name. */
export function conditionLabel(name: string): string {
  const key = `acct.cond_${conditionSlug(name)}`
  const s = t(key)
  return s === key ? name : s
}

/** Everyday words people search with, both languages, by slug. */
const SYNONYMS: Record<string, string[]> = {
  hypertension: ['blood pressure', 'high blood pressure', 'bp', 'htn', 'pressure', 'ضغط', 'الضغط', 'ضغط الدم'],
  diabetes: ['sugar', 'glucose', 'diabetic', 'insulin', 'type 1', 'type 2', 'سكر', 'السكر', 'السكري', 'انسولين'],
  heart_disease: ['heart', 'cardiac', 'heart failure', 'angina', 'قلب', 'القلب'],
  kidney_disease: ['kidney', 'renal', 'ckd', 'dialysis', 'كلى', 'الكلى', 'كلية', 'غسيل'],
  copd: ['lung', 'lungs', 'breathing', 'emphysema', 'bronchitis', 'رئة', 'الرئة', 'تنفس', 'انسداد'],
  stroke_history: ['stroke', 'cva', 'جلطة', 'سكتة', 'جلطه'],
  dementia: ['memory', 'alzheimer', 'alzheimers', 'ذاكرة', 'الذاكرة', 'زهايمر', 'خرف'],
  parkinson_s: ['parkinson', 'parkinsons', 'tremor', 'رعاش', 'باركنسون'],
  osteoporosis: ['bone', 'bones', 'brittle', 'عظام', 'العظام', 'هشاشة'],
  arthritis: ['joint', 'joints', 'rheumatoid', 'مفاصل', 'المفاصل', 'روماتيزم'],
  cancer: ['tumor', 'tumour', 'oncology', 'ورم', 'سرطان'],
}

/** Case-, diacritic- and alef-form-insensitive text for matching. */
export function normalizeSearch(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')   // Arabic tashkeel + tatweel (written as codes: the app has no diacritics)
    .replace(/[آأإ]/g, 'ا') // آ أ إ → ا
    .replace(/ة/g, 'ه')             // ة → ه
    .replace(/ى/g, 'ي')             // ى → ي
    .replace(/[’']/g, '')
    .trim()
}

/** Does a condition option match what the person typed? */
export function conditionMatches(name: string, query: string): boolean {
  const q = normalizeSearch(query)
  if (!q) return true
  const slug = conditionSlug(name)
  const haystack = [name, conditionLabel(name), ...(SYNONYMS[slug] ?? [])].map(normalizeSearch)
  return haystack.some((h) => h.includes(q) || (q.length >= 3 && q.includes(h)))
}

/**
 * The option a typed phrase names exactly — its name, its label or one of
 * its everyday words ("sugar" → Diabetes). null when it names none.
 */
export function exactCondition<T extends { name: string }>(options: T[], text: string): T | null {
  const q = normalizeSearch(text)
  if (!q) return null
  return options.find((o) =>
    [o.name, conditionLabel(o.name), ...(SYNONYMS[conditionSlug(o.name)] ?? [])]
      .some((h) => normalizeSearch(h) === q)) ?? null
}

/** Diabetes picked from the list, or written in "Other". */
export function hasDiabetes(conditions: string[] = [], other: string[] = []): boolean {
  if (conditions.some((c) => conditionSlug(c) === 'diabetes')) return true
  return other.some((o) => /diabet|sugar|سكر/i.test(normalizeSearch(o)))
}
