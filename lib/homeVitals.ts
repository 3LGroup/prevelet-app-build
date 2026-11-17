/**
 * Which vitals Home shows (founder's handoff, 15 Nov 2026: "Four customizable
 * Home cards; tapping a card shows its trends; View All shows latest available
 * values"). The person picks up to 4 in Customize; every vital stays on the All
 * vitals screen, and hiding one from Home never stops monitoring.
 *
 * Saved as before: patients.hidden_vitals (band vitals NOT on Home) and
 * patients.glucose_on_home. Pure, so it is tested without React.
 */

export const HOME_VITALS_MAX = 4

/** Same order as VITAL_KEYS in components/home/vitalTiles.ts. */
export const HOME_VITAL_ORDER = ['hr', 'bp', 'spo2', 'temp', 'sleep', 'activity', 'glucose'] as const
export type HomeVitalKey = typeof HOME_VITAL_ORDER[number]

/** The vitals the person has chosen, in display order (may be more than 4 for an older account). */
export function chosenVitals(hidden: readonly string[], glucoseOnHome: boolean): HomeVitalKey[] {
  return HOME_VITAL_ORDER.filter((k) => (k === 'glucose' ? glucoseOnHome : !hidden.includes(k)))
}

/** What Home shows: the chosen vitals, at most 4. An older account that had
 *  more switched on sees its first 4 until it saves a new choice. */
export function homeVitals(hidden: readonly string[], glucoseOnHome: boolean): HomeVitalKey[] {
  return chosenVitals(hidden, glucoseOnHome).slice(0, HOME_VITALS_MAX)
}

/** A choice from the Customize sheet, saved in the existing two fields. */
export function toSaved(chosen: readonly string[]): { hidden: string[]; glucoseOnHome: boolean } {
  const keep = HOME_VITAL_ORDER.filter((k) => chosen.includes(k)).slice(0, HOME_VITALS_MAX)
  return {
    hidden: HOME_VITAL_ORDER.filter((k) => k !== 'glucose' && !keep.includes(k)),
    glucoseOnHome: keep.includes('glucose'),
  }
}
