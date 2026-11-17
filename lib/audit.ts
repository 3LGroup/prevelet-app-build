/**
 * Audit logging — records sensitive actions (alert acknowledgement, care-team
 * changes, consent updates, data export) to the audit_logs table for security
 * and compliance. Best-effort and non-blocking.
 */
import { supabase } from './supabase'

export interface AuditMeta {
  entity?: string
  entityId?: string
  patientId?: string
  meta?: Record<string, any>
}

export async function logAudit(action: string, info: AuditMeta = {}): Promise<void> {
  try {
    const { data: auth } = await supabase.auth.getUser()
    const actorId = auth?.user?.id
    if (!actorId) return
    await supabase.from('audit_logs').insert({
      actor_id: actorId,
      action,
      entity: info.entity ?? null,
      entity_id: info.entityId ?? null,
      patient_id: info.patientId ?? null,
      meta: info.meta ?? null,
    })
  } catch {
    /* never block the user action on audit failure */
  }
}
