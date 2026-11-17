import { ClinicalAlert, ClinicalContext, daysBetween } from '../types'
import { GLUCOSE, HBA1C } from '../thresholds'
import { th } from '../thresholdRegistry'

/** §1 Diabetes: glucose (mmol/L), HbA1c, Time-in-Range, foot care. */
export function evaluateDiabetes(ctx: ClinicalContext): ClinicalAlert[] {
  if (!ctx.profile.has_diabetes) return []
  const out: ClinicalAlert[] = []
  const dem = ctx.profile.has_dementia

  // ── Glucose (latest reading) ──────────────────────────────────────────────
  const g = ctx.glucoseMmol[0]
  if (g) {
    const v = g.v
    // Hypo warning rises to 4.5 for dementia (§3) AND for polypharmacy (Layer-4 DM+Polypharmacy)
    const poly = ctx.meds.length >= 5
    const lowWarn = (dem || poly) ? th(ctx, 'glucose.dementiaWarningLow') : th(ctx, 'glucose.warningLow')
    const highWarn = dem ? GLUCOSE.dementiaWarningHigh : 14.0                        // 12.0 / 14.0
    if (v < th(ctx, 'glucose.criticalLow')) {
      out.push(a('glucose_critical_low', 'diabetes', 'emergency', 'emergency', v,
        'Critical low glucose', `Glucose ${v} mmol/L: severe hypoglycemia. Emergency response.`,
        `سكر منخفض جدًا ${v} ملمول/ل، هبوط حاد. استجابة طارئة.`, 'ADA hypoglycemia L3', 'hypoEpisode'))
    } else if (v < lowWarn) {
      out.push(a('glucose_low', 'diabetes', 'urgent', 'caregiver', v,
        'Low glucose', `Glucose ${v} mmol/L: hypoglycemia. Treat now.`,
        `سكر منخفض ${v} ملمول/ل، يرجى المعالجة.`, 'ADA hypoglycemia L1', 'hypoEpisode'))
    } else if (v >= GLUCOSE.criticalHigh) {
      out.push(a('glucose_critical_high', 'diabetes', 'emergency', 'emergency', v,
        'Critical high glucose', `Glucose ${v} mmol/L: risk of DKA/HHS. Emergency response.`,
        `سكر مرتفع جدًا ${v} ملمول/ل، خطر الحماض. استجابة طارئة.`, 'ADA hyperglycemia crisis'))
    } else if (v >= highWarn) {
      out.push(a('glucose_high', 'diabetes', 'warning', 'caregiver', v,
        'High glucose', `Glucose ${v} mmol/L: sustained hyperglycemia.`,
        `سكر مرتفع ${v} ملمول/ل.`, 'ADA hyperglycemia'))
    } else if (v > GLUCOSE.postMealTarget) {
      out.push(a('glucose_mild_high', 'diabetes', 'info', 'patient', v,
        'Glucose above target', `Glucose ${v} mmol/L: a little high. Light activity / hydration may help.`,
        `سكر أعلى من الهدف ${v} ملمول/ل، حركة خفيفة وشرب الماء قد يساعد.`, 'ADA target range'))
    }
  }

  // ── HbA1c (latest entry + due reminder) ───────────────────────────────────
  const h = ctx.hba1c[0]
  if (h) {
    if (h.pct > HBA1C.poorHigh) {
      out.push(a('hba1c_critical', 'diabetes', 'urgent', 'caregiver', h.pct,
        'HbA1c critically high', `HbA1c ${h.pct}%: long-term control is poor. Physician review needed.`,
        `الهيموغلوبين السكري ${h.pct}% مرتفع جدًا، يلزم مراجعة الطبيب.`, 'ADA HbA1c'))
    } else if (h.pct > HBA1C.borderlineHigh) {
      out.push(a('hba1c_high', 'diabetes', 'warning', 'caregiver', h.pct,
        'HbA1c high', `HbA1c ${h.pct}%, above goal.`, `الهيموغلوبين السكري ${h.pct}% أعلى من الهدف.`, 'ADA HbA1c'))
    } else if (h.pct > HBA1C.controlled) {
      out.push(a('hba1c_borderline', 'diabetes', 'info', 'patient', h.pct,
        'HbA1c slightly high', `HbA1c ${h.pct}%, keep up the routine.`, `الهيموغلوبين السكري ${h.pct}%.`, 'ADA HbA1c'))
    }
    // §1.2 reminder cadence: controlled → 5.5 months, otherwise 2.5 months
    const reminderDays = h.pct < HBA1C.controlled ? 165 : 75
    if (daysBetween(ctx.now, h.at) > reminderDays) out.push(hba1cDue(ctx))
  } else {
    out.push(hba1cDue(ctx))
  }

  // ── Time-in-Range (14-day rolling) ────────────────────────────────────────
  const tir = computeTir(ctx)
  if (tir && tir.enough) {
    if (tir.pct < 50) {
      out.push(a('tir_low', 'diabetes', 'warning', 'caregiver', tir.pct,
        'Time-in-Range low', `Only ${tir.pct}% of readings in range (last 14 days). Review plan.`,
        `الوقت ضمن النطاق ${tir.pct}% فقط خلال ١٤ يومًا.`, 'ADA Time-in-Range'))
    } else if (tir.pct < 70) {
      // §1.3 amber → weekly summary to caregiver (not patient)
      out.push(a('tir_amber', 'diabetes', 'info', 'caregiver', tir.pct,
        'Time-in-Range below goal', `${tir.pct}% in range (last 14 days), below the 70% goal.`, `الوقت ضمن النطاق ${tir.pct}% خلال ١٤ يومًا.`, 'ADA Time-in-Range'))
    }
  }

  // ── Foot care (weekly prompt + concern) ───────────────────────────────────
  const foot = ctx.footChecks[0]
  if (foot?.status === 'concern') {
    out.push(a('foot_concern', 'diabetes', 'warning', 'caregiver', undefined,
      'Foot check concern', 'A foot problem was reported: review for ulcer/infection risk.',
      'تم الإبلاغ عن مشكلة في القدم، يرجى المراجعة.', 'ADA foot care'))
  } else if (!foot || daysBetween(ctx.now, foot.at) >= 30) {
    // Monthly foot self-check (Clinical Layer 2 — DM module)
    out.push(a('foot_due', 'diabetes', 'info', 'patient', undefined,
      'Monthly foot check', 'Any numbness, tingling, or wounds on your feet this month?',
      'هل لديك خدر أو تنميل أو جروح في قدميك هذا الشهر؟', 'ADA foot care (monthly)'))
  }

  return out
}

function hba1cDue(_ctx: ClinicalContext): ClinicalAlert {
  return a('hba1c_due', 'diabetes', 'info', 'patient', undefined,
    'HbA1c test due', "It's time for your quarterly HbA1c test.",
    'حان وقت فحص الهيموغلوبين السكري الفصلي.', 'ADA HbA1c monitoring')
}

/** Time-in-Range over the rolling window; range 3.9–10.0 mmol/L. */
export function computeTir(ctx: ClinicalContext): { pct: number; enough: boolean; n: number } | null {
  const since = new Date(ctx.now).getTime() - GLUCOSE.tirWindowDays * 864e5
  const window = ctx.glucoseMmol.filter((s) => new Date(s.at).getTime() >= since)
  if (window.length === 0) return null
  const inRange = window.filter((s) => s.v >= GLUCOSE.tirLow && s.v <= GLUCOSE.tirHigh).length
  const pct = Math.round((inRange / window.length) * 100)
  // need a reasonable sample (≈ ≥70% of one-per-day expectation) before acting
  const enough = window.length >= Math.ceil(GLUCOSE.tirWindowDays * (GLUCOSE.tirMinReadingsPct / 100))
  return { pct, enough, n: window.length }
}

function a(code: string, domain: ClinicalAlert['domain'], severity: ClinicalAlert['severity'],
  recipient: ClinicalAlert['recipient'], value: number | undefined, title: string,
  message: string, messageAr: string, source: string, booster?: string): ClinicalAlert {
  return { code, domain, severity, recipient, value, title, message, messageAr, source, booster }
}
