import { useCallback, useEffect, useRef, useState } from 'react'
import { H59Device } from '../lib/ble/H59Device'
import { processBraceletReading } from '../lib/bracelet-ingest'
import { supabase } from '../lib/supabase'
import type { Patient } from '../types/database'

const LOW_BATTERY_PCT = 20

/**
 * Connects to the REAL H59 band over Bluetooth and feeds its readings into the same
 * pipeline the dev simulator uses (lib/bracelet-ingest). Mirrors useBraceletSimulator's
 * shape so it drops into the patient dashboard. Native only (web stub no-ops).
 *
 * One sync model: connect -> read battery + stream live heart rate -> every intervalMs
 * push the latest BPM as a bracelet_reading (which drives risk/alerts/caregiver flow).
 */
export type ConnState = 'idle' | 'connecting' | 'connected' | 'error'

interface Options {
  patient: Patient | null
  intervalMs?: number
  onReadingGenerated?: () => void
}

export function useBraceletDevice({ patient, intervalMs = 60000, onReadingGenerated }: Options) {
  const [state, setState] = useState<ConnState>('idle')
  const [bpm, setBpm] = useState<number | null>(null)
  const [battery, setBattery] = useState<{ levelPct: number; charging: boolean } | null>(null)
  const [deviceName, setDeviceName] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const deviceRef = useRef<H59Device | null>(null)
  const stopHrRef = useRef<(() => void) | null>(null)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const latestBpmRef = useRef<number | null>(null)
  const patientRef = useRef(patient)
  const onGenRef = useRef(onReadingGenerated)
  useEffect(() => { patientRef.current = patient }, [patient])
  useEffect(() => { onGenRef.current = onReadingGenerated }, [onReadingGenerated])

  // Band battery (V1 push #6): the server sends ONE "time to charge" notice to
  // the wearer and every caregiver at 20 %, and re-arms once the band is back
  // above 25 % (band_battery_seen). The phone only reports the level; while
  // charging it reports only a level that re-arms the notice.
  const checkBattery = useCallback(async (level: number, charging: boolean) => {
    if (!patientRef.current || (charging && level <= LOW_BATTERY_PCT + 5)) return
    try { await supabase.rpc('report_band_battery', { p_pct: Math.round(level) }) } catch { /* best-effort */ }
  }, [])

  const pushReading = useCallback(async () => {
    const p = patientRef.current
    const hr = latestBpmRef.current
    if (!p || !hr) return
    try {
      await processBraceletReading(p, { heart_rate: hr })
      onGenRef.current?.()
    } catch (e) {
      console.error('[useBraceletDevice] push failed:', e)
    }
  }, [])

  // Auto-reconnect state
  const intendedRef = useRef(false) // true while the user wants to stay connected
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const attemptsRef = useRef(0)
  const establishRef = useRef<() => Promise<void>>(async () => {})

  const teardownConnection = useCallback(async () => {
    if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null }
    if (stopHrRef.current) { stopHrRef.current(); stopHrRef.current = null }
    if (deviceRef.current) { try { await deviceRef.current.disconnect() } catch {} deviceRef.current = null }
  }, [])

  const scheduleReconnect = useCallback(() => {
    if (!intendedRef.current) return
    const delay = Math.min(30000, 1000 * 2 ** attemptsRef.current) // 1s,2s,4s… capped 30s
    attemptsRef.current += 1
    setState('connecting')
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current)
    reconnectTimerRef.current = setTimeout(() => {
      establishRef.current().catch(() => scheduleReconnect())
    }, delay)
  }, [])

  // Establish a connection: scan/connect, wire disconnect→reconnect, battery, HR, interval.
  const establish = useCallback(async () => {
    await teardownConnection()
    const device = new H59Device()
    deviceRef.current = device
    setError(null)
    const name = await device.connect('h59')
    setDeviceName(name)
    attemptsRef.current = 0 // reset backoff on success

    // Auto-reconnect on unexpected drop
    device.onDisconnected(() => {
      if (!intendedRef.current) return
      setBpm(null)
      latestBpmRef.current = null
      scheduleReconnect()
    })

    try {
      const b = await device.readBattery()
      setBattery(b)
      if (b) checkBattery(b.levelPct, b.charging)
    } catch { /* battery is best-effort */ }

    stopHrRef.current = device.streamHeartRate((b) => {
      latestBpmRef.current = b
      setBpm(b)
    })
    setState('connected')

    intervalRef.current = setInterval(async () => {
      await pushReading()
      try {
        const b = await device.readBattery()
        if (b) { setBattery(b); checkBattery(b.levelPct, b.charging) }
      } catch { /* best-effort */ }
    }, intervalMs)
  }, [teardownConnection, scheduleReconnect, pushReading, checkBattery, intervalMs])

  useEffect(() => { establishRef.current = establish }, [establish])

  const disconnect = useCallback(async () => {
    intendedRef.current = false
    if (reconnectTimerRef.current) { clearTimeout(reconnectTimerRef.current); reconnectTimerRef.current = null }
    attemptsRef.current = 0
    await teardownConnection()
    setState('idle')
    setBpm(null)
    latestBpmRef.current = null
  }, [teardownConnection])

  const connect = useCallback(async () => {
    if (deviceRef.current) return
    intendedRef.current = true
    attemptsRef.current = 0
    setState('connecting')
    try {
      await establish()
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setError(msg)
      setState('error')
      await teardownConnection()
      scheduleReconnect() // keep retrying in the background
    }
  }, [establish, teardownConnection, scheduleReconnect])

  // cleanup on unmount
  useEffect(() => () => { intendedRef.current = false; void disconnect() }, [disconnect])

  return { state, bpm, battery, deviceName, error, connect, disconnect, pushReading }
}

export default useBraceletDevice
