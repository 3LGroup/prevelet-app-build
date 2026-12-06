/**
 * The hospital list grouped by city (Dr. Lama, 25 Nov 2026: "make each city expandable instead
 * of having all hospitals make the screen long"). Pure, for HospitalPicker and its test; the
 * screen passes the city's name in the app language (`acct.city_<key>`).
 */
import { normalizeSearch } from './search'

export interface HospitalLike { id: string; name: string; name_ar?: string | null; city: string; region?: string | null }

/** "Riyadh" → "riyadh", the key of its label `acct.city_riyadh`. */
export function cityKey(city: string): string {
  return city.trim().toLowerCase().replace(/[^a-z]+/g, '_')
}

export interface CityGroup<H> { city: string; label: string; hospitals: H[]; chosen: number }

/**
 * Cities with their hospitals, the biggest city first (Riyadh, Jeddah…), then A–Z.
 * With a search, only matching hospitals and their cities; a city's own name matches too.
 */
export function groupByCity<H extends HospitalLike>(
  items: H[], query: string, selected: string[], label: (city: string) => string = (c) => c,
): CityGroup<H>[] {
  const q = normalizeSearch(query)
  const match = (h: H) => !q || [h.name, h.name_ar ?? '', h.city, label(h.city), h.region ?? '']
    .some((s) => normalizeSearch(s).includes(q))
  const m = new Map<string, H[]>()
  for (const h of items) if (match(h)) m.set(h.city, [...(m.get(h.city) ?? []), h])
  const total = new Map<string, number>()
  for (const h of items) total.set(h.city, (total.get(h.city) ?? 0) + 1)
  return [...m.entries()]
    .sort(([a], [b]) => (total.get(b)! - total.get(a)!) || a.localeCompare(b))
    .map(([city, hospitals]) => ({
      city,
      label: label(city),
      hospitals,
      chosen: hospitals.filter((h) => selected.includes(h.name)).length,
    }))
}
