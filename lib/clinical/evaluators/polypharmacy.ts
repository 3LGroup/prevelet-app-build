import { ClinicalAlert, ClinicalContext } from '../types'
import { FALL_RISK_POINTS, POLYPHARMACY } from '../thresholds'
import { th } from '../thresholdRegistry'

/**
 * §6 Polypharmacy: ≥5 meds overlay + fall-risk points → fall-risk mode.
 * HARDCODED EXCEPTION: anticoagulant + fall = EMERGENCY always, no throttle.
 */
export function evaluatePolypharmacy(ctx: ClinicalContext): ClinicalAlert[] {
  const out: ClinicalAlert[] = []

  // ── Hardcoded life-safety rule (applies regardless of med count) ──────────
  if (ctx.recentFall && ctx.profile.on_anticoagulant) {
    out.push(a('anticoag_fall', 'polypharmacy', 'emergency', 'emergency', undefined,
      'Fall on blood thinner', 'A fall while on anticoagulants: risk of internal/brain bleed. EMERGENCY.',
      'سقوط أثناء تناول مضادات التخثر، خطر نزيف داخلي. حالة طارئة.', 'Anticoagulant + fall (hardcoded)', 'fallDetected'))
  }

  const medCount = ctx.meds.length
  if (medCount < th(ctx, 'polypharmacy.threshold')) return out

  // ── Polypharmacy overlay active (≥5 meds) ─────────────────────────────────
  out.push(a('polypharmacy_active', 'polypharmacy', 'info', 'caregiver', medCount,
    'Polypharmacy', `${medCount} active medications: interaction & fall-risk monitoring on.`,
    `${medCount} أدوية فعّالة، مراقبة التفاعلات وخطر السقوط.`, 'Polypharmacy ≥5'))

  // ── Fall-risk points ──────────────────────────────────────────────────────
  let points = 0
  let antihypertensives = 0
  for (const m of ctx.meds) {
    const c = (m.drug_class || '').toLowerCase()
    if (c === 'antihypertensive') antihypertensives++
    else points += FALL_RISK_POINTS[c] ?? 0
  }
  if (antihypertensives >= 2) points += FALL_RISK_POINTS.antihypertensive // ≥2 antihypertensives → +1

  if (points >= POLYPHARMACY.fallRiskActivate) {
    out.push(a('fall_risk_mode', 'polypharmacy', 'warning', 'caregiver', points,
      'Fall-risk mode', `Medication fall-risk score ${points} (≥${POLYPHARMACY.fallRiskActivate}): fall sensitivity raised.`,
      `درجة خطر السقوط الدوائي ${points}، تم رفع الحساسية للسقوط.`, 'Polypharmacy fall-risk table'))
  }

  return out
}

function a(code: string, domain: ClinicalAlert['domain'], severity: ClinicalAlert['severity'],
  recipient: ClinicalAlert['recipient'], value: number | undefined, title: string,
  message: string, messageAr: string, source: string, booster?: string): ClinicalAlert {
  return { code, domain, severity, recipient, value, title, message, messageAr, source, booster }
}
