import { supabase } from './supabase'

/**
 * Is there already an open, unseen alert like this one?
 *
 * A caregiver who hasn't opened the first "Low body temperature" alert gains
 * nothing from a second — repeats only bury the alerts that matter (the demo
 * patient had collected 493). Alerts are matched on their reason with numbers
 * stripped ("Low body temperature: 35.2°C" ≈ "…: 35.4°C"), within `withinHours`
 * (default: any age while still unacknowledged).
 */
export async function hasOpenSimilarAlert(
  patientId: string,
  reason: string,
  withinHours?: number,
): Promise<boolean> {
  const shape = (r: string) => r.replace(/[0-9]+([.,][0-9]+)?/g, '#').trim()
  // A prefix narrows the query; the full comparison happens below.
  const prefix = reason.replace(/[%_]/g, '').split(/[0-9:|]/)[0].trim().slice(0, 40)
  let q = supabase
    .from('alerts')
    .select('reason')
    .eq('patient_id', patientId)
    .eq('acknowledged', false)
    .in('state', ['open', 'pending', 'escalated'])
    .ilike('reason', `${prefix}%`)
    .limit(50)
  if (withinHours) q = q.gte('created_at', new Date(Date.now() - withinHours * 3600e3).toISOString())
  const { data, error } = await q
  if (error) return false // never block a new alert because the check failed
  const want = shape(reason)
  return (data ?? []).some((r: any) => shape(String(r.reason ?? '')) === want)
}
