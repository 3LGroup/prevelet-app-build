/**
 * The alert floor — pure functions, no Supabase, no React Native.
 *
 * Deliberately dependency-free so it runs under `node --test` exactly as it
 * runs in the app, the same split lib/ble/protocol.ts uses. This is the rule
 * that keeps the AI review honest, so it must be testable in isolation.
 *
 * The rule: the review may add alerts and raise severities freely. It may quiet
 * only 'info' and 'warning'. An 'urgent' or 'emergency' finding raised by the
 * deterministic engine survives no matter what comes back.
 */
import type { ClinicalAlert, Severity } from './types'

export const SEV_RANK: Record<Severity, number> = { info: 0, warning: 1, urgent: 2, emergency: 3 }

/** Strictly above this, an alert can never be quieted by the review. */
export const QUIET_CEILING = SEV_RANK.warning

export function canQuiet(severity: Severity): boolean {
  return SEV_RANK[severity] <= QUIET_CEILING
}

/**
 * Re-apply the floor to whatever the review returned.
 * Restores anything urgent-or-above that went missing, and undoes any
 * downgrade below the severity the engine originally assigned.
 */
export function restoreFloor(engine: ClinicalAlert[], returned: ClinicalAlert[]) {
  const seen = new Set(returned.map((a) => a.code))
  const restored: string[] = []
  const out = [...returned]

  for (const a of engine) {
    if (!canQuiet(a.severity) && !seen.has(a.code)) {
      out.push(a)
      restored.push(a.code)
    }
  }

  const byCode = new Map(engine.map((a) => [a.code, a]))
  const floored = out.map((a) => {
    const orig = byCode.get(a.code)
    if (orig && SEV_RANK[a.severity] < SEV_RANK[orig.severity]) {
      restored.push(a.code)
      return { ...a, severity: orig.severity }
    }
    return a
  })

  return { alerts: floored, restored }
}
