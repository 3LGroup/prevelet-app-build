/**
 * The J-Style V8 over Bluetooth (react-native-ble-plx, iPhone and Android), speaking the
 * codec in ./protocol: write 16-byte commands to FFF6, answers arrive on FFF7.
 *
 * Native only: ble-plx is loaded lazily (like lib/ble/H59Device) so web and Expo Go still run.
 */
import { Platform, PermissionsAndroid } from 'react-native'
import type { Device, Subscription, BleManager } from 'react-native-ble-plx'
import * as P from './protocol'

type BlePlx = typeof import('react-native-ble-plx')
let _ble: BlePlx | null = null
const ble = (): BlePlx => (_ble ??= require('react-native-ble-plx') as BlePlx)

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
function toB64(b: Uint8Array): string {
  let out = ''
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0)
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63]
    out += i + 1 < b.length ? B64[(n >> 6) & 63] : '='
    out += i + 2 < b.length ? B64[n & 63] : '='
  }
  return out
}
function fromB64(s: string): Uint8Array {
  const c = s.replace(/[^A-Za-z0-9+/]/g, '')
  const out: number[] = []
  for (let i = 0; i < c.length; i += 4) {
    const n = (B64.indexOf(c[i]) << 18) | (B64.indexOf(c[i + 1]) << 12) | (B64.indexOf(c[i + 2]) << 6) | B64.indexOf(c[i + 3])
    out.push((n >> 16) & 255)
    if (c[i + 2] !== undefined) out.push((n >> 8) & 255)
    if (c[i + 3] !== undefined) out.push(n & 255)
  }
  return new Uint8Array(out)
}

export interface V8Found { id: string; name: string; rssi: number | null }

let manager: BleManager | null = null
const mgr = (): BleManager => (manager ??= new (ble().BleManager)())

async function ready(): Promise<void> {
  if (Platform.OS === 'android') {
    const api = Platform.Version as number
    const perms = api >= 31
      ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
      : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION]
    const res = await PermissionsAndroid.requestMultiple(perms)
    if (!Object.values(res).every((v) => v === PermissionsAndroid.RESULTS.GRANTED)) throw new Error('Bluetooth permission denied')
  }
  await new Promise<void>((resolve, reject) => {
    const { State } = ble()
    const sub = mgr().onStateChange((st) => {
      if (st === State.PoweredOn) { sub.remove(); resolve() }
      else if (st === State.Unsupported || st === State.Unauthorized) { sub.remove(); reject(new Error(`Bluetooth ${st}`)) }
    }, true)
  })
}

const isV8 = (name: string | null | undefined) => !!name && name.toUpperCase().startsWith(P.NAME_PREFIX)

export class JStyleDevice {
  private device: Device | null = null
  private subs: Subscription[] = []
  private waiters: { cmd: number; resolve: (b: Uint8Array) => void; timer: ReturnType<typeof setTimeout> }[] = []
  private listeners: ((b: Uint8Array) => void)[] = []

  static available(): boolean {
    if (Platform.OS === 'web') return false
    try { return !!ble().BleManager } catch { return false }
  }

  /** Every V8 in range (by its "JCV8…" name), strongest first; settles shortly after the first. */
  static async scan(timeoutMs = 8000, settleMs = 2500): Promise<V8Found[]> {
    await ready()
    const found = new Map<string, V8Found>()
    await new Promise<void>((resolve, reject) => {
      let settle: ReturnType<typeof setTimeout> | null = null
      const done = () => { clearTimeout(timer); if (settle) clearTimeout(settle); mgr().stopDeviceScan(); resolve() }
      const timer = setTimeout(done, timeoutMs)
      mgr().startDeviceScan(null, { allowDuplicates: false }, (err, d) => {
        if (err) { clearTimeout(timer); mgr().stopDeviceScan(); reject(err); return }
        const name = d?.localName || d?.name
        if (!d || !isV8(name)) return
        found.set(d.id, { id: d.id, name: name!, rssi: d.rssi ?? null })
        if (!settle) settle = setTimeout(done, settleMs)
      })
    })
    return [...found.values()].sort((a, b) => (b.rssi ?? -999) - (a.rssi ?? -999))
  }

  /** Connect by id (from scan, or the saved one), or find the first V8 when id is null. */
  async connect(id: string | null, timeoutMs = 15000): Promise<string> {
    await ready()
    let target = id
    if (!target) {
      const list = await JStyleDevice.scan(timeoutMs)
      if (!list.length) throw new Error('not_found')
      target = list[0].id
    }
    const d = await mgr().connectToDevice(target, { timeout: timeoutMs })
    await d.discoverAllServicesAndCharacteristics()
    this.device = d
    this.subs.push(d.monitorCharacteristicForService(P.SERVICE_UUID, P.NOTIFY_UUID, (err, c) => {
      if (err || !c?.value) return
      const b = fromB64(c.value)
      for (const w of [...this.waiters]) {
        if (w.cmd === b[0]) { clearTimeout(w.timer); this.waiters = this.waiters.filter((x) => x !== w); w.resolve(b) }
      }
      this.listeners.forEach((l) => l(b))
    }))
    return d.localName || d.name || 'V8'
  }

  /** The band's own id (its Bluetooth id on this phone). */
  get id(): string | null { return this.device?.id ?? null }

  onDisconnected(cb: () => void): void {
    if (this.device) this.subs.push(this.device.onDisconnected(() => cb()))
  }

  /** Every answer the band sends (for live data). Returns the remove function. */
  onAnswer(cb: (b: Uint8Array) => void): () => void {
    this.listeners.push(cb)
    return () => { this.listeners = this.listeners.filter((l) => l !== cb) }
  }

  async write(bytes: Uint8Array): Promise<void> {
    if (!this.device) throw new Error('Not connected')
    await this.device.writeCharacteristicWithoutResponseForService(P.SERVICE_UUID, P.WRITE_UUID, toB64(bytes))
  }

  /** Send a command and wait for the answer that starts with the same byte. */
  request(bytes: Uint8Array, timeoutMs = 4000): Promise<Uint8Array> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w.timer !== timer)
        reject(new Error('no_answer'))
      }, timeoutMs)
      this.waiters.push({ cmd: bytes[0], resolve, timer })
      this.write(bytes).catch((e) => { clearTimeout(timer); reject(e) })
    })
  }

  async disconnect(): Promise<void> {
    this.waiters.forEach((w) => clearTimeout(w.timer))
    this.waiters = []
    this.listeners = []
    this.subs.forEach((s) => s.remove())
    this.subs = []
    if (this.device) { try { await this.device.cancelConnection() } catch {} this.device = null }
  }
}
