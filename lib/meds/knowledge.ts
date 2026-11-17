/**
 * Medication knowledge (File 06 §5) — pure functions, no network.
 *
 * 1. A substance synonym table: generic names plus common Saudi / brand names
 *    → the substance ("Coumadin" → warfarin). Matching is by whole tokens of
 *    the name the person typed, case-insensitive, strength ignored.
 * 2. Interaction checks against the reference register (`interaction_rules`).
 * 3. Use tips from the tip register (`medication_tips`).
 * 4. The plan for persisting both as `medication_warnings` rows.
 *
 * Safety rule: "no matching rule" NEVER means "safe". An unmatched name
 * produces no banner at all — and, at entry time, at most the gentle
 * "Please confirm this medication information before saving." when the name
 * looks incomplete. The registers are interim (clinically_reviewed = false).
 */
import type { DrugClass, InteractionRule, Medication, MedicationTip, MedicationWarning } from '../../types/database'

export interface Substance {
  /** Lower-case generic name; matches interaction_rules.substance_a/b and medication_tips.substance. */
  id: string
  /** Display name for suggestions (English — medication names stay English). */
  label: string
  /** Generic and brand names, lower case. Multi-word synonyms match as a phrase. */
  names: string[]
  /** Feeds the clinical engine (polypharmacy, CKD flags) when it's obvious. */
  drugClass?: DrugClass
  /** Sulfonylurea or insulin — Ramadan timing must go to a professional. */
  fastingRisk?: boolean
}

/**
 * The synonym table. Brand names are the common Saudi-market ones; a brand
 * that combines substances lists each (see COMBINATIONS).
 */
export const SUBSTANCES: Substance[] = [
  { id: 'warfarin', label: 'Warfarin', names: ['warfarin', 'coumadin', 'marevan', 'jantoven'], drugClass: 'anticoagulant' },
  { id: 'aspirin', label: 'Aspirin', names: ['aspirin', 'aspocid', 'jusprin', 'acetylsalicylic acid', 'asa', 'disprin', 'ecotrin', 'aspegic'] },
  { id: 'ibuprofen', label: 'Ibuprofen', names: ['ibuprofen', 'brufen', 'advil', 'nurofen', 'profinal', 'motrin'], drugClass: 'nsaid' },
  { id: 'naproxen', label: 'Naproxen', names: ['naproxen', 'naprosyn', 'aleve', 'naprox'], drugClass: 'nsaid' },
  { id: 'diclofenac', label: 'Diclofenac', names: ['diclofenac', 'voltaren', 'voltarol', 'cataflam', 'olfen'], drugClass: 'nsaid' },
  { id: 'clopidogrel', label: 'Clopidogrel', names: ['clopidogrel', 'plavix', 'clopilet'] },
  { id: 'omeprazole', label: 'Omeprazole', names: ['omeprazole', 'losec', 'prilosec', 'risek', 'gasec'] },
  { id: 'esomeprazole', label: 'Esomeprazole', names: ['esomeprazole', 'nexium', 'esomep'] },
  { id: 'pantoprazole', label: 'Pantoprazole', names: ['pantoprazole', 'controloc', 'pantozol', 'protonix'] },
  { id: 'metformin', label: 'Metformin', names: ['metformin', 'glucophage', 'cidophage', 'glucophage xr'], drugClass: 'metformin' },
  { id: 'levothyroxine', label: 'Levothyroxine', names: ['levothyroxine', 'euthyrox', 'eltroxin', 'synthroid', 'thyroxine', 'l-thyroxine', 'levoxyl'] },
  { id: 'alendronate', label: 'Alendronate', names: ['alendronate', 'alendronic acid', 'fosamax'] },
  { id: 'simvastatin', label: 'Simvastatin', names: ['simvastatin', 'zocor', 'simvor'] },
  { id: 'atorvastatin', label: 'Atorvastatin', names: ['atorvastatin', 'lipitor', 'atoron'] },
  { id: 'rosuvastatin', label: 'Rosuvastatin', names: ['rosuvastatin', 'crestor'] },
  { id: 'clarithromycin', label: 'Clarithromycin', names: ['clarithromycin', 'klacid', 'biaxin', 'klarimed'] },
  { id: 'spironolactone', label: 'Spironolactone', names: ['spironolactone', 'aldactone'], drugClass: 'diuretic' },
  { id: 'furosemide', label: 'Furosemide', names: ['furosemide', 'lasix'], drugClass: 'diuretic' },
  { id: 'lisinopril', label: 'Lisinopril', names: ['lisinopril', 'zestril', 'prinivil'], drugClass: 'ace_inhibitor' },
  { id: 'ramipril', label: 'Ramipril', names: ['ramipril', 'tritace'], drugClass: 'ace_inhibitor' },
  { id: 'losartan', label: 'Losartan', names: ['losartan', 'cozaar'], drugClass: 'antihypertensive' },
  { id: 'valsartan', label: 'Valsartan', names: ['valsartan', 'diovan'], drugClass: 'antihypertensive' },
  { id: 'amlodipine', label: 'Amlodipine', names: ['amlodipine', 'norvasc', 'amlor'], drugClass: 'antihypertensive' },
  { id: 'bisoprolol', label: 'Bisoprolol', names: ['bisoprolol', 'concor'], drugClass: 'antihypertensive' },
  { id: 'hydrochlorothiazide', label: 'Hydrochlorothiazide', names: ['hydrochlorothiazide', 'hctz'], drugClass: 'diuretic' },
  { id: 'apixaban', label: 'Apixaban', names: ['apixaban', 'eliquis'], drugClass: 'anticoagulant' },
  { id: 'rivaroxaban', label: 'Rivaroxaban', names: ['rivaroxaban', 'xarelto'], drugClass: 'anticoagulant' },
  { id: 'sildenafil', label: 'Sildenafil', names: ['sildenafil', 'viagra', 'revatio'] },
  { id: 'nitroglycerin', label: 'Nitroglycerin', names: ['nitroglycerin', 'nitroglycerine', 'glyceryl trinitrate', 'gtn', 'nitrostat', 'nitromint'] },
  { id: 'isosorbide', label: 'Isosorbide', names: ['isosorbide', 'isosorbide mononitrate', 'isosorbide dinitrate', 'imdur', 'isordil', 'monocinque', 'elantan'] },
  { id: 'lithium', label: 'Lithium', names: ['lithium', 'lithium carbonate', 'priadel', 'camcolit'] },
  { id: 'methotrexate', label: 'Methotrexate', names: ['methotrexate', 'metoject', 'trexall'] },
  { id: 'trimethoprim', label: 'Trimethoprim', names: ['trimethoprim'] },
  { id: 'paracetamol', label: 'Paracetamol', names: ['paracetamol', 'acetaminophen', 'panadol', 'adol', 'tylenol', 'fevadol', 'calpol'] },
  { id: 'digoxin', label: 'Digoxin', names: ['digoxin', 'lanoxin'] },
  { id: 'amiodarone', label: 'Amiodarone', names: ['amiodarone', 'cordarone'] },
  { id: 'sertraline', label: 'Sertraline', names: ['sertraline', 'zoloft', 'lustral'], drugClass: 'ssri' },
  { id: 'tramadol', label: 'Tramadol', names: ['tramadol', 'tramal', 'ultram', 'contramal'], drugClass: 'opioid' },
  { id: 'calcium', label: 'Calcium', names: ['calcium', 'calcium carbonate', 'caltrate', 'calcichew', 'os-cal'] },
  { id: 'vitamin_d', label: 'Vitamin D', names: ['vitamin d', 'vitamin d3', 'cholecalciferol', 'colecalciferol'] },
  { id: 'sitagliptin', label: 'Sitagliptin', names: ['sitagliptin', 'januvia'] },
  { id: 'empagliflozin', label: 'Empagliflozin', names: ['empagliflozin', 'jardiance'] },
  { id: 'dapagliflozin', label: 'Dapagliflozin', names: ['dapagliflozin', 'forxiga'] },
  { id: 'gliclazide', label: 'Gliclazide', names: ['gliclazide', 'diamicron'], fastingRisk: true },
  { id: 'glimepiride', label: 'Glimepiride', names: ['glimepiride', 'amaryl'], fastingRisk: true },
  { id: 'glibenclamide', label: 'Glibenclamide', names: ['glibenclamide', 'glyburide', 'daonil'], fastingRisk: true },
  { id: 'glipizide', label: 'Glipizide', names: ['glipizide', 'glucotrol'], fastingRisk: true },
  {
    id: 'insulin', label: 'Insulin', drugClass: 'insulin', fastingRisk: true,
    names: ['insulin', 'lantus', 'toujeo', 'basaglar', 'levemir', 'tresiba', 'novorapid', 'humalog', 'apidra', 'actrapid', 'mixtard', 'novomix', 'humulin', 'ryzodeg', 'fiasp'],
  },
  { id: 'salbutamol', label: 'Salbutamol', names: ['salbutamol', 'albuterol', 'ventolin'] },
  { id: 'montelukast', label: 'Montelukast', names: ['montelukast', 'singulair'] },
  { id: 'zopiclone', label: 'Zopiclone', names: ['zopiclone', 'imovane'] },
]

/** Brands that combine substances. */
export const COMBINATIONS: Record<string, string[]> = {
  'janumet': ['sitagliptin', 'metformin'],
  'synjardy': ['empagliflozin', 'metformin'],
  'xigduo': ['dapagliflozin', 'metformin'],
  'co-diovan': ['valsartan', 'hydrochlorothiazide'],
  'co-trimoxazole': ['trimethoprim'],
  'bactrim': ['trimethoprim'],
  'septrin': ['trimethoprim'],
}

const BY_ID = new Map(SUBSTANCES.map((s) => [s.id, s]))

/** Lower-case, strengths and punctuation removed, split into words. */
export function tokens(name: string): string[] {
  return name
    .toLowerCase()
    // Strengths and quantities ("100 mcg", "500mg", "0.5", "1/2", "10ml") —
    // but not digits inside a word ("d3", "b12").
    .replace(/(^|[^a-z0-9])\d+([.,/]\d+)?\s*(mcg|µg|ug|mg|g|ml|iu|units?|%|tabs?|tablets?|caps?|capsules?)?(?![a-z0-9])/g, '$1 ')
    .replace(/[^a-z0-9؀-ۿ-]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^-+|-+$/g, ''))
    .filter((t) => t.length > 0)
}

/** Every (synonym → substance ids) pair, longest phrases first so "glucophage xr" wins over "glucophage". */
const PHRASES: { words: string[]; substances: string[] }[] = (() => {
  const list: { words: string[]; substances: string[] }[] = []
  for (const s of SUBSTANCES) for (const n of s.names) list.push({ words: n.split(/\s+/), substances: [s.id] })
  for (const [brand, subs] of Object.entries(COMBINATIONS)) list.push({ words: brand.split(/\s+/), substances: subs })
  return list.sort((a, b) => b.words.length - a.words.length)
})()

function containsPhrase(words: string[], phrase: string[]): boolean {
  outer: for (let i = 0; i + phrase.length <= words.length; i++) {
    for (let j = 0; j < phrase.length; j++) if (words[i + j] !== phrase[j]) continue outer
    return true
  }
  return false
}

/**
 * The substances in a user-entered medication name ("Coumadin 5 mg" →
 * ['warfarin']). Empty when nothing is recognised — which is NOT "safe".
 */
export function substancesFor(name: string | null | undefined): string[] {
  if (!name) return []
  const words = tokens(name)
  if (!words.length) return []
  const out = new Set<string>()
  for (const p of PHRASES) if (containsPhrase(words, p.words)) p.substances.forEach((s) => out.add(s))
  return [...out].sort()
}

export function substance(id: string): Substance | undefined {
  return BY_ID.get(id)
}

/** The drug class implied by the name, when the table knows it. */
export function drugClassFor(name: string): DrugClass | null {
  for (const id of substancesFor(name)) {
    const c = BY_ID.get(id)?.drugClass
    if (c) return c
  }
  return null
}

/** Insulin or a sulfonylurea — fasting timing needs a professional. */
export function hasFastingRisk(med: Pick<Medication, 'name' | 'drug_class'>): boolean {
  if (med.drug_class === 'insulin') return true
  return substancesFor(med.name).some((id) => BY_ID.get(id)?.fastingRisk)
}

export interface Suggestion {
  /** What fills the name field: the brand or generic as typed in the table, title-cased. */
  name: string
  /** The substance label, shown beside a brand ("Coumadin · Warfarin"); null when it's the generic itself. */
  generic: string | null
}

const titleCase = (s: string) => s.replace(/(^|[\s-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase())

/**
 * Predictive suggestions for the search field — local, no network. Prefix
 * matches on any word of a synonym, generics before brands, at most `limit`.
 */
export function suggestMedications(query: string, limit = 6): Suggestion[] {
  const q = query.trim().toLowerCase()
  if (q.length < 2) return []
  const out: (Suggestion & { rank: number })[] = []
  const seen = new Set<string>()
  const push = (name: string, generic: string | null, rank: number) => {
    const key = name.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    out.push({ name: titleCase(name), generic, rank })
  }
  for (const s of SUBSTANCES) {
    for (const n of s.names) {
      const starts = n.startsWith(q)
      const wordStarts = !starts && n.split(/\s+/).some((w) => w.startsWith(q))
      if (!starts && !wordStarts) continue
      const isGeneric = n === s.id || n === s.label.toLowerCase()
      push(n, isGeneric ? null : s.label, (starts ? 0 : 2) + (isGeneric ? 0 : 1))
    }
  }
  for (const [brand, subs] of Object.entries(COMBINATIONS)) {
    if (!brand.startsWith(q)) continue
    push(brand, subs.map((id) => BY_ID.get(id)?.label ?? id).join(' + '), 1)
  }
  return out.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name)).slice(0, limit).map(({ name, generic }) => ({ name, generic }))
}

/**
 * At entry time: a name that matches nothing AND looks unfinished (very
 * short, or the start of a known name) gets the gentle "Please confirm this
 * medication information before saving." A recognised name never does; an
 * unknown but complete-looking name gets nothing (never a false "safe").
 */
export function looksIncomplete(name: string): boolean {
  const t = name.trim().toLowerCase()
  if (!t) return false
  if (substancesFor(t).length) return false
  const letters = t.replace(/[^a-z؀-ۿ]/g, '')
  if (letters.length < 4) return true
  const first = tokens(t)[0]
  if (!first) return true
  return SUBSTANCES.some((s) => s.names.some((n) => n !== first && n.startsWith(first)))
}

// ─── Interactions ───────────────────────────────────────────────────────────

export interface InteractionHit {
  rule: InteractionRule
  /** The two medications, sorted by id. */
  medicationIds: [string, string]
  signature: string
}

/** `interaction:<rule_id>:<sorted med ids>` — the UNIQUE key per patient. */
export function interactionSignature(ruleId: string, medicationIds: string[]): string {
  return `interaction:${ruleId}:${[...medicationIds].sort().join(',')}`
}

export function tipSignature(tipId: string, medicationId: string): string {
  return `tip:${tipId}:${medicationId}`
}

/**
 * Every pair of ACTIVE medications that a rule names. Pass only the current
 * list (scheduled, PRN, OTC, supplements alike). A single combination
 * product holding both substances is one product, not a pair.
 */
export function checkInteractions(activeMeds: Pick<Medication, 'id' | 'name'>[], rules: InteractionRule[]): InteractionHit[] {
  const subs = new Map(activeMeds.map((m) => [m.id, new Set(substancesFor(m.name))]))
  const hits = new Map<string, InteractionHit>()
  for (const rule of rules) {
    if (rule.active === false) continue
    const a = rule.substance_a.toLowerCase()
    const b = rule.substance_b.toLowerCase()
    for (const m1 of activeMeds) {
      if (!subs.get(m1.id)?.has(a)) continue
      for (const m2 of activeMeds) {
        if (m1.id === m2.id || !subs.get(m2.id)?.has(b)) continue
        const ids = [m1.id, m2.id].sort() as [string, string]
        const signature = interactionSignature(rule.id, ids)
        if (!hits.has(signature)) hits.set(signature, { rule, medicationIds: ids, signature })
      }
    }
  }
  return [...hits.values()]
}

export interface TipHit {
  tip: MedicationTip
  medicationId: string
  signature: string
}

/** Tips whose substance is in an active medication (one per tip per medication). */
export function matchTips(activeMeds: Pick<Medication, 'id' | 'name'>[], tips: MedicationTip[]): TipHit[] {
  const out: TipHit[] = []
  const seenKey = new Set<string>()
  for (const m of activeMeds) {
    const subs = substancesFor(m.name)
    for (const tip of tips) {
      if (tip.active === false || !subs.includes(tip.substance.toLowerCase())) continue
      // Two register rows can share a message (omeprazole / esomeprazole): show it once per medication.
      const k = `${m.id}|${tip.tip_key}`
      if (seenKey.has(k)) continue
      seenKey.add(k)
      out.push({ tip, medicationId: m.id, signature: tipSignature(tip.id, m.id) })
    }
  }
  return out
}

// ─── Persisting warnings ────────────────────────────────────────────────────

export interface DesiredWarning {
  kind: 'interaction' | 'tip'
  signature: string
  rule_id: string
  medication_ids: string[]
  source: string
  source_version: string
}

export function desiredWarnings(interactions: InteractionHit[], tips: TipHit[]): DesiredWarning[] {
  return [
    ...interactions.map((h) => ({
      kind: 'interaction' as const, signature: h.signature, rule_id: h.rule.id, medication_ids: h.medicationIds,
      source: h.rule.source, source_version: h.rule.source_version,
    })),
    ...tips.map((h) => ({
      kind: 'tip' as const, signature: h.signature, rule_id: h.tip.id, medication_ids: [h.medicationId],
      source: h.tip.source, source_version: h.tip.source_version,
    })),
  ]
}

export interface WarningSyncPlan {
  /** New rows to insert (the unique (patient_id, signature) makes a race harmless). */
  insert: DesiredWarning[]
  /** Open rows whose medications are no longer both active → set resolved_at. Acknowledgement is kept. */
  resolve: string[]
  /** Resolved rows that apply again → clear resolved_at (an acknowledged one stays acknowledged, so it isn't re-shown). */
  reopen: string[]
}

/**
 * Compare what the active list implies with what is stored. Only the
 * medications changing resolves a warning — "Got it" never does.
 */
export function planWarningSync(existing: Pick<MedicationWarning, 'id' | 'kind' | 'signature' | 'resolved_at'>[], desired: DesiredWarning[]): WarningSyncPlan {
  const bySig = new Map(existing.map((w) => [w.signature, w]))
  const want = new Set(desired.map((d) => d.signature))
  return {
    insert: desired.filter((d) => !bySig.has(d.signature)),
    resolve: existing.filter((w) => (w.kind === 'interaction' || w.kind === 'tip') && !w.resolved_at && !want.has(w.signature)).map((w) => w.id),
    reopen: existing.filter((w) => !!w.resolved_at && want.has(w.signature)).map((w) => w.id),
  }
}

/** Banners to show: open and not yet acknowledged. */
export function visibleWarnings<W extends Pick<MedicationWarning, 'kind' | 'acknowledged_at' | 'resolved_at'>>(warnings: W[]): { interactions: W[]; tips: W[] } {
  const open = warnings.filter((w) => !w.resolved_at && !w.acknowledged_at)
  return { interactions: open.filter((w) => w.kind === 'interaction'), tips: open.filter((w) => w.kind === 'tip') }
}
