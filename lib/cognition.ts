/**
 * Memory answers (onboarding and Profile -> Health). Founder's one-page copy,
 * 17 Nov 2026: No difficulty ('normal'), Some difficulty ('impaired'),
 * Significant difficulty ('severe'). Every rule that asks "does this person
 * have memory difficulty?" asks it here, so 'severe' can never be missed.
 */
export function hasMemoryDifficulty(status: string | null | undefined): boolean {
  return status === 'impaired' || status === 'severe'
}
