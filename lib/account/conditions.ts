/**
 * Health conditions — display labels, assisted search and the diabetes check.
 *
 * The option's English `name` (CONDITIONS in
 * supabase/functions/_shared/review/conditions.ts) is what is SAVED in
 * `patients.chronic_illnesses`, so it never changes. The person sees a plain-language label in the app language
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
const SUGAR = ['sugar', 'glucose', 'diabetic', 'diabetes', 'insulin', 'dm', 'سكر', 'السكر', 'السكري', 'انسولين']
const THYROID = ['thyroid', 'غدة', 'الغدة', 'درقية', 'الدرقية']
const JOINTS = ['arthritis', 'joint', 'joints', 'مفاصل', 'المفاصل']
const CANCER = ['cancer', 'tumor', 'tumour', 'oncology', 'ورم', 'سرطان', 'السرطان']
const SYNONYMS: Record<string, string[]> = {
  type_1_diabetes: [...SUGAR, 'type 1', 't1d', 'النوع الاول'],
  type_2_diabetes: [...SUGAR, 'type 2', 't2d', 'النوع الثاني'],
  prediabetes: ['pre diabetes', 'pre-diabetes', 'borderline sugar', 'مقدمات'],
  hypertension: ['blood pressure', 'high blood pressure', 'bp', 'htn', 'pressure', 'ضغط', 'الضغط', 'ضغط الدم'],
  heart_failure: ['heart', 'cardiac', 'hf', 'قلب', 'القلب', 'ضعف القلب'],
  coronary_artery_disease: ['heart', 'cardiac', 'cad', 'angina', 'coronary', 'قلب', 'القلب', 'شرايين', 'الشرايين'],
  atrial_fibrillation: ['heart', 'af', 'afib', 'irregular heartbeat', 'arrhythmia', 'قلب', 'رجفان', 'عدم انتظام'],
  previous_heart_attack: ['heart', 'heart attack', 'mi', 'myocardial infarction', 'قلب', 'جلطة قلبية', 'نوبة'],
  high_cholesterol: ['cholesterol', 'lipids', 'dyslipidemia', 'triglycerides', 'fats', 'كوليسترول', 'الكوليسترول', 'دهون', 'الدهون'],
  obesity: ['weight', 'overweight', 'وزن', 'الوزن', 'سمنة'],
  hypothyroidism: [...THYROID, 'underactive thyroid', 'hypo', 'خمول'],
  hyperthyroidism: [...THYROID, 'overactive thyroid', 'hyper', 'فرط'],
  thyroidectomy: [...THYROID, 'thyroid removed', 'surgery', 'استئصال'],
  chronic_kidney_disease: ['kidney', 'kidneys', 'renal', 'ckd', 'كلى', 'الكلى', 'كلية'],
  dialysis: ['kidney', 'renal', 'hemodialysis', 'haemodialysis', 'peritoneal', 'غسيل', 'غسيل الكلى', 'كلى', 'الكلى'],
  gestational_diabetes: ['pregnancy', 'gdm', 'حمل', 'سكر'],
  previous_gestational_diabetes: ['pregnancy', 'gdm', 'حمل', 'سكر'],
  insulin_resistance: ['insulin', 'انسولين', 'سكر'],
  heart_valve_disease: ['heart', 'valve', 'قلب', 'القلب', 'صمام'],
  atrial_flutter: ['heart', 'flutter', 'arrhythmia', 'قلب', 'رفرفة'],
  cardiomyopathy: ['heart', 'cardiac', 'قلب', 'القلب'],
  previous_cardiac_arrest: ['heart', 'cardiac', 'قلب', 'القلب'],
  coronary_artery_bypass_surgery_cabg: ['heart', 'bypass', 'surgery', 'قلب', 'القلب', 'عملية'],
  coronary_stent_placement: ['heart', 'stent', 'قلب', 'القلب', 'دعامة'],
  pacemaker_implantation: ['heart', 'pacemaker', 'قلب', 'القلب', 'منظم'],
  hyperparathyroidism: ['parathyroid', 'calcium', 'جارات الدرقية', 'كالسيوم'],
  hypoparathyroidism: ['parathyroid', 'calcium', 'جارات الدرقية', 'كالسيوم'],
  adrenal_insufficiency: ['adrenal', 'addison', 'كظرية'],
  adhd: ['attention', 'hyperactivity', 'انتباه', 'فرط الحركة'],
  obsessive_compulsive_disorder_ocd: ['mental health', 'نفسي', 'وسواس'],
  schizophrenia: ['mental health', 'نفسي'],
  chronic_insomnia: ['sleep', 'النوم', 'ارق'],
  chronic_urticaria: ['skin', 'hives', 'rash', 'جلد', 'حساسية'],
  eczema: ['skin', 'dermatitis', 'جلد', 'اكزيما'],
  sj_gren_s_syndrome: ['sjogren', 'dry eyes', 'dry mouth', 'جفاف'],
  chronic_pancreatitis: ['pancreas', 'البنكرياس', 'بنكرياس'],
  benign_prostatic_hyperplasia_bph: ['prostate', 'بروستاتا', 'البروستاتا'],
  organ_transplant: ['transplant', 'kidney', 'liver', 'زراعة'],
  bariatric_surgery: ['weight', 'sleeve', 'gastric bypass', 'وزن', 'تكميم', 'عملية'],
  previous_amputation: ['amputation', 'limb', 'بتر'],
  splenectomy: ['spleen', 'طحال'],
  kidney_stones: ['kidney', 'stones', 'كلى', 'الكلى', 'حصى'],
  copd: ['lung', 'lungs', 'breathing', 'emphysema', 'bronchitis', 'رئة', 'الرئة', 'تنفس', 'انسداد'],
  asthma: ['breathing', 'inhaler', 'wheeze', 'ربو', 'تنفس', 'بخاخ'],
  iron_deficiency_anemia: ['anemia', 'anaemia', 'iron', 'فقر الدم', 'انيميا', 'حديد'],
  sickle_cell_disease: ['anemia', 'sickle', 'فقر الدم', 'انيميا', 'منجلي'],
  thalassemia: ['anemia', 'فقر الدم', 'انيميا'],
  g6pd_deficiency: ['anemia', 'favism', 'g6pd', 'فول', 'انيميا'],
  stroke_history: ['stroke', 'cva', 'جلطة', 'سكتة', 'جلطه', 'جلطة دماغية'],
  previous_blood_clot: ['clot', 'dvt', 'pe', 'thrombosis', 'embolism', 'جلطة', 'جلطه'],
  dementia: ['memory', 'ذاكرة', 'الذاكرة', 'خرف'],
  alzheimer_s_disease: ['memory', 'alzheimer', 'alzheimers', 'dementia', 'ذاكرة', 'الذاكرة', 'زهايمر', 'خرف'],
  parkinson_s: ['parkinson', 'parkinsons', 'tremor', 'رعاش', 'باركنسون'],
  depression: ['mood', 'sad', 'mental health', 'مزاج', 'نفسي', 'اكتئاب'],
  anxiety: ['worry', 'stress', 'panic', 'mental health', 'قلق', 'توتر', 'نفسي'],
  osteoporosis: ['bone', 'bones', 'brittle', 'عظام', 'العظام', 'هشاشة'],
  rheumatoid_arthritis: [...JOINTS, 'rheumatoid', 'ra', 'روماتيزم', 'روماتويد'],
  osteoarthritis: [...JOINTS, 'oa', 'wear and tear', 'knee', 'خشونة', 'الركبة'],
  psoriatic_arthritis: [...JOINTS, 'psoriasis', 'صدفية'],
  gout: [...JOINTS, 'uric acid', 'نقرس', 'يوريك'],
  crohn_s_disease: ['bowel', 'ibd', 'crohn', 'crohns', 'امعاء', 'الامعاء', 'كرون'],
  ulcerative_colitis: ['bowel', 'ibd', 'colitis', 'colon', 'امعاء', 'قولون', 'القولون'],
  irritable_bowel_syndrome: ['bowel', 'ibs', 'colon', 'قولون', 'القولون'],
  active_cancer: [...CANCER, 'chemotherapy', 'chemo', 'كيماوي'],
  previous_cancer: [...CANCER, 'past cancer', 'cancer history', 'remission', 'سابق'],
  polycystic_ovary_syndrome: ['pcos', 'ovary', 'ovaries', 'cysts', 'مبايض', 'المبايض', 'تكيس'],
  endometriosis: ['endo', 'uterus', 'period pain', 'رحم', 'الرحم', 'بطانة'],
  epilepsy: ['seizure', 'seizures', 'fits', 'صرع', 'نوبات', 'تشنج'],
  multiple_sclerosis: ['ms', 'تصلب'],
  hemophilia: ['bleeding', 'haemophilia', 'نزيف', 'سيولة'],
  fatty_liver_disease: ['liver', 'كبد', 'الكبد'],
  liver_cirrhosis: ['liver', 'cirrhosis', 'كبد', 'الكبد', 'تليف'],
  chronic_hepatitis_b: ['liver', 'hepatitis', 'hbv', 'كبد', 'الكبد', 'التهاب الكبد'],
  chronic_hepatitis_c: ['liver', 'hepatitis', 'hcv', 'كبد', 'الكبد', 'التهاب الكبد'],
  gastroesophageal_reflux_disease: ['reflux', 'heartburn', 'gerd', 'acid', 'حموضة', 'ارتجاع'],
  vitamin_d_deficiency: ['vitamin', 'فيتامين'],
  vitamin_b12_deficiency: ['vitamin', 'b12', 'فيتامين'],
  sleep_apnea: ['snoring', 'sleep', 'شخير', 'النوم'],
}

import { normalizeSearch } from './search'
export { normalizeSearch }

/** Does a condition option match what the person typed? */
export function conditionMatches(name: string, query: string): boolean {
  const q = normalizeSearch(query)
  if (!q) return true
  const slug = conditionSlug(name)
  const haystack = [name, conditionLabel(name), ...(SYNONYMS[slug] ?? [])].map(normalizeSearch)
  return haystack.some((h) => h.includes(q) || (q.length >= 3 && q.includes(h)))
}

/**
 * The ONE option a typed phrase names exactly: its saved name or its label. Everyday words
 * ("cholesterol", "sugar") only help the search, the person picks; free text never becomes a
 * diagnosis by itself (founder's list review, 6 Dec 2026: explicit approved aliases only).
 */
export function exactCondition<T extends { name: string }>(options: readonly T[], text: string): T | null {
  const q = normalizeSearch(text)
  if (!q) return null
  const hits = options.filter((o) => [o.name, conditionLabel(o.name)].some((h) => normalizeSearch(h) === q))
  return hits.length === 1 ? hits[0] : null
}

/** Diabetes picked from the list, or written in "Other". */
const DIABETES = new Set(['diabetes', 'type_1_diabetes', 'type_2_diabetes'])
export function hasDiabetes(conditions: string[] = [], other: string[] = []): boolean {
  if (conditions.some((c) => DIABETES.has(conditionSlug(c)))) return true
  return other.some((o) => /diabet|sugar|سكر/i.test(normalizeSearch(o)))
}
