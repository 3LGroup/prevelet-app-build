/**
 * Monthly Health Review, the phone's side of the server (BUILD_PLAN item 22). Evaluation and
 * storage are the edge function `submit-health-review`'s; the phone saves the draft under RLS
 * and reads the stored, versioned result (master spec 13.03, 16.03, 16.05).
 */
import { supabase } from '../supabase'
import type { ReviewAnswers, ReviewRoute } from './flow'

export type ReviewStatus =
  /** The server answers for this person this month and nothing is submitted yet (the tab dot, 06.03). */
  | { status: 'OPEN'; period: string; submittedBy: 'INDIVIDUAL' | 'ADMIN_CAREGIVER'; draft: boolean; hasHistory: boolean; canSubmit: boolean }
  | { status: 'SUBMITTED'; period: string; review: { id: string }; hasHistory: boolean; canSubmit: boolean }
  /** Not available here: not released for this account, a condition waiting on founder question 1, or offline. */
  | { status: 'OFF' }

type Call = { ok: boolean; status: number; body: any }

/** One call to the function; a non-2xx answer still carries its JSON body. */
async function call(action: 'status' | 'route' | 'submit', patientId: string): Promise<Call> {
  const { data, error } = await supabase.functions.invoke('submit-health-review', { body: { action, patientId } })
  if (!error) return { ok: true, status: 200, body: data }
  const res = (error as { context?: Response }).context
  if (res && typeof res.json === 'function') {
    const body = await res.json().catch(() => null)
    return { ok: false, status: res.status ?? 0, body }
  }
  throw error
}

export async function fetchReviewStatus(patientId: string): Promise<ReviewStatus> {
  try {
    const r = await call('status', patientId)
    // canSubmit: false for a caregiver who is not the Care Admin (view only, founder 14 Dec 2026, Q3).
    const canSubmit = r.body?.canSubmit !== false
    if (r.ok && r.body?.status === 'OPEN') return { status: 'OPEN', period: r.body.period, submittedBy: r.body.submittedBy, draft: !!r.body.draft, hasHistory: !!r.body.hasHistory, canSubmit }
    if (r.ok && r.body?.status === 'SUBMITTED') return { status: 'SUBMITTED', period: r.body.period, review: r.body.review, hasHistory: !!r.body.hasHistory, canSubmit }
  } catch (e) {
    console.warn('[review] status failed:', e)
  }
  return { status: 'OFF' }
}

export type RouteResult = { kind: 'open'; route: ReviewRoute } | { kind: 'submitted'; reviewId: string } | { kind: 'unavailable' }

export async function fetchRoute(patientId: string): Promise<RouteResult> {
  const r = await call('route', patientId)
  if (r.ok && r.body?.status === 'OPEN') return { kind: 'open', route: r.body as ReviewRoute }
  if (r.ok && r.body?.status === 'ALREADY_SUBMITTED') return { kind: 'submitted', reviewId: r.body.review.id }
  return { kind: 'unavailable' }
}

export type SubmitResult =
  | { kind: 'stored'; reviewId: string }
  /** Something required is missing; the draft stays open (03.04). */
  | { kind: 'blocked'; blocked: { display_id?: string; reason: string }[] }
  /** Processing or delivery failed (15.04): retry the same submission. */
  | { kind: 'failed' }

export async function submitReview(patientId: string): Promise<SubmitResult> {
  try {
    const r = await call('submit', patientId)
    if (r.body?.review_id) return { kind: 'stored', reviewId: r.body.review_id }
    if (r.body?.status === 'ALREADY_SUBMITTED' && r.body.review?.id) return { kind: 'stored', reviewId: r.body.review.id }
    if (r.status === 422 && Array.isArray(r.body?.blocked)) return { kind: 'blocked', blocked: r.body.blocked }
  } catch (e) {
    console.warn('[review] submit failed:', e)
  }
  return { kind: 'failed' }
}

/** This month's draft, if one was saved (06.04: resume from saved progress). */
export async function loadDraft(patientId: string, period: string): Promise<{ id: string; answers: ReviewAnswers } | null> {
  const { data, error } = await supabase.from('review_drafts').select('id, draft_answers, draft_status')
    .eq('patient_id', patientId).eq('review_period', period).maybeSingle()
  if (error) throw error
  if (!data || data.draft_status !== 'OPEN') return null
  const a = (data.draft_answers ?? {}) as Partial<ReviewAnswers>
  return { id: data.id, answers: { ...a, main: a.main ?? {} } }
}

/** Autosave (06.04). Returns the draft id; the database stamps who saved it and when. */
export async function saveDraft(patientId: string, route: ReviewRoute, answers: ReviewAnswers, draftId: string | null): Promise<string> {
  if (draftId) {
    const { error } = await supabase.from('review_drafts').update({ draft_answers: answers }).eq('id', draftId)
    if (error) throw error
    return draftId
  }
  const { data, error } = await supabase.from('review_drafts').insert({
    patient_id: patientId,
    review_period: route.period,
    questionnaire_version: route.questionnaire_version,
    eligible_display_questions: route.items.map((i) => i.display_id),
    draft_answers: answers,
  }).select('id').single()
  if (error) {
    // Saved from another phone a moment ago (unique person + month): carry on with that draft.
    const existing = await loadDraft(patientId, route.period)
    if (existing) return saveDraft(patientId, route, answers, existing.id)
    throw error
  }
  return data.id
}

/** What the person was shown, exactly as stored (16.05): never re-rendered from newer text. */
export interface SnapshotSide {
  level: string | null
  recommendations: { id: string; title: string; message: string; finding_header: string | null; findings: { id: string; label: string | null }[] }[]
  reminders: { id: string; text: string | null }[]
  /** The safety footer as shown: its heading (addendum G03) and sentence. Older results: SAF001's sentence only. */
  safety: { id: string; title?: string | null; text: string | null }[]
  source: string | null
}
export interface StoredReview {
  id: string
  patient_id: string
  review_period: string
  processing_status: 'PROCESSING' | 'COMPLETED' | 'INSUFFICIENT_DATA' | 'FAILED'
  patient_level: 'L1' | 'L2' | 'L3' | null
  displayed_recommendations: { id: string; finding_ids: string[] }[]
  reminder_ids: string[]
  safety_message_ids: string[]
  displayed_text_snapshot: { en: SnapshotSide; ar: SnapshotSide } | null
  submitted_by: 'INDIVIDUAL' | 'ADMIN_CAREGIVER'
  submitted_by_name_snapshot?: string | null
  submitted_at: string
}
const COLUMNS = 'id, patient_id, review_period, processing_status, patient_level, displayed_recommendations, reminder_ids, safety_message_ids, displayed_text_snapshot, submitted_by, submitted_by_name_snapshot, submitted_at'

export async function fetchStoredReview(id: string): Promise<StoredReview | null> {
  const { data, error } = await supabase.from('health_reviews').select(COLUMNS).eq('id', id).maybeSingle()
  if (error) throw error
  return (data as StoredReview | null) ?? null
}

/**
 * Completed reviews only, latest first (13.03; founder, 14 Dec 2026, Q2: an incomplete or
 * missed month is never listed). Readable by the person and linked caregivers (RLS).
 */
export async function fetchReviewHistory(patientId: string): Promise<StoredReview[]> {
  const { data, error } = await supabase.from('health_reviews').select(COLUMNS)
    .eq('patient_id', patientId).eq('processing_status', 'COMPLETED')
    .order('review_period', { ascending: false })
  if (error) throw error
  return (data ?? []) as StoredReview[]
}
