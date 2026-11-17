/**
 * Per-patient threshold overrides — load, validate, merge, persist.
 *
 * The documented defaults in thresholds.ts are never mutated. An override is a
 * separate per-patient row, merged at read time, and always clamped to the
 * registry bounds so a stored bad value cannot poison the engine.
 *
 * Degrades safely: if the overrides table is missing (migration not yet
 * applied) every read returns the defaults and every write is a no-op that
 * warns. The engine keeps working exactly as documented.
 */
import { supabase } from '../supabase'
import { logAudit } from '../audit'
import { t } from '../i18n'
import {
  REGISTRY_BY_KEY, THRESHOLD_REGISTRY, clampToBounds, classifyChange,
  type ThresholdSpec, type ChangeKind,
} from './thresholdRegistry'

export interface ResolvedThreshold {
  spec: ThresholdSpec
  /** The value actually in force. */
  value: number
  /** True when a caregiver override is active. */
  overridden: boolean
  change: ChangeKind
  updatedAt?: string | null
  updatedBy?: string | null
}

export type ThresholdMap = Record<string, number>

/**
 * Overrides for one patient, keyed by registry key. Values are clamped to the
 * registry bounds and unknown keys are dropped, so nothing outside the
 * registry can ever reach the engine.
 */
export async function loadOverrides(patientId: string): Promise<ThresholdMap> {
  try {
    const { data, error } = await supabase
      .from('patient_threshold_overrides')
      .select('threshold_key, value')
      .eq('patient_id', patientId)
    if (error) return {}
    const out: ThresholdMap = {}
    for (const row of data ?? []) {
      const spec = REGISTRY_BY_KEY[(row as any).threshold_key]
      if (!spec) continue // unknown key — ignore rather than trust
      out[spec.key] = clampToBounds(spec, Number((row as any).value))
    }
    return out
  } catch {
    return {}
  }
}

/** Every registry entry with its effective value, for the settings screen. */
export async function resolveAll(patientId: string): Promise<ResolvedThreshold[]> {
  const overrides = await loadOverrides(patientId)
  let meta: Record<string, { updated_at?: string; updated_by?: string }> = {}
  try {
    const { data } = await supabase
      .from('patient_threshold_overrides')
      .select('threshold_key, updated_at, updated_by')
      .eq('patient_id', patientId)
    meta = Object.fromEntries((data ?? []).map((r: any) => [r.threshold_key, r]))
  } catch { /* metadata is optional */ }

  return THRESHOLD_REGISTRY.map((spec) => {
    const value = overrides[spec.key] ?? spec.default
    return {
      spec,
      value,
      overridden: spec.key in overrides,
      change: classifyChange(spec, value),
      updatedAt: meta[spec.key]?.updated_at ?? null,
      updatedBy: meta[spec.key]?.updated_by ?? null,
    }
  })
}

/**
 * Persist one override.
 *
 * Loosening a threshold is permitted but never silent: the caller must pass
 * `acknowledgedLooser`, and the change is audit-logged either way with both the
 * old and new values so it can be reviewed later.
 */
export async function saveOverride(
  patientId: string,
  key: string,
  rawValue: number,
  opts: { acknowledgedLooser?: boolean; reason?: string } = {},
): Promise<{ ok: boolean; error?: string; value?: number }> {
  const spec = REGISTRY_BY_KEY[key]
  if (!spec) return { ok: false, error: t('common.unknownSetting') }

  if (!Number.isFinite(rawValue)) return { ok: false, error: t('common.enterANumber') }
  if (rawValue < spec.min || rawValue > spec.max) {
    return { ok: false, error: t('common.mustBeBetween', { min: spec.min, max: spec.max, unit: spec.unit }) }
  }

  const value = clampToBounds(spec, rawValue)
  const change = classifyChange(spec, value)

  if (change === 'looser' && !opts.acknowledgedLooser) {
    return { ok: false, error: 'LOOSER_NEEDS_CONFIRMATION' }
  }

  const { error } = await supabase.from('patient_threshold_overrides').upsert(
    { patient_id: patientId, threshold_key: key, value, updated_at: new Date().toISOString() },
    { onConflict: 'patient_id,threshold_key' },
  )
  if (error) {
    console.warn('[thresholds] save failed (is migration 20260818000000 applied?):', error.message)
    return { ok: false, error: t('common.couldNotSaveTryAgain') }
  }

  await logAudit('clinical.threshold.override', {
    entity: 'patient_threshold_overrides',
    entityId: key,
    patientId,
    meta: { key, from: spec.default, to: value, change, reason: opts.reason ?? null },
  })
  return { ok: true, value }
}

/** Remove an override and fall back to the documented default. */
export async function resetOverride(patientId: string, key: string): Promise<boolean> {
  const spec = REGISTRY_BY_KEY[key]
  if (!spec) return false
  const { error } = await supabase
    .from('patient_threshold_overrides')
    .delete()
    .eq('patient_id', patientId)
    .eq('threshold_key', key)
  if (error) return false
  await logAudit('clinical.threshold.reset', {
    entity: 'patient_threshold_overrides', entityId: key, patientId,
    meta: { key, restoredTo: spec.default },
  })
  return true
}

/** Reset every override for a patient back to the documented defaults. */
export async function resetAll(patientId: string): Promise<boolean> {
  const { error } = await supabase
    .from('patient_threshold_overrides').delete().eq('patient_id', patientId)
  if (error) return false
  await logAudit('clinical.threshold.resetAll', {
    entity: 'patient_threshold_overrides', patientId,
  })
  return true
}
