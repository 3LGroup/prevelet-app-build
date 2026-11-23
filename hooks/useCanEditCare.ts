/**
 * May the person on this phone add, change or remove someone's medicines and tasks?
 * (File 02; migrations 20261122020000, 20261123000000.) The person themself: yes. A
 * caregiver: as that person's Care Admin, or when the Care Admin gave them edit access.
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
    supabase.from('caregiver_patients').select('role, can_edit_care')
      .eq('patient_id', patientId).eq('caregiver_id', me).maybeSingle()
      .then(({ data, error }) => {
        if (error) console.warn('[care-role] not loaded:', error.message)
        const row = data as { role?: string; can_edit_care?: boolean } | null
        if (live) setAdmin(row?.role === 'care_admin' || row?.can_edit_care === true)
      })
    return () => { live = false }
  }, [viewer, patientId, me])

  return viewer === 'patient' ? true : admin
}
