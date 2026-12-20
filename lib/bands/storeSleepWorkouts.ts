/**
 * Saves last night's sleep details and the band's workouts (lib/bands/sleepWorkouts.ts checks
 * them first). One row per night and per session: a later sync of the same night replaces it, so
 * a night the band was still adding to ends up complete. Failures are only logged: the next sync
 * (every 30 min) tries again with the same values.
 */
import { supabase } from '../supabase'
import { cleanSleepNight, cleanWorkouts, type RawSleepNight } from './sleepWorkouts'

export async function storeSleepAndWorkouts(
  patientId: string, deviceName: string, night: RawSleepNight | undefined, workouts: unknown,
): Promise<{ night: boolean; workouts: number }> {
  const out = { night: false, workouts: 0 }
  const n = cleanSleepNight(night)
  if (n) {
    const { error } = await supabase.from('band_sleep_nights').upsert(
      { patient_id: patientId, device_name: deviceName, ...n, updated_at: new Date().toISOString() },
      { onConflict: 'patient_id,night,device_name' },
    )
    if (error) console.warn('[band] sleep details not saved:', error.message)
    else out.night = true
  }
  const list = cleanWorkouts(workouts)
  if (list.length) {
    const { error } = await supabase.from('band_workouts').upsert(
      list.map((w) => ({ patient_id: patientId, device_name: deviceName, ...w })),
      { onConflict: 'patient_id,started_at,device_name' },
    )
    if (error) console.warn('[band] workouts not saved:', error.message)
    else out.workouts = list.length
  }
  return out
}
