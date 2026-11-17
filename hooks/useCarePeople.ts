import { useCallback, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuthStore } from '../stores/authStore'

export interface CarePerson { id: string; name: string | null; relationship: string | null }

/**
 * Everyone this login cares for, for the profile switcher: the name this
 * caregiver knows them by, and how they're related. Loaded when the switcher
 * opens, so a new link shows without a restart.
 */
export function useCarePeople() {
  const userId = useAuthStore((s) => s.user?.id)
  const [people, setPeople] = useState<CarePerson[]>([])
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    if (!userId) return
    setLoading(true)
    setFailed(false)
    const [linked, links, names] = await Promise.all([
      supabase.rpc('get_caregiver_patients'),
      supabase.from('caregiver_patients').select('patient_id, relationship').eq('caregiver_id', userId),
      supabase.from('notification_preferences').select('patient_id, nickname').eq('profile_id', userId),
    ])
    setLoading(false)
    if (linked.error) { setFailed(true); return }
    const relationship = new Map((links.data ?? []).map((l: any) => [l.patient_id, l.relationship]))
    const nickname = new Map((names.data ?? []).map((n: any) => [n.patient_id, n.nickname]))
    setPeople(((linked.data as any[] | null) ?? []).map((p) => ({
      id: p.id,
      name: nickname.get(p.id) || p.profile_name,
      relationship: relationship.get(p.id) || null,
    })))
  }, [userId])

  return { people, loading, failed, load }
}
