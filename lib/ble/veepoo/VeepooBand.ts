/**
 * Veepoo band adapter: the VB10 health band (sold as MF91 PRO; Nordic nRF54L15 + TI AFE4950).
 *
 * The band speaks Veepoo's encrypted, password-gated BLE protocol, so react-native-ble-plx
 * (lib/ble/H59Device.ts) can open a link but never read it. Only Veepoo's own SDK can, so the
 * band goes through the local native module `VeepooBand` (modules/veepoo-band, iOS; the SDK is
 * fetched at build time by scripts/ci/fetch-veepoo-ios-sdk.sh).
 *
 * On web, Expo Go and Android (no Android module yet) the native module is absent and this is an
 * honest stub: available() is false and nothing pretends to read.
 *
 * What the band gives us:
 *   - heart rate, SpO2, skin temperature and (where the band has it) blood pressure from the
 *     SDK's one-shot tests, run one after another natively every 4 min (0 means "measuring /
 *     not worn" and is dropped here); heart rate and blood pressure also from its own record;
 *   - today's steps (with distance and calories) and last night's sleep from the band's own
 *     history, after a sync;
 *   - battery level and whether it is charging.
 * The box lists no blood pressure; if the band has none it reports none. No fall sensor.
 */
import { requireOptionalNativeModule } from 'expo-modules-core'
import { fromSlots, type HistoryPoint } from '../../bands/history'
import type { RawSleepNight, RawWorkout } from '../../bands/sleepWorkouts'
import { ensureBluetoothPermission } from '../androidPermissions'

export interface VeepooVitals {
  heartRate?: number | null
  spo2?: number | null
  /** Skin temperature, °C. */
  temperature?: number | null
  /** Blood pressure estimate, mmHg (bands with the function; others report none). */
  systolic?: number | null
  diastolic?: number | null
}

export interface VeepooDevice {
  name: string
  mac: string
}

export interface VeepooDay {
  /** Every heart-rate slot, blood pressure, SpO2 and temperature entry the band stored yesterday and today. */
  history?: HistoryPoint[]
  steps?: number
  distanceKm?: number
  calories?: number
  sleepMinutes?: number
  /** Last night's deep / light minutes, times woken, fell asleep / woke up (no quality grade). */
  sleepNight?: RawSleepNight
  /** Exercise sessions started on the band (its sport mode), not yet read on this phone. */
  workouts?: RawWorkout[]
  /** The latest heart rate in the band's own record today, and its slot ("HH:MM", phone time). */
  lastHeartRate?: number
  lastHeartTime?: string
  /** The latest blood pressure in the band's own record today, and its time ("HH:MM"). */
  lastSystolic?: number
  lastDiastolic?: number
  lastBpTime?: string
  /** The latest SpO2 / temperature the band measured by itself today (automatic measuring), "HH:MM". */
  lastSpo2?: number
  lastSpo2Time?: string
  lastTemperature?: number
  lastTemperatureTime?: string
  /** What the band accepted when automatic measuring was switched on at connect (diagnostics). */
  autoMeasure?: string
}

type NativeSub = { remove: () => void }
interface NativeVeepoo {
  addListener(event: string, listener: (payload: any) => void): NativeSub
  startScan(): Promise<void>
  stopScan(): Promise<void>
  connect(mac: string): Promise<boolean>
  isConnected(): Promise<boolean>
  startVitals(): Promise<void>
  stopVitals(): Promise<void>
  syncDay(): Promise<Record<string, unknown>>
  readBattery(): Promise<{ level: number; charging: boolean } | null>
  disconnect(): Promise<void>
}

const Native = requireOptionalNativeModule<NativeVeepoo>('VeepooBand')

/** Android asks for Bluetooth at runtime before the SDK may scan; iOS asks by itself. */
async function scanWithPermission(N: NativeVeepoo): Promise<void> {
  if (!(await ensureBluetoothPermission())) throw new Error('permission_denied')
  await N.startScan()
}

/** A VB10 links and verifies in a few seconds; a band that hasn't by then isn't a Veepoo band. */
const CONNECT_TIMEOUT_MS = 20_000

/** The band's readings are kept only inside human ranges; anything else is noise. */
function clean(v: VeepooVitals): VeepooVitals {
  const out: VeepooVitals = {}
  if (v.heartRate != null && v.heartRate >= 30 && v.heartRate <= 220) out.heartRate = v.heartRate
  if (v.spo2 != null && v.spo2 >= 70 && v.spo2 <= 100) out.spo2 = v.spo2
  if (v.temperature != null && v.temperature >= 30 && v.temperature <= 43) out.temperature = Math.round(v.temperature * 10) / 10
  if (v.systolic != null && v.diastolic != null && v.systolic >= 70 && v.systolic <= 250 && v.diastolic >= 40 && v.diastolic <= 150 && v.systolic > v.diastolic) {
    out.systolic = v.systolic
    out.diastolic = v.diastolic
  }
  return out
}

/**
 * The name to show and save for a band: its own Bluetooth name plus the last 4 characters of its
 * address, e.g. "MF91 PRO · 3F2A". Wonlex's VB10 and VB01 both announce themselves as "MF91 PRO"
 * (25 Nov 2026), so the name alone can't tell two units apart.
 */
export function bandLabel(d: { name?: string | null; mac?: string | null }): string {
  const base = (d.name || '').trim() || 'VB10'
  const tail = (d.mac || '').replace(/[^0-9A-Fa-f]/g, '').slice(-4).toUpperCase()
  return tail ? `${base} · ${tail}` : base
}

export const VeepooBand = {
  /** True in an iOS or Android build with the Veepoo SDK linked. */
  available: (): boolean => !!Native,

  /**
   * Look for a Veepoo band. With `mac`, only that band (a reconnect); otherwise the first one
   * that answers (pairing). Rejects with "not_found" after `timeoutMs`.
   */
  async find({ mac, timeoutMs = 12000 }: { mac?: string; timeoutMs?: number } = {}): Promise<VeepooDevice> {
    const N = Native
    if (!N) throw new Error('not_available')
    return new Promise<VeepooDevice>((resolve, reject) => {
      let done = false
      const finish = (fn: () => void) => {
        if (done) return
        done = true
        clearTimeout(timer)
        sub.remove()
        N.stopScan().catch(() => {})
        fn()
      }
      const sub = N.addListener('onDeviceFound', (d: VeepooDevice) => {
        if (mac && d.mac !== mac) return
        finish(() => resolve(d))
      })
      const timer = setTimeout(() => finish(() => reject(new Error('not_found'))), timeoutMs)
      scanWithPermission(N).catch((e) => finish(() => reject(e)))
    })
  },

  /**
   * Every Veepoo band in range: after the first answers, listen a little longer for others, so
   * a person with two bands (the VB10 and VB01 both announce "MF91 PRO") can choose (25 Nov 2026).
   * Resolves [] when none answers within `timeoutMs`.
   */
  async findAll({ timeoutMs = 12000, settleMs = 3500 }: { timeoutMs?: number; settleMs?: number } = {}): Promise<VeepooDevice[]> {
    const N = Native
    if (!N) throw new Error('not_available')
    return new Promise<VeepooDevice[]>((resolve) => {
      const found = new Map<string, VeepooDevice>()
      let settle: ReturnType<typeof setTimeout> | null = null
      let done = false
      const finish = () => {
        if (done) return
        done = true
        clearTimeout(timer)
        if (settle) clearTimeout(settle)
        sub.remove()
        N.stopScan().catch(() => {})
        resolve([...found.values()])
      }
      const sub = N.addListener('onDeviceFound', (d: VeepooDevice) => {
        if (!d?.mac || found.has(d.mac)) return
        found.set(d.mac, d)
        if (!settle) settle = setTimeout(finish, settleMs)
      })
      const timer = setTimeout(finish, timeoutMs)
      scanWithPermission(N).catch(() => finish())
    })
  },

  /**
   * Connect a band found by find() or findAll() (the SDK sends the default password "0000").
   * Veepoo's scanner reports every band nearby, not only Veepoo ones; a band of another make
   * ("BIO-3141", 26 Nov 2026: the IWOWN B9, as it turned out on 29 Nov) links but never answers the password, and the SDK
   * then never reports success or failure. So this gives up after CONNECT_TIMEOUT_MS with
   * 'not_veepoo' and drops the link, instead of searching forever.
   */
  async connect(mac: string): Promise<void> {
    const N = Native
    if (!N) throw new Error('not_available')
    let timer: ReturnType<typeof setTimeout> | null = null
    try {
      await Promise.race([
        N.connect(mac),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('not_veepoo')), CONNECT_TIMEOUT_MS) }),
      ])
    } catch (e) {
      await N.disconnect().catch(() => {})
      throw e
    } finally {
      if (timer) clearTimeout(timer)
    }
  },

  /** Called with false when the link drops, true when it is verified again. */
  onConnectionChange(cb: (connected: boolean) => void): () => void {
    if (!Native) return () => {}
    const sub = Native.addListener('onConnectionState', (e: { state: string; connected: boolean }) => cb(!!e.connected))
    return () => sub.remove()
  },

  /** Live heart rate / SpO2 / temperature. Returns the stop function. */
  async startVitals(onVitals: (v: VeepooVitals) => void): Promise<() => void> {
    const N = Native
    if (!N) return () => {}
    const sub = N.addListener('onVitals', (v: VeepooVitals) => {
      const c = clean(v)
      if (Object.keys(c).length) onVitals(c)
    })
    await N.startVitals()
    return () => {
      sub.remove()
      N.stopVitals().catch(() => {})
    }
  },

  /** Read the band's stored history: today's steps and last night's sleep. */
  async syncDay(): Promise<VeepooDay> {
    if (!Native) return {}
    try {
      const raw = (await Native.syncDay()) ?? {}
      const { history, ...day } = raw as Record<string, unknown> & VeepooDay
      return { ...(day as VeepooDay), history: fromSlots(history) }
    } catch { return {} }
  },

  async readBattery(): Promise<{ levelPct: number; charging: boolean } | null> {
    if (!Native) return null
    try {
      const b = await Native.readBattery()
      return b ? { levelPct: Math.max(0, Math.min(100, b.level)), charging: !!b.charging } : null
    } catch {
      return null
    }
  },

  async disconnect(): Promise<void> {
    try { await Native?.disconnect() } catch { /* best-effort */ }
  },
}

export default VeepooBand
