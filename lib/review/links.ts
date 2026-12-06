/**
 * Monthly Health Review notices in the app (BUILD_PLAN item 23). Pure: no react-native.
 * The completion notice opens the stored result (13.05, COMPLETED_REVIEW_RESULTS); a caregiver
 * opens it for the person (`?patientId=`), the person for themselves.
 */
export const REVIEW_COMPLETION_KINDS: ReadonlySet<string> = new Set(['review_completed', 'review_completed_by_admin'])

export function reviewResultHref(reviewId: string, patientId?: string | null): string {
  const q = `id=${encodeURIComponent(reviewId)}`
  return patientId ? `/checkins/review-result?${q}&patientId=${encodeURIComponent(patientId)}` : `/checkins/review-result?${q}`
}
