import { router } from 'expo-router'
import { supabase } from './supabase'
import { needsPlanChoice, type SubscriptionPlan } from './plans-core'

const LOOKUP_LIMIT_MS = 4000

/** Slow or failed lookups count as "nothing to offer": plan choice must never block a safety app. */
async function withinLimit<T>(work: Promise<T>, fallback: T): Promise<T> {
  const limit = new Promise<T>((resolve) => { setTimeout(() => resolve(fallback), LOOKUP_LIMIT_MS) })
  return Promise.race([work.catch(() => fallback), limit])
}

export async function fetchPlans(): Promise<SubscriptionPlan[]> {
  const { data, error } = await supabase.from('subscription_plans').select('*').eq('active', true).order('sort_order')
  if (error) throw error
  return (data ?? []) as SubscriptionPlan[]
}

export async function isEligibleForIncluded(profileId: string): Promise<boolean> {
  const { data, error } = await supabase.from('included_eligibility').select('used_at').eq('profile_id', profileId).maybeSingle()
  return !error && !!data && !data.used_at
}

export async function activateIncluded(planId: string): Promise<{ ok: boolean; notEligible?: boolean }> {
  const { data, error } = await supabase.rpc('activate_included_subscription', { p_plan_id: planId })
  if (error) return { ok: false }
  const failure = (data as { error?: string } | null)?.error
  if (failure === 'already_active') return { ok: true }
  if (failure) return { ok: false, notEligible: failure === 'not_eligible' }
  return { ok: true }
}

async function shouldOfferPlans(): Promise<boolean> {
  const look = async () => {
    const plans = await fetchPlans()
    if (!plans.length) return false
    const { data, error } = await supabase.from('subscriptions').select('id').eq('status', 'active').limit(1)
    if (error) return false
    return needsPlanChoice(plans.length, (data ?? []).length > 0)
  }
  return withinLimit(look(), false)
}

let leaving = false

/** The end of onboarding: the plan screen if there is something to offer, otherwise straight on. */
export async function leaveOnboarding(next: string): Promise<void> {
  if (leaving) return
  leaving = true
  try {
    router.replace((await shouldOfferPlans() ? '/onboarding/plan' : next) as never)
  } finally {
    leaving = false
  }
}
