/**
 * Web Bluetooth transport for a health watch/band — runs in Chrome/Edge (desktop or
 * Android) over the browser's `navigator.bluetooth`. Metro picks this file on web.
 *
 * Interface-compatible with the native H59Device (connect / readBattery /
 * streamHeartRate / onDisconnected / disconnect) so hooks/useBraceletDevice.ts drives
 * it unchanged. Two data paths, auto-selected at connect time:
 *
 *   1. H59 / QWatch Pro family  -> the reverse-engineered command codec in ./protocol
 *   2. ANY watch exposing the *standard* GATT services -> Heart Rate (0x180D) +
 *      Battery (0x180F). Many generic watches (incl. the MT4 target) speak these with
 *      no reverse-engineering needed.
 *
 * It also surfaces a full service/characteristic dump and every raw notification (hex),
 * so an unknown watch can be inspected live to learn its protocol.
 *
 * NOTE: Web Bluetooth can only reach services whose UUIDs are declared up-front in
 * `optionalServices` below. If a watch's data service isn't detected, find its UUID
 * (its companion app / nRF Connect) and add it to OPTIONAL_SERVICES.
 */
import {
  SERVICE_UUID, WRITE_UUID, NOTIFY_UUID, Command,
  cmdBattery, cmdRealtimeHrStart, cmdRealtimeHrContinue, cmdRealtimeHrStop,
  decodeBattery, decodeRealtimeHr, parseResponse, toHex, type Response,
} from './protocol'

export type DeviceStatus = 'idle' | 'scanning' | 'connecting' | 'connected' | 'error'
export type ConnMode = 'h59' | 'standard' | 'unknown'

export interface CharInfo { uuid: string; props: string[] }
export interface ServiceInfo { uuid: string; characteristics: CharInfo[] }
export interface RawPacket { service: string; char: string; hex: string; at: number }

const b16 = (x: string) => `0000${x}-0000-1000-8000-00805f9b34fb`
// Standard GATT
const SVC_BATT = b16('180f'), CH_BATT = b16('2a19')
const SVC_HR = b16('180d'), CH_HR_MEAS = b16('2a37')

// Services we ask the browser for permission to reach. Standard health services +
// the H59 codec service + the vendor services common on cheap BLE watches.
const OPTIONAL_SERVICES: (string | number)[] = [
  SERVICE_UUID,                                  // H59 command service
  'de5bf728-d711-4e47-af26-65e3012a5dc7',        // H59 big-data service
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e',        // Nordic UART
  0x180d, 0x180f, 0x180a, 0x1800, 0x1801,        // HR, battery, device-info, generic
  0x1810, 0x1809, 0x181d, 0x181c, 0x1808,        // blood pressure, thermometer, weight, user-data, glucose
  0xfee0, 0xfee1, 0xfee7, 0xfff0, 0xffe0,        // common vendor services (Huami/telink/etc.)
  0xffe5, 0xffb0, 0xfea0, 0xfd00, 0xfdcc, 0xffd0,
]

function propList(p: any): string[] {
  if (!p) return []
  const keys = ['broadcast', 'read', 'writeWithoutResponse', 'write', 'notify', 'indicate', 'authenticatedSignedWrites'] as const
  return keys.filter((k) => p[k])
}

interface Waiter { match: (r: Response) => boolean; resolve: (r: Response) => void; timer: any }

export class H59Device {
  private device: any = null
  private server: any = null
  // H59 codec path
  private h59Write: any = null
  private h59Notify: any = null
  private h59Ready = false
  // standard-GATT path
  private battChar: any = null
  private hrMeasChar: any = null
  private hrHandler: ((e: any) => void) | null = null
  // dispatch
  private hrCb: ((bpm: number) => void) | null = null
  private rawCb: ((p: RawPacket) => void) | null = null
  private disconnectCb: ((e: unknown) => void) | null = null
  private waiters: Waiter[] = []
  private keepalive = 0

  /** Full discovered service/characteristic map (populated by connect()). */
  services: ServiceInfo[] = []
  /** Which data path was selected. */
  mode: ConnMode = 'unknown'

  static async requestPermissions(): Promise<boolean> {
    return typeof navigator !== 'undefined' && !!(navigator as any).bluetooth
  }

  /** Is Web Bluetooth usable in this browser right now? */
  static available(): boolean {
    return typeof navigator !== 'undefined' && !!(navigator as any).bluetooth
  }

  onRaw(cb: (p: RawPacket) => void) { this.rawCb = cb }
  onDisconnected(cb: (error: unknown) => void) { this.disconnectCb = cb }
  isConnected(): boolean { return !!this.device?.gatt?.connected }

  async connect(_nameHint?: string, _timeoutMs?: number): Promise<string> {
    const bt = (navigator as any)?.bluetooth
    if (!bt) throw new Error('Web Bluetooth is not available. Use Chrome or Edge (desktop or Android) over http://localhost.')

    // acceptAllDevices so any watch shows in the chooser; optionalServices gates
    // which services we can read once connected.
    this.device = await bt.requestDevice({ acceptAllDevices: true, optionalServices: OPTIONAL_SERVICES })
    this.device.addEventListener('gattserverdisconnected', () => {
      this.h59Ready = false
      this.disconnectCb?.(new Error('gattserverdisconnected'))
    })

    this.server = await this.device.gatt.connect()
    await this.discoverAll()
    await this.bindKnown()
    // Many watches advertise anonymously (no name in the chooser). Read the GAP
    // Device Name (0x1800/0x2A00) so we can reveal what we actually connected to.
    const gap = await this.readGapName()
    return this.device.name || gap || this.device.id || 'Unknown watch'
  }

  private async readGapName(): Promise<string> {
    try {
      const svc = await this.server.getPrimaryService(0x1800)
      const ch = await svc.getCharacteristic(0x2a00)
      const dv: DataView = await ch.readValue()
      return new TextDecoder().decode(dv).trim()
    } catch {
      return ''
    }
  }

  /** Enumerate every reachable service + characteristic (for the live dump). */
  private async discoverAll() {
    this.services = []
    let svcs: any[] = []
    try { svcs = await this.server.getPrimaryServices() } catch { svcs = [] }
    for (const s of svcs) {
      let chars: any[] = []
      try { chars = await s.getCharacteristics() } catch { /* some services block enumeration */ }
      this.services.push({ uuid: s.uuid, characteristics: chars.map((c) => ({ uuid: c.uuid, props: propList(c.properties) })) })
    }
  }

  /** Bind the H59 codec path if present, else the standard HR/battery path. */
  private async bindKnown() {
    const has = (uuid: string) => this.services.some((s) => s.uuid.toLowerCase() === uuid.toLowerCase())

    if (has(SERVICE_UUID)) {
      try {
        const svc = await this.server.getPrimaryService(SERVICE_UUID)
        this.h59Write = await svc.getCharacteristic(WRITE_UUID)
        this.h59Notify = await svc.getCharacteristic(NOTIFY_UUID)
        await this.h59Notify.startNotifications()
        this.h59Notify.addEventListener('characteristicvaluechanged', (e: any) => this.onH59Notify(e))
        this.h59Ready = true
        this.mode = 'h59'
      } catch { /* fall through to standard */ }
    }

    if (has(SVC_BATT)) {
      try { this.battChar = await (await this.server.getPrimaryService(0x180f)).getCharacteristic(0x2a19) } catch {}
    }
    if (has(SVC_HR)) {
      try { this.hrMeasChar = await (await this.server.getPrimaryService(0x180d)).getCharacteristic(0x2a37) } catch {}
    }
    if (this.mode !== 'h59' && (this.battChar || this.hrMeasChar)) this.mode = 'standard'
  }

  /**
   * Subscribe to EVERY notify/indicate characteristic and forward raw hex to onRaw().
   * The reverse-engineering tool: connect, call this, then press buttons / start a
   * measurement on the watch and watch the bytes stream in.
   */
  async listenAllNotifications(): Promise<number> {
    let count = 0
    for (const s of await this.server.getPrimaryServices().catch(() => [])) {
      for (const c of await s.getCharacteristics().catch(() => [])) {
        const p = c.properties
        if (!p?.notify && !p?.indicate) continue
        try {
          await c.startNotifications()
          c.addEventListener('characteristicvaluechanged', (e: any) => {
            const bytes = new Uint8Array((e.target.value as DataView).buffer)
            this.rawCb?.({ service: s.uuid, char: c.uuid, hex: toHex(bytes), at: Date.now() })
          })
          count++
        } catch { /* characteristic refused notifications */ }
      }
    }
    return count
  }

  async readBattery(): Promise<{ levelPct: number; charging: boolean }> {
    if (this.h59Ready) {
      const r = await this.request(cmdBattery(), (resp) => resp.baseCommand === Command.BATTERY)
      const b = decodeBattery(r)
      if (b) return b
    }
    if (this.battChar) {
      const dv: DataView = await this.battChar.readValue()
      return { levelPct: dv.getUint8(0), charging: false }
    }
    throw new Error('This watch does not expose a readable battery service.')
  }

  streamHeartRate(onBpm: (bpm: number) => void): () => void {
    this.hrCb = onBpm

    if (this.h59Ready) {
      this.keepalive = 0
      this.writeH59(cmdRealtimeHrStart()).catch(() => {})
      return () => { this.hrCb = null; if (this.h59Ready) this.writeH59(cmdRealtimeHrStop()).catch(() => {}) }
    }

    if (this.hrMeasChar) {
      this.hrHandler = (e: any) => {
        const dv = e.target.value as DataView
        const flags = dv.getUint8(0)
        const bpm = flags & 0x01 ? dv.getUint16(1, true) : dv.getUint8(1) // std HR Measurement format
        if (bpm > 0) onBpm(bpm)
      }
      this.hrMeasChar.startNotifications()
        .then(() => this.hrMeasChar.addEventListener('characteristicvaluechanged', this.hrHandler))
        .catch(() => {})
      return () => {
        this.hrCb = null
        try {
          if (this.hrHandler) this.hrMeasChar.removeEventListener('characteristicvaluechanged', this.hrHandler)
          this.hrMeasChar.stopNotifications()
        } catch {}
      }
    }

    return () => { this.hrCb = null }
  }

  async disconnect(): Promise<void> {
    try { this.device?.gatt?.disconnect() } catch {}
    this.h59Ready = false
    this.waiters.forEach((w) => clearTimeout(w.timer))
    this.waiters = []
  }

  destroy(): void { void this.disconnect() }

  // ── H59 command/response plumbing ──────────────────────────────────────────
  private async writeH59(packet: Uint8Array) {
    if (!this.h59Write) throw new Error('H59 write characteristic unavailable')
    if (this.h59Write.writeValueWithoutResponse) await this.h59Write.writeValueWithoutResponse(packet)
    else await this.h59Write.writeValue(packet)
  }

  private request(packet: Uint8Array, match: (r: Response) => boolean, timeoutMs = 6000): Promise<Response> {
    return new Promise<Response>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== waiter)
        reject(new Error('Timed out waiting for the watch to respond'))
      }, timeoutMs)
      const waiter: Waiter = { match, timer, resolve: (r) => { clearTimeout(timer); resolve(r) } }
      this.waiters.push(waiter)
      this.writeH59(packet).catch((err) => { clearTimeout(timer); this.waiters = this.waiters.filter((w) => w !== waiter); reject(err) })
    })
  }

  private onH59Notify(e: any) {
    const bytes = new Uint8Array((e.target.value as DataView).buffer)
    this.rawCb?.({ service: SERVICE_UUID, char: NOTIFY_UUID, hex: toHex(bytes), at: Date.now() })
    const resp = parseResponse(bytes)

    if (resp.baseCommand === Command.REALTIME_HEART_RATE) {
      const hr = decodeRealtimeHr(resp)
      if (hr && hr.bpm > 0) this.hrCb?.(hr.bpm)
      if (++this.keepalive % 25 === 0) this.writeH59(cmdRealtimeHrContinue()).catch(() => {})
    }

    for (const w of [...this.waiters]) {
      if (w.match(resp)) { this.waiters = this.waiters.filter((x) => x !== w); w.resolve(resp) }
    }
  }
}

export default H59Device
