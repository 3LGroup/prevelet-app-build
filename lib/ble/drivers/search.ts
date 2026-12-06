/**
 * The band search and driver choice, written over BandFamily so they are tested with fake
 * families (lib/__tests__/bandDrivers.test.ts). The real families are wired in ./index.
 */
import type { BandFamily, BandKind, FoundBand } from './types'

/**
 * One band seen by two families' scanners is offered once. Addresses compare without
 * separators or case: SDKs write MACs differently.
 */
export const sameBandId = (a: string | null, b: string | null): boolean => {
  const n = (s: string | null) => (s ?? '').replace(/[^0-9a-z]/gi, '').toUpperCase()
  return !!n(a) && n(a) === n(b)
}

/** The band's own name, without the short ID the app adds ("BIO-3141 · DBF0" -> "BIO-3141"). */
const baseName = (name: string) => name.split(' · ')[0].trim().toUpperCase()

/**
 * Two listings are one band when their addresses match, or when two DIFFERENT families list the
 * same name: IWOWN's SDK reports the B9 ("BIO-3141") by its iPhone identifier, Veepoo's by its
 * MAC, so the addresses never match (29 Nov 2026). Two bands of one family can share a name
 * (Wonlex's VB10 and VB01 both say "MF91 PRO"), so names are compared only across families.
 */
export const sameBand = (a: FoundBand, b: FoundBand): boolean =>
  sameBandId(a.id, b.id) || (a.kind !== b.kind && !!baseName(a.name) && baseName(a.name) === baseName(b.name))

/**
 * Look through the families in order and offer every band they find together: one band is
 * returned to pair, two or more to choose from (a VB10 and a V8 in the same room both show).
 * The LAST family (the H59, whose search is a connect) runs only when nothing else answered.
 * The first family searched gets `firstMs`, the later ones the shorter `laterMs`. When nothing
 * answers, `error` is the last real error (Bluetooth permission, a cancelled chooser) or null.
 */
export async function searchFamilies(
  families: readonly BandFamily[],
  { firstMs, laterMs }: { firstMs: number; laterMs: number },
): Promise<{ bands: FoundBand[]; error: unknown }> {
  let error: unknown = null
  let searched = 0
  const bands: FoundBand[] = []
  for (const [i, f] of families.entries()) {
    const lastResort = i === families.length - 1
    if (lastResort && bands.length) break
    if (!f.available()) continue
    try {
      const found = await f.search(searched === 0 ? firstMs : laterMs)
      searched += 1
      for (const b of found) {
        // Seen again by a later family: keep the later one. Veepoo's scanner (first) reports
        // every band nearby; IWOWN's and J-Style's look for their own bands only.
        const seen = bands.findIndex((x) => x.kind !== b.kind ? sameBand(x, b) : sameBandId(x.id, b.id))
        if (seen >= 0) bands[seen] = b
        else bands.push(b)
      }
    } catch (e) {
      searched += 1
      error = e
    }
  }
  return { bands, error: bands.length ? null : error }
}

/**
 * The family that drives a saved band: its own when this build can reach it, otherwise the
 * last family in the list (the H59, which also covers standard heart-rate watches). An older
 * build saved no kind; that is the H59 too.
 */
export function familyFor(kind: BandKind | null, families: readonly BandFamily[]): BandFamily {
  const own = kind ? families.find((f) => f.kind === kind) : undefined
  return own && own.available() ? own : families[families.length - 1]
}
