/**
 * The forecast contract — pure, no Supabase and no React Native.
 *
 * A forecast is read by an elderly person on their own phone and by a family
 * member who is not a clinician. Two things must never reach either screen:
 * an instruction to change medication, and a sentence that reads as a
 * diagnosis. This module is the last line of that defence, after the system
 * prompt and after the edge function's own check.
 *
 * Kept dependency-free so it runs under `node --test` exactly as it runs in the
 * app, the same split alertFloor.ts and lib/ble/protocol.ts use.
 */

export interface ForecastItem {
  code: string
  confidence: 'low' | 'moderate' | 'high'
  horizon: string
  caregiver: {
    title: string; whatWeSaw: string; whatItMayMean: string; whatToAsk: string
    titleAr?: string; bodyAr?: string; whatToAskAr?: string
  }
  patient: { title: string; body: string; titleAr?: string; bodyAr?: string }
}

export interface Forecast {
  items: ForecastItem[]
  overall: { caregiver: string; patient: string; caregiverAr?: string; patientAr?: string } | null
  mode: 'ai' | 'rules-only'
  generatedAt: string
  degradedReason?: string
}

/**
 * "increase the dose", "reducing her medication", "stop the tablet" — an
 * instruction we must never give. Stems with \\w* so the -ing and -ed forms are
 * caught too; a test for "consider reducing her medication" is what found that.
 */
export const MED_INSTRUCTION =
  /\b(increas|decreas|reduc|rais|lower|stop|start|skip|doubl|halv|adjust|chang|titrat|withhold|discontinu)\w*\b[^.]{0,40}\b(dose|dosage|medication|meds?|tablet|insulin|pill|drug)s?\b/i

/** "you have X", "this confirms X" — a claim only a clinician may make. */
export const DIAGNOSTIC_CLAIM =
  /\b(you have|has been diagnosed|is diagnosed|definitely has|confirms?|diagnosis of)\b/i

/** Drop any item that breaks the contract. Returns only what is safe to show. */
export function enforceContract(items: ForecastItem[]): ForecastItem[] {
  const kept: ForecastItem[] = []
  const dropped: string[] = []
  for (const it of items) {
    const texts = [
      it.caregiver?.title, it.caregiver?.whatWeSaw, it.caregiver?.whatItMayMean,
      it.caregiver?.whatToAsk, it.patient?.title, it.patient?.body,
    ].filter(Boolean) as string[]
    if (!texts.length) { dropped.push(it.code); continue }
    if (texts.some((t) => MED_INSTRUCTION.test(t) || DIAGNOSTIC_CLAIM.test(t))) {
      dropped.push(it.code); continue
    }
    kept.push(it)
  }
  if (dropped.length) console.warn('[forecast] dropped by contract:', dropped.join(', '))
  return kept
}
