import { ClinicalAlert, ClinicalContext, daysBetween } from '../types'
import { HF } from '../thresholds'
import { th } from '../thresholdRegistry'

/** §4 Heart Failure: Rule of 2 daily weight, SpO2 bands, HR rules, nocturnal PND. */
export function evaluateHeartFailure(ctx: ClinicalContext): ClinicalAlert[] {
  if (!ctx.profile.has_heart_failure) return []
  const out: ClinicalAlert[] = []
  const hfCkd = ctx.profile.has_ckd // §7 tightening

  // ── "Rule of 2" — fluid-overload trend from daily weights ─────────────────
  const w = ctx.weights
  if (w.length >= 1) {
    const latest = w[0]
    const gain1d = ctx.profile.baseline_weight_kg != null ? null : delta(w, 1)
    const d1 = delta(w, 1), d2 = delta(w, 2), d3 = delta(w, 3), d7 = delta(w, 7)
    const gainThresh = hfCkd ? HF.hfCkdWeightGain : HF.weightGain1d
    if (d7 != null && d7 >= th(ctx, 'hf.weightGain7d')) {
      out.push(a('hf_weight_7d', 'heart_failure', 'urgent', 'caregiver', round(d7),
        'Weight up over a week', `+${round(d7)}kg in 7 days: fluid retention. Review diuretics/diet.`,
        `زيادة ${round(d7)}كجم خلال أسبوع، احتباس سوائل.`, 'HF Rule of 2 (7d)', 'weightGainHf'))
    } else if (d3 != null && d3 > th(ctx, 'hf.weightGain3d')) {
      // The Clinical Layer doc's headline HF alert: "weight gain >2kg in 3
      // days". Without this a patient putting on exactly 2kg over 3 days was
      // SILENT — too gradual for the 2-day rule (1.3kg/2d) and too small for
      // the 7-day one (2.0 < 2.5).
      out.push(a('hf_weight_3d', 'heart_failure', 'urgent', 'caregiver', round(d3),
        'Weight up over three days', `+${round(d3)}kg in 3 days: fluid retention.`,
        `زيادة ${round(d3)}كجم خلال ٣ أيام، احتباس سوائل.`, 'HF weight >2kg/3d', 'weightGainHf'))
    } else if (d2 != null && d2 >= HF.weightGain2d) {
      out.push(a('hf_weight_2d', 'heart_failure', 'urgent', 'caregiver', round(d2),
        'Rapid weight gain', `+${round(d2)}kg in 2 days: possible decompensation.`,
        `زيادة ${round(d2)}كجم خلال يومين.`, 'HF Rule of 2 (2d)', 'weightGainHf'))
    } else if (d1 != null && d1 >= gainThresh) {
      out.push(a('hf_weight_1d', 'heart_failure', 'warning', hfCkd ? 'caregiver' : 'patient', round(d1),
        'Overnight weight gain', `+${round(d1)}kg overnight: watch fluids and salt.`,
        `زيادة ${round(d1)}كجم بين ليلة وضحاها.`, hfCkd ? 'HF+CKD weight 1.5kg' : 'HF Rule of 2 (1d)', 'weightGainHf'))
    } else if (d3 != null && d3 <= -HF.weightLoss3d) {
      // Was comparing the THREE-day loss threshold against the two-day delta,
      // so it only fired on a much faster drop than intended.
      out.push(a('hf_weight_loss', 'heart_failure', 'warning', 'caregiver', round(d3),
        'Sudden weight loss', `${round(d3)}kg over 3 days: possible over-diuresis/dehydration.`,
        `نقص وزن مفاجئ ${round(d3)}كجم خلال ٣ أيام.`, 'HF weight loss >3kg/3d'))
    }
    void gain1d; void latest
  }

  // ── SpO2 bands ────────────────────────────────────────────────────────────
  const spo2 = ctx.spo2[0]
  if (spo2) {
    const warn = hfCkd ? HF.hfCkdSpo2Warn : th(ctx, 'spo2.warn')
    if (spo2.v < HF.spo2Urgent) {
      out.push(a('hf_spo2_emergency', 'heart_failure', 'emergency', 'emergency', spo2.v,
        'Critically low oxygen', `SpO₂ ${spo2.v}%, emergency.`, `أكسجين منخفض حرج ${spo2.v}%.`, 'HF SpO2 <90', 'spo2Under90'))
    } else if (spo2.v <= HF.spo2Urgent + 1) {
      out.push(a('hf_spo2_urgent', 'heart_failure', 'urgent', 'caregiver', spo2.v,
        'Low oxygen', `SpO₂ ${spo2.v}%, urgent review.`, `أكسجين منخفض ${spo2.v}%.`, 'HF SpO2 90–91', 'spo2Under90'))
    } else if (spo2.v < warn + 1 && spo2.v <= HF.spo2Normal - 1) {
      out.push(a('hf_spo2_warn', 'heart_failure', 'warning', 'caregiver', spo2.v,
        'Oxygen below target', `SpO₂ ${spo2.v}%.`, `أكسجين أقل من الهدف ${spo2.v}%.`, 'HF SpO2 92–94'))
    }
  }

  // ── Heart rate ────────────────────────────────────────────────────────────
  const hr = ctx.hr[0]
  if (hr) {
    if (hr.v > HF.hrEmergency) {
      out.push(a('hf_hr_emergency', 'heart_failure', 'emergency', 'emergency', hr.v,
        'Very high heart rate', `Heart rate ${hr.v} bpm, emergency.`, `نبض مرتفع جدًا ${hr.v}.`, 'HF HR >130'))
    } else if (hr.v > th(ctx, 'hf.hrHigh')) {
      out.push(a('hf_hr_high', 'heart_failure', 'warning', 'caregiver', hr.v,
        'Elevated heart rate', `Heart rate ${hr.v} bpm.`, `نبض مرتفع ${hr.v}.`, 'HF HR >110'))
    } else if (hr.v >= HF.hrSoftHigh) {
      out.push(a('hf_hr_soft', 'heart_failure', 'info', 'patient', hr.v,
        'Heart rate a little high', `Heart rate ${hr.v} bpm, logging for trend.`, `نبض مرتفع قليلًا ${hr.v}، يُسجَّل للمتابعة.`, 'HF HR 100–110'))
    } else if (hr.v < HF.hrLow) {
      out.push(a('hf_hr_low', 'heart_failure', 'warning', 'caregiver', hr.v,
        'Low heart rate', `Heart rate ${hr.v} bpm, bradycardia.`, `نبض منخفض ${hr.v}.`, 'HF HR <50'))
    }
  }

  // ── Nocturnal PND (overnight SpO2 dip) ────────────────────────────────────
  const nightDip = ctx.spo2.find((s) => {
    const h = new Date(s.at).getHours()
    return h >= HF.pndStartHour && h <= HF.pndEndHour && s.v <= HF.pndSpo2
  })
  if (nightDip) {
    out.push(a('hf_pnd', 'heart_failure', 'urgent', 'caregiver', nightDip.v,
      'Nocturnal breathlessness', `Overnight SpO₂ dipped to ${nightDip.v}%: possible PND/orthopnea.`,
      `هبوط الأكسجين ليلًا إلى ${nightDip.v}%، ضيق تنفس ليلي محتمل.`, 'HF nocturnal PND'))
  }

  return out
}

/** kg change between the latest weight and the closest one ≥`days` days earlier. */
function delta(weights: { kg: number; at: string }[], days: number): number | null {
  if (weights.length < 2) return null
  const latest = weights[0]
  const prior = weights.find((x, i) => i > 0 && daysBetween(latest.at, x.at) >= days - 0.5)
  if (!prior) return null
  return latest.kg - prior.kg
}
const round = (x: number) => Math.round(x * 10) / 10

function a(code: string, domain: ClinicalAlert['domain'], severity: ClinicalAlert['severity'],
  recipient: ClinicalAlert['recipient'], value: number | undefined, title: string,
  message: string, messageAr: string, source: string, booster?: string): ClinicalAlert {
  return { code, domain, severity, recipient, value, title, message, messageAr, source, booster }
}
