/**
 * The patient a Records or Check-in screen is about (File 02 §5 / §11).
 *
 * A patient (or a caregiver in My Health) sees their own record. A caregiver
 * opening the same screen from a patient's dashboard passes ?patientId=… and
 * works on that person's record from their own phone; RLS (is_caregiver_of)
 * decides what they may read and write, and every write is attributed to the
 * caregiver (lib/actor.ts).
 */
import { useCallback, useEffect, useState } from 'react'
import { useLocalSearchParams } from 'expo-router'
import { supabase } from '../lib/supabase'
import { useAuthStore } from '../stores/authStore'
import { useActiveRole } from '../lib/role'
import type { Patient } from '../types/database'

export interface TargetPatient {
  patient: Patient | null
  /** Who is looking: the patient themself, or a caregiver helping. */
  viewer: 'patient' | 'caregiver'
  /** Only for a caregiver: the patient's name to show ("for Sara"). */
  displayName: string | null
  loading: boolean
  /** Re-read the record (after a save that changed it). */
  refresh: () => Promise<void>
  /** Route params to carry onward so the next screen stays on this patient. */
  params: { patientId: string } | Record<string, never>
}

const cache = new Map<string, { patient: Patient; name: string | null }>()

export function useTargetPatient(): TargetPatient {
  const { patientId } = useLocalSearchParams<{ patientId?: string }>()
  const role = useActiveRole()
  const own = useAuthStore((s) => s.patient)
  const fetchOwn = useAuthStore((s) => s.fetchPatient)
  const forOther = role === 'caregiver' && typeof patientId === 'string' && patientId.length > 0
  const cached = forOther ? cache.get(patientId) : undefined
  const [other, setOther] = useState<Patient | null>(cached?.patient ?? null)
  const [name, setName] = useState<string | null>(cached?.name ?? null)
  const [loading, setLoading] = useState(forOther && !cached)

  const load = useCallback(async () => {
    if (!forOther) return
    const { data, error } = await supabase
      .from('patients')
      .select('*, profiles!patients_profile_id_fkey(name, preferred_name)')
      .eq('id', patientId)
      .maybeSingle()
    if (error) console.warn('[target-patient] not loaded:', error.message)
    const row = data as (Patient & { profiles?: { name?: string | null; preferred_name?: string | null } | null }) | null
    const display = row?.profiles?.preferred_name?.trim() || row?.profiles?.name?.split(' ')[0] || null
    if (row) {
      const { profiles: _ignored, ...patient } = row
      cache.set(patientId, { patient: patient as Patient, name: display })
      setOther(patient as Patient)
      setName(display)
    }
    setLoading(false)
  }, [forOther, patientId])

  useEffect(() => { if (forOther) load() }, [forOther, load])

  if (forOther) {
    return { patient: other, viewer: 'caregiver', displayName: name, loading, refresh: load, params: { patientId } }
  }
  return { patient: own, viewer: 'patient', displayName: null, loading: false, refresh: fetchOwn, params: {} }
}
