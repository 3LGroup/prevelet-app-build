import { ClinicalAlert, ClinicalContext } from '../types'
import { computeNews2, News2Result } from '../news2'

/**
 * §1 NEWS2 baseline deterioration layer (RCP / NHS England) — the "always-on"
 * safety net beneath the condition modules. Uses the most recent sensed vitals
 * (SpO₂, HR, systolic BP, temperature). Emits one aggregate alert so it doesn't
 * duplicate the per-parameter alerts the condition evaluators already raise.
 *
 *  - band 'high'   (≥7)            → emergency (caregiver + emergency contact)
 *  - band 'medium' (5–6 or any 3)  → urgent (caregiver)
 *  - band 'low'/'none'             → no standalone alert (logged into tier only)
 */
export function evaluateNews2(ctx: ClinicalContext): { result: News2Result; alerts: ClinicalAlert[] } {
  const result = computeNews2({
    spo2: ctx.spo2[0]?.v ?? null,
    heartRate: ctx.hr[0]?.v ?? null,
    systolic: ctx.bp[0]?.sys ?? null,
    temperature: ctx.temp[0]?.v ?? null,
    // respiratory rate, supplemental O₂ and consciousness aren't sensed by the band
  })

  const alerts: ClinicalAlert[] = []
  const which = result.abnormal.length ? ` (${result.abnormal.join(', ')})` : ''

  if (result.band === 'high') {
    alerts.push(a('news2_critical', 'emergency', 'emergency', result.total,
      'Vital signs critical',
      `Early-warning score ${result.total}: several vital signs are outside the safe range${which}. Seek help now.`,
      `مؤشر الإنذار المبكر ${result.total}، عدة علامات حيوية خارج النطاق الآمن${which}. اطلب المساعدة الآن.`,
      'spo2Under90'))
  } else if (result.band === 'medium') {
    alerts.push(a('news2_elevated', 'urgent', 'caregiver', result.total,
      'Vital signs need attention',
      `Early-warning score ${result.total}${which}. A carer should check in.`,
      `مؤشر الإنذار المبكر ${result.total}${which}. يُفضّل أن يطمئن أحد مقدمي الرعاية.`,
      undefined))
  }

  return { result, alerts }
}

function a(code: string, severity: ClinicalAlert['severity'], recipient: ClinicalAlert['recipient'],
  value: number, title: string, message: string, messageAr: string, booster?: string): ClinicalAlert {
  return {
    code, domain: 'general', severity, recipient, value, title, message, messageAr,
    source: 'NEWS2 (Royal College of Physicians / NHS England)', booster,
  }
}
