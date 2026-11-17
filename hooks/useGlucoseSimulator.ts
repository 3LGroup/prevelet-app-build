import { useCallback, useEffect, useRef } from 'react'
import { generateGlucoseReading, type SimGlucoseOptions } from '../lib/glucose-simulator'
import { processGlucoseReading } from '../lib/glucose-ingest'
import type { Patient } from '../types/database'

interface Options {
  patient: Patient | null
  enabled?: boolean
  intervalMs?: number
  onReadingGenerated?: () => void
}

/**
 * Dev/web glucose simulator. Generates readings through the real glucose
 * pipeline (so alerts/events/tier all fire). Exposes manual triggers for the
 * dashboard dev panel plus an optional auto-interval.
 */
export function useGlucoseSimulator({ patient, enabled = false, intervalMs = 300000, onReadingGenerated }: Options) {
  const patientRef = useRef(patient)
  const onGenRef = useRef(onReadingGenerated)
  const startedRef = useRef(false)
  useEffect(() => { patientRef.current = patient }, [patient])
  useEffect(() => { onGenRef.current = onReadingGenerated }, [onReadingGenerated])

  const trigger = useCallback(async (opts?: SimGlucoseOptions) => {
    const p = patientRef.current
    if (!p) return
    try {
      await processGlucoseReading(p, generateGlucoseReading(opts))
      onGenRef.current?.()
    } catch (e) {
      console.error('[GlucoseSimulator] failed:', e)
    }
  }, [])

  const simulateNormal = useCallback(() => trigger({ pattern: 'normal' }), [trigger])
  const simulateLow = useCallback(() => trigger({ pattern: 'low' }), [trigger])
  const simulateHigh = useCallback(() => trigger({ pattern: 'high' }), [trigger])

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const patientId = patient?.id
  useEffect(() => {
    if (!enabled || !patientId) {
      if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; startedRef.current = false }
      return
    }
    if (startedRef.current) return
    startedRef.current = true
    trigger({ pattern: 'normal' })
    intervalRef.current = setInterval(() => trigger({ pattern: 'normal' }), intervalMs)
    return () => {
      if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; startedRef.current = false }
    }
  }, [enabled, patientId, intervalMs, trigger])

  return { trigger, simulateNormal, simulateLow, simulateHigh }
}

export default useGlucoseSimulator
