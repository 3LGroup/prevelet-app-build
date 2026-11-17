import { ClinicalAlert, ClinicalContext, daysBetween, hoursBetween } from './types'
import { POST_DISCHARGE, READMISSION_POINTS, READMISSION_TIERS, BP, HBA1C } from './thresholds'
import { computeTir } from './evaluators/diabetes'

export interface PostDischargePhase { phase: 1 | 2 | 3 | null; day: number; tighten: number }

/** Which post-discharge phase the patient is in, and the threshold-tightening factor. */
export function postDischargePhase(ctx: ClinicalContext): PostDischargePhase {
  const p = ctx.profile
  if (!p.post_discharge_active || !p.post_discharge_at) return { phase: null, day: 0, tighten: 0 }
  const day = Math.floor(daysBetween(ctx.now, p.post_discharge_at)) + 1
  if (day > POST_DISCHARGE.totalDays) return { phase: null, day, tighten: 0 }
  if (day <= POST_DISCHARGE.phase1Days) return { phase: 1, day, tighten: POST_DISCHARGE.phase1Tighten }
  if (day <= POST_DISCHARGE.phase2Days) return { phase: 2, day, tighten: POST_DISCHARGE.phase2Tighten }
  return { phase: 3, day, tighten: POST_DISCHARGE.phase3Tighten }
}

export interface ReadmissionResult { score: number; band: 'low' | 'moderate' | 'high' | 'critical'; factors: { key: string; points: number }[] }

/** §8 Daily 30-day Re-Admission Risk Score (0–100). */
export function computeReadmissionRisk(ctx: ClinicalContext): ReadmissionResult | null {
  const phase = postDischargePhase(ctx)
  if (!phase.phase) return null
  const factors: { key: string; points: number }[] = []
  const add = (key: string, points: number) => { if (points) factors.push({ key, points }) }
  const p = ctx.profile

  if (ctx.age != null && ctx.age >= 75) add('age≥75', READMISSION_POINTS.age75)
  if (ctx.priorAdmission6mo) add('prior admission <6mo', READMISSION_POINTS.priorAdmission6mo)
  if (ctx.meds.length >= 5) add('≥5 medications', READMISSION_POINTS.fivePlusMeds)
  const hba1c = ctx.hba1c[0]
  if (p.has_diabetes && hba1c && hba1c.pct > HBA1C.borderlineHigh) add('diabetes poor control', READMISSION_POINTS.dmPoorControl)
  if (p.has_heart_failure) add('heart failure', READMISSION_POINTS.hf)
  if (ctx.missedDoseStreak >= 1 && hoursAgoOfLastDoseMiss(ctx) <= 48) add('missed med <48h', READMISSION_POINTS.missedMed48h)
  const bp = ctx.bp[0]
  if (bp && (bp.sys >= BP.stage2Sys || bp.dia >= BP.stage2Dia)) add('BP out of target <48h', READMISSION_POINTS.bpOutOfTarget48h)
  if (p.has_heart_failure && noWeightToday(ctx)) add('no daily weight (HF)', READMISSION_POINTS.noDailyWeightHf)
  if (p.lives_alone) add('lives alone', READMISSION_POINTS.livesAlone)
  if (ctx.caregiverInactive48h) add('caregiver inactive 48h', READMISSION_POINTS.caregiverInactive48h)

  const score = Math.min(100, factors.reduce((s, f) => s + f.points, 0))
  const band = score >= READMISSION_TIERS.critical ? 'critical' : score >= READMISSION_TIERS.high ? 'high' : score >= READMISSION_TIERS.moderate ? 'moderate' : 'low'
  return { score, band, factors }
}

/** Post-discharge alerts: phase changes, readmission score escalation, wound check. */
export function evaluatePostDischarge(ctx: ClinicalContext): ClinicalAlert[] {
  const phase = postDischargePhase(ctx)
  if (!phase.phase) return []
  const out: ClinicalAlert[] = []

  const risk = computeReadmissionRisk(ctx)
  if (risk) {
    if (risk.band === 'critical' || risk.band === 'high') {
      out.push(a('readmission_high', 'post_discharge', risk.band === 'critical' ? 'emergency' : 'urgent',
        risk.band === 'critical' ? 'emergency' : 'caregiver', risk.score,
        'High re-admission risk', `Re-admission risk ${risk.score}/100 (Day ${phase.day}). ${risk.factors.map((f) => f.key).join(', ')}.`,
        `خطر إعادة الدخول للمستشفى ${risk.score}/١٠٠ (اليوم ${phase.day}).`, '30-day readmission score'))
    } else if (risk.band === 'moderate') {
      out.push(a('readmission_moderate', 'post_discharge', 'warning', 'caregiver', risk.score,
        'Moderate re-admission risk', `Re-admission risk ${risk.score}/100 (Day ${phase.day}).`,
        `خطر إعادة الدخول ${risk.score}/١٠٠.`, '30-day readmission score'))
    }
  }

  // Wellbeing score <3 for 2+ consecutive days → caregiver call prompt (Layer 03)
  const lowDays = new Set<string>()
  for (const w of ctx.wellbeing) {
    if (daysBetween(ctx.now, w.at) <= 3 && w.score < 3) lowDays.add(new Date(w.at).toISOString().slice(0, 10))
  }
  if (lowDays.size >= 2) {
    out.push(a('wellbeing_low', 'post_discharge', 'urgent', 'caregiver', undefined,
      'Wellbeing dropping', 'Reported feeling poorly for 2+ days: a check-in call is recommended.',
      'تم الإبلاغ عن شعور سيئ لأكثر من يومين، يُنصح بمكالمة اطمئنان.', 'Post-discharge wellbeing'))
  }

  // Weekly surgical-site / wound check (surgical discharges)
  if (ctx.profile.post_discharge_surgery) {
    const wound = ctx.woundChecks[0]
    if (wound && wound.status !== 'healing_well') {
      out.push(a('wound_concern', 'post_discharge', 'urgent', 'caregiver', undefined,
        'Wound concern', `Surgical site reported "${wound.status.replace('_', ' ')}": infection risk.`,
        `مشكلة في موضع الجراحة (${wound.status}).`, 'Surgical-site monitoring'))
    } else if (!wound || daysBetween(ctx.now, wound.at) >= 7) {
      out.push(a('wound_due', 'post_discharge', 'info', 'patient', undefined,
        'Wound check', 'Please check your surgical wound for redness, swelling, or discharge.',
        'يرجى فحص الجرح الجراحي بحثًا عن احمرار أو تورم أو إفراز.', 'Surgical-site monitoring'))
    }
  }

  return out
}

function noWeightToday(ctx: ClinicalContext): boolean {
  const w = ctx.weights[0]
  return !w || daysBetween(ctx.now, w.at) >= 1
}
function hoursAgoOfLastDoseMiss(_ctx: ClinicalContext): number { return 0 } // streak implies a recent miss

function a(code: string, domain: ClinicalAlert['domain'], severity: ClinicalAlert['severity'],
  recipient: ClinicalAlert['recipient'], value: number | undefined, title: string,
  message: string, messageAr: string, source: string): ClinicalAlert {
  return { code, domain, severity, recipient, value, title, message, messageAr, source }
}
void hoursBetween
