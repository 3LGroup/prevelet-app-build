/**
 * One realtime subscription per patient for medication_logs, shared by every
 * mounted consumer (Home card, My Medications, the caregiver page). A dose
 * confirmed on another account arrives here immediately (File 04: "pending
 * clears for all").
 *
 * supabase.channel() returns an EXISTING channel for the same topic, and
 * callbacks can't be added after subscribe(), so the owner keeps one channel
 * per patient with a unique topic and fans out to listeners.
 */
import { supabase } from '../supabase'
import type { MedicationLog } from '../../types/database'

type Listener = (row: Partial<MedicationLog>, event: 'INSERT' | 'UPDATE' | 'DELETE') => void

const owners = new Map<string, { channel: ReturnType<typeof supabase.channel>; listeners: Set<Listener> }>()
let seq = 0

export function onMedicationLogs(patientId: string, cb: Listener): () => void {
  let owner = owners.get(patientId)
  if (!owner) {
    const listeners = new Set<Listener>()
    const channel = supabase.channel(`med-logs:${patientId}:${Date.now().toString(36)}${seq++}`)
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'medication_logs', filter: `patient_id=eq.${patientId}` },
      (payload) => {
        const row = ((payload.new && Object.keys(payload.new).length ? payload.new : payload.old) ?? {}) as Partial<MedicationLog>
        listeners.forEach((l) => { try { l(row, payload.eventType as 'INSERT' | 'UPDATE' | 'DELETE') } catch { /* one listener must not break the others */ } })
      },
    )
    channel.subscribe()
    owner = { channel, listeners }
    owners.set(patientId, owner)
  }
  const o = owner
  o.listeners.add(cb)
  return () => {
    o.listeners.delete(cb)
    if (o.listeners.size === 0 && owners.get(patientId) === o) {
      owners.delete(patientId)
      supabase.removeChannel(o.channel).catch(() => {})
    }
  }
}
