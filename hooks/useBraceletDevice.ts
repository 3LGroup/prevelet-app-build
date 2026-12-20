import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { driverFor, type BandDriver, type LiveKey } from '../lib/ble/drivers'
import { recordTime } from '../lib/ble/drivers/recordTime'
import { processBraceletReading, storeBandHistory, type DeviceReadingInput } from '../lib/bracelet-ingest'
import { flushReadingQueue } from '../lib/readingQueue'
import { storeSleepAndWorkouts } from '../lib/bands/storeSleepWorkouts'
import { supabase } from '../lib/supabase'
import { useSettingsStore } from '../stores/settingsStore'
import { useBandLink, linkProblem } from '../stores/bandLinkStore'
import type { Patient } from '../types/database'

const LOW_BATTERY_PCT = 20
/** A live value older than this is not sent again (one round of tests is 4 min apart). */
const FRESH_MS = 270_000
/** How often the band's stored record (history, steps, sleep) is read while the app is open. */
const SYNC_MS = 30 * 60_000
/** Coming back to the app syncs the record, but not more often than this. */
const RESUME_SYNC_MIN_MS = 2 * 60_000

/**
 * Connects the paired band over Bluetooth and feeds its readings into the same
 * pipeline as every other source (lib/bracelet-ingest). Native only.
 *
 * Every band goes through one driver contract (lib/ble/drivers): the saved band's
 * family (settingsStore.pairedBandKind) gives the driver, and everything below —
 * reconnect, live values, the stored-record sync, battery — is written once.
 * Today: the VB10 (Veepoo SDK), the IWOWN B9 (IWOWN SDK), the J-Style V8 (battery and clock
 * only) and the H59.
 *
 * connect -> battery + live values -> every intervalMs, the fresh values go out as
 * one bracelet_reading (which drives the dashboard, notices and caregivers).
 */
export type ConnState = 'idle' | 'connecting' | 'connected' | 'error'

interface Options {
  patient: Patient | null
  intervalMs?: number
  onReadingGenerated?: () => void
}

/**
 * The last steps / sleep sent, per person and day, kept outside the hook: Home mounts a new
 * hook each time it reopens, and a per-hook memory sent the same step count again each time.
 */
type RecordKey = 'hrTime' | 'bpTime' | 'spo2Time' | 'tempTime'
const LAST_DAY = new Map<string, { steps?: number; sleep?: number } & Partial<Record<RecordKey, string>>>()
const dayKey = (patientId: string) => `${patientId}:${new Date().toDateString()}`

/** The saved band answered but isn't the make its driver speaks ('not_veepoo', 'not_iwown'). */
const isUnsupported = (e: unknown) => e instanceof Error && /not_(veepoo|iwown)/.test(e.message)

export function useBraceletDevice({ patient, intervalMs = 60000, onReadingGenerated }: Options) {
  const [state, setState] = useState<ConnState>('idle')
  const [bpm, setBpm] = useState<number | null>(null)
  const [battery, setBattery] = useState<{ levelPct: number; charging: boolean } | null>(null)
  const [deviceName, setDeviceName] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const deviceRef = useRef<BandDriver | null>(null)
  const stopLiveRef = useRef<(() => void) | null>(null)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const syncRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const liveRef = useRef<Partial<Record<LiveKey, { v: number; at: number }>>>({})
  const sentAtRef = useRef(0)
  const lastSyncRef = useRef(0)
  const stateRef = useRef<ConnState>('idle')
  /** True while a connection attempt is running (not while waiting between attempts). */
  const establishingRef = useRef(false)
  useEffect(() => { stateRef.current = state }, [state])
  const batteryRef = useRef<number | null>(null)
  const deviceNameRef = useRef<string | null>(null)
  const patientRef = useRef(patient)
  const onGenRef = useRef(onReadingGenerated)
  useEffect(() => { patientRef.current = patient }, [patient])
  useEffect(() => { onGenRef.current = onReadingGenerated }, [onReadingGenerated])

  // The live link for the screens that don't own it (Profile › My Bracelet, All vitals, Home's cards).
  useEffect(() => {
    useBandLink.getState().set({
      state,
      deviceName,
      batteryPct: battery?.levelPct ?? null,
      charging: battery?.charging ?? false,
      problem: state === 'connected' ? null : linkProblem(error),
    })
  }, [state, deviceName, battery, error])
  useEffect(() => () => { useBandLink.getState().set({ state: 'idle', problem: null }) }, [])

  // Band battery (V1 push #6): the server sends ONE "time to charge" notice to
  // the wearer and every caregiver at 20 %, and re-arms once the band is back
  // above 25 % (band_battery_seen). The phone only reports the level; while
  // charging it reports only a level that re-arms the notice.
  const checkBattery = useCallback(async (level: number, charging: boolean) => {
    batteryRef.current = Math.round(level)
    if (!patientRef.current || (charging && level <= LOW_BATTERY_PCT + 5)) return
    try { await supabase.rpc('report_band_battery', { p_pct: Math.round(level) }) } catch { /* best-effort */ }
  }, [])

  const send = useCallback(async (input: Omit<DeviceReadingInput, 'heart_rate'> & { heart_rate?: number | null }) => {
    const p = patientRef.current
    if (!p) return
    try {
      await processBraceletReading(p, { heart_rate: null, battery_pct: batteryRef.current, device_name: deviceNameRef.current, ...input })
      onGenRef.current?.()
    } catch (e) {
      console.error('[useBraceletDevice] push failed:', e)
    }
  }, [])

  /** The live values that are fresh and not yet sent, as one reading. */
  const pushReading = useCallback(async () => {
    const now = Date.now()
    const out: Partial<Record<LiveKey, number>> = {}
    for (const k of ['heart_rate', 'spo2', 'body_temperature', 'systolic', 'diastolic'] as LiveKey[]) {
      const x = liveRef.current[k]
      if (x && now - x.at <= FRESH_MS && x.at > sentAtRef.current) out[k] = x.v
    }
    if (!Object.keys(out).length) return
    sentAtRef.current = now
    await send(out)
  }, [send])

  /** Steps and sleep from the band's history; sent only when they changed. */
  const syncDay = useCallback(async () => {
    const d = deviceRef.current
    if (!d?.syncDay) return
    const day = await d.syncDay()
    useBandLink.getState().set({ lastSyncAt: Date.now() })
    const steps = day.steps != null && day.steps > 0 ? day.steps : undefined
    const sleep = day.sleepMinutes != null && day.sleepMinutes > 0 ? day.sleepMinutes : undefined
    const pid = patientRef.current?.id
    if (!pid) return
    let last = LAST_DAY.get(dayKey(pid)) ?? {}
    // Everything the band stored by itself, saved in full (1 Dec 2026): the latest values below
    // are part of it, so they aren't sent again on their own.
    if (day.history?.length && patientRef.current) {
      try {
        const stored = await storeBandHistory(patientRef.current, deviceNameRef.current ?? 'Band', day.history, batteryRef.current)
        if (stored) onGenRef.current?.()
      } catch (e) {
        console.warn('[useBraceletDevice] band history not saved:', e)
      }
    }
    // Last night's sleep details and the workouts started on the band (founder, 19 Dec 2026).
    if (day.sleepNight || day.workouts?.length) {
      try {
        const saved = await storeSleepAndWorkouts(pid, deviceNameRef.current ?? 'Band', day.sleepNight, day.workouts)
        if (saved.night || saved.workouts) onGenRef.current?.()
      } catch (e) {
        console.warn('[useBraceletDevice] sleep details / workouts not saved:', e)
      }
    }
    // The newest value of each vital from the band's own record, sent once per record time with
    // that time (an old one is history: ingest never alerts on it as current), unless a live
    // reading of the same vital is newer.
    const fromRecord = async (
      time: string | undefined, key: RecordKey, liveKey: LiveKey, values: Partial<Record<LiveKey, number>> | null,
    ) => {
      if (!values || !time || time === last[key]) return
      const at = recordTime(time)
      if (!at || at.getTime() > Date.now()) return
      const live = liveRef.current[liveKey]
      if (live && live.at >= at.getTime()) return
      last = { ...last, [key]: time }
      LAST_DAY.set(dayKey(pid), last)
      await send({ ...values, timestamp: at.toISOString() })
    }
    if (!day.history?.length) {
      await fromRecord(day.lastHeartTime, 'hrTime', 'heart_rate', day.lastHeartRate ? { heart_rate: day.lastHeartRate } : null)
      await fromRecord(day.lastBpTime, 'bpTime', 'systolic',
        day.lastSystolic && day.lastDiastolic ? { systolic: day.lastSystolic, diastolic: day.lastDiastolic } : null)
      await fromRecord(day.lastSpo2Time, 'spo2Time', 'spo2', day.lastSpo2 ? { spo2: day.lastSpo2 } : null)
      await fromRecord(day.lastTemperatureTime, 'tempTime', 'body_temperature',
        day.lastTemperature ? { body_temperature: day.lastTemperature } : null)
    }
    if ((steps == null || steps === last.steps) && (sleep == null || sleep === last.sleep)) return
    LAST_DAY.set(dayKey(pid), { ...last, steps: steps ?? last.steps, sleep: sleep ?? last.sleep })
    await send({
      steps: steps ?? null,
      distance_m: steps != null && day.distanceKm != null ? Math.round(day.distanceKm * 1000) : null,
      calories: steps != null && day.calories != null ? Math.round(day.calories) : null,
      sleep_minutes: sleep ?? null,
    })
  }, [send])

  // Auto-reconnect state
  const intendedRef = useRef(false) // true while the user wants to stay connected
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const attemptsRef = useRef(0)
  const establishRef = useRef<() => Promise<void>>(async () => {})

  const teardownConnection = useCallback(async () => {
    if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null }
    if (syncRef.current) { clearInterval(syncRef.current); syncRef.current = null }
    if (stopLiveRef.current) { stopLiveRef.current(); stopLiveRef.current = null }
    if (deviceRef.current) { try { await deviceRef.current.disconnect() } catch {} deviceRef.current = null }
    liveRef.current = {}
  }, [])

  const scheduleReconnect = useCallback(() => {
    if (!intendedRef.current) return
    const delay = Math.min(30000, 1000 * 2 ** attemptsRef.current) // 1s,2s,4s… capped 30s
    attemptsRef.current += 1
    setState('connecting')
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current)
    reconnectTimerRef.current = setTimeout(() => {
      establishRef.current().catch((e) => {
        if (isUnsupported(e)) { stopForUnsupported(e); return }
        scheduleReconnect()
      })
    }, delay)
  }, [])

  /** A saved band of a make this driver can't speak to: stop trying instead of searching forever. */
  const stopForUnsupported = useCallback((e: unknown) => {
    intendedRef.current = false
    attemptsRef.current = 0
    setError(e instanceof Error ? e.message : String(e))
    setState('error')
  }, [])

  // Establish a connection: scan/connect, wire disconnect→reconnect, battery, live values, timers.
  const establishLink = useCallback(async () => {
    await teardownConnection()
    const { pairedBandKind, pairedBandId } = useSettingsStore.getState()
    const device = driverFor(pairedBandKind, pairedBandId)
    deviceRef.current = device
    setError(null)
    let name: string
    try {
      name = await device.connect()
    } catch (e) {
      // A failed attempt leaves no half-open link behind: coming back to the app, or Home's own
      // retry, must reconnect instead of syncing through a dead driver (1 Dec 2026 review).
      if (deviceRef.current === device) {
        deviceRef.current = null
        await device.disconnect().catch(() => {})
      }
      throw e
    }
    setDeviceName(name)
    deviceNameRef.current = name
    attemptsRef.current = 0 // reset backoff on success

    // Auto-reconnect on unexpected drop
    device.onDisconnected(() => {
      if (!intendedRef.current || deviceRef.current !== device) return
      setBpm(null)
      liveRef.current = {}
      teardownConnection().finally(() => scheduleReconnect())
    })

    const b = await device.readBattery()
    if (b) { setBattery(b); checkBattery(b.levelPct, b.charging) }

    stopLiveRef.current = await device.startVitals((v) => {
      const at = Date.now()
      for (const [k, val] of Object.entries(v) as [LiveKey, number][]) liveRef.current[k] = { v: val, at }
      if (v.heart_rate != null) setBpm(v.heart_rate)
    })
    setState('connected')

    intervalRef.current = setInterval(async () => {
      await pushReading()
      const nb = await device.readBattery()
      if (nb) { setBattery(nb); checkBattery(nb.levelPct, nb.charging) }
    }, intervalMs)

    if (device.syncDay) {
      lastSyncRef.current = Date.now()
      syncDay().catch(() => {})
      syncRef.current = setInterval(() => { lastSyncRef.current = Date.now(); syncDay().catch(() => {}) }, SYNC_MS)
    }
    // Anything the server couldn't take earlier goes now.
    flushReadingQueue().catch(() => {})
  }, [teardownConnection, scheduleReconnect, pushReading, syncDay, checkBattery, intervalMs])

  /** One connection attempt; establishingRef tells a return to the app not to start a second. */
  const establish = useCallback(async () => {
    establishingRef.current = true
    try { await establishLink() } finally { establishingRef.current = false }
  }, [establishLink])

  useEffect(() => { establishRef.current = establish }, [establish])

  const disconnect = useCallback(async () => {
    intendedRef.current = false
    if (reconnectTimerRef.current) { clearTimeout(reconnectTimerRef.current); reconnectTimerRef.current = null }
    attemptsRef.current = 0
    await teardownConnection()
    setState('idle')
    setBpm(null)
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
      if (isUnsupported(e)) { stopForUnsupported(e); return }
      scheduleReconnect() // keep retrying in the background
    }
  }, [establish, teardownConnection, scheduleReconnect, stopForUnsupported])

  // Back on screen (the phone unlocked, another app left): the band kept measuring meanwhile, so
  // read its record now (not more than every 2 minutes), send the queue, and reconnect a band
  // that dropped while the app was away (1 Dec 2026).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return
      flushReadingQueue().catch(() => {})
      if (deviceRef.current && stateRef.current === 'connected') {
        if (Date.now() - lastSyncRef.current < RESUME_SYNC_MIN_MS) return
        lastSyncRef.current = Date.now()
        syncDay().catch(() => {})
      } else if (intendedRef.current && !establishingRef.current) {
        attemptsRef.current = 0
        if (reconnectTimerRef.current) { clearTimeout(reconnectTimerRef.current); reconnectTimerRef.current = null }
        establishRef.current().catch((e) => {
          if (isUnsupported(e)) stopForUnsupported(e)
          else scheduleReconnect()
        })
      }
    })
    return () => sub.remove()
  }, [syncDay, scheduleReconnect, stopForUnsupported])

  // cleanup on unmount
  useEffect(() => () => { intendedRef.current = false; void disconnect() }, [disconnect])

  return { state, bpm, battery, deviceName, error, connect, disconnect, pushReading, syncDay }
}

export default useBraceletDevice
