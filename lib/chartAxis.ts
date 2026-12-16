/**
 * Where a chart's points and date labels go when the points carry a real date: a
 * year's gap looks longer than a week's (founder's lab trend, a DATED chart).
 * Pure, so it can be tested.
 */

/** Each point's place from 0 (the oldest) to 1 (the newest), by its time. Null when there is no span. */
export function timeFractions(times: (number | undefined)[]): number[] | null {
  if (times.length < 2 || !times.every((t): t is number => typeof t === 'number' && Number.isFinite(t))) return null
  const lo = Math.min(...times), span = Math.max(...times) - lo
  return span > 0 ? times.map((t) => (t - lo) / span) : null
}

/**
 * Which labels to draw so none overlap: the newest first, then back in time,
 * leaving out any that would touch one already drawn. `edges` is each label's
 * left and right end, oldest to newest.
 */
export function labelsThatFit(edges: { left: number; right: number }[], gap = 6): Set<number> {
  const shown = new Set<number>()
  let limit = Infinity
  for (let i = edges.length - 1; i >= 0; i--) {
    if (edges[i].right + gap > limit) continue
    shown.add(i)
    limit = edges[i].left
  }
  return shown
}
