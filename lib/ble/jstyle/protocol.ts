/**
 * J-Style V8 ("JCV8B …") Bluetooth codec — pure bytes in / bytes out, no Bluetooth, so it is
 * unit-tested under Node (lib/__tests__/jstyleProtocol.test.ts) and shared by the driver.
 *
 * Confirmed on the real band with Band Test (26 Nov 2026, firmware 1.2.8):
 *   - service FFF0: commands are written to FFF6, the band answers on FFF7 (notify);
 *   - every command is 16 bytes: [command, 14 parameter bytes, checksum = sum of the first 15
 *     bytes & 0xFF]; the answer starts with the same command byte;
 *   - dates and times are BCD (0x26 0x10 0x30 = 26-10-30).
 * Commands proven so far: 0x13 battery, 0x22 MAC address, 0x27 firmware version,
 * 0x41 read the band's clock.
 *
 * Vitals (1 Dec 2026): J-Style's protocol family as published in the open "BleSDK" for its
 * 2208 / 2025 / V4 / V5 / V8 bands (npm @moshenguo/ms-data-sdk, which names the V8 and uses the
 * same 0x09 / 0x13 / 0x22 / 0x27 / 0x41 codes as our band): the live packet 0x09 and the stored
 * records 0x55 (heart rate), 0x56 (HRV with blood pressure), 0x60 (SpO2), 0x62 (temperature).
 * Each decoder checks the packet's length and keeps only values in human ranges, so a layout that
 * doesn't match the band yields nothing rather than a wrong reading. Band Test logs the raw bytes.
 */

export const SERVICE_UUID = '0000fff0-0000-1000-8000-00805f9b34fb'
export const WRITE_UUID = '0000fff6-0000-1000-8000-00805f9b34fb'
export const NOTIFY_UUID = '0000fff7-0000-1000-8000-00805f9b34fb'
/** The V8 advertises "JCV8B <last 6 of its MAC>". */
export const NAME_PREFIX = 'JCV8'

export const PACKET_LEN = 16

export const Cmd = {
  SET_TIME: 0x01,
  REAL_TIME: 0x09,
  BATTERY: 0x13,
  MAC: 0x22,
  VERSION: 0x27,
  AUTO_MONITOR: 0x2a,
  GET_TIME: 0x41,
  STATIC_HR: 0x55,
  HRV: 0x56,
  SPO2: 0x60,
  TEMPERATURE: 0x62,
} as const

/** History read modes: the newest records (up to 50), then the next batch. 0x99 deletes: never sent. */
export const READ_LATEST = 0x00
export const READ_NEXT = 0x02

/** A 16-byte command with its checksum. */
export function packet(cmd: number, params: number[] = []): Uint8Array {
  const p = new Uint8Array(PACKET_LEN)
  p[0] = cmd & 0xff
  params.slice(0, PACKET_LEN - 2).forEach((b, i) => { p[i + 1] = b & 0xff })
  let sum = 0
  for (let i = 0; i < PACKET_LEN - 1; i++) sum += p[i]
  p[PACKET_LEN - 1] = sum & 0xff
  return p
}

const toBcd = (n: number) => ((Math.floor(n / 10) % 10) << 4) | (n % 10)
const fromBcd = (b: number) => (b >> 4) * 10 + (b & 0x0f)
const two = (n: number) => String(n).padStart(2, '0')

/** Set the band's clock to a wall-clock time (the phone's local time). */
export function cmdSetTime(d: Date): Uint8Array {
  return packet(Cmd.SET_TIME, [
    toBcd(d.getFullYear() % 100), toBcd(d.getMonth() + 1), toBcd(d.getDate()),
    toBcd(d.getHours()), toBcd(d.getMinutes()), toBcd(d.getSeconds()),
  ])
}

export const cmdBattery = () => packet(Cmd.BATTERY)
export const cmdMac = () => packet(Cmd.MAC)
export const cmdVersion = () => packet(Cmd.VERSION)
export const cmdGetTime = () => packet(Cmd.GET_TIME)

/** The command an answer belongs to (its first byte). */
export const answerTo = (b: Uint8Array): number => b[0]

/** 0x13 → battery %. Example: 13 64 … → 100. */
export function decodeBattery(b: Uint8Array): number | null {
  if (b[0] !== Cmd.BATTERY || b.length < 2) return null
  return b[1] <= 100 ? b[1] : null
}

/** 0x22 → "D8:22:42:23:B1:85". */
export function decodeMac(b: Uint8Array): string | null {
  if (b[0] !== Cmd.MAC || b.length < 7) return null
  return Array.from(b.slice(1, 7), (x) => x.toString(16).padStart(2, '0').toUpperCase()).join(':')
}

/** 0x27 → { version: "1.2.8", date: "2026-10-16" }. */
export function decodeVersion(b: Uint8Array): { version: string; date: string } | null {
  if (b[0] !== Cmd.VERSION || b.length < 7) return null
  return {
    version: `${b[2]}.${b[3]}.${b[4]}`,
    date: `20${two(fromBcd(b[5]))}-${two(fromBcd(b[6]))}-${two(fromBcd(b[7]))}`,
  }
}

/** 0x41 → the band's clock as "YYYY-MM-DD HH:MM:SS" (its own wall time, no zone). */
export function decodeTime(b: Uint8Array): string | null {
  if (b[0] !== Cmd.GET_TIME || b.length < 7) return null
  const [y, mo, d, h, mi, s] = Array.from(b.slice(1, 7), fromBcd)
  return `20${two(y)}-${two(mo)}-${two(d)} ${two(h)}:${two(mi)}:${two(s)}`
}

/** Live data on / off: steps, heart rate, temperature (and SpO2 where the band has it). */
export const cmdRealTime = (on: boolean) => packet(Cmd.REAL_TIME, [on ? 1 : 0, on ? 1 : 0])

/** Read stored records of one kind (READ_LATEST, then READ_NEXT for the next batch). */
export const cmdHistory = (cmd: number, mode: number = READ_LATEST) => packet(cmd, [mode])

/**
 * Let the band measure by itself every `intervalMin` minutes, all day, every day, for one kind:
 * 1 heart rate, 2 SpO2, 3 temperature, 4 HRV (which carries blood pressure).
 */
export function cmdAutoMonitor(kind: 1 | 2 | 3 | 4, intervalMin: number, on = true): Uint8Array {
  const iv = Math.max(1, Math.min(1440, Math.round(intervalMin)))
  return packet(Cmd.AUTO_MONITOR, [on ? 2 : 0, 0x00, 0x00, 0x23, 0x59, 0x7f, iv & 0xff, iv >> 8, kind])
}

const u32 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] * 0x1000000)
const inRange = (v: number, lo: number, hi: number) => Number.isFinite(v) && v >= lo && v <= hi
/** Temperature from two bytes, little-endian, in tenths of a degree (364 = 36.4 °C). */
function tenths(lo: number, hi: number): number | undefined {
  const raw = lo + hi * 256
  const c = raw / 10
  return inRange(c, 30, 43) ? Math.round(c * 10) / 10 : undefined
}

export interface V8Live {
  steps?: number
  calories?: number
  distanceKm?: number
  heartRate?: number
  temperature?: number
  spo2?: number
}

/**
 * 0x09 live packet: steps (1-4), calories (5-8, /100), distance (9-12, /100 km), heart rate (21),
 * temperature (22-23, tenths), SpO2 (24). Shorter packets carry only what fits.
 */
export function decodeRealTime(b: Uint8Array): V8Live | null {
  if (b[0] !== Cmd.REAL_TIME || b.length < 13) return null
  const out: V8Live = {}
  const steps = u32(b, 1)
  if (inRange(steps, 0, 200_000)) {
    out.steps = steps
    out.calories = Math.round(u32(b, 5) / 10) / 10
    out.distanceKm = Math.round(u32(b, 9)) / 100
  }
  if (b.length > 21 && inRange(b[21], 30, 220)) out.heartRate = b[21]
  if (b.length > 23) { const t = tenths(b[22], b[23]); if (t != null) out.temperature = t }
  if (b.length > 24 && inRange(b[24], 70, 100)) out.spo2 = b[24]
  return Object.keys(out).length ? out : null
}

export interface V8Record {
  /** The band's own wall time: "yyyy-MM-dd" and "HH:MM". */
  date: string
  time: string
  heartRate?: number
  systolic?: number
  diastolic?: number
  spo2?: number
  temperature?: number
}

const RECORD_LEN: Record<number, number> = {
  [Cmd.STATIC_HR]: 10,
  [Cmd.HRV]: 15,
  [Cmd.SPO2]: 10,
  [Cmd.TEMPERATURE]: 11,
}

/** Does this stored-records packet end the read (its last byte 0xFF, or a bare end packet)? */
export const isRecordsEnd = (b: Uint8Array) => b.length > 0 && (b[b.length - 1] === 0xff || (b.length <= 2 && b[1] === 0x99))

/**
 * Stored records in one packet. Each record starts with the command byte, two index bytes and the
 * date / time in BCD (yy mm dd hh mm ss), then its values:
 *   0x55 heart rate (byte 9) · 0x56 HRV: heart rate (11), systolic (13), diastolic (14)
 *   0x60 SpO2 (byte 9) · 0x62 temperature (9-10, tenths)
 * A record whose date isn't a real date, or whose values are out of range, is skipped.
 */
export function decodeRecords(b: Uint8Array): V8Record[] {
  const len = RECORD_LEN[b[0]]
  if (!len) return []
  const out: V8Record[] = []
  for (let base = 0; base + len <= b.length; base += len) {
    if (b[base] !== b[0]) break
    const [yy, mo, dd, hh, mi] = Array.from(b.slice(base + 3, base + 8), fromBcd)
    if (!(mo >= 1 && mo <= 12 && dd >= 1 && dd <= 31 && hh <= 23 && mi <= 59)) continue
    const rec: V8Record = { date: `20${two(yy)}-${two(mo)}-${two(dd)}`, time: `${two(hh)}:${two(mi)}` }
    if (b[0] === Cmd.STATIC_HR && inRange(b[base + 9], 30, 220)) rec.heartRate = b[base + 9]
    if (b[0] === Cmd.HRV) {
      if (inRange(b[base + 11], 30, 220)) rec.heartRate = b[base + 11]
      const sys = b[base + 13], dia = b[base + 14]
      if (inRange(sys, 70, 250) && inRange(dia, 40, 150) && sys > dia) { rec.systolic = sys; rec.diastolic = dia }
    }
    if (b[0] === Cmd.SPO2 && inRange(b[base + 9], 70, 100)) rec.spo2 = b[base + 9]
    if (b[0] === Cmd.TEMPERATURE) { const t = tenths(b[base + 9], b[base + 10]); if (t != null) rec.temperature = t }
    if (rec.heartRate != null || rec.systolic != null || rec.spo2 != null || rec.temperature != null) out.push(rec)
  }
  return out
}

/** Hex for logs: "13 64 00 …". */
export const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(' ')
