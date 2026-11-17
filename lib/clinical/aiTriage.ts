/**
 * AI review pass, client side.
 *
 * The deterministic engine always runs first and always produces the alerts.
 * When a patient is set to `alert_mode = 'ai'`, this module sends that result to
 * the ai-triage edge function for review and merges what comes back.
 *
 * The safety floor is enforced in THREE independent places, on purpose:
 *   1. the system prompt tells the model the rule,
 *   2. the edge function re-applies it to whatever the model returned,
 *   3. this module re-applies it again to whatever the edge function returned.
 * Any one of the three can fail without an urgent finding being lost.
 *
 * Every failure path — network, timeout, bad payload, missing key, a model
 * refusal — returns the engine's alerts unchanged. The review can reduce noise.
 * It can never reduce the floor.
 */
import { supabase } from '../supabase'
import type { ClinicalAlert, ClinicalContext } from './types'
import type { News2Result } from './news2'
import { restoreFloor } from './alertFloor'

const TIMEOUT_MS = 12_000

export type AlertMode = 'algorithmic' | 'ai'

export interface TriageOutcome {
  alerts: ClinicalAlert[]
  /** What actually decided these alerts, after any fallback. */
  mode: 'algorithmic' | 'ai' | 'algorithmic-fallback'
  /** One line for the caregiver. Empty in algorithmic mode. */
  summary: string
  suppressed: string[]
  escalated: string[]
  /** Codes the review tried to quiet but was not allowed to. */
  overridden: string[]
  fallbackReason?: string
}

const passthrough = (alerts: ClinicalAlert[], reason?: string): TriageOutcome => ({
  alerts,
  mode: reason ? 'algorithmic-fallback' : 'algorithmic',
  summary: '',
  suppressed: [],
  escalated: [],
  overridden: [],
  ...(reason ? { fallbackReason: reason } : {}),
})

export async function reviewAlerts(args: {
  patientId: string
  mode: AlertMode | null | undefined
  context: ClinicalContext
  thresholds: Record<string, number>
  news2: News2Result
  engineAlerts: ClinicalAlert[]
  recentAlerts?: { code: string; severity: string; at: string; acknowledged: boolean }[]
}): Promise<TriageOutcome> {
  if (args.mode !== 'ai') return passthrough(args.engineAlerts)

  try {
    const invoke = supabase.functions.invoke('ai-triage', {
      body: {
        patientId: args.patientId,
        context: args.context,
        thresholds: args.thresholds,
        news2: args.news2,
        engineAlerts: args.engineAlerts,
        recentAlerts: args.recentAlerts ?? [],
      },
    })
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('ai-triage timed out')), TIMEOUT_MS))

    const { data, error } = (await Promise.race([invoke, timeout])) as any
    if (error) return passthrough(args.engineAlerts, error.message ?? 'invoke failed')
    if (!data || !Array.isArray(data.alerts)) {
      return passthrough(args.engineAlerts, 'malformed response')
    }
    if (data.fellBack) {
      return passthrough(args.engineAlerts, data.fallbackReason ?? 'edge fallback')
    }

    const { alerts, restored } = restoreFloor(args.engineAlerts, data.alerts as ClinicalAlert[])
    if (restored.length) {
      console.warn('[ai-triage] floor restored for', restored.join(', '))
    }
    return {
      alerts,
      mode: 'ai',
      summary: typeof data.summary === 'string' ? data.summary : '',
      suppressed: Array.isArray(data.suppressed) ? data.suppressed : [],
      escalated: Array.isArray(data.escalated) ? data.escalated : [],
      overridden: [...(Array.isArray(data.overridden) ? data.overridden : []), ...restored],
    }
  } catch (e) {
    return passthrough(args.engineAlerts, e instanceof Error ? e.message : String(e))
  }
}

