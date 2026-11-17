/**
 * Out-of-app delivery and caregiver responses for alerts (File 05 §2–§5).
 *
 * The server decides what leaves the app — from the alert row's category,
 * never from the caller: Assistance / Critical go to every caregiver urgently,
 * a File 06 caregiver FYI goes once as an ordinary "Health update", everything
 * else stays in the app. escalate-falls runs every 30 s and is the only path
 * that sends; requestAlertDelivery() just asks it to run now. A failure here
 * is logged and otherwise ignored — the next scheduled run delivers.
 */
import { Linking, Platform } from 'react-native'
import { supabase } from './supabase'
import { SAFETY } from '../constants/safety'

export function requestAlertDelivery(): void {
  supabase.functions.invoke('notify-alert', { body: {} })
    .then(({ error }) => { if (error) console.warn('[alert-delivery] notify-alert:', error.message) })
    .catch((e) => console.warn('[alert-delivery] notify-alert failed:', e))
}

/** Opens the phone dialer on 997. It does not, and must not claim to, dispatch anyone. */
export async function callEmergency(): Promise<void> {
  const url = `tel:${SAFETY.EMERGENCY_NUMBER}`
  try {
    if (Platform.OS === 'web') {
      window.location.href = url
      return
    }
    await Linking.openURL(url)
  } catch (e) {
    console.warn('[alert-delivery] could not open the dialer:', e)
  }
}

export type AlertCategory = 'routine' | 'assistance' | 'critical'

/** Urgent = shows the full-screen caregiver alert. Routine never interrupts. */
export const isUrgentCategory = (c: string | null | undefined): c is 'assistance' | 'critical' =>
  c === 'assistance' || c === 'critical'

export type RespondResult = {
  claimed: boolean
  responder_id: string | null
  responder_name: string | null
  responded_at: string | null
}

/**
 * "I'm responding" / "Unable to respond" on an urgent alert. The first
 * "I'm responding" wins for everyone, atomically on the server; "Unable"
 * is recorded and leaves the alert open for the other caregivers.
 */
export async function respondToAlert(alertId: string, response: 'responding' | 'unable'): Promise<RespondResult | null> {
  const { data, error } = await supabase.rpc('respond_to_alert', { p_alert_id: alertId, p_response: response })
  if (error) {
    console.error('[alert-delivery] respond_to_alert failed:', error)
    return null
  }
  return data as RespondResult
}

/**
 * Acknowledge a routine alert. First acknowledgement wins; a later one never
 * overwrites who saw it first, and it never silences an urgent alert (those
 * are answered with respondToAlert). Returns false only when nothing was saved.
 */
export async function acknowledgeAlertRow(alertId: string, userId: string): Promise<boolean> {
  const { error } = await supabase.rpc('acknowledge_alert', { p_alert_id: alertId })
  if (!error) return true
  // Database without the function: the same guard, client-side.
  const { error: e2 } = await supabase
    .from('alerts')
    .update({ acknowledged: true, acknowledged_at: new Date().toISOString(), acknowledged_by: userId })
    .eq('id', alertId)
    .eq('acknowledged', false)
  if (e2) console.error('[alert-delivery] acknowledge failed:', e2)
  return !e2
}
