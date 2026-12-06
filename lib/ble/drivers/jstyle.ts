/**
 * J-Style V8 ("JCV8B …", J-Style / Youhong Medical), through lib/ble/jstyle: plain
 * react-native-ble-plx with J-Style's open 16-byte command format, so iPhone AND Android.
 *
 * Proven on the real band (Band Test, 26 Nov 2026, firmware 1.2.8): pairing by name, MAC, the clock,
 * battery. Vitals (1 Dec 2026), decoded from J-Style's published protocol family (see
 * lib/ble/jstyle/protocol.ts): live heart rate, temperature, SpO2 and steps from the 0x09 packet,
 * and the band's stored records (heart rate, HRV with blood pressure, SpO2, temperature), saved in
 * full by useBraceletDevice. On connect the band is asked to measure by itself every 10 minutes, so
 * records exist while the app is closed. Every decoder checks lengths and human ranges: a layout
 * that doesn't match yields nothing, never a wrong number.
 */
import { JStyleDevice } from '../jstyle/JStyleDevice'
import * as P from '../jstyle/protocol'
import { cleanPoint, localSlot, type HistoryPoint } from '../../bands/history'
import type { BandDay, BandDriver, BandFamily } from './types'

/** "JCV8B 23B185" stays as it is: the name already carries the band's short ID. */
const label = (name: string) => name.trim() || 'V8'

/** How often the band measures by itself (minutes). */
const AUTO_INTERVAL_MIN = 10
/** Stop reading a record kind after this long without a packet. */
const QUIET_MS = 2500
/** At most this many batches of 50 per kind, per sync. */
const MAX_BATCHES = 4

/** Read one kind of stored record: the newest 50, then older batches while they're still recent. */
async function readKind(d: JStyleDevice, cmd: number, sinceMs: number): Promise<P.V8Record[]> {
  const all: P.V8Record[] = []
  for (let batch = 0; batch < MAX_BATCHES; batch++) {
    const got: P.V8Record[] = []
    let ended = false
    await new Promise<void>((resolve) => {
      let timer = setTimeout(done, QUIET_MS * 2)
      const off = d.onAnswer((b) => {
        if (b[0] !== cmd) return
        got.push(...P.decodeRecords(b))
        if (P.isRecordsEnd(b)) { ended = true; done(); return }
        clearTimeout(timer)
        timer = setTimeout(done, QUIET_MS)
      })
      function done() { clearTimeout(timer); off(); resolve() }
      d.write(P.cmdHistory(cmd, batch === 0 ? P.READ_LATEST : P.READ_NEXT)).catch(done)
    })
    all.push(...got)
    const oldest = Math.min(...got.map((r) => Date.parse(`${r.date}T${r.time}:00`)))
    if (ended || got.length < 50 || !(oldest > sinceMs)) break
  }
  return all
}

function driver(id: string | null): BandDriver {
  const d = new JStyleDevice()
  const live: { steps?: number; calories?: number; distanceKm?: number } = {}
  return {
    connect: async () => {
      const name = await d.connect(id)
      // The band's clock is wrong until set (it read 30 Oct on 26 Nov); set it every time.
      await d.request(P.cmdSetTime(new Date())).catch(() => {})
      // Measure by itself, so readings exist while the app is closed: heart rate, SpO2,
      // temperature, and HRV (which carries blood pressure).
      for (const kind of [1, 2, 3, 4] as const) await d.write(P.cmdAutoMonitor(kind, AUTO_INTERVAL_MIN)).catch(() => {})
      return label(name)
    },
    onDisconnected: (cb) => d.onDisconnected(cb),
    readBattery: async () => {
      try {
        const pct = P.decodeBattery(await d.request(P.cmdBattery()))
        return pct == null ? null : { levelPct: pct, charging: false }
      } catch { return null }
    },
    startVitals: async (cb) => {
      const off = d.onAnswer((b) => {
        const v = P.decodeRealTime(b)
        if (!v) return
        if (v.steps != null) { live.steps = v.steps; live.calories = v.calories; live.distanceKm = v.distanceKm }
        const out: Parameters<typeof cb>[0] = {}
        if (v.heartRate != null) out.heart_rate = v.heartRate
        if (v.temperature != null) out.body_temperature = v.temperature
        if (v.spo2 != null) out.spo2 = v.spo2
        if (Object.keys(out).length) cb(out)
      })
      await d.write(P.cmdRealTime(true)).catch(() => {})
      return () => { off(); d.write(P.cmdRealTime(false)).catch(() => {}) }
    },
    syncDay: async (): Promise<BandDay> => {
      const since = Date.now() - 2 * 86_400_000
      const history: HistoryPoint[] = []
      for (const cmd of [P.Cmd.STATIC_HR, P.Cmd.HRV, P.Cmd.SPO2, P.Cmd.TEMPERATURE]) {
        try {
          for (const r of await readKind(d, cmd, since)) {
            const at = localSlot(r.date, r.time)
            const p = at ? cleanPoint({
              at, heart_rate: r.heartRate, systolic: r.systolic, diastolic: r.diastolic,
              spo2: r.spo2, body_temperature: r.temperature,
            }) : null
            if (p && Date.parse(p.at) >= since) history.push(p)
          }
        } catch { /* one kind failing never stops the others */ }
      }
      return {
        history,
        ...(live.steps != null && live.steps > 0
          ? { steps: live.steps, distanceKm: live.distanceKm, calories: live.calories }
          : {}),
      }
    },
    disconnect: () => d.disconnect(),
  }
}

export const jstyleFamily: BandFamily = {
  kind: 'jstyle',
  available: () => JStyleDevice.available(),
  async search(timeoutMs) {
    const list = await JStyleDevice.scan(timeoutMs)
    return list.map((b) => ({ kind: 'jstyle' as const, id: b.id, name: label(b.name) }))
  },
  async verify(band) {
    const d = new JStyleDevice()
    try {
      await d.connect(band.id)
      if (P.decodeBattery(await d.request(P.cmdBattery())) == null) throw new Error('no_answer')
    } finally {
      await d.disconnect()
    }
  },
  driver: (id) => driver(id),
}
