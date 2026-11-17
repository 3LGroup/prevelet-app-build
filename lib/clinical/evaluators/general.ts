import { ClinicalAlert, ClinicalContext, hoursBetween, daysBetween } from '../types'
import { ADHERENCE, HBA1C, GLUCOSE, GENERIC_HR } from '../thresholds'
import { computeRiskModifiers, adjustedHrCeiling, adjustedHrFloor } from '../riskModifiers'
import { th } from '../thresholdRegistry'

/** §1.5 Medication adherence escalation + generic inactivity/fall (non-condition-specific). */
export function evaluateGeneral(ctx: ClinicalContext): ClinicalAlert[] {
  const out: ClinicalAlert[] = []
  const dem = ctx.profile.has_dementia
  const n = ctx.missedDoseStreak

  // §1.5 "high-risk" = HbA1c > 8% OR a recent hypoglycaemia episode
  const recentHypo = ctx.glucoseMmol.some((g) => g.v < GLUCOSE.criticalLow && daysBetween(ctx.now, g.at) <= 7)
  const highRisk = (ctx.hba1c[0]?.pct ?? 0) > HBA1C.highRiskGlucose || recentHypo

  // ── Adherence escalation ladder ───────────────────────────────────────────
  if (n >= ADHERENCE.physicianReview && highRisk) {
    out.push(a('adherence_physician', 'general', 'urgent', 'caregiver', n,
      'Repeated missed medications', `${n} consecutive missed doses for someone at high risk: physician review recommended.`,
      `${n} جرعات فائتة متتالية لشخص عالي الخطورة، يُنصح بمراجعة الطبيب.`, 'Adherence 5+ (high-risk)', 'missed3Meds'))
  } else if (n >= ADHERENCE.alertCaregiver || (dem && n >= ADHERENCE.dementiaAlert)) {
    out.push(a('adherence_caregiver', 'general', 'warning', 'caregiver', n,
      'Missed medications', `${n} consecutive missed doses.`,
      `${n} جرعات فائتة متتالية.`, dem ? 'Adherence dementia (2)' : 'Adherence 3+', 'missed3Meds'))
  } else if (n >= ADHERENCE.softNudge) {
    out.push(a('adherence_nudge', 'general', 'info', 'patient', n,
      'Did you take your medication?', `It looks like ${n} doses were missed. Please take it if you can.`,
      `يبدو أنه فاتتك ${n} جرعات، يرجى تناولها إن أمكن.`, 'Adherence 2'))
  } else if (n >= ADHERENCE.repeat) {
    out.push(a('adherence_reminder', 'general', 'info', 'patient', n,
      'Medication reminder', 'A reminder to take your medication.',
      'تذكير بتناول دوائك.', 'Adherence 1'))
  }

  // ── Generic inactivity (48h) — for patients without dementia/HF overrides ──
  if (!dem && ctx.lastMovementAt && hoursBetween(ctx.now, ctx.lastMovementAt) >= 48) {
    out.push(a('inactivity', 'general', 'warning', 'caregiver', undefined,
      'Prolonged inactivity', 'No movement detected for 48 hours.',
      'لا حركة منذ ٤٨ ساعة.', 'Inactivity 48h'))
  }

  // ── §1 Profile-adjusted heart rate (age + body habitus) ───────────────────
  // Previously a patient with no chronic condition got NO heart-rate alert at
  // any rate — only the condition modules had HR rules, so an 88-year-old with
  // no diagnosis and a sustained 120 bpm was silent. The ceiling and the
  // bradycardia floor now move with age and BMI. Modifiers only ever tighten.
  const mods = computeRiskModifiers(ctx, ctx.heightCm ?? null)
  const hrNow = ctx.hr[0]
  if (hrNow) {
    const ceiling = adjustedHrCeiling(th(ctx, 'hr.ceiling'), mods)
    const urgentCeiling = adjustedHrCeiling(th(ctx, 'hr.urgentCeiling'), mods)
    const floor = adjustedHrFloor(th(ctx, 'hr.floor'), mods)
    const why = mods.reasons.length ? ` (${mods.reasons.join(', ')})` : ''

    if (hrNow.v > urgentCeiling) {
      out.push(a('hr_urgent_high', 'general', 'urgent', 'caregiver', hrNow.v,
        'Very high heart rate', `Heart rate ${hrNow.v} bpm, above ${urgentCeiling}.`,
        `نبض مرتفع جدًا ${hrNow.v}.`, `Generic HR >${urgentCeiling}${why}`))
    } else if (hrNow.v > ceiling) {
      out.push(a('hr_high', 'general', mods.escalateOneLevel ? 'urgent' : 'warning', 'caregiver', hrNow.v,
        'Elevated heart rate', `Heart rate ${hrNow.v} bpm, above ${ceiling}.`,
        `نبض مرتفع ${hrNow.v}.`, `Generic HR >${ceiling}${why}`))
    } else if (hrNow.v < floor) {
      out.push(a('hr_low', 'general', mods.escalateOneLevel ? 'urgent' : 'warning', 'caregiver', hrNow.v,
        'Low heart rate', `Heart rate ${hrNow.v} bpm, below ${floor}.`,
        `نبض منخفض ${hrNow.v}.`, `Generic HR <${floor}${why}`))
    }
  }

  // ── Generic fall (when not already handled by dementia/anticoagulant) ─────
  if (ctx.recentFall && !dem && !ctx.profile.on_anticoagulant) {
    out.push(a('fall', 'general', 'urgent', 'caregiver', undefined,
      'Fall detected', 'A fall was detected: please check in.',
      'تم اكتشاف سقوط، يرجى الاطمئنان.', 'Fall detection', 'fallDetected'))
  }

  return out
}

function a(code: string, domain: ClinicalAlert['domain'], severity: ClinicalAlert['severity'],
  recipient: ClinicalAlert['recipient'], value: number | undefined, title: string,
  message: string, messageAr: string, source: string, booster?: string): ClinicalAlert {
  return { code, domain, severity, recipient, value, title, message, messageAr, source, booster }
}
