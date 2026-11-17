/**
 * The medication data one patient's screens share: medications, the last
 * ~2 days of dose logs, and knowledge warnings — with realtime refresh of
 * logs (a confirmation by another account appears immediately) and a
 * re-evaluation tick every minute.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppState } from 'react-native'
import type { Medication, MedicationLog, MedicationWarning } from '../../types/database'
import { fetchLogs, fetchMedications, fetchWarnings, syncWarnings } from '../../lib/meds/api'
import { validZone } from '../../lib/meds/zone'
import { supabase } from '../../lib/supabase'
import { onMedicationLogs } from '../../lib/meds/realtime'

export interface MedicationData {
  patientId: string | null
  /** Every course except those entered by mistake (hidden everywhere). */
  meds: Medication[]
  logs: MedicationLog[]
  warnings: MedicationWarning[]
  /**
   * The patient's IANA zone (patients.timezone): doses are on the patient's
   * clock wherever the viewer is. Undefined → the device zone.
   */
  timeZone?: string
  loading: boolean
  /** The last load failed (and nothing is cached). */
  failed: boolean
  refresh: () => Promise<void>
  /** Show a just-written (or queued) log at once, before the server echoes it. */
  addLocalLog: (log: MedicationLog) => void
  replaceLog: (log: MedicationLog) => void
  setWarnings: (w: MedicationWarning[]) => void
}

// Two days back, so "yesterday" on the patient's clock is covered from any zone.
const startOfYesterday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 2); return d }

/** Server rows win; a local (queued) row stays until the server has its request or its dose. */
function merge(server: MedicationLog[], local: MedicationLog[]): MedicationLog[] {
  const reqs = new Set(server.map((l) => l.client_request_id).filter(Boolean))
  const keys = new Set(server.filter((l) => l.dose_key && !l.additional_dose).map((l) => l.dose_key))
  const pending = local.filter((l) => !reqs.has(l.client_request_id) && !(l.dose_key && !l.additional_dose && keys.has(l.dose_key)))
  return [...server, ...pending]
}

export function useMedicationData(patientId: string | null | undefined, opts: { enabled?: boolean; syncKnowledge?: boolean } = {}): MedicationData {
  const enabled = opts.enabled !== false && !!patientId
  const syncKnowledge = opts.syncKnowledge !== false
  const [meds, setMeds] = useState<Medication[]>([])
  const [serverLogs, setServerLogs] = useState<MedicationLog[]>([])
  const [localLogs, setLocalLogs] = useState<MedicationLog[]>([])
  const [warnings, setWarnings] = useState<MedicationWarning[]>([])
  const [timeZone, setTimeZone] = useState<string | undefined>(undefined)
  const [loading, setLoading] = useState(enabled)
  const [failed, setFailed] = useState(false)
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])

  const loadLogs = useCallback(async () => {
    if (!patientId) return
    try {
      const l = await fetchLogs(patientId, startOfYesterday())
      if (alive.current) setServerLogs(l)
    } catch (e) {
      console.warn('[meds] logs not loaded:', (e as Error)?.message)
    }
  }, [patientId])

  const refresh = useCallback(async () => {
    if (!patientId) return
    try {
      const [m, l, pt] = await Promise.all([
        fetchMedications(patientId),
        fetchLogs(patientId, startOfYesterday()),
        supabase.from('patients').select('timezone').eq('id', patientId).maybeSingle(),
      ])
      const visible = m.filter((x) => x.status !== 'entered_in_error')
      if (!alive.current) return
      setTimeZone(validZone((pt.data as { timezone?: string | null } | null)?.timezone))
      setMeds(visible)
      setServerLogs(l)
      setFailed(false)
      // Warnings follow the active list; recomputing writes only differences.
      const w = syncKnowledge ? await syncWarnings(patientId, visible) : await fetchWarnings(patientId)
      if (alive.current) setWarnings(w)
    } catch (e) {
      console.warn('[meds] not loaded:', (e as Error)?.message)
      if (alive.current) setFailed(true)
    } finally {
      if (alive.current) setLoading(false)
    }
  }, [patientId, syncKnowledge])

  useEffect(() => {
    if (!enabled) return
    setLoading(true)
    refresh()
  }, [enabled, refresh])

  // Realtime: any insert/update of this patient's logs → reload the logs (debounced).
  useEffect(() => {
    if (!enabled || !patientId) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const off = onMedicationLogs(patientId, () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(loadLogs, 300)
    })
    return () => { off(); if (timer) clearTimeout(timer) }
  }, [enabled, patientId, loadLogs])

  // Back from the background: catch up on anything missed.
  useEffect(() => {
    if (!enabled) return
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refresh() })
    return () => sub.remove()
  }, [enabled, refresh])

  const logs = useMemo(() => merge(serverLogs, localLogs), [serverLogs, localLogs])
  const addLocalLog = useCallback((log: MedicationLog) => {
    if (log.id.startsWith('local:')) setLocalLogs((p) => [...p, log])
    else setServerLogs((p) => (p.some((x) => x.id === log.id) ? p : [...p, log]))
  }, [])
  const replaceLog = useCallback((log: MedicationLog) => {
    setServerLogs((p) => p.map((x) => (x.id === log.id ? log : x)))
  }, [])

  return { patientId: patientId ?? null, meds, logs, warnings, timeZone, loading, failed, refresh, addLocalLog, replaceLog, setWarnings }
}

/** The current time, updated on each minute boundary (dose states move by the minute). */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null
    const first = setTimeout(() => {
      setNow(new Date())
      interval = setInterval(() => setNow(new Date()), 60_000)
    }, 60_000 - (Date.now() % 60_000) + 50)
    // Timers pause in the background; catch up when the app returns.
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') setNow(new Date()) })
    return () => { clearTimeout(first); if (interval) clearInterval(interval); sub.remove() }
  }, [])
  return now
}
