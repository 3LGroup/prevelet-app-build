/**
 * May the person on this phone add, change or remove someone's medicines and tasks?
 * (File 02; migrations 20261122020000, 20261214030000.) The person themself: yes. A
 * caregiver: only as that person's Care Admin (founder, 14 Dec 2026, Q16: no separate edit
 * access; a Care Admin may make another caregiver Care Admin instead).
 * Everyone linked still confirms doses and marks tasks done.
 *
 * `null` while it is being looked up: screens hide edit controls until it says yes,
 * so a plain caregiver never sees a button the database would refuse.
 */
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuthStore } from '../stores/authStore'

export function useCanEditCare(patientId: string | null | undefined, viewer: 'patient' | 'caregiver'): boolean | null {
  const me = useAuthStore((s) => s.profile?.id)
  const [admin, setAdmin] = useState<boolean | null>(null)

  useEffect(() => {
    if (viewer !== 'caregiver' || !patientId || !me) return
    let live = true
    supabase.from('caregiver_patients').select('role')
      .eq('patient_id', patientId).eq('caregiver_id', me).maybeSingle()
      .then(({ data, error }) => {
        if (error) console.warn('[care-role] not loaded:', error.message)
        const row = data as { role?: string } | null
        if (live) setAdmin(row?.role === 'care_admin')
      })
    return () => { live = false }
  }, [viewer, patientId, me])

  return viewer === 'patient' ? true : admin
}
