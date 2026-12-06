/**
 * The three glucose sources (founder, 6 Dec 2026, answer to question 5):
 *
 *  - manual: entered by hand by the individual or a caregiver. Stored with source,
 *    date, time and who entered it. Its own trends and averages. Never notifies.
 *  - bgm:    a Bluetooth blood glucose meter (finger prick), sent straight from the
 *    meter. Its own trends and averages. Urgent notices by the approved thresholds.
 *    Never used for time in range, below or above range.
 *  - cgm:    a continuous glucose monitor, received automatically. Urgent notices by
 *    the approved thresholds, plus average, TIR, TBR, TAR and coverage
 *    (lib/glucose/cgm.ts) and the 14 day insights.
 *
 * "Please keep all three data sources identifiable and their calculations separate."
 * Stored as glucose_readings.reading_type, checked by the database
 * (migration 20261207000000_glucose_sources): a manual row always says
 * source 'manual', a real CGM row comes only from the server (cgm-ingest).
 * Pure, so it is unit tested.
 */

export type GlucoseSourceKind = 'manual' | 'bgm' | 'cgm'

/** Display order: manual, meter, CGM. */
export const GLUCOSE_SOURCES: readonly GlucoseSourceKind[] = ['manual', 'bgm', 'cgm']

/** The CGM simulator's source name: the only CGM row a phone may write (test data). */
export const SIMULATED_CGM_SOURCE = 'Simulated CGM'

/**
 * The source of a stored reading. 'fingerstick' is the meter's old name (builds
 * before 7 Dec 2026); the database maps it to 'bgm' on insert.
 */
export function glucoseSourceKind(readingType: string | null | undefined): GlucoseSourceKind {
  if (readingType === 'cgm') return 'cgm'
  if (readingType === 'bgm' || readingType === 'fingerstick') return 'bgm'
  return 'manual'
}

/** Manual entries never notify anyone (founder, 6 Dec 2026; spec 2.4, test GL04). */
export function sourceNotifies(kind: GlucoseSourceKind): boolean {
  return kind !== 'manual'
}

/** Only CGM data may feed time in range, below range and above range. */
export function sourceHasTimeInRange(kind: GlucoseSourceKind): boolean {
  return kind === 'cgm'
}

/** Keep only the readings of one source: nothing is ever averaged across sources. */
export function ofSource<T extends { reading_type?: string | null }>(rows: readonly T[], kind: GlucoseSourceKind): T[] {
  return rows.filter((r) => glucoseSourceKind(r.reading_type) === kind)
}
