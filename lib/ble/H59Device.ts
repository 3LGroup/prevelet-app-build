/**
 * Native BLE transport (iOS/Android) on react-native-ble-plx. Metro resolves
 * H59Device.web.ts on web, so ble-plx is never bundled for web.
 *
 * Interface-compatible with the web transport (connect / readBattery /
 * streamHeartRate / onDisconnected / disconnect / onRaw / discovery), so both
 * hooks/useBraceletDevice.ts AND the /band-test tester drive it unchanged.
 *
 * Three data paths, auto-selected at connect:
 *   1. H59 / QWatch Pro family -> the reverse-engineered codec in ./protocol
 *      (validated against a real H59MAX+: battery 80%, live HR 89 bpm).
 *   2. Any watch exposing STANDARD GATT -> Heart Rate (0x180D) + Battery (0x180F).
 *      Generic watches (the MT4 target) usually speak these with no decoding.
 *   3. Unknown -> full service dump + raw-notification capture, to learn the protocol.
 */
import { Platform, PermissionsAndroid } from 'react-native'
import type { Device, Subscription, Characteristic } from 'react-native-ble-plx'
import * as P from './protocol'

// react-native-ble-plx wraps a NATIVE module that Expo Go does not bundle, and on the
// new architecture it throws at *import* time when that module is missing. Load it lazily
// (only when a BLE connection is actually attempted) so the app still loads and runs
// inside Expo Go — where the MT4 watch streams over cellular, not Bluetooth. A dev /
// standalone build ships the native module, so BLE works there exactly as before.
type BlePlx = typeof import('react-native-ble-plx')
let _blePlx: BlePlx | null = null
function ble(): BlePlx {
  if (!_blePlx) _blePlx = require('react-native-ble-plx') as BlePlx
  return _blePlx
}

// --- base64 <-> bytes (no Buffer/btoa in RN) ---
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
function bytesToB64(b: Uint8Array): string {
  let out = ''
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0)
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63]
    out += i + 1 < b.length ? B64[(n >> 6) & 63] : '='
    out += i + 2 < b.length ? B64[n & 63] : '='
  }
  return out
}
function b64ToBytes(s: string): Uint8Array {
  const clean = s.replace(/[^A-Za-z0-9+/]/g, '')
  const out: number[] = []
  for (let i = 0; i < clean.length; i += 4) {
    const n =
      (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12) |
      (B64.indexOf(clean[i + 2]) << 6) | B64.indexOf(clean[i + 3])
    out.push((n >> 16) & 255)
    if (clean[i + 2] !== undefined) out.push((n >> 8) & 255)
    if (clean[i + 3] !== undefined) out.push(n & 255)
  }
  return new Uint8Array(out)
}
const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(' ')

export type DeviceStatus = 'idle' | 'scanning' | 'connecting' | 'connected' | 'error'
export type ConnMode = 'h59' | 'standard' | 'unknown'
export interface CharInfo { uuid: string; props: string[] }
export interface ServiceInfo { uuid: string; characteristics: CharInfo[] }
export interface RawPacket { service: string; char: string; hex: string; at: number }
export interface NearbyDevice { id: string; name: string | null; rssi: number | null }

const b16 = (x: string) => `0000${x}-0000-1000-8000-00805f9b34fb`
const SVC_BATT = b16('180f'), CH_BATT = b16('2a19')
const SVC_HR = b16('180d'), CH_HR_MEAS = b16('2a37')
// Advertised-name substrings we treat as a health watch. 'tb16718' is the observed
// advertised name of the MT4 test unit; 'tb' left out on purpose (too generic).
const NAME_HINTS = ['h59', 'qwatch', 'colmi', 'mt4', 'tb16718']

function propList(c: Characteristic): string[] {
  const out: string[] = []
  if (c.isReadable) out.push('read')
  if (c.isWritableWithResponse) out.push('write')
  if (c.isWritableWithoutResponse) out.push('writeWithoutResponse')
  if (c.isNotifiable) out.push('notify')
  if (c.isIndicatable) out.push('indicate')
  return out
}

interface Waiter { match: (r: P.Response) => boolean; resolve: (r: P.Response) => void; timer: any }

export class H59Device {
  // Lazily constructed (see ble()); reached only when the user connects a BLE band.
  private manager = new (ble().BleManager)()
  private device: Device | null = null
  private subs: Subscription[] = []
  private disconnectSub: Subscription | null = null
  private rawCb: ((p: RawPacket) => void) | null = null
  private hrCb: ((bpm: number) => void) | null = null
  private waiters: Waiter[] = []
  private h59Ready = false
  private h59Count = 0
  private battLoc: { svc: string; chr: string } | null = null
  private hrLoc: { svc: string; chr: string } | null = null

  /** Full discovered service/characteristic map (populated by connect()). */
  services: ServiceInfo[] = []
  /** Which data path was selected. */
  mode: ConnMode = 'unknown'

  /** True only where the native BLE module is actually present (dev/standalone build),
   *  false in Expo Go — so the band-connect UI can disable itself gracefully. */
  static available(): boolean {
    try { return !!ble().BleManager } catch { return false }
  }

  onRaw(cb: (p: RawPacket) => void) { this.rawCb = cb }

  onDisconnected(cb: (error: unknown) => void): void {
    if (!this.device) return
    this.disconnectSub?.remove()
    this.disconnectSub = this.device.onDisconnected((error) => cb(error))
  }

  isConnected(): boolean { return !!this.device }

  /** Android 12+ needs BLUETOOTH_SCAN/CONNECT at runtime; older needs fine location. */
  static async requestPermissions(): Promise<boolean> {
    if (Platform.OS !== 'android') return true
    const api = Platform.Version as number
    const perms = api >= 31
      ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
      : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION]
    const res = await PermissionsAndroid.requestMultiple(perms)
    return Object.values(res).every((v) => v === PermissionsAndroid.RESULTS.GRANTED)
  }

  private waitReady(): Promise<void> {
    return new Promise((resolve, reject) => {
      const { State } = ble()
      const sub = this.manager.onStateChange((st) => {
        if (st === State.PoweredOn) { sub.remove(); resolve() }
        else if (st === State.Unsupported || st === State.Unauthorized) { sub.remove(); reject(new Error(`Bluetooth ${st}`)) }
      }, true)
    })
  }

  /** Scan by name hint and connect. Resolves the watch's display name. */
  async connect(nameHint = '', timeoutMs = 15000): Promise<string> {
    const ok = await H59Device.requestPermissions()
    if (!ok) throw new Error('Bluetooth permission denied')
    await this.waitReady()
    const hint = nameHint.toLowerCase()

    const found = await new Promise<Device>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.manager.stopDeviceScan()
        reject(new Error('Watch not found — is it charged, awake, and disconnected from its phone app?'))
      }, timeoutMs)
      this.manager.startDeviceScan(null, { allowDuplicates: false }, (err, d) => {
        if (err) { clearTimeout(timer); this.manager.stopDeviceScan(); reject(err); return }
        const name = (d?.localName || d?.name || '').toLowerCase()
        const match = name && ((hint && name.includes(hint)) || NAME_HINTS.some((h) => name.includes(h)))
        if (d && match) { clearTimeout(timer); this.manager.stopDeviceScan(); resolve(d) }
      })
    })

    this.device = await found.connect()
    await this.device.discoverAllServicesAndCharacteristics()
    await this.discoverAll()
    await this.bindKnown()
    return found.localName || found.name || 'Watch'
  }

  /**
   * Every Bluetooth device in range for `timeoutMs`, strongest signal first, named or not
   * (the /band-test probe: a band we don't know yet, such as a J-Style V8, matches no hint).
   */
  async scanNearby(timeoutMs = 8000): Promise<NearbyDevice[]> {
    const ok = await H59Device.requestPermissions()
    if (!ok) throw new Error('Bluetooth permission denied')
    await this.waitReady()
    const seen = new Map<string, NearbyDevice>()
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { this.manager.stopDeviceScan(); resolve() }, timeoutMs)
      this.manager.startDeviceScan(null, { allowDuplicates: false }, (err, d) => {
        if (err) { clearTimeout(timer); this.manager.stopDeviceScan(); reject(err); return }
        if (!d) return
        seen.set(d.id, { id: d.id, name: d.localName || d.name || null, rssi: d.rssi ?? null })
      })
    })
    return [...seen.values()].sort((a, b) => (b.rssi ?? -999) - (a.rssi ?? -999))
  }

  /** Connect a device from scanNearby() by its id; same discovery as connect(). */
  async connectTo(id: string): Promise<string> {
    await this.waitReady()
    this.manager.stopDeviceScan()
    const d = await this.manager.connectToDevice(id)
    this.device = d
    await d.discoverAllServicesAndCharacteristics()
    await this.discoverAll()
    await this.bindKnown()
    return d.localName || d.name || id
  }

  /** Write raw bytes to any characteristic (with response when it allows, else without). */
  async writeRaw(serviceUuid: string, charUuid: string, bytes: Uint8Array): Promise<void> {
    if (!this.device) throw new Error('Not connected')
    const b64 = bytesToB64(bytes)
    const c = this.services.find((s) => s.uuid === serviceUuid)?.characteristics.find((x) => x.uuid === charUuid)
    if (c && !c.props.includes('write') && c.props.includes('writeWithoutResponse')) {
      await this.device.writeCharacteristicWithoutResponseForService(serviceUuid, charUuid, b64)
    } else {
      await this.device.writeCharacteristicWithResponseForService(serviceUuid, charUuid, b64)
    }
  }

  /** Read one characteristic's raw bytes as hex. */
  async readRaw(serviceUuid: string, charUuid: string): Promise<string> {
    if (!this.device) throw new Error('Not connected')
    const c = await this.device.readCharacteristicForService(serviceUuid, charUuid)
    return c.value ? toHex(b64ToBytes(c.value)) : ''
  }

  private async discoverAll() {
    this.services = []
    const svcs = await this.device!.services()
    for (const s of svcs) {
      const chars = await s.characteristics().catch(() => [] as Characteristic[])
      this.services.push({ uuid: s.uuid, characteristics: chars.map((c) => ({ uuid: c.uuid, props: propList(c) })) })
    }
  }

  private async bindKnown() {
    const has = (u: string) => this.services.some((s) => s.uuid.toLowerCase() === u.toLowerCase())
    if (has(P.SERVICE_UUID)) {
      this.h59Ready = true
      this.mode = 'h59'
      this.monitorH59()
    }
    if (has(SVC_BATT)) this.battLoc = { svc: SVC_BATT, chr: CH_BATT }
    if (has(SVC_HR)) this.hrLoc = { svc: SVC_HR, chr: CH_HR_MEAS }
    if (this.mode !== 'h59' && (this.battLoc || this.hrLoc)) this.mode = 'standard'
  }

  /** Persistent monitor on the H59 notify char: raw + HR stream + response waiters. */
  private monitorH59() {
    const sub = this.device!.monitorCharacteristicForService(P.SERVICE_UUID, P.NOTIFY_UUID, (err, c) => {
      if (err || !c?.value) return
      const bytes = b64ToBytes(c.value)
      this.rawCb?.({ service: P.SERVICE_UUID, char: P.NOTIFY_UUID, hex: toHex(bytes), at: Date.now() })
      const r = P.parseResponse(bytes)
      if (r.baseCommand === P.Command.REALTIME_HEART_RATE) {
        const d = P.decodeRealtimeHr(r)
        if (d && d.bpm > 0) this.hrCb?.(d.bpm)
        if (++this.h59Count % 25 === 0) this.write(P.cmdRealtimeHrContinue()).catch(() => {})
      }
      for (const w of [...this.waiters]) {
        if (w.match(r)) { this.waiters = this.waiters.filter((x) => x !== w); w.resolve(r) }
      }
    })
    this.subs.push(sub)
  }

  /** Subscribe to every notify/indicate characteristic and forward raw hex (reverse-engineering). */
  async listenAllNotifications(): Promise<number> {
    let count = 0
    for (const s of this.services) {
      for (const c of s.characteristics) {
        if (!c.props.includes('notify') && !c.props.includes('indicate')) continue
        if (s.uuid.toLowerCase() === P.SERVICE_UUID && c.uuid.toLowerCase() === P.NOTIFY_UUID) continue // already monitored
        try {
          const sub = this.device!.monitorCharacteristicForService(s.uuid, c.uuid, (err, ch) => {
            if (err || !ch?.value) return
            this.rawCb?.({ service: s.uuid, char: c.uuid, hex: toHex(b64ToBytes(ch.value)), at: Date.now() })
          })
          this.subs.push(sub)
          count++
        } catch { /* characteristic refused notifications */ }
      }
    }
    return count
  }

  async readBattery(timeoutMs = 6000): Promise<{ levelPct: number; charging: boolean }> {
    if (this.h59Ready) {
      const r = await this.request((resp) => resp.baseCommand === P.Command.BATTERY, P.cmdBattery(), timeoutMs)
      const d = P.decodeBattery(r)
      if (d) return d
    }
    if (this.battLoc) {
      const c = await this.device!.readCharacteristicForService(this.battLoc.svc, this.battLoc.chr)
      const bytes = b64ToBytes(c.value ?? '')
      return { levelPct: bytes[0] ?? 0, charging: false }
    }
    throw new Error('This watch does not expose a readable battery service.')
  }

  streamHeartRate(onBpm: (bpm: number) => void): () => void {
    this.hrCb = onBpm

    if (this.h59Ready) {
      this.h59Count = 0
      this.write(P.cmdRealtimeHrStart()).catch(() => {})
      return () => { this.hrCb = null; if (this.h59Ready) this.write(P.cmdRealtimeHrStop()).catch(() => {}) }
    }

    if (this.hrLoc) {
      const sub = this.device!.monitorCharacteristicForService(this.hrLoc.svc, this.hrLoc.chr, (err, c) => {
        if (err || !c?.value) return
        const bytes = b64ToBytes(c.value)
        const flags = bytes[0] ?? 0
        const bpm = flags & 0x01 ? (bytes[1] | (bytes[2] << 8)) : bytes[1] // standard HR Measurement format
        if (bpm > 0) onBpm(bpm)
      })
      this.subs.push(sub)
      return () => { this.hrCb = null; sub.remove() }
    }

    return () => { this.hrCb = null }
  }

  private request(match: (r: P.Response) => boolean, packet: Uint8Array, timeoutMs = 6000): Promise<P.Response> {
    return new Promise<P.Response>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== waiter)
        reject(new Error('Timed out waiting for the watch to respond'))
      }, timeoutMs)
      const waiter: Waiter = { match, timer, resolve: (r) => { clearTimeout(timer); resolve(r) } }
      this.waiters.push(waiter)
      this.write(packet).catch((e) => { clearTimeout(timer); this.waiters = this.waiters.filter((w) => w !== waiter); reject(e) })
    })
  }

  private async write(packet: Uint8Array): Promise<void> {
    if (!this.device) throw new Error('not connected')
    const b64 = bytesToB64(packet)
    try {
      await this.device.writeCharacteristicWithResponseForService(P.SERVICE_UUID, P.WRITE_UUID, b64)
    } catch {
      await this.device.writeCharacteristicWithoutResponseForService(P.SERVICE_UUID, P.WRITE_UUID, b64)
    }
  }

  async disconnect(): Promise<void> {
    this.waiters.forEach((w) => clearTimeout(w.timer))
    this.waiters = []
    this.subs.forEach((s) => s.remove())
    this.subs = []
    this.disconnectSub?.remove()
    this.disconnectSub = null
    this.h59Ready = false
    if (this.device) {
      try { await this.device.cancelConnection() } catch {}
      this.device = null
    }
  }

  destroy(): void { this.manager.destroy() }
}

export default H59Device
