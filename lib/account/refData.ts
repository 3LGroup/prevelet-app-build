/**
 * Reference lists shared by onboarding and Profile: the chronic-condition
 * options and the hospital list. Each hook loads once, reports a kind error
 * and offers a retry.
 */
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase'
import type { ChronicIllnessOption, HospitalOption } from '../../types/database'

interface RefList<T> {
  items: T[]
  loading: boolean
  failed: boolean
  retry: () => void
}

function useRefList<T>(load: () => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, label: string): RefList<T> {
  const [items, setItems] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  const run = useCallback(async () => {
    setLoading(true)
    setFailed(false)
    try {
      const { data, error } = await load()
      if (error) throw new Error(error.message)
      setItems(data ?? [])
    } catch (e) {
      console.warn(`[account] ${label} failed to load:`, e instanceof Error ? e.message : e)
      setFailed(true)
    } finally {
      setLoading(false)
    }
  // `load` is a module-level query builder below; it never changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => { run() }, [run])
  return { items, loading, failed, retry: run }
}

const loadIllnesses = () =>
  supabase.from('chronic_illness_options').select('*').order('name') as unknown as PromiseLike<{ data: ChronicIllnessOption[] | null; error: { message: string } | null }>

const loadHospitals = () =>
  supabase.from('hospital_options').select('*').order('city').order('name') as unknown as PromiseLike<{ data: HospitalOption[] | null; error: { message: string } | null }>

export function useIllnessOptions(): RefList<ChronicIllnessOption> {
  return useRefList(loadIllnesses, 'conditions')
}

export function useHospitalOptions(): RefList<HospitalOption> {
  return useRefList(loadHospitals, 'hospitals')
}
