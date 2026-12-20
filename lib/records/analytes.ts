/**
 * The laboratory test catalog for Lab Results (File 04 §07, File 06 §6).
 *
 * Pure data, no app imports. How a printed name maps to one of these codes lives on the
 * server only, in supabase/functions/_shared/labs/read.ts; a test keeps the codes in step.
 *
 * `specialties` is ordered by relevance and feeds "Who to Consult": it maps a
 * test to the kind of clinician who usually reviews it, never to a diagnosis.
 *
 * Urea and BUN are different numbers in the same unit, so this is urea alone; BUN stays
 * outside the catalog under its own code and the two never share a trend.
 */

export type SpecialtyCode =
  | 'endocrinology' | 'family_medicine' | 'internal_medicine' | 'hematology'
  | 'nephrology' | 'gastroenterology' | 'cardiology'

export const SPECIALTY_EN: Record<SpecialtyCode, string> = {
  endocrinology: 'Endocrinology',
  family_medicine: 'Family Medicine',
  internal_medicine: 'Internal Medicine',
  hematology: 'Hematology',
  nephrology: 'Nephrology',
  gastroenterology: 'Gastroenterology',
  cardiology: 'Cardiology',
}

export interface Analyte {
  code: string
  /** Display name (lists, tables). */
  en: string
  /** How the test reads inside a sentence: "Your {vitamin D} is …". */
  enSentence: string
  ar: string
  arSentence: string
  /** The unit most laboratories here print; the user can change it. */
  unit: string
  /** A common LOINC code for interoperability (FHIR export). */
  loinc: string
  specialties: SpecialtyCode[]
}

export const ANALYTES: Analyte[] = [
  { code: 'hba1c', en: 'HbA1c', enSentence: 'HbA1c', ar: 'الهيموغلوبين السكري (HbA1c)', arSentence: 'الهيموغلوبين السكري', unit: '%', loinc: '4548-4', specialties: ['endocrinology', 'family_medicine'] },
  { code: 'glucose_fasting', en: 'Fasting glucose', enSentence: 'fasting glucose', ar: 'سكر الدم الصائم', arSentence: 'سكر الدم الصائم', unit: 'mg/dL', loinc: '1558-6', specialties: ['endocrinology', 'family_medicine'] },
  { code: 'tsh', en: 'TSH', enSentence: 'TSH', ar: 'الهرمون المنبه للغدة الدرقية (TSH)', arSentence: 'الهرمون المنبه للغدة الدرقية', unit: 'mIU/L', loinc: '3016-3', specialties: ['endocrinology'] },
  { code: 'free_t4', en: 'Free T4', enSentence: 'free T4', ar: 'هرمون الثايروكسين الحر (Free T4)', arSentence: 'هرمون الثايروكسين الحر', unit: 'pmol/L', loinc: '14920-3', specialties: ['endocrinology'] },
  { code: 'hemoglobin', en: 'Hemoglobin', enSentence: 'hemoglobin', ar: 'الهيموغلوبين', arSentence: 'الهيموغلوبين', unit: 'g/dL', loinc: '718-7', specialties: ['internal_medicine', 'hematology'] },
  { code: 'wbc', en: 'White blood cells (WBC)', enSentence: 'white blood cell count', ar: 'كريات الدم البيضاء (WBC)', arSentence: 'عدد كريات الدم البيضاء', unit: '10^3/µL', loinc: '6690-2', specialties: ['internal_medicine', 'hematology'] },
  { code: 'platelets', en: 'Platelets', enSentence: 'platelet count', ar: 'الصفائح الدموية', arSentence: 'عدد الصفائح الدموية', unit: '10^3/µL', loinc: '777-3', specialties: ['hematology', 'internal_medicine'] },
  { code: 'ferritin', en: 'Ferritin', enSentence: 'ferritin', ar: 'الفيريتين (مخزون الحديد)', arSentence: 'الفيريتين', unit: 'ng/mL', loinc: '2276-4', specialties: ['family_medicine', 'internal_medicine'] },
  { code: 'vitamin_d', en: 'Vitamin D (25-OH)', enSentence: 'vitamin D', ar: 'فيتامين د (25-OH)', arSentence: 'فيتامين د', unit: 'ng/mL', loinc: '62292-8', specialties: ['family_medicine', 'internal_medicine'] },
  { code: 'vitamin_b12', en: 'Vitamin B12', enSentence: 'vitamin B12', ar: 'فيتامين ب12', arSentence: 'فيتامين ب12', unit: 'pg/mL', loinc: '2132-9', specialties: ['family_medicine', 'internal_medicine'] },
  { code: 'creatinine', en: 'Creatinine', enSentence: 'creatinine', ar: 'الكرياتينين', arSentence: 'الكرياتينين', unit: 'mg/dL', loinc: '2160-0', specialties: ['nephrology', 'internal_medicine'] },
  { code: 'egfr', en: 'eGFR', enSentence: 'eGFR', ar: 'معدل الترشيح الكبيبي المقدر (eGFR)', arSentence: 'معدل الترشيح الكبيبي المقدر', unit: 'mL/min/1.73m²', loinc: '98979-8', specialties: ['nephrology', 'internal_medicine'] },
  { code: 'urea', en: 'Urea', enSentence: 'urea', ar: 'اليوريا', arSentence: 'اليوريا', unit: 'mg/dL', loinc: '3094-0', specialties: ['nephrology', 'internal_medicine'] },
  { code: 'alt', en: 'ALT', enSentence: 'ALT', ar: 'إنزيم الكبد ALT', arSentence: 'إنزيم الكبد ALT', unit: 'U/L', loinc: '1742-6', specialties: ['internal_medicine', 'gastroenterology'] },
  { code: 'ast', en: 'AST', enSentence: 'AST', ar: 'إنزيم الكبد AST', arSentence: 'إنزيم الكبد AST', unit: 'U/L', loinc: '1920-8', specialties: ['internal_medicine', 'gastroenterology'] },
  { code: 'cholesterol_total', en: 'Total cholesterol', enSentence: 'total cholesterol', ar: 'الكوليسترول الكلي', arSentence: 'الكوليسترول الكلي', unit: 'mg/dL', loinc: '2093-3', specialties: ['family_medicine', 'cardiology'] },
  { code: 'ldl', en: 'LDL cholesterol', enSentence: 'LDL cholesterol', ar: 'الكوليسترول الضار (LDL)', arSentence: 'الكوليسترول الضار', unit: 'mg/dL', loinc: '13457-7', specialties: ['family_medicine', 'cardiology'] },
  { code: 'hdl', en: 'HDL cholesterol', enSentence: 'HDL cholesterol', ar: 'الكوليسترول النافع (HDL)', arSentence: 'الكوليسترول النافع', unit: 'mg/dL', loinc: '2085-9', specialties: ['family_medicine', 'cardiology'] },
  { code: 'triglycerides', en: 'Triglycerides', enSentence: 'triglycerides', ar: 'الدهون الثلاثية', arSentence: 'الدهون الثلاثية', unit: 'mg/dL', loinc: '2571-8', specialties: ['family_medicine', 'internal_medicine'] },
  { code: 'potassium', en: 'Potassium', enSentence: 'potassium', ar: 'البوتاسيوم', arSentence: 'البوتاسيوم', unit: 'mmol/L', loinc: '2823-3', specialties: ['internal_medicine', 'nephrology'] },
  { code: 'sodium', en: 'Sodium', enSentence: 'sodium', ar: 'الصوديوم', arSentence: 'الصوديوم', unit: 'mmol/L', loinc: '2951-2', specialties: ['internal_medicine', 'nephrology'] },
  { code: 'crp', en: 'CRP', enSentence: 'CRP', ar: 'البروتين التفاعلي سي (CRP)', arSentence: 'البروتين التفاعلي سي', unit: 'mg/L', loinc: '1988-5', specialties: ['internal_medicine', 'family_medicine'] },
]

const BY_CODE = new Map(ANALYTES.map((a) => [a.code, a]))

export function analyteByCode(code: string | null | undefined): Analyte | undefined {
  return code ? BY_CODE.get(code) : undefined
}

/**
 * A wide physiological sanity range per test, to refuse a typing error (a value that
 * cannot be real), NOT a reference range: the laboratory's own printed range is the only
 * range a result is shown against. The same numbers as `CATALOG` in
 * supabase/functions/_shared/labs/read.ts (a test keeps them in step).
 */
export const PLAUSIBLE: Record<string, [number, number]> = {
  hba1c: [2, 25],
  glucose_fasting: [10, 1500],
  tsh: [0, 500],
  free_t4: [0, 300],
  hemoglobin: [1, 260],
  wbc: [0, 500],
  platelets: [0, 3000],
  ferritin: [0, 100000],
  vitamin_d: [0, 600],
  vitamin_b12: [0, 20000],
  creatinine: [0, 3000],
  egfr: [0, 250],
  urea: [0, 500],
  alt: [0, 20000],
  ast: [0, 20000],
  cholesterol_total: [0, 2000],
  ldl: [0, 1500],
  hdl: [0, 500],
  triglycerides: [0, 20000],
  potassium: [0.5, 15],
  sodium: [80, 220],
  crp: [0, 1000],
}

/**
 * The units laboratories commonly print for each test, most common first (founder, 20 Dec 2026:
 * "Let's just add a drop list of most commonly used units to make it easier"). The first is the
 * catalog's `unit`; the person can still type another ("Other unit"). Choosing from the list also
 * keeps the unit written the same way each time, which a trend needs (it joins identical units only).
 *
 * The first unit is checked against PLAUSIBLE; every other unit carries its own wide sanity range
 * in that unit (a typing-error guard, never a reference range). Values are never converted.
 */
export const UNIT_CHOICES: Record<string, { unit: string; range?: [number, number] }[]> = {
  hba1c: [{ unit: '%' }, { unit: 'mmol/mol', range: [0, 250] }],
  glucose_fasting: [{ unit: 'mg/dL' }, { unit: 'mmol/L', range: [0.5, 85] }],
  tsh: [{ unit: 'mIU/L' }, { unit: 'µIU/mL', range: [0, 500] }],
  free_t4: [{ unit: 'pmol/L' }, { unit: 'ng/dL', range: [0, 25] }],
  hemoglobin: [{ unit: 'g/dL' }, { unit: 'g/L', range: [10, 260] }],
  wbc: [{ unit: '10^3/µL' }, { unit: '10^9/L', range: [0, 500] }],
  platelets: [{ unit: '10^3/µL' }, { unit: '10^9/L', range: [0, 3000] }],
  ferritin: [{ unit: 'ng/mL' }, { unit: 'µg/L', range: [0, 100000] }],
  vitamin_d: [{ unit: 'ng/mL' }, { unit: 'nmol/L', range: [0, 1500] }],
  vitamin_b12: [{ unit: 'pg/mL' }, { unit: 'pmol/L', range: [0, 15000] }],
  creatinine: [{ unit: 'mg/dL' }, { unit: 'µmol/L', range: [0, 3000] }],
  egfr: [{ unit: 'mL/min/1.73m²' }],
  urea: [{ unit: 'mg/dL' }, { unit: 'mmol/L', range: [0, 180] }],
  alt: [{ unit: 'U/L' }, { unit: 'IU/L', range: [0, 20000] }],
  ast: [{ unit: 'U/L' }, { unit: 'IU/L', range: [0, 20000] }],
  cholesterol_total: [{ unit: 'mg/dL' }, { unit: 'mmol/L', range: [0, 52] }],
  ldl: [{ unit: 'mg/dL' }, { unit: 'mmol/L', range: [0, 40] }],
  hdl: [{ unit: 'mg/dL' }, { unit: 'mmol/L', range: [0, 13] }],
  triglycerides: [{ unit: 'mg/dL' }, { unit: 'mmol/L', range: [0, 230] }],
  potassium: [{ unit: 'mmol/L' }, { unit: 'mEq/L', range: [0.5, 15] }],
  sodium: [{ unit: 'mmol/L' }, { unit: 'mEq/L', range: [80, 220] }],
  crp: [{ unit: 'mg/L' }, { unit: 'mg/dL', range: [0, 100] }],
}

/** The listed units for a test, most common first (empty for a test outside the catalog). */
export function unitsFor(code: string): string[] {
  return (UNIT_CHOICES[code] ?? []).map((u) => u.unit)
}

/**
 * The sanity range for a value of this test in this unit, or null when there is none to apply
 * (a test outside the catalog, or a unit typed by hand: nothing is known about it).
 */
export function plausibleFor(code: string, unit: string): [number, number] | null {
  const list = UNIT_CHOICES[code]
  if (!list) return null
  const i = list.findIndex((u) => u.unit === unit.trim())
  if (i < 0) return null
  return i === 0 ? PLAUSIBLE[code] ?? null : list[i].range ?? null
}

/** The code saved for a test outside the catalog, from its printed name. */
export function otherCode(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48)
  return `other:${slug || 'test'}`
}
