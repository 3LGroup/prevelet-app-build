/**
 * The laboratory test catalog for Lab Results (File 04 §07, File 06 §6).
 *
 * Pure data, no app imports — the lab template, its tests and the manual
 * entry form all read it. The `lab-extract` Edge Function keeps a hand-ported
 * copy of the code/alias table (KEEP IN SYNC with this file).
 *
 * `specialties` is ordered by relevance and feeds "Who to Consult" — it maps a
 * test to the kind of clinician who usually reviews it, never to a diagnosis.
 * `plausible` is a wide physiological sanity range used to reject values that
 * cannot be real (an extraction or typing error), NOT a reference range: the
 * laboratory's own printed range is the only range a result is judged against.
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
  /** [min, max] a real result could ever take, across common units. */
  plausible: [number, number]
  /** Lower-case names a printed report may use (extraction mapping). */
  aliases: string[]
}

export const ANALYTES: Analyte[] = [
  { code: 'hba1c', en: 'HbA1c', enSentence: 'HbA1c', ar: 'الهيموغلوبين السكري (HbA1c)', arSentence: 'الهيموغلوبين السكري', unit: '%', loinc: '4548-4', specialties: ['endocrinology', 'family_medicine'], plausible: [2, 25], aliases: ['hba1c', 'hb a1c', 'a1c', 'hemoglobin a1c', 'haemoglobin a1c', 'glycated hemoglobin', 'glycated haemoglobin', 'glycosylated hemoglobin', 'glycosylated haemoglobin'] },
  { code: 'glucose_fasting', en: 'Fasting glucose', enSentence: 'fasting glucose', ar: 'سكر الدم الصائم', arSentence: 'سكر الدم الصائم', unit: 'mg/dL', loinc: '1558-6', specialties: ['endocrinology', 'family_medicine'], plausible: [10, 1500], aliases: ['fasting glucose', 'fasting blood glucose', 'fasting blood sugar', 'fbs', 'fbg', 'glucose fasting', 'glucose, fasting', 'fasting plasma glucose', 'fpg'] },
  { code: 'tsh', en: 'TSH', enSentence: 'TSH', ar: 'الهرمون المنبه للغدة الدرقية (TSH)', arSentence: 'الهرمون المنبه للغدة الدرقية', unit: 'mIU/L', loinc: '3016-3', specialties: ['endocrinology'], plausible: [0, 500], aliases: ['tsh', 'thyroid stimulating hormone', 'thyrotropin', 'tsh (thyroid stimulating hormone)'] },
  { code: 'free_t4', en: 'Free T4', enSentence: 'free T4', ar: 'هرمون الثايروكسين الحر (Free T4)', arSentence: 'هرمون الثايروكسين الحر', unit: 'pmol/L', loinc: '14920-3', specialties: ['endocrinology'], plausible: [0, 300], aliases: ['free t4', 'ft4', 'free thyroxine', 't4 free', 'thyroxine free', 'thyroxine (t4) free'] },
  { code: 'hemoglobin', en: 'Hemoglobin', enSentence: 'hemoglobin', ar: 'الهيموغلوبين', arSentence: 'الهيموغلوبين', unit: 'g/dL', loinc: '718-7', specialties: ['internal_medicine', 'hematology'], plausible: [1, 260], aliases: ['hemoglobin', 'haemoglobin', 'hgb', 'hb'] },
  { code: 'wbc', en: 'White blood cells (WBC)', enSentence: 'white blood cell count', ar: 'كريات الدم البيضاء (WBC)', arSentence: 'عدد كريات الدم البيضاء', unit: '10^3/µL', loinc: '6690-2', specialties: ['internal_medicine', 'hematology'], plausible: [0, 500], aliases: ['wbc', 'white blood cells', 'white blood cell count', 'white cell count', 'leukocytes', 'leucocytes', 'total leukocyte count', 'tlc'] },
  { code: 'platelets', en: 'Platelets', enSentence: 'platelet count', ar: 'الصفائح الدموية', arSentence: 'عدد الصفائح الدموية', unit: '10^3/µL', loinc: '777-3', specialties: ['hematology', 'internal_medicine'], plausible: [0, 3000], aliases: ['platelets', 'platelet count', 'plt', 'thrombocytes'] },
  { code: 'ferritin', en: 'Ferritin', enSentence: 'ferritin', ar: 'الفيريتين (مخزون الحديد)', arSentence: 'الفيريتين', unit: 'ng/mL', loinc: '2276-4', specialties: ['family_medicine', 'internal_medicine'], plausible: [0, 100000], aliases: ['ferritin', 'serum ferritin', 's. ferritin'] },
  { code: 'vitamin_d', en: 'Vitamin D (25-OH)', enSentence: 'vitamin D', ar: 'فيتامين د (25-OH)', arSentence: 'فيتامين د', unit: 'ng/mL', loinc: '62292-8', specialties: ['family_medicine', 'internal_medicine'], plausible: [0, 600], aliases: ['vitamin d', 'vit d', '25-oh vitamin d', '25 oh vitamin d', '25-hydroxyvitamin d', '25-hydroxy vitamin d', 'vitamin d (25-oh)', 'vitamin d total', 'vitamin d3', 'cholecalciferol'] },
  { code: 'vitamin_b12', en: 'Vitamin B12', enSentence: 'vitamin B12', ar: 'فيتامين ب12', arSentence: 'فيتامين ب12', unit: 'pg/mL', loinc: '2132-9', specialties: ['family_medicine', 'internal_medicine'], plausible: [0, 20000], aliases: ['vitamin b12', 'vit b12', 'b12', 'cobalamin', 'cyanocobalamin'] },
  { code: 'creatinine', en: 'Creatinine', enSentence: 'creatinine', ar: 'الكرياتينين', arSentence: 'الكرياتينين', unit: 'mg/dL', loinc: '2160-0', specialties: ['nephrology', 'internal_medicine'], plausible: [0, 3000], aliases: ['creatinine', 'serum creatinine', 's. creatinine', 'creat'] },
  { code: 'egfr', en: 'eGFR', enSentence: 'eGFR', ar: 'معدل الترشيح الكبيبي المقدّر (eGFR)', arSentence: 'معدل الترشيح الكبيبي المقدّر', unit: 'mL/min/1.73m²', loinc: '98979-8', specialties: ['nephrology', 'internal_medicine'], plausible: [0, 250], aliases: ['egfr', 'estimated gfr', 'gfr', 'estimated glomerular filtration rate', 'egfr (ckd-epi)'] },
  { code: 'urea', en: 'Urea (BUN)', enSentence: 'urea', ar: 'اليوريا (BUN)', arSentence: 'اليوريا', unit: 'mg/dL', loinc: '3094-0', specialties: ['nephrology', 'internal_medicine'], plausible: [0, 500], aliases: ['urea', 'bun', 'blood urea nitrogen', 'urea nitrogen', 'serum urea', 'blood urea'] },
  { code: 'alt', en: 'ALT', enSentence: 'ALT', ar: 'إنزيم الكبد ALT', arSentence: 'إنزيم الكبد ALT', unit: 'U/L', loinc: '1742-6', specialties: ['internal_medicine', 'gastroenterology'], plausible: [0, 20000], aliases: ['alt', 'sgpt', 'alanine aminotransferase', 'alanine transaminase', 'alt (sgpt)'] },
  { code: 'ast', en: 'AST', enSentence: 'AST', ar: 'إنزيم الكبد AST', arSentence: 'إنزيم الكبد AST', unit: 'U/L', loinc: '1920-8', specialties: ['internal_medicine', 'gastroenterology'], plausible: [0, 20000], aliases: ['ast', 'sgot', 'aspartate aminotransferase', 'aspartate transaminase', 'ast (sgot)'] },
  { code: 'cholesterol_total', en: 'Total cholesterol', enSentence: 'total cholesterol', ar: 'الكوليسترول الكلي', arSentence: 'الكوليسترول الكلي', unit: 'mg/dL', loinc: '2093-3', specialties: ['family_medicine', 'cardiology'], plausible: [0, 2000], aliases: ['total cholesterol', 'cholesterol', 'cholesterol total', 'cholesterol, total', 't. cholesterol'] },
  { code: 'ldl', en: 'LDL cholesterol', enSentence: 'LDL cholesterol', ar: 'الكوليسترول الضار (LDL)', arSentence: 'الكوليسترول الضار', unit: 'mg/dL', loinc: '13457-7', specialties: ['family_medicine', 'cardiology'], plausible: [0, 1500], aliases: ['ldl', 'ldl cholesterol', 'ldl-c', 'ldl-cholesterol', 'low density lipoprotein', 'ldl cholesterol (calculated)', 'ldl (calculated)'] },
  { code: 'hdl', en: 'HDL cholesterol', enSentence: 'HDL cholesterol', ar: 'الكوليسترول النافع (HDL)', arSentence: 'الكوليسترول النافع', unit: 'mg/dL', loinc: '2085-9', specialties: ['family_medicine', 'cardiology'], plausible: [0, 500], aliases: ['hdl', 'hdl cholesterol', 'hdl-c', 'hdl-cholesterol', 'high density lipoprotein'] },
  { code: 'triglycerides', en: 'Triglycerides', enSentence: 'triglycerides', ar: 'الدهون الثلاثية', arSentence: 'الدهون الثلاثية', unit: 'mg/dL', loinc: '2571-8', specialties: ['family_medicine', 'internal_medicine'], plausible: [0, 20000], aliases: ['triglycerides', 'triglyceride', 'tg', 'trigs'] },
  { code: 'potassium', en: 'Potassium', enSentence: 'potassium', ar: 'البوتاسيوم', arSentence: 'البوتاسيوم', unit: 'mmol/L', loinc: '2823-3', specialties: ['internal_medicine', 'nephrology'], plausible: [0.5, 15], aliases: ['potassium', 'k', 'k+', 'serum potassium', 's. potassium'] },
  { code: 'sodium', en: 'Sodium', enSentence: 'sodium', ar: 'الصوديوم', arSentence: 'الصوديوم', unit: 'mmol/L', loinc: '2951-2', specialties: ['internal_medicine', 'nephrology'], plausible: [80, 220], aliases: ['sodium', 'na', 'na+', 'serum sodium', 's. sodium'] },
  { code: 'crp', en: 'CRP', enSentence: 'CRP', ar: 'البروتين التفاعلي سي (CRP)', arSentence: 'البروتين التفاعلي سي', unit: 'mg/L', loinc: '1988-5', specialties: ['internal_medicine', 'family_medicine'], plausible: [0, 1000], aliases: ['crp', 'c-reactive protein', 'c reactive protein', 'hs-crp', 'hscrp', 'high sensitivity crp'] },
]

const BY_CODE = new Map(ANALYTES.map((a) => [a.code, a]))

export function analyteByCode(code: string | null | undefined): Analyte | undefined {
  return code ? BY_CODE.get(code) : undefined
}

/** Fold a printed test name for matching: lower case, single spaces, no trailing colon. */
export function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[\s ]+/g, ' ').replace(/[:*]+$/g, '').trim()
}

/** The catalog test a printed name refers to, or undefined when unsure. */
export function matchAnalyte(name: string): Analyte | undefined {
  const n = normalizeName(name)
  if (!n) return undefined
  for (const a of ANALYTES) if (a.aliases.includes(n) || normalizeName(a.en) === n) return a
  // "Vitamin D, 25-Hydroxy (Total)" → strip parentheticals and punctuation, try again.
  const loose = n.replace(/\([^)]*\)/g, ' ').replace(/[,;]/g, ' ').replace(/\s+/g, ' ').trim()
  for (const a of ANALYTES) if (a.aliases.includes(loose)) return a
  return undefined
}

/** A stable code for a test that is not in the catalog: 'other:free-t3'. */
export function otherCode(name: string): string {
  const slug = normalizeName(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48)
  return `other:${slug || 'test'}`
}
