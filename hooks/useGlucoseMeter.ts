import { useCallback, useEffect, useRef, useState } from 'react'
import { GlucoseMeter } from '../lib/glucose/GlucoseMeter'
import { processGlucoseReading } from '../lib/glucose-ingest'
import type { Patient } from '../types/database'

/**
 * Connects to a standard Bluetooth glucose meter and feeds each reading into the
 * glucose pipeline (alerts/events/tier). Native only (web stub no-ops).
 */
export type GMState = 'idle' | 'connecting' | 'connected' | 'error'

interface Options {
  patient: Patient | null
  onReadingGenerated?: () => void
}

export function useGlucoseMeter({ patient, onReadingGenerated }: Options) {
  const [state, setState] = useState<GMState>('idle')
  const [deviceName, setDeviceName] = useState<string | null>(null)
  const [lastValue, setLastValue] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const meterRef = useRef<GlucoseMeter | null>(null)
  const stopRef = useRef<(() => void) | null>(null)
  const patientRef = useRef(patient)
  const onGenRef = useRef(onReadingGenerated)
  useEffect(() => { patientRef.current = patient }, [patient])
  useEffect(() => { onGenRef.current = onReadingGenerated }, [onReadingGenerated])

  const disconnect = useCallback(async () => {
    if (stopRef.current) { stopRef.current(); stopRef.current = null }
    if (meterRef.current) { await meterRef.current.disconnect(); meterRef.current = null }
    setState('idle')
  }, [])

  const connect = useCallback(async () => {
    if (meterRef.current) return
    setError(null)
    setState('connecting')
    const meter = new GlucoseMeter()
    meterRef.current = meter
    try {
      const name = await meter.connect()
      setDeviceName(name)
      stopRef.current = meter.streamReadings(async (sample) => {
        setLastValue(sample.value_mgdl)
        const p = patientRef.current
        if (!p) return
        try {
          await processGlucoseReading(p, {
            value_mgdl: sample.value_mgdl,
            reading_type: 'fingerstick',
            source: name,
          })
          onGenRef.current?.()
        } catch (e) {
          console.error('[useGlucoseMeter] push failed:', e)
        }
      })
      setState('connected')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setState('error')
      meterRef.current = null
      try { await meter.disconnect() } catch {}
    }
  }, [])

  useEffect(() => () => { void disconnect() }, [disconnect])

  return { state, deviceName, lastValue, error, connect, disconnect }
}

export default useGlucoseMeter
