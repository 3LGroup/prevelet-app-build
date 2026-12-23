/**
 * PREVELET Membership.
 *
 * The first year is free and starts from the bracelet itself (founder, 23 Dec 2026, replacing the
 * QR code in the box): the first time a Prevelet bracelet connects, claim_bracelet_year (migration
 * 20261223000000) starts 365 days with 2 caregiver places, once per bracelet. Nothing to scan.
 *
 *   Bracelet connected → Your first year is free (/membership/free-year) → covered
 *   (/membership/covered) → Home. Skip on the bracelet screen goes straight Home: the app works, the
 *   year has NOT started, and Home says so (components/home/FreeYearCard) until a bracelet is
 *   connected later (that card, Profile › My Bracelet, or My Subscription).
 *
 * No payment exists yet: renewals must go through Apple In-App Purchase / Google Play Billing, so
 * the screens only save the person's choice and never say a payment or auto-renewal is set up. The
 * price is on the server (lib/membershipOffer.ts). WHEN PAYMENTS ARE BUILT: Apple's free trial is
 * per Apple account, not per bracelet, so never add a second free year on top of this one.
 */
import { router } from 'expo-router'
import { supabase } from './supabase'
import { goBack } from './nav'
import { useSettingsStore } from '../stores/settingsStore'
import { useAuthStore } from '../stores/authStore'
import { parseOffer, type MembershipOffer } from './membershipOffer'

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

/** Demo accounts never get a free year (claim_bracelet_year refuses them). */
const isDemoLogin = (email?: string | null) => /^demo\.[a-z]+@aimura\.app$/i.test(email ?? '')

/** True only when the server clearly says there has never been a membership; a failed lookup says nothing. */
export async function freeYearNotStarted(): Promise<boolean> {
  if (isDemoLogin(useAuthStore.getState().user?.email)) return false
  const { data, error } = await supabase.from('memberships').select('expires_at').limit(1)
  return !error && Array.isArray(data) && data.length === 0
}

/** The renewal price, or null when it can't be read. */
export async function fetchOffer(): Promise<MembershipOffer | null> {
  const { data, error } = await supabase.rpc('membership_offer')
  return error ? null : parseOffer(data)
}

/**
 * What the bracelet gave:
 *   'offer'   the year is running and the person hasn't seen or answered the free-year screen yet
 *   'active'  the year is running, nothing to show
 *   'used'    this bracelet already gave its free year
 *   'none'    not a Prevelet bracelet, no bracelet, no connection, a demo account…
 */
export type ClaimResult = 'offer' | 'active' | 'used' | 'none'

/** Start the free year from the bracelet this phone is paired with. Safe to repeat. */
export async function claimBraceletYear(): Promise<ClaimResult> {
  const { pairedBand, pairedBandId } = useSettingsStore.getState()
  if (!pairedBand) return 'none'
  try {
    const { data, error } = await supabase.rpc('claim_bracelet_year', { p_band_id: pairedBandId, p_band_name: pairedBand })
    const r = data as { ok?: boolean; error?: string; renewal_status?: string } | null
    if (error || !r) return 'none'
    if (r.ok) return r.renewal_status === 'not_set' ? 'offer' : 'active'
    return r.error === 'used' ? 'used' : 'none'
  } catch {
    return 'none'
  }
}

/** Where the bracelet screens lead: Home while setting up, otherwise back to where they were opened. */
export function afterBracelet(onboarding: boolean): void {
  if (onboarding) router.replace('/(patient)' as never)
  else goBack('/(patient)')
}
