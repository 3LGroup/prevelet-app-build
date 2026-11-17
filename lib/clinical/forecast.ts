/**
 * Health outlook — client side.
 *
 * The deterministic detectors in diseaseSignals.ts always run first. When the
 * patient's alert_mode is 'ai', those findings plus the underlying vitals go to
 * the ai-forecast function, which weighs them together and writes the result for
 * two audiences. When it is not, or when anything fails, the same detectors'
 * output is shaped into the same structure so the screens render identically.
 *
 * The contract is re-checked here, independently of the edge function:
 * nothing above 'warning', no medication instruction, no diagnostic claim.
 * A forecast must never be able to impersonate an alarm.
 */
import { supabase } from '../supabase'
import type { ClinicalContext } from './types'
import { detectDiseaseSignals, type DiseaseSignal } from './diseaseSignals'
import { enforceContract, type Forecast, type ForecastItem } from './forecastContract'
import { t, LANG } from '../i18n'

const TIMEOUT_MS = 20_000

type Profile = ClinicalContext['profile']

/**
 * The detectors write English (it also goes to the ai-forecast function), so
 * the Arabic caregiver text for the rules-only outlook is rebuilt here from
 * each signal's evidence. Display only — nothing here is stored or compared.
 */
function arabicCaregiver(s: DiseaseSignal, profile: Profile | undefined):
  { titleAr: string; bodyAr: string; whatToAskAr: string } | null {
  const e = s.evidence
  let pattern: string
  let meaning: string
  switch (s.code) {
    case 'signal_nocturnal_desat':
      pattern = t('common.sigDesatPattern', { below: e.below90, total: e.nightReadings, nights: e.nights })
      meaning = t('common.sigDesatMeaning')
      break
    case 'signal_resting_hr_drift':
      pattern = t('common.sigHrDriftPattern', { recent: e.recentMean, baseline: e.baselineMean, rise: e.rise })
      meaning = t('common.sigHrDriftMeaning')
      break
    case 'signal_bp_uncontrolled':
      pattern = t('common.sigBpPattern', { above: e.aboveTarget, total: e.readings, sys: e.sysTarget, dia: e.diaTarget })
      meaning = profile?.has_hypertension ? t('common.sigBpMeaningKnown') : t('common.sigBpMeaningNew')
      break
    case 'signal_infection_pattern':
      pattern = t('common.sigInfectionPattern', { temp: e.peakTempC, rise: e.hrRise })
      meaning = t('common.sigInfectionMeaning')
      break
    case 'signal_hf_decompensation': {
      const c = String(e.corroborating ?? '')
      const oxygen = c.includes('oxygen'), hr = c.includes('heart rate')
      const key = oxygen && hr ? 'common.sigHfPatternBoth' : oxygen ? 'common.sigHfPatternOxygen' : 'common.sigHfPatternHr'
      pattern = t(key, { kg: e.weightGainKg })
      meaning = profile?.has_heart_failure ? t('common.sigHfMeaningKnown') : t('common.sigHfMeaningNew')
      break
    }
    case 'signal_glycaemic_drift':
      pattern = t('common.sigGlucoseDriftPattern', { recent: e.recentMean, prior: e.priorMean })
      meaning = t('common.sigGlucoseDriftMeaning')
      break
    default:
      return null
  }
  const id = s.code.replace('signal_', '')
  return {
    titleAr: t(`common.sigTitle_${id}`),
    bodyAr: `${pattern}\n\n${meaning}`,
    whatToAskAr: t(`common.sigAction_${id}`),
  }
}

/** Shape the deterministic signals into the same structure the UI renders. */
function fromSignals(signals: DiseaseSignal[], reason?: string, profile?: Profile): Forecast {
  return {
    items: signals.slice(0, 4).map((s) => ({
      code: s.code,
      confidence: 'moderate' as const,
      horizon: s.severity === 'urgent' ? 'now' : 'this month',
      caregiver: {
        title: s.pattern.split('.')[0].slice(0, 80),
        whatWeSaw: s.pattern,
        whatItMayMean: s.association,
        whatToAsk: s.action,
        ...(LANG === 'ar' ? arabicCaregiver(s, profile) ?? {} : {}),
      },
      patient: {
        title: 'Worth mentioning',
        body: 'Something in your recent readings is worth mentioning at your next appointment.',
        titleAr: t('common.outlookWorthMentioning'),
        bodyAr: t('common.outlookWorthMentioningBody'),
      },
    })),
    overall: null,
    mode: 'rules-only',
    generatedAt: new Date().toISOString(),
    ...(reason ? { degradedReason: reason } : {}),
  }
}

export async function getForecast(args: {
  patientId: string
  mode: 'algorithmic' | 'ai' | null | undefined
  context: ClinicalContext
}): Promise<Forecast> {
  const signals = detectDiseaseSignals(args.context)
  const profile = args.context.profile
  if (args.mode !== 'ai') return fromSignals(signals, undefined, profile)

  try {
    const invoke = supabase.functions.invoke('ai-forecast', {
      body: { patientId: args.patientId, context: args.context, signals },
    })
    const timeout = new Promise<never>((_, rej) =>
      setTimeout(() => rej(new Error('ai-forecast timed out')), TIMEOUT_MS))
    const { data, error } = (await Promise.race([invoke, timeout])) as any

    if (error) return fromSignals(signals, error.message ?? 'invoke failed', profile)
    if (!data || !Array.isArray(data.items)) return fromSignals(signals, 'malformed response', profile)
    if (data.degraded) return fromSignals(signals, data.degradedReason ?? 'edge degraded', profile)

    return {
      items: enforceContract(data.items as ForecastItem[]),
      overall: data.overall ?? null,
      mode: 'ai',
      generatedAt: data.generatedAt ?? new Date().toISOString(),
    }
  } catch (e) {
    return fromSignals(signals, e instanceof Error ? e.message : String(e), profile)
  }
}

export type { Forecast, ForecastItem } from './forecastContract'
