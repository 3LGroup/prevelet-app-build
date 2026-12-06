/**
 * IWOWN B9 adapter, through IWOWN's iOS SDK (modules/iwown-band; the SDK is copied in from
 * vendor/iwown at build time by scripts/ci/fetch-iwown-ios-sdk.sh).
 *
 * The B9 measures by itself every 30 minutes and keeps the results (IWOWN, 19 Oct 2026), so its
 * own record is the main source: per-minute heart rate, blood pressure, SpO2, temperature and
 * steps, read by syncDay(). Live heart rate arrives when the band sends it. No fall sensor (a
 * Bluetooth band, IWOWN: fall detection is a 4G feature). Sleep needs IWOWN's own sleep
 * algorithm, so none is read yet.
 *
 * On web, Expo Go, Android, or an iPhone build without the SDK, available() is false and nothing
 * pretends to read.
 */
import { requireOptionalNativeModule } from 'expo-modules-core'
import type { BandDay } from '../drivers/types'
import { cleanHeartRate, toBandDay } from './record'

export interface IwownDevice {
  name: string
  mac: string
}

type NativeSub = { remove: () => void }
interface NativeIwown {
  addListener(event: string, listener: (payload: any) => void): NativeSub
  hasSdk(): boolean
  debugLog(): string[]
  startScan(): Promise<void>
  stopScan(): Promise<void>
  connect(mac: string): Promise<string>
  isConnected(): Promise<boolean>
  startVitals(): Promise<void>
  stopVitals(): Promise<void>
  syncDay(): Promise<Record<string, unknown>>
  readBattery(): Promise<{ level: number; charging: boolean } | null>
  disconnect(): Promise<void>
}

const Native = requireOptionalNativeModule<NativeIwown>('IwownBand')

export const IwownBand = {
  /** True only in an iOS build with IWOWN's SDK linked. */
  available: (): boolean => {
    try { return !!Native && Native.hasSdk() } catch { return false }
  },

  /**
   * Every IWOWN band in range: after the first answers, listen a little longer for others.
   * Resolves [] when none answers within `timeoutMs`.
   */
  async findAll({ timeoutMs = 12000, settleMs = 3500 }: { timeoutMs?: number; settleMs?: number } = {}): Promise<IwownDevice[]> {
    const N = Native
    if (!N) throw new Error('not_available')
    return new Promise<IwownDevice[]>((resolve) => {
      const found = new Map<string, IwownDevice>()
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
      const sub = N.addListener('onDeviceFound', (d: IwownDevice) => {
        if (!d?.mac || found.has(d.mac)) return
        found.set(d.mac, d)
        if (!settle) settle = setTimeout(finish, settleMs)
      })
      const timer = setTimeout(finish, timeoutMs)
      N.startScan().catch(() => finish())
    })
  },

  /**
   * Connect the band with this MAC (the native side scans for it first when needed); resolves
   * to the band's own Bluetooth name.
   */
  async connect(mac: string): Promise<string> {
    if (!Native) throw new Error('not_available')
    try {
      return (await Native.connect(mac)) || ''
    } catch (e) {
      // The native reject code ("not_found", "not_iwown", …) is the error to act on.
      const code = (e as { code?: string })?.code
      throw new Error(code && /^not_|connect_failed/.test(code) ? code : e instanceof Error ? e.message : String(e))
    }
  },

  /** Called with false when the link drops, true when it is ready again. */
  onConnectionChange(cb: (connected: boolean) => void): () => void {
    if (!Native) return () => {}
    const sub = Native.addListener('onConnectionState', (e: { connected: boolean }) => cb(!!e?.connected))
    return () => sub.remove()
  },

  /** Live heart rate when the band sends it. Returns the stop function. */
  async startVitals(onHeartRate: (bpm: number) => void): Promise<() => void> {
    const N = Native
    if (!N) return () => {}
    const sub = N.addListener('onVitals', (v: { heartRate?: number }) => {
      const hr = cleanHeartRate(v?.heartRate)
      if (hr != null) onHeartRate(hr)
    })
    await N.startVitals().catch(() => {})
    return () => {
      sub.remove()
      N.stopVitals().catch(() => {})
    }
  },

  /** Today's record from the band (steps, latest heart rate / BP / SpO2 / temperature). */
  async syncDay(): Promise<BandDay> {
    if (!Native) return {}
    try { return toBandDay((await Native.syncDay()) ?? {}) } catch { return {} }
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

  /** The native side's log of SDK calls and answers, oldest first (Band Test shows it). */
  debugLog(): string[] {
    try { return Native?.debugLog() ?? [] } catch { return [] }
  },
}

export default IwownBand
