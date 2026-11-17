import { ClinicalAlert, ClinicalContext } from '../types'
import { CKD, CKD_STAGE_BY_EGFR } from '../thresholds'

const STAGE_ORDER = ['1', '2', '3a', '3b', '4', '5']
const atLeast = (stage: string, min: string) => STAGE_ORDER.indexOf(stage) >= STAGE_ORDER.indexOf(min)

/** §5 CKD: eGFR staging + drug-interaction flags for Stage 3b+. (BP target handled in §2.) */
export function evaluateCkd(ctx: ClinicalContext): ClinicalAlert[] {
  if (!ctx.profile.has_ckd) return []
  const out: ClinicalAlert[] = []
  const stage = effectiveStage(ctx)
  if (!stage) return out

  // Stage advisory when 4–5
  if (atLeast(stage, '4')) {
    out.push(a('ckd_advanced', 'ckd', 'warning', 'caregiver', undefined,
      `Advanced CKD (Stage ${stage})`, 'Advanced kidney disease: all related alerts escalate.',
      `مرض كلوي متقدم (مرحلة ${stage}).`, 'KDIGO staging'))
  }

  // ── Drug-interaction flags (Stage 3b+) ────────────────────────────────────
  if (atLeast(stage, '3b')) {
    for (const m of ctx.meds) {
      const c = (m.drug_class || '').toLowerCase()
      if (c === 'nsaid') {
        out.push(a('ckd_drug_nsaid', 'ckd', 'urgent', 'caregiver', undefined,
          'NSAID with CKD: avoid', `${m.name} (NSAID) can worsen kidney function in Stage ${stage}. HARD flag.`,
          `${m.name} (مضاد التهاب) يضر الكلى في المرحلة ${stage}، تجنّب.`, 'KDIGO NSAID HARD flag'))
      } else if (c === 'metformin' && (atLeast(stage, '4') || (ctx.profile.egfr != null && ctx.profile.egfr < 30))) {
        // §5.3 metformin SOFT flag applies specifically when eGFR < 30 (Stage 4+)
        out.push(a('ckd_drug_metformin', 'ckd', 'warning', 'caregiver', undefined,
          'Metformin: review', `${m.name}: review with prescriber: eGFR < 30 (lactic-acidosis risk).`,
          `${m.name} (ميتفورمين): راجع الطبيب، معدل الترشيح أقل من ٣٠.`, 'KDIGO Metformin SOFT flag'))
      } else if (c === 'ace_inhibitor') {
        out.push(a('ckd_drug_acei', 'ckd', 'info', 'caregiver', undefined,
          'ACE inhibitor: monitor potassium', `${m.name} with Stage ${stage} CKD: monitor potassium & eGFR.`,
          `${m.name} (مثبط الإنزيم) راقب البوتاسيوم في المرحلة ${stage}.`, 'KDIGO ACEi MONITOR flag'))
      }
    }
  }
  void CKD
  return out
}

export function effectiveStage(ctx: ClinicalContext): string | null {
  if (ctx.profile.ckd_stage) return ctx.profile.ckd_stage
  if (ctx.profile.egfr != null) return CKD_STAGE_BY_EGFR(ctx.profile.egfr)
  return null
}

function a(code: string, domain: ClinicalAlert['domain'], severity: ClinicalAlert['severity'],
  recipient: ClinicalAlert['recipient'], value: number | undefined, title: string,
  message: string, messageAr: string, source: string, booster?: string): ClinicalAlert {
  return { code, domain, severity, recipient, value, title, message, messageAr, source, booster }
}
