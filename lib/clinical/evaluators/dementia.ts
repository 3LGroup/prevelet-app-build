import { ClinicalAlert, ClinicalContext, hoursBetween } from '../types'
import { DEMENTIA } from '../thresholds'

/** §3 Dementia override: geofence, anomaly flags, device-removed, tightened HR/SpO2/inactivity. */
export function evaluateDementia(ctx: ClinicalContext): ClinicalAlert[] {
  if (!ctx.profile.has_dementia) return []
  const out: ClinicalAlert[] = []
  const p = ctx.profile
  const nowH = new Date(ctx.now).getHours()
  const isNight = inNightWindow(nowH, p.night_start, p.night_end)

  // ── Geofencing ────────────────────────────────────────────────────────────
  const loc = ctx.location?.[0]
  if (loc && p.safe_zone_lat != null && p.safe_zone_lng != null) {
    const radius = p.safe_zone_radius_m ?? 150
    const dist = haversine(loc.lat, loc.lng, p.safe_zone_lat, p.safe_zone_lng)
    if (dist > radius) {
      if (isNight) {
        out.push(a('geofence_night_exit', 'dementia', 'emergency', 'emergency', Math.round(dist),
          'Left safe zone at night', `Now ${Math.round(dist)}m outside the safe zone during night hours.`,
          `خروج من المنطقة الآمنة ليلًا (${Math.round(dist)} متر).`, 'Geofence night exit', 'geofenceNightExit'))
      } else {
        // Daytime exit → caregiver notification (a >30-min exit would warrant urgent;
        // duration tracking requires persisted state, so we notify on detection).
        out.push(a('geofence_exit', 'dementia', 'warning', 'caregiver', Math.round(dist),
          'Left safe zone', `Now ${Math.round(dist)}m outside the safe zone.`,
          `خروج من المنطقة الآمنة (${Math.round(dist)} متر).`, 'Geofence exit'))
      }
    }
  }

  // ── Device removed (no skin contact) ──────────────────────────────────────
  if (ctx.lastDeviceContactAt && hoursBetween(ctx.now, ctx.lastDeviceContactAt) >= DEMENTIA.deviceRemovedHours) {
    out.push(a('device_removed', 'dementia', 'warning', 'caregiver', undefined,
      'Band not worn', `The band has had no skin contact for over ${DEMENTIA.deviceRemovedHours}h.`,
      `لم يتم ارتداء السوار لأكثر من ${DEMENTIA.deviceRemovedHours} ساعة.`, 'Device-removed anomaly'))
  }

  // ── Inactivity (tightened to 24h) + sundowning / routine disruption ───────
  if (ctx.lastMovementAt && hoursBetween(ctx.now, ctx.lastMovementAt) >= DEMENTIA.inactivityHours) {
    out.push(a('dementia_inactivity', 'dementia', 'urgent', 'caregiver', undefined,
      'Prolonged inactivity', `No movement detected for ${DEMENTIA.inactivityHours}h.`,
      `لا حركة منذ ${DEMENTIA.inactivityHours} ساعة.`, 'Dementia inactivity 24h'))
  }
  // Sundowning: elevated activity/agitation proxy at night (HR up at night)
  const nightHr = ctx.hr.find((s) => { const h = new Date(s.at).getHours(); return inNightWindow(h, p.night_start, p.night_end) })
  if (isNight && nightHr && nightHr.v >= DEMENTIA.hrElevated) {
    out.push(a('sundowning', 'dementia', 'info', 'caregiver', nightHr.v,
      'Possible sundowning', `Elevated night-time heart rate (${nightHr.v} bpm) may indicate agitation.`,
      `ارتفاع نبض الليل (${nightHr.v}) قد يدل على الهياج المسائي.`, 'Sundowning anomaly'))
  }

  // ── Tightened HR / SpO2 ───────────────────────────────────────────────────
  const hr = ctx.hr[0]
  if (hr && hr.v >= DEMENTIA.hrElevated) {
    out.push(a('dementia_hr_high', 'dementia', 'warning', 'caregiver', hr.v,
      'Elevated heart rate', `Heart rate ${hr.v} bpm (dementia threshold ≥${DEMENTIA.hrElevated}).`,
      `نبض مرتفع ${hr.v}.`, 'Dementia HR ≥100'))
  }
  const spo2 = ctx.spo2[0]
  if (spo2 && spo2.v <= DEMENTIA.spo2Warning) {
    out.push(a('dementia_spo2_low', 'dementia', 'warning', 'caregiver', spo2.v,
      'Low oxygen', `SpO₂ ${spo2.v}% (dementia threshold ≤${DEMENTIA.spo2Warning}).`,
      `أكسجين منخفض ${spo2.v}%.`, 'Dementia SpO2 ≤95'))
  }

  // ── Fall → emergency under dementia ───────────────────────────────────────
  if (ctx.recentFall) {
    out.push(a('dementia_fall', 'dementia', 'emergency', 'emergency', undefined,
      'Fall detected', 'A fall was detected. Immediate check needed.',
      'تم اكتشاف سقوط، يلزم التحقق فورًا.', 'Dementia fall', 'fallDetected'))
  }

  return out
}

function inNightWindow(hour: number, start: string | null, end: string | null): boolean {
  const s = parseHour(start, 22), e = parseHour(end, 6)
  return s > e ? hour >= s || hour < e : hour >= s && hour < e
}
const parseHour = (t: string | null, d: number) => { if (!t) return d; const h = parseInt(t.split(':')[0], 10); return isNaN(h) ? d : h }

export function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000, toRad = (x: number) => (x * Math.PI) / 180
  const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1)
  const aa = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(aa))
}

function a(code: string, domain: ClinicalAlert['domain'], severity: ClinicalAlert['severity'],
  recipient: ClinicalAlert['recipient'], value: number | undefined, title: string,
  message: string, messageAr: string, source: string, booster?: string): ClinicalAlert {
  return { code, domain, severity, recipient, value, title, message, messageAr, source, booster }
}
