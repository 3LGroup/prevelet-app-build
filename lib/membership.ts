/**
 * PREVELET Membership (founder's handoff, 24 Nov 2026).
 *
 * The flow right after Individual onboarding: Account Setup Complete → the existing bracelet
 * screen (connected, or Not Now) → Activate Your Membership (scan the QR code inside the bracelet
 * box, or enter it by hand) → Membership Activated! → Home. Renewal setup and payment come later:
 * renewals must go through Apple In-App Purchase / Google Play Billing, and no price exists yet
 * (her rule: no pricing placeholders in the app), so that step is not shown yet.
 *
 * The code is checked by the server (redeem_membership_code, migration 20261125010000): single
 * use, 365 days from the first redemption, 2 caregiver slots; once redeemed it is restored on the
 * same account without scanning again.
 *
 * Activation is required on the onboarding path (no skip on that screen). Existing accounts are
 * not sent there yet (MEMBERSHIP_REQUIRED_FOR_EXISTING): that waits for her decision, and codes
 * must be in the boxes first.
 */
import { router } from 'expo-router'
import { supabase } from './supabase'
import { goBack } from './nav'

export const MEMBERSHIP_REQUIRED_FOR_EXISTING = false

export interface Membership {
  name: string
  started_at: string
  expires_at: string
  caregiver_slots: number
  renewal_status?: 'not_set' | 'later' | 'chosen'
  renewal_plan?: 'annual' | 'monthly' | null
}

/** Record the renewal choice (set_membership_renewal, migration 20261125020000). No payment here. */
export async function setRenewal(status: 'later' | 'chosen', plan?: 'annual' | 'monthly'): Promise<boolean> {
  const { data, error } = await supabase.rpc('set_membership_renewal', { p_status: status, p_plan: plan ?? null })
  return !error && !!(data as { ok?: boolean } | null)?.ok
}

export type RedeemResult =
  | { ok: true; membership: Membership; restored: boolean }
  | { ok: false; reason: 'invalid' | 'too_many' | 'failed' }

export { normalizeCode } from './membershipCode'

export function isActive(m: Membership | null | undefined, now = Date.now()): boolean {
  return !!m && Date.parse(m.expires_at) > now
}

/** The signed-in Individual's membership (RLS: their own row only), or null. */
export async function fetchMembership(): Promise<Membership | null> {
  const { data, error } = await supabase.from('memberships')
    .select('name, started_at, expires_at, caregiver_slots, renewal_status, renewal_plan').maybeSingle()
  if (error) return null
  return (data as Membership | null) ?? null
}

export async function redeemCode(code: string): Promise<RedeemResult> {
  const { data, error } = await supabase.rpc('redeem_membership_code', { p_code: code.trim() })
  if (error) return { ok: false, reason: 'failed' }
  const r = data as { ok?: boolean; error?: string; restored?: boolean } & Partial<Membership>
  if (r?.ok && r.started_at && r.expires_at) {
    return {
      ok: true,
      restored: !!r.restored,
      membership: { name: r.name ?? 'PREVELET Membership', started_at: r.started_at, expires_at: r.expires_at, caregiver_slots: r.caregiver_slots ?? 2 },
    }
  }
  return { ok: false, reason: r?.error === 'too_many' ? 'too_many' : r?.error === 'invalid' ? 'invalid' : 'failed' }
}

/**
 * Where the bracelet screen leads (connected or Not Now). On the onboarding path: membership
 * activation, unless this account already has one. Opened later from Profile › My Bracelet:
 * back to where it came from, as before.
 */
export async function afterBracelet(onboarding: boolean): Promise<void> {
  if (!onboarding) { goBack('/(patient)'); return }
  const m = await fetchMembership().catch(() => null)
  router.replace((isActive(m) ? '/(patient)' : '/membership/activate') as never)
}
