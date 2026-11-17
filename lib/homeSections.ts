/**
 * The order of Home's lower sections (founder's voice note, 17 Nov 2026): the
 * greeting, logo, Help button, Weekly Progress and vitals stay fixed at the top;
 * the person may reorder the rest, e.g. Activity and Sleep right under the
 * vitals and Medications lower. Nothing is hidden: every section stays on Home.
 *
 * Saved on patients.home_sections (null = the default order). Pure, so it is
 * tested without React.
 */
export const HOME_SECTIONS = ['meds', 'tasks', 'activity', 'sleep'] as const
export type HomeSection = typeof HOME_SECTIONS[number]

/**
 * A saved order made safe to show: unknown keys dropped, duplicates removed,
 * and any section missing from it (e.g. one added later) appended in its
 * default place, so no section can ever disappear from Home.
 */
export function homeSectionOrder(saved: readonly string[] | null | undefined): HomeSection[] {
  const out: HomeSection[] = []
  for (const k of saved ?? []) {
    if ((HOME_SECTIONS as readonly string[]).includes(k) && !out.includes(k as HomeSection)) out.push(k as HomeSection)
  }
  for (const k of HOME_SECTIONS) if (!out.includes(k)) out.push(k)
  return out
}

/** Moves one section up (-1) or down (+1); at either end it stays where it is. */
export function moveSection(order: readonly HomeSection[], key: HomeSection, by: -1 | 1): HomeSection[] {
  const next = [...order]
  const i = next.indexOf(key)
  const j = i + by
  if (i < 0 || j < 0 || j >= next.length) return next
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

/** What to save: null when it is the default order, so later default changes still reach the person. */
export function toSavedOrder(order: readonly HomeSection[]): HomeSection[] | null {
  const clean = homeSectionOrder(order)
  return clean.every((k, i) => k === HOME_SECTIONS[i]) ? null : clean
}
