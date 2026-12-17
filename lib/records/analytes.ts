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

/** The code saved for a test outside the catalog, from its printed name. */
export function otherCode(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48)
  return `other:${slug || 'test'}`
}
