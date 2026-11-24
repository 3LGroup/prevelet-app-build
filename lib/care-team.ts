/**
 * Consent-based caregiver linking (File 02, migration 20261019100100).
 * Thin wrappers over the SECURITY DEFINER functions so screens get a plain
 * result and a translated error key, never a raw Postgres message.
 */
import { supabase } from './supabase'
import { logAudit } from './audit'

export interface Invitation { code: string; expires_at: string }

/** Postgres exception text → a team.* string key. */
function errorKey(message: string | undefined): string {
  const m = message ?? ''
  if (m.includes('invalid_code')) return 'team.errInvalid'
  if (m.includes('own_code')) return 'team.errOwn'
  if (m.includes('already_linked')) return 'team.errAlready'
  if (m.includes('no_slots')) return 'team.errSlots'
  if (m.includes('too_many_attempts')) return 'team.errTooMany'
  if (m.includes('last_admin')) return 'team.lastAdmin'
  if (m.includes('not allowed')) return 'team.adminOnly'
  return 'team.errGeneric'
}

export async function createInvitation(patientId?: string): Promise<{ ok: true; invite: Invitation } | { ok: false; errorKey: string }> {
  const { data, error } = await supabase.rpc('create_invitation', patientId ? { p_patient_id: patientId } : {})
  if (error || !data?.code) return { ok: false, errorKey: error ? errorKey(error.message) : 'team.codeFailed' }
  logAudit('care_team.invite', { entity: 'invitations', patientId })
  return { ok: true, invite: data as Invitation }
}

/** Normalise what was typed: spaces, dashes and case don't matter. */
export const normaliseCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '')

export async function redeemInvitation(code: string, relationship?: string) {
  const { data, error } = await supabase.rpc('redeem_invitation', {
    p_code: normaliseCode(code),
    p_relationship: relationship?.trim() || null,
  })
  if (error) return { ok: false as const, errorKey: errorKey(error.message) }
  // An unknown/used/expired code comes back as { error } (not raised) so the
  // failed attempt is counted towards the guessing limit.
  if ((data as any)?.error) return { ok: false as const, errorKey: errorKey(String((data as any).error)) }
  const res = data as { patient_id: string; patient_name: string | null; role: string }
  logAudit('patient.link', { entity: 'caregiver_patients', patientId: res.patient_id })
  return { ok: true as const, patientId: res.patient_id, patientName: res.patient_name, role: res.role }
}

export async function removeCaregiver(patientId: string, caregiverId: string) {
  const { error } = await supabase.rpc('remove_caregiver', { p_patient_id: patientId, p_caregiver_id: caregiverId })
  if (error) return { ok: false as const, errorKey: errorKey(error.message) }
  logAudit('care_team.remove', { entity: 'caregiver_patients', entityId: caregiverId, patientId })
  return { ok: true as const }
}

/** The Care Admin (or the person) lets another caregiver edit medicines and tasks, or stops it. */
export async function setCaregiverEditAccess(patientId: string, caregiverId: string, allow: boolean) {
  const { error } = await supabase.rpc('set_caregiver_edit_access', { p_patient_id: patientId, p_caregiver_id: caregiverId, p_allow: allow })
  if (error) return { ok: false as const, errorKey: errorKey(error.message) }
  return { ok: true as const }
}

/**
 * The order caregivers are asked for help, after the primary (founder, 24 Nov 2026:
 * "Admin, Second, Third"). The person or a Care Admin; ids in their new order.
 */
export async function setCaregiverOrder(patientId: string, caregiverIds: string[]) {
  const { error } = await supabase.rpc('set_caregiver_order', { p_patient_id: patientId, p_caregiver_ids: caregiverIds })
  if (error) return { ok: false as const, errorKey: errorKey(error.message) }
  return { ok: true as const }
}

export async function setCaregiverRole(patientId: string, caregiverId: string, role: 'care_admin' | 'caregiver') {
  const { error } = await supabase.rpc('set_caregiver_role', { p_patient_id: patientId, p_caregiver_id: caregiverId, p_role: role })
  if (error) return { ok: false as const, errorKey: errorKey(error.message) }
  return { ok: true as const }
}
