/**
 * This month's Monthly Health Review status per person, shared by the Check-in tab's dot
 * (master spec 06.03) and the Check-in card. Not persisted: the server is asked again on
 * launch, on opening Check-in and after a submission, so the dot never outlives the month.
 */
import { create } from 'zustand'
import { fetchReviewStatus, type ReviewStatus } from '../lib/review/api'

interface State {
  byPatient: Record<string, ReviewStatus>
  refresh: (patientId: string) => Promise<ReviewStatus>
}

export const useReviewStatusStore = create<State>((set) => ({
  byPatient: {},
  refresh: async (patientId) => {
    const s = await fetchReviewStatus(patientId)
    set((st) => ({ byPatient: { ...st.byPatient, [patientId]: s } }))
    return s
  },
}))

/** The dot: shown while the review is open and not submitted; opening or drafting does not clear it. */
export const showsReviewDot = (s: ReviewStatus | undefined) => s?.status === 'OPEN'
