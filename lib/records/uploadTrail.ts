/**
 * Where a lab upload had got to, kept on the phone while it runs.
 *
 * On 15 Dec 2026 an upload ended with no message: the app went back to its first page
 * (most likely it was closed by iOS), and nothing said where. A step is written BEFORE it
 * starts and the trail is cleared when the upload ends, with or without an error, so a
 * trail found later means the app stopped in the middle of that step. Lab Results then says
 * the upload failed, with the step's number, instead of nothing. Never the file's name or content.
 */
export const UPLOAD_STEPS = ['picking', 'reading', 'sending', 'saving'] as const
export type UploadStep = (typeof UPLOAD_STEPS)[number]

/** Older than this it is no longer about what the person just did. */
export const TRAIL_MAX_AGE_MS = 24 * 3600_000

export interface TrailStore {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
}

const KEY = 'prevelet.lab-upload-trail'

export async function markUpload(store: TrailStore, patientId: string, step: UploadStep, now = Date.now()): Promise<void> {
  // A trail that can't be written must never stop the upload itself.
  try { await store.setItem(KEY, JSON.stringify({ patientId, step, at: now })) } catch { /* no trail */ }
}

export async function clearUpload(store: TrailStore): Promise<void> {
  try { await store.removeItem(KEY) } catch { /* shown once more at worst */ }
}

/** The step (1 to 4) this person's last upload was cut off in, once; null when it ended normally. */
export async function takeInterruptedUpload(store: TrailStore, patientId: string, now = Date.now()): Promise<number | null> {
  try {
    const raw = await store.getItem(KEY)
    if (!raw) return null
    const trail = JSON.parse(raw) as { patientId?: string; step?: UploadStep; at?: number }
    const fresh = typeof trail.at === 'number' && now - trail.at < TRAIL_MAX_AGE_MS
    if (fresh && trail.patientId !== patientId) return null
    await clearUpload(store)
    const n = UPLOAD_STEPS.indexOf(trail.step as UploadStep) + 1
    return fresh && n > 0 ? n : null
  } catch {
    return null
  }
}
