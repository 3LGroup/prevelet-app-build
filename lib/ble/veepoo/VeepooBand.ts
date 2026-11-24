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
 *   - heart rate, SpO2 and skin temperature from the SDK's one-shot tests, re-armed natively
 *     every 3 min (0 means "measuring / not worn" and is dropped here);
 *   - today's steps (with distance and calories) and last night's sleep from the band's own
 *     history, after a sync;
 *   - battery level and whether it is charging.
 * It has no blood pressure and no fall sensor (box: "Premium Smart Wellness Band").
 */
import { requireOptionalNativeModule } from 'expo-modules-core'

export interface VeepooVitals {
  heartRate?: number | null
  spo2?: number | null
  /** Skin temperature, °C. */
  temperature?: number | null
}

export interface VeepooDevice {
  name: string
  mac: string
}

export interface VeepooDay {
  steps?: number
  distanceKm?: number
  calories?: number
  sleepMinutes?: number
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
  syncDay(): Promise<VeepooDay>
  readBattery(): Promise<{ level: number; charging: boolean } | null>
  disconnect(): Promise<void>
}

const Native = requireOptionalNativeModule<NativeVeepoo>('VeepooBand')

/** The band's readings are kept only inside human ranges; anything else is noise. */
function clean(v: VeepooVitals): VeepooVitals {
  const out: VeepooVitals = {}
  if (v.heartRate != null && v.heartRate >= 30 && v.heartRate <= 220) out.heartRate = v.heartRate
  if (v.spo2 != null && v.spo2 >= 70 && v.spo2 <= 100) out.spo2 = v.spo2
  if (v.temperature != null && v.temperature >= 30 && v.temperature <= 43) out.temperature = Math.round(v.temperature * 10) / 10
  return out
}

export const VeepooBand = {
  /** True only in an iOS build with the Veepoo SDK linked. */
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
      N.startScan().catch((e) => finish(() => reject(e)))
    })
  },

  /** Connect a band found by find() (the SDK sends the default password "0000"). */
  async connect(mac: string): Promise<void> {
    if (!Native) throw new Error('not_available')
    await Native.connect(mac)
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
    try { return (await Native.syncDay()) ?? {} } catch { return {} }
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
