import { ClinicalAlert, ClinicalContext, meanSd, daysBetween } from '../types'
import { BP } from '../thresholds'
import { th } from '../thresholdRegistry'

/** §2 Hypertension: classification, morning surge, orthostatic drop, variability. */
export function evaluateHypertension(ctx: ClinicalContext): ClinicalAlert[] {
  if (!ctx.profile.has_hypertension && !ctx.profile.has_ckd && !ctx.profile.has_dementia) {
    // BP still monitored if any reading exists, but only HTN/CKD/dementia patients are scored here
  }
  const out: ClinicalAlert[] = []
  const r = ctx.bp[0]
  const dem = ctx.profile.has_dementia
  const ckd = ctx.profile.has_ckd

  // ── Classification ────────────────────────────────────────────────────────
  if (r) {
    const { sys, dia } = r
    const urgencySys = dem ? BP.dementiaUrgencySys : BP.urgencySys // dementia tightens to 160
    if (sys >= BP.urgencySys || dia >= BP.urgencyDia) {
      out.push(a('bp_crisis', 'hypertension', 'emergency', 'emergency', sys,
        'Hypertensive crisis', `BP ${sys}/${dia}: call emergency if chest pain, breathlessness, or weakness.`,
        `أزمة ضغط ${sys}/${dia}، اتصل بالطوارئ عند ألم الصدر أو ضيق التنفس.`, 'ACC/AHA crisis', 'htnUrgency'))
    } else if (sys >= urgencySys) {
      out.push(a('bp_urgency', 'hypertension', 'urgent', 'caregiver', sys,
        'Blood pressure very high', `BP ${sys}/${dia}: urgent review.`,
        `ضغط الدم مرتفع جدًا ${sys}/${dia}.`, dem ? 'Dementia-tightened §3' : 'ACC/AHA', 'htnUrgency'))
    } else if (sys >= BP.stage2Sys || dia >= BP.stage2Dia) {
      out.push(a('bp_stage2', 'hypertension', 'warning', 'caregiver', sys,
        'Stage 2 hypertension', `BP ${sys}/${dia}, above target.`, `ضغط الدم ${sys}/${dia} (مرحلة ٢).`, 'ACC/AHA Stage 2'))
    } else if (sys >= BP.stage1Sys || dia >= BP.stage1Dia) {
      // CKD target is <130/80 → Stage 1 is out of target for CKD
      out.push(a('bp_stage1', 'hypertension', ckd ? 'warning' : 'info', ckd ? 'caregiver' : 'patient', sys,
        ckd ? 'BP above CKD target' : 'Stage 1 hypertension',
        `BP ${sys}/${dia}${ckd ? ': CKD target is <130/80.' : '.'}`,
        `ضغط الدم ${sys}/${dia}.`, ckd ? 'KDIGO BP target' : 'ACC/AHA Stage 1'))
    } else if (sys >= BP.elevatedSys) {
      out.push(a('bp_elevated', 'hypertension', 'info', 'patient', sys,
        'Elevated blood pressure', `BP ${sys}/${dia}, slightly elevated.`, `ضغط الدم ${sys}/${dia} مرتفع قليلًا.`, 'ACC/AHA elevated'))
    }
  }

  // ── §2.2 Morning surge (morning sys vs overnight mean) ─────────────────────
  const morning = ctx.bp.find((b) => { const h = new Date(b.at).getHours(); return h >= 6 && h <= 11 })
  const overnight = ctx.bp.filter((b) => { const h = new Date(b.at).getHours(); return h >= 0 && h <= 5 })
  if (morning && overnight.length) {
    const baseline = meanSd(overnight.map((b) => b.sys)).mean
    const surge = morning.sys - baseline
    if (surge >= th(ctx, 'bp.morningSurgeFlag')) {
      out.push(a('bp_morning_surge', 'hypertension', 'warning', 'caregiver', Math.round(surge),
        'Morning BP surge', `Morning BP rose ${Math.round(surge)} mmHg over the overnight average: stroke-risk window.`,
        `ارتفاع ضغط الصباح ${Math.round(surge)} مم زئبق عن متوسط الليل.`, 'Morning surge >35'))
    }
  }

  // §2.2 continued — the doc escalates a PATTERN, not a single spike:
  // "Morning surge pattern detection (3+ days = physician flag)". Only the
  // one-off spike above was implemented, so a patient surging every morning
  // never escalated beyond a caregiver warning.
  //
  // There is no 'physician' recipient in the alert model (Recipient is
  // patient | caregiver | emergency), so a physician-grade finding is raised as
  // urgent-to-caregiver and named as such in `source` until that routing exists.
  const surgeDays = new Set<string>()
  for (const b of ctx.bp) {
    const h = new Date(b.at).getHours()
    if (h < 6 || h > 11) continue
    const day = new Date(b.at).toISOString().slice(0, 10)
    const nightSame = ctx.bp.filter((n) => {
      const nh = new Date(n.at).getHours()
      return nh >= 0 && nh <= 5 && new Date(n.at).toISOString().slice(0, 10) === day
    })
    if (!nightSame.length) continue
    if (b.sys - meanSd(nightSame.map((n) => n.sys)).mean >= th(ctx, 'bp.morningSurgeFlag')) surgeDays.add(day)
  }
  if (surgeDays.size >= th(ctx, 'bp.morningSurgePatternDays')) {
    out.push(a('bp_morning_surge_pattern', 'hypertension', 'urgent', 'caregiver', surgeDays.size,
      'Repeated morning BP surges',
      `Morning surges on ${surgeDays.size} separate days: a physician should review the medication timing.`,
      `ارتفاع ضغط صباحي متكرر خلال ${surgeDays.size} أيام، يُنصح بمراجعة الطبيب لتوقيت الدواء.`,
      'Morning surge pattern 3+ days (physician flag)'))
  }

  // ── §2.3 Orthostatic hypotension (sitting/lying → standing drop) ───────────
  const standing = ctx.bp.find((b) => b.position === 'standing')
  const seated = ctx.bp.find((b) => b.position === 'sitting' || b.position === 'lying')
  if (standing && seated) {
    const sysDrop = seated.sys - standing.sys
    const diaDrop = seated.dia - standing.dia
    if (sysDrop >= BP.orthostaticSysDrop || diaDrop >= BP.orthostaticDiaDrop) {
      out.push(a('bp_orthostatic', 'hypertension', 'warning', 'caregiver', Math.round(sysDrop),
        'Orthostatic hypotension', `BP dropped ${Math.round(sysDrop)}/${Math.round(diaDrop)} on standing: fall risk.`,
        `هبوط الضغط عند الوقوف ${Math.round(sysDrop)}/${Math.round(diaDrop)}، خطر السقوط.`, 'Orthostatic ≥20/10', 'fallDetected'))
    }
  }

  // ── §2.4 BP variability (7-day SD of systolic) ────────────────────────────
  const since = new Date(ctx.now).getTime() - BP.variabilityWindowDays * 864e5
  const week = ctx.bp.filter((b) => new Date(b.at).getTime() >= since).map((b) => b.sys)
  if (week.length >= BP.variabilityMinReadings) {
    const { sd } = meanSd(week)
    if (sd >= BP.variabilityHigh) {
      out.push(a('bp_variability_high', 'hypertension', 'warning', 'caregiver', Math.round(sd),
        'High BP variability', `Systolic variability SD ${Math.round(sd)} mmHg (7 days): independent CV risk.`,
        `تذبذب ضغط الدم مرتفع (انحراف ${Math.round(sd)}).`, 'BP variability SD≥15', 'bpVariabilityHigh'))
    }
  }

  // ── §2.5 Medication timing correlation (informational, weekly summary) ──────
  // Proxy: on antihypertensives but the 7-day mean systolic is still Stage 2+ →
  // possible non-response. Informational only — never an emergency.
  const onAntihypertensive = ctx.meds.some((m) => ['antihypertensive', 'ace_inhibitor', 'diuretic'].includes((m.drug_class || '').toLowerCase()))
  if (onAntihypertensive && week.length >= BP.variabilityMinReadings) {
    const { mean } = meanSd(week)
    if (mean >= BP.stage2Sys) {
      out.push(a('bp_med_nonresponse', 'hypertension', 'info', 'caregiver', Math.round(mean),
        'Possible medication non-response', `7-day average systolic is ${Math.round(mean)} mmHg despite BP medication: review timing/dose with the physician.`,
        `متوسط الضغط الانقباضي لأسبوع ${Math.round(mean)} رغم الدواء، راجع التوقيت/الجرعة مع الطبيب.`, 'BP medication-timing correlation'))
    }
  }

  return out
}

function a(code: string, domain: ClinicalAlert['domain'], severity: ClinicalAlert['severity'],
  recipient: ClinicalAlert['recipient'], value: number | undefined, title: string,
  message: string, messageAr: string, source: string, booster?: string): ClinicalAlert {
  return { code, domain, severity, recipient, value, title, message, messageAr, source, booster }
}
