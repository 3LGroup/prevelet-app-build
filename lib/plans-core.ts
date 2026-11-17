/** Choose Your Plan (Nov 2026 item 11): the decisions, free of the app's runtime, so `npm test` runs them. */

export interface SubscriptionPlan {
  id: string
  name_en: string
  name_ar: string
  features_en: string[]
  features_ar: string[]
  price: number | null
  currency: string
  period: 'month' | 'year' | null
  included_eligible: boolean
  sort_order: number
}

/** Offer the screen only when plans exist and this person has none active. */
export function needsPlanChoice(activePlans: number, hasActiveSubscription: boolean): boolean {
  return activePlans > 0 && !hasActiveSubscription
}

/** A plan's price as a string key and its values, or null when none has been set. */
export function planPrice(plan: Pick<SubscriptionPlan, 'price' | 'currency' | 'period'>): { key: string; params: { price: string; currency: string } } | null {
  if (plan.price === null || plan.price === undefined) return null
  const key = plan.period === 'month' ? 'plan.perMonth' : plan.period === 'year' ? 'plan.perYear' : 'plan.price'
  return { key, params: { price: String(Number(plan.price)), currency: plan.currency } }
}
