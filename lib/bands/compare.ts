/**
 * Band comparison (Dr. Lama's plan, 26 Nov 2026: "validate bracelets and pick a sensor").
 *
 * Pure functions over bracelet_readings rows (each names its band in device_name, 8ec56d2) and
 * optional reference readings taken by hand with a validated device (fingertip oximeter, upper-arm
 * cuff, thermometer). scripts/band-report.ts fetches the rows and renders the result. No app or
 * Supabase imports, so the tests run under node.
 *
 * It reports what each band actually delivered and how close it came to the reference. It never
 * picks the winner: the founder decides, with price, SDK, certificates and comfort alongside.
 */

export const VITALS = ['heart_rate', 'spo2', 'body_temperature', 'systolic', 'diastolic'] as const
export type Vital = (typeof VITALS)[number]

/** Human ranges (the same bounds lib/ble/veepoo/VeepooBand.ts keeps); a value outside is noise. */
export const PLAUSIBLE: Record<Vital, [number, number]> = {
  heart_rate: [30, 220],
  spo2: [70, 100],
  body_temperature: [30, 43],
  systolic: [70, 250],
  diastolic: [40, 150],
}

export const VITAL_LABEL: Record<Vital, string> = {
  heart_rate: 'Heart rate (bpm)',
  spo2: 'SpO₂ (%)',
  body_temperature: 'Temperature (°C)',
  systolic: 'Systolic (mmHg)',
  diastolic: 'Diastolic (mmHg)',
}

/**
 * What "close enough to the reference" means, from the published standards. Indicative only: the
 * standards compare against clinical references (arterial blood, auscultation), we compare against
 * a home device.
 *  - heart rate: mean absolute percentage error ≤ 10 % (ANSI/CTA-2065, wearables)
 *  - SpO₂: Arms ≤ 3.5 % (FDA guidance for reflectance oximeters)
 *  - blood pressure: mean difference within ±5 mmHg and SD ≤ 8 mmHg (ISO 81060-2)
 *  - temperature: none. A band reads skin, a thermometer reads the body: the offset is reported only.
 */
export const TARGET_TEXT: Record<Vital, string> = {
  heart_rate: 'MAPE ≤ 10% (ANSI/CTA-2065)',
  spo2: 'Arms ≤ 3.5% (FDA, reflectance oximeters)',
  body_temperature: 'No target: skin vs body temperature',
  systolic: 'Mean ±5, SD ≤ 8 mmHg (ISO 81060-2)',
  diastolic: 'Mean ±5, SD ≤ 8 mmHg (ISO 81060-2)',
}

export interface BandReading {
  patient_id: string
  timestamp: string
  device_name: string | null
  heart_rate?: number | null
  spo2?: number | null
  body_temperature?: number | null
  systolic?: number | null
  diastolic?: number | null
  steps?: number | null
  sleep_minutes?: number | null
  battery_pct?: number | null
  quality?: string | null
}

export interface ReferenceReading {
  at: string
  /** The reference device, e.g. "Omron M3". */
  device?: string
  heart_rate?: number | null
  spo2?: number | null
  body_temperature?: number | null
  systolic?: number | null
  diastolic?: number | null
}

/** Readings with no band name came from builds before 25 Nov 2026 (device_name was added then). */
export const UNNAMED = 'Unnamed (older build)'
export const bandOf = (r: Pick<BandReading, 'device_name'>) => r.device_name?.trim() || UNNAMED

const HOUR = 3600e3
const ms = (iso: string) => Date.parse(iso)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null)

function median(xs: number[]): number | null {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
function sd(xs: number[]): number | null {
  if (xs.length < 2) return null
  const m = mean(xs)!
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1))
}
export const round = (v: number | null, dp = 1) => (v == null ? null : Math.round(v * 10 ** dp) / 10 ** dp)

export interface VitalStats {
  count: number
  perDay: number | null
  median: number | null
  min: number | null
  max: number | null
  /** Readings outside PLAUSIBLE (kept out of median / min / max). */
  implausible: number
}

export interface BandSummary {
  band: string
  readings: number
  first: string
  last: string
  /** Days between the first and last reading (at least a fraction of one). */
  spanDays: number
  vitals: Record<Vital, VitalStats>
  /** Share of the hours between first and last reading that have at least one vital. */
  hourCoverage: number | null
  /** Longest stretch with no reading at all, in hours. */
  longestGapHours: number | null
  quality: Record<string, number>
  stepsDays: number
  sleepNights: number
  battery: BatteryEstimate
}

export interface BatteryEstimate {
  /** % per hour while not charging, from consecutive drops. */
  drainPerHour: number | null
  /** 100 / drain, in hours. */
  hoursPerCharge: number | null
  /** Hours of data the estimate rests on. */
  basisHours: number
  lowest: number | null
}

/**
 * Battery drain from consecutive readings: a pair at most 3 h apart whose level fell or held counts
 * towards the rate; a rise is a charge and is skipped. Needs 6 h of such pairs to say anything.
 */
export function batteryEstimate(rows: BandReading[]): BatteryEstimate {
  const pts = rows
    .map((r) => ({ t: ms(r.timestamp), b: num(r.battery_pct) }))
    .filter((p): p is { t: number; b: number } => p.b != null && p.b > 0 && Number.isFinite(p.t))
    .sort((a, b) => a.t - b.t)
  let drop = 0
  let hours = 0
  for (let i = 1; i < pts.length; i++) {
    const dt = (pts[i].t - pts[i - 1].t) / HOUR
    const db = pts[i - 1].b - pts[i].b
    if (dt <= 0 || dt > 3 || db < 0) continue
    drop += db
    hours += dt
  }
  const lowest = pts.length ? Math.min(...pts.map((p) => p.b)) : null
  if (hours < 6 || drop <= 0) return { drainPerHour: null, hoursPerCharge: null, basisHours: round(hours)!, lowest }
  const rate = drop / hours
  return { drainPerHour: round(rate, 2), hoursPerCharge: round(100 / rate, 0), basisHours: round(hours)!, lowest }
}

const hasVital = (r: BandReading) => VITALS.some((v) => num(r[v]) != null)

export function summarizeBand(band: string, rows: BandReading[]): BandSummary {
  const sorted = [...rows].sort((a, b) => ms(a.timestamp) - ms(b.timestamp))
  const first = sorted[0].timestamp
  const last = sorted[sorted.length - 1].timestamp
  const spanMs = Math.max(ms(last) - ms(first), 0)
  const spanDays = Math.max(spanMs / (24 * HOUR), 1 / 24)

  const vitals = {} as Record<Vital, VitalStats>
  for (const v of VITALS) {
    const all = sorted.map((r) => num(r[v])).filter((x): x is number => x != null)
    const [lo, hi] = PLAUSIBLE[v]
    const ok = all.filter((x) => x >= lo && x <= hi)
    vitals[v] = {
      count: all.length,
      // At least a whole day, so one reading in a one-minute test is not "24 a day".
      perDay: all.length ? round(all.length / Math.max(spanDays, 1)) : null,
      median: round(median(ok)),
      min: ok.length ? Math.min(...ok) : null,
      max: ok.length ? Math.max(...ok) : null,
      implausible: all.length - ok.length,
    }
  }

  // Hour coverage: each hour from the first reading's hour to the last's, covered when a vital landed in it.
  let hourCoverage: number | null = null
  const startHour = Math.floor(ms(first) / HOUR)
  const endHour = Math.floor(ms(last) / HOUR)
  const totalHours = endHour - startHour + 1
  if (totalHours >= 2) {
    const covered = new Set(sorted.filter(hasVital).map((r) => Math.floor(ms(r.timestamp) / HOUR)))
    hourCoverage = round(covered.size / totalHours, 3)
  }

  let longest = 0
  for (let i = 1; i < sorted.length; i++) longest = Math.max(longest, ms(sorted[i].timestamp) - ms(sorted[i - 1].timestamp))

  const quality: Record<string, number> = {}
  for (const r of sorted) {
    const q = r.quality || 'unset'
    quality[q] = (quality[q] ?? 0) + 1
  }
  const day = (r: BandReading) => r.timestamp.slice(0, 10)
  return {
    band,
    readings: sorted.length,
    first,
    last,
    spanDays: round(spanDays, 2)!,
    vitals,
    hourCoverage,
    longestGapHours: sorted.length > 1 ? round(longest / HOUR) : null,
    quality,
    stepsDays: new Set(sorted.filter((r) => (num(r.steps) ?? 0) > 0).map(day)).size,
    sleepNights: new Set(sorted.filter((r) => (num(r.sleep_minutes) ?? 0) > 0).map(day)).size,
    battery: batteryEstimate(sorted),
  }
}

export function groupByBand(rows: BandReading[]): Map<string, BandReading[]> {
  const out = new Map<string, BandReading[]>()
  for (const r of rows) {
    const k = bandOf(r)
    out.set(k, [...(out.get(k) ?? []), r])
  }
  return out
}

export interface Agreement {
  n: number
  /** Mean of (band − other): positive means the band reads higher. */
  bias: number | null
  sd: number | null
  mae: number | null
  /** Mean absolute percentage error against the other value. */
  mape: number | null
  /** Root mean square of the differences (SpO₂'s Arms). */
  rms: number | null
  /** Against the standard's target; null when there is no target or too few pairs (under 5). */
  meetsTarget: boolean | null
}

export function agreement(vital: Vital, pairs: { band: number; ref: number }[]): Agreement {
  const d = pairs.map((p) => p.band - p.ref)
  const n = d.length
  const bias = mean(d)
  const s = sd(d)
  const mae = mean(d.map(Math.abs))
  const mape = mean(pairs.filter((p) => p.ref !== 0).map((p) => Math.abs(p.band - p.ref) / Math.abs(p.ref) * 100))
  const rms = n ? Math.sqrt(d.reduce((a, x) => a + x * x, 0) / n) : null
  let meetsTarget: boolean | null = null
  if (n >= 5) {
    if (vital === 'heart_rate') meetsTarget = mape != null && mape <= 10
    else if (vital === 'spo2') meetsTarget = rms != null && rms <= 3.5
    else if (vital === 'systolic' || vital === 'diastolic') meetsTarget = bias != null && s != null && Math.abs(bias) <= 5 && s <= 8
  }
  return { n, bias: round(bias), sd: round(s), mae: round(mae), mape: round(mape), rms: round(rms, 2), meetsTarget }
}

/**
 * For each reference value, the band's nearest plausible reading of the same vital within
 * `windowMin` minutes (one band reading is used at most once per vital).
 */
export function matchToReference(
  vital: Vital,
  bandRows: BandReading[],
  refs: ReferenceReading[],
  windowMin = 10,
): { band: number; ref: number; at: string }[] {
  const [lo, hi] = PLAUSIBLE[vital]
  const pts = bandRows
    .map((r) => ({ t: ms(r.timestamp), v: num(r[vital]) }))
    .filter((p): p is { t: number; v: number } => p.v != null && p.v >= lo && p.v <= hi)
  const used = new Set<number>()
  const out: { band: number; ref: number; at: string }[] = []
  for (const ref of [...refs].sort((a, b) => ms(a.at) - ms(b.at))) {
    const rv = num(ref[vital])
    if (rv == null) continue
    const t = ms(ref.at)
    let best = -1
    for (let i = 0; i < pts.length; i++) {
      if (used.has(i)) continue
      const dt = Math.abs(pts[i].t - t)
      if (dt <= windowMin * 60e3 && (best < 0 || dt < Math.abs(pts[best].t - t))) best = i
    }
    if (best >= 0) {
      used.add(best)
      out.push({ band: pts[best].v, ref: rv, at: ref.at })
    }
  }
  return out
}

/**
 * May these two names be one band? Builds before bc3ae15 (25 Nov 2026) saved "MF91 PRO" with no
 * short ID, so "MF91 PRO" and "MF91 PRO · 0675" can be the same unit: comparing them would show a
 * perfect match that means nothing.
 */
export function maybeSameBand(a: string, b: string): boolean {
  const [baseA, idA] = a.split(' · ')
  const [baseB, idB] = b.split(' · ')
  return baseA.trim() === baseB.trim() && (!idA || !idB)
}

/** Two bands worn together: each reading of A against B's nearest within `windowMin`. */
export function matchBands(vital: Vital, a: BandReading[], b: BandReading[], windowMin = 5): { band: number; ref: number }[] {
  const asRefs: ReferenceReading[] = b.map((r) => ({ at: r.timestamp, [vital]: r[vital] }))
  return matchToReference(vital, a, asRefs, windowMin).map(({ band, ref }) => ({ band, ref }))
}

/**
 * Parse the reference CSV: a header row, then one row per measurement.
 *   time,device,heart_rate,spo2,systolic,diastolic,body_temperature
 * `time` is ISO ("2026-12-01T09:30+03:00") or "YYYY-MM-DD HH:MM" in Riyadh time; empty cells are
 * fine. Short headers work too: hr, sys, dia, temp.
 */
export function parseReferenceCsv(text: string): ReferenceReading[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  if (lines.length < 2) return []
  const alias: Record<string, keyof ReferenceReading> = {
    time: 'at', at: 'at', device: 'device', heart_rate: 'heart_rate', hr: 'heart_rate', spo2: 'spo2',
    systolic: 'systolic', sys: 'systolic', diastolic: 'diastolic', dia: 'diastolic',
    body_temperature: 'body_temperature', temp: 'body_temperature', temperature: 'body_temperature',
  }
  const head = lines[0].split(',').map((h) => alias[h.trim().toLowerCase()])
  const out: ReferenceReading[] = []
  for (const line of lines.slice(1)) {
    const cells = line.split(',')
    const r: Record<string, unknown> = {}
    head.forEach((k, i) => {
      if (!k) return
      const c = (cells[i] ?? '').trim()
      if (!c) return
      r[k] = k === 'at' || k === 'device' ? c : num(c)
    })
    if (typeof r.at !== 'string') continue
    const local = /^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})$/.exec(r.at)
    const at = local ? `${local[1]}T${local[2].padStart(2, '0')}:${local[3]}:00+03:00` : r.at
    if (!Number.isFinite(Date.parse(at))) continue
    out.push({ ...(r as unknown as ReferenceReading), at: new Date(at).toISOString() })
  }
  return out
}
