/**
 * The health-condition list, ONE place for the app (the picker) and the server (the Monthly Health
 * Review routing). What is SAVED in `patients.chronic_illnesses` is the option's English `name`; the
 * person sees `acct.cond_<slug>` (lib/strings/account.ts) in the app language.
 *
 * Founder's answers, 6 Dec 2026 (BUILD_PLAN question 1), and her list review the same day
 * ("Medical Conditions List, Review & Required Updates"):
 *  - every condition is specific; no generic Heart Disease, Kidney Disease, Thyroid Disease,
 *    Arthritis or Anemia;
 *  - the list goes beyond the 30 review pathways, but only those 30 activate review questions;
 *  - previous conditions, Previous Cancer included, are medical history and activate nothing;
 *  - "Other" takes free text (`other_conditions`), which activates nothing either;
 *  - Dialysis is on the list (DIA), the same fact as the `patients.dialysis` switch
 *    (`withDialysis`), and replaces CKD when both are registered (routing.precedence);
 *  - saved names never change: a corrected wording is a new label (lib/strings/account.ts),
 *    and an ambiguous legacy entry is never remapped (Enlarged Prostate stays as saved).
 *
 * Master spec 04.03: an exact name-to-module dictionary, no fuzzy or free-text inference. Any name
 * that is not a pathway is stored in the profile only (routing.record_only, unsupported_alias_policy
 * STORE_PROFILE_ONLY; NO_INFERENCE): generic names saved before this list, anything typed, and
 * every "other" or "history" option.
 */

export type ConditionGroup = 'condition' | 'history'

export interface ConditionOption {
  /** Saved in patients.chronic_illnesses; never changes once people have it. */
  name: string
  group: ConditionGroup
  /** The review module it activates (configuration `modules[].module_id`), if it is one of the 30. */
  module?: string
}

/** The list's Dialysis option; `patients.dialysis` says the same thing (withDialysis). */
export const DIALYSIS = 'Dialysis'

const c = (name: string, module?: string): ConditionOption => ({ name, group: 'condition', module })
const h = (name: string): ConditionOption => ({ name, group: 'history' })

/** What the picker offers. Order does not matter: the app sorts by label. */
export const CONDITIONS: readonly ConditionOption[] = [
  // The 30 review pathways, 33 options (configuration `modules`; DM, MH and DEM group two names
  // each, routing.groupings).
  c('Type 1 Diabetes', 'DM'), c('Type 2 Diabetes', 'DM'),
  c('Hypertension', 'HTN'),
  c('Heart Failure', 'HF'),
  c('Coronary Artery Disease', 'CAD'),
  c('Atrial Fibrillation', 'AF'),
  c('Obesity', 'OBS'),
  c('High Cholesterol', 'DLP'),
  c('Hypothyroidism', 'HYPO'),
  c('Hyperthyroidism', 'HYPER'),
  c('Chronic Kidney Disease', 'CKD'),
  c(DIALYSIS, 'DIA'),
  c('Asthma', 'AST'),
  c('COPD', 'COPD'),
  c('Iron Deficiency Anemia', 'IDA'),
  c('Sickle Cell Disease', 'SCD'),
  c('Thalassemia', 'BTM'),
  c('Hemophilia', 'HEM'),
  c('Depression', 'MH'), c('Anxiety', 'MH'),
  c('Dementia', 'DEM'), c("Alzheimer's Disease", 'DEM'),
  c('Multiple Sclerosis', 'MS'),
  c('Epilepsy', 'EPI'),
  c("Parkinson's", 'PD'),
  c('Rheumatoid Arthritis', 'RA'),
  c('Osteoarthritis', 'OA'),
  c('Osteoporosis', 'OST'),
  c("Crohn's Disease", 'CD'),
  c('Ulcerative Colitis', 'UC'),
  c('Active Cancer', 'CAN'),
  c('Polycystic Ovary Syndrome', 'PCOS'),
  c('Endometriosis', 'ENDO'),

  // Other specific diagnoses: recorded, no review questions.
  c('Prediabetes'),
  c('Gout'),
  c('Fatty Liver Disease'), c('Liver Cirrhosis'), c('Chronic Hepatitis B'), c('Chronic Hepatitis C'),
  c('Gastroesophageal Reflux Disease'), c('Irritable Bowel Syndrome'), c('Celiac Disease'),
  c('Peripheral Artery Disease'), c('Pulmonary Hypertension'), c('Varicose Veins'),
  c('Bronchiectasis'), c('Pulmonary Fibrosis'), c('Sleep Apnea'),
  c('Migraine'), c('Peripheral Neuropathy'), c('Bipolar Disorder'),
  c('Systemic Lupus Erythematosus'), c('Psoriasis'), c('Psoriatic Arthritis'), c('Ankylosing Spondylitis'),
  c('Fibromyalgia'), c('Chronic Back Pain'),
  c('G6PD Deficiency'), c('Vitamin D Deficiency'), c('Vitamin B12 Deficiency'),
  c('Kidney Stones'), c('Urinary Incontinence'),
  c('Glaucoma'), c('Cataract'), c('Macular Degeneration'), c('Vision Loss'), c('Hearing Loss'),
  // Her review, 6 Dec 2026 (section 03).
  c('Gestational Diabetes'), c('Insulin Resistance'),
  c('Heart Valve Disease'), c('Atrial Flutter'), c('Cardiomyopathy'),
  c('Adrenal Insufficiency'), c('Hyperparathyroidism'), c('Hypoparathyroidism'),
  c('ADHD'), c('Obsessive Compulsive Disorder (OCD)'), c('Schizophrenia'), c('Chronic Insomnia'),
  c('Chronic Urticaria'), c('Eczema'), c("Sjögren's Syndrome"),
  c('Chronic Pancreatitis'), c('Benign Prostatic Hyperplasia (BPH)'),

  // Medical history (previous conditions): recorded, no review questions.
  h('Previous Cancer'),
  h('Stroke History'),
  h('Previous Heart Attack'),
  h('Previous Blood Clot'),
  h('Thyroidectomy'),
  // Her review, 6 Dec 2026 (section 04): medical and surgical history.
  h('Previous Gestational Diabetes'),
  h('Previous Cardiac Arrest'),
  h('Coronary Artery Bypass Surgery (CABG)'),
  h('Coronary Stent Placement'),
  h('Pacemaker Implantation'),
  h('Organ Transplant'),
  h('Bariatric Surgery'),
  h('Previous Amputation'),
  h('Splenectomy'),
]

/**
 * Names that left the list but stay on profiles as saved, record-only, with their own label:
 * Enlarged Prostate (her review: Benign Prostatic Hyperplasia is the specific option and is not
 * an automatic replacement for it).
 */
export const RETIRED_SPECIFIC = new Set(['Enlarged Prostate'])

/**
 * Generic names offered before 6 Dec 2026. No longer in the list, but still on some profiles: they
 * show with their old label and stay record-only until the person picks the specific condition.
 */
export const RETIRED_GENERIC = new Set([
  'Heart Disease', 'Kidney Disease', 'Thyroid Disease', 'Arthritis', 'Anemia', 'Cancer', 'Liver Disease', 'Diabetes',
])

const BY_NAME = new Map(CONDITIONS.map((o) => [o.name, o]))

/** Name → review module, the 30 pathways only (exact names, 04.03). */
export const CONDITION_MODULE: Readonly<Record<string, string>> = Object.fromEntries(
  CONDITIONS.filter((o) => o.module).map((o) => [o.name, o.module!]),
)

export const conditionOption = (name: string): ConditionOption | undefined => BY_NAME.get(name.trim())
export const isHistoryCondition = (name: string) => conditionOption(name)?.group === 'history'

/** The condition list with Dialysis in or out, to match the dialysis switch. */
export function withDialysis(conditions: readonly string[] | null | undefined, on: boolean): string[] {
  const rest = (conditions ?? []).filter((n) => n !== DIALYSIS)
  return on ? [...rest, DIALYSIS] : rest
}

export interface ConditionRouting { modules: string[]; recordOnly: string[] }

/**
 * The review modules a profile activates. Everything else is record-only; nothing blocks the
 * review any more (no supported condition → the general and preventive questions, 04.02).
 */
export function modulesFor(conditions: readonly string[] | null | undefined, dialysis = false): ConditionRouting {
  const out: ConditionRouting = { modules: [], recordOnly: [] }
  for (const raw of conditions ?? []) {
    const name = (raw ?? '').trim()
    if (!name) continue
    const m = CONDITION_MODULE[name]
    if (m) { if (!out.modules.includes(m)) out.modules.push(m) }
    else out.recordOnly.push(name)
  }
  // Active prescribed dialysis is the DIA pathway, from the list or the switch (older app builds
  // only have the switch); the engine lets it replace CKD (routing.precedence).
  if (dialysis && !out.modules.includes('DIA')) out.modules.push('DIA')
  return out
}
