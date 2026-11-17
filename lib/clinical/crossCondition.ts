import { ClinicalAlert, ClinicalContext, Severity } from './types'
import { GLUCOSE } from './thresholds'
import { effectiveStage } from './evaluators/ckd'
import { th } from './thresholdRegistry'

const STAGE_ORDER = ['1', '2', '3a', '3b', '4', '5']

const RANK: Record<Severity, number> = { info: 0, warning: 1, urgent: 2, emergency: 3 }
const bump = (s: Severity): Severity => (['info', 'warning', 'urgent', 'emergency'] as Severity[])[Math.min(3, RANK[s] + 1)]

/**
 * §7 Cross-condition override layer. Runs AFTER per-condition evaluators as a
 * post-processing pass: it upgrades severity/recipient and adds combination
 * alerts when two conditions interact. The highest-acuity rule wins per alert.
 */
export function applyCrossConditionOverrides(ctx: ClinicalContext, alerts: ClinicalAlert[]): ClinicalAlert[] {
  const p = ctx.profile
  const has = (k: keyof typeof p) => Boolean(p[k])
  let out = [...alerts]

  const upgradeRecipientToEmergency = (codes: string[], note: string) => {
    out = out.map((al) =>
      codes.includes(al.code)
        ? { ...al, severity: bump(al.severity) === al.severity ? 'emergency' : bump(al.severity), recipient: 'emergency', source: `${al.source} +${note}` }
        : al)
  }
  const escalate = (predicate: (a: ClinicalAlert) => boolean, note: string) => {
    out = out.map((al) => predicate(al) ? { ...al, severity: bump(al.severity), recipient: al.severity === 'info' ? 'caregiver' : al.recipient, source: `${al.source} +${note}` } : al)
  }

  // ── Layer 4 rules stated verbatim in the Clinical Layer doc ──────────────

  // DM + HTN → BP target tightened to <130/80, "no elderly relaxation allowed".
  // Extremely common in the Saudi elderly population, which is why the doc
  // calls it out first.
  if (has('has_diabetes') && has('has_hypertension')) {
    escalate((al) => al.domain === 'hypertension' && (al.code === 'bp_stage1' || al.code === 'bp_stage2'), 'DM+HTN <130/80')
    const bp = ctx.bp[0]
    if (bp && (bp.sys >= 130 || bp.dia >= 80) && !out.some((al) => al.code === 'dm_htn_target')) {
      out.push({
        code: 'dm_htn_target', domain: 'hypertension', severity: 'warning', recipient: 'caregiver',
        value: bp.sys,
        title: 'Above the combined target',
        message: `BP ${bp.sys}/${bp.dia}. With diabetes and hypertension together the target is under 130/80.`,
        messageAr: `ضغط ${bp.sys}/${bp.dia}. مع السكري وارتفاع الضغط معًا، الهدف أقل من 130/80.`,
        source: 'DM+HTN target <130/80',
      })
    }
  }

  // DM + Polypharmacy → hypoglycaemia alert raised to <4.5 mmol/L.
  // Same raised floor the doc already grants dementia patients: more drugs,
  // more interaction risk, less margin before a low becomes dangerous.
  if (has('has_diabetes') && ctx.meds.length >= th(ctx, 'polypharmacy.threshold')) {
    const g = ctx.glucoseMmol[0]
    if (g && g.v < th(ctx, 'glucose.dementiaWarningLow') && !out.some((al) => al.code === 'glucose_low' || al.code === 'dm_poly_low')) {
      out.push({
        code: 'dm_poly_low', domain: 'diabetes', severity: 'urgent', recipient: 'caregiver',
        value: g.v,
        title: 'Low blood sugar',
        message: `Glucose ${g.v} mmol/L. On ${ctx.meds.length} medications the alert threshold is raised to 4.5.`,
        messageAr: `سكر ${g.v}. مع ${ctx.meds.length} أدوية، عتبة التنبيه مرفوعة إلى 4.5.`,
        source: 'DM+Polypharmacy hypo <4.5',
      })
    }
    escalate((al) => al.domain === 'diabetes' && al.code.startsWith('glucose_low'), 'DM+Poly')
  }

  // DM + HTN + Dementia → all thresholds lowered, caregiver is primary contact,
  // fall risk always active.
  if (has('has_diabetes') && has('has_hypertension') && has('has_dementia')) {
    out = out.map((al) => al.recipient === 'patient' ? { ...al, recipient: 'caregiver', source: `${al.source} +DM+HTN+Dementia caregiver-primary` } : al)
    escalate((al) => al.severity === 'info' || al.severity === 'warning', 'DM+HTN+Dementia')
    if (!out.some((al) => al.code === 'triple_fall_risk')) {
      out.push({
        code: 'triple_fall_risk', domain: 'general', severity: 'info', recipient: 'caregiver',
        title: 'Fall risk monitoring active',
        message: 'Diabetes, hypertension and dementia together: fall-risk monitoring stays on continuously.',
        messageAr: 'السكري وارتفاع الضغط والخرف معًا: مراقبة خطر السقوط مفعّلة باستمرار.',
        source: 'DM+HTN+Dementia fall risk always on',
      })
    }
  }

  // DM + Dementia: a hypo can't rely on self-treatment → any low → emergency
  if (has('has_diabetes') && has('has_dementia')) {
    upgradeRecipientToEmergency(['glucose_low'], 'DM+Dementia')
  }

  // HTN + CKD: BP target is stricter, any out-of-target BP escalates, diuretics flagged for review
  if (has('has_hypertension') && has('has_ckd')) {
    escalate((al) => al.domain === 'hypertension' && (al.code === 'bp_stage1' || al.code === 'bp_stage2'), 'HTN+CKD')
    if (ctx.meds.some((m) => (m.drug_class || '').toLowerCase() === 'diuretic') && !out.some((al) => al.code === 'htn_ckd_diuretic')) {
      out.push({
        code: 'htn_ckd_diuretic', domain: 'ckd', severity: 'info', recipient: 'caregiver',
        title: 'Review diuretic dose', message: 'HTN + CKD: diuretic dosing should be reviewed with the prescriber.',
        messageAr: 'ارتفاع الضغط مع مرض الكلى: يُنصح بمراجعة جرعة مدرّ البول.', source: 'HTN+CKD diuretic review',
      })
    }
  }

  // HF + CKD: fluid balance is precarious → weight/SpO2 alerts escalate
  if (has('has_heart_failure') && has('has_ckd')) {
    escalate((al) => al.domain === 'heart_failure' && (al.code.startsWith('hf_weight') || al.code.startsWith('hf_spo2')), 'HF+CKD')
  }

  // §5.2 CKD Stage 4 → alert every out-of-range reading to caregiver; Stage 5 → escalate all
  if (has('has_ckd')) {
    const stage = effectiveStage(ctx)
    if (stage && STAGE_ORDER.indexOf(stage) >= STAGE_ORDER.indexOf('4')) {
      out = out.map((al) => al.recipient === 'patient' && al.severity !== 'info'
        ? { ...al, recipient: 'caregiver', source: `${al.source} +CKD${stage}` } : al)
      if (stage === '5') escalate((al) => al.severity === 'warning' || al.severity === 'urgent', 'CKD5')
    }
  }

  // DM + HF: tighter post-meal glucose target (8.5) — add nudge if exceeded
  if (has('has_diabetes') && has('has_heart_failure')) {
    const g = ctx.glucoseMmol[0]
    if (g && g.tag === 'post_meal' && g.v > GLUCOSE.dmHfPostMealTarget && !out.some((al) => al.code === 'glucose_high' || al.code === 'glucose_critical_high')) {
      out.push({
        code: 'dm_hf_postmeal', domain: 'diabetes', severity: 'warning', recipient: 'caregiver',
        value: g.v, title: 'Post-meal glucose high (HF)', message: `Glucose ${g.v} mmol/L: DM+HF post-meal target is <${GLUCOSE.dmHfPostMealTarget}.`,
        messageAr: `سكر بعد الأكل ${g.v}، الهدف مع قصور القلب أقل من ${GLUCOSE.dmHfPostMealTarget}.`, source: 'DM+HF post-meal 8.5',
      })
    }
    // Weight-gain flag → prompt a glucose re-check
    if (out.some((al) => al.code.startsWith('hf_weight') && al.code !== 'hf_weight_loss') && !out.some((al) => al.code === 'dm_hf_recheck')) {
      out.push({
        code: 'dm_hf_recheck', domain: 'diabetes', severity: 'info', recipient: 'patient',
        title: 'Check your glucose', message: 'Your weight changed: please take a glucose reading too.',
        messageAr: 'تغيّر وزنك، يرجى قياس السكر أيضًا.', source: 'DM+HF weight→glucose recheck',
      })
    }
  }

  // Polypharmacy + Dementia: adherence failures escalate (can't self-correct)
  if (ctx.meds.length >= 5 && has('has_dementia')) {
    escalate((al) => al.code.startsWith('adherence'), 'Poly+Dementia')
  }

  // HTN + Dementia: silent crisis risk → any urgency-level BP → emergency
  if (has('has_hypertension') && has('has_dementia')) {
    upgradeRecipientToEmergency(['bp_urgency'], 'HTN+Dementia')
  }

  // Post-discharge + Any: everything is one acuity higher during the window
  if (p.post_discharge_active) {
    escalate((al) => al.severity !== 'emergency' && al.domain !== 'post_discharge', 'PostDischarge')
  }

  return out
}
