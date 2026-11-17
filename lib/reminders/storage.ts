/**
 * Reminders — small per-device state that is not part of the shared record:
 *
 *  - Snoozes. "Remind me later" is about THIS phone's notifications, so it
 *    lives on the device and never rewrites the reminder's due date (which
 *    the care team sees). A snooze applies to one occurrence: it is keyed by
 *    the reminder id AND the due time it was set against, so an edit or the
 *    next cycle drops it.
 *  - Suggestions already acted on ("Remind me" accepted or "Not now"), per
 *    patient, so a suggestion never comes back once handled.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'
import type { Reminder } from '../../types/database'

const isBrowser = typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'

async function getItem(key: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') return isBrowser ? window.localStorage.getItem(key) : null
    return await AsyncStorage.getItem(key)
  } catch { return null }
}

async function setItem(key: string, value: string): Promise<void> {
  try {
    if (Platform.OS === 'web') { if (isBrowser) window.localStorage.setItem(key, value) }
    else await AsyncStorage.setItem(key, value)
  } catch { /* best effort: a lost snooze only means an earlier reminder */ }
}

async function readJson<T>(key: string, fallback: T): Promise<T> {
  const raw = await getItem(key)
  if (!raw) return fallback
  try { return JSON.parse(raw) as T } catch { return fallback }
}

// ── Snoozes ─────────────────────────────────────────────────────────────────

const SNOOZE_KEY = 'prevelet.reminders.snooze.v1'

export type SnoozeMap = Record<string, { until: string; due: string | null }>

export function loadSnoozes(): Promise<SnoozeMap> {
  return readJson<SnoozeMap>(SNOOZE_KEY, {})
}

/** The snooze that still applies to this reminder's current occurrence, if any. */
export function activeSnooze(map: SnoozeMap, r: Pick<Reminder, 'id' | 'due_at'>, now: Date = new Date()): Date | null {
  const s = map[r.id]
  if (!s || s.due !== (r.due_at ?? null)) return null
  const until = new Date(s.until)
  return until.getTime() > now.getTime() ? until : null
}

export async function setSnooze(r: Pick<Reminder, 'id' | 'due_at'>, until: Date): Promise<void> {
  const map = await loadSnoozes()
  const now = Date.now()
  // Drop expired entries while we're here.
  for (const id of Object.keys(map)) if (new Date(map[id].until).getTime() <= now) delete map[id]
  map[r.id] = { until: until.toISOString(), due: r.due_at ?? null }
  await setItem(SNOOZE_KEY, JSON.stringify(map))
}

export async function clearSnooze(id: string): Promise<void> {
  const map = await loadSnoozes()
  if (!(id in map)) return
  delete map[id]
  await setItem(SNOOZE_KEY, JSON.stringify(map))
}

// ── Suggestions ─────────────────────────────────────────────────────────────

const suggestionKey = (patientId: string) => `prevelet.reminders.suggestions.v1.${patientId}`

export async function loadHandledSuggestions(patientId: string): Promise<Set<string>> {
  return new Set(await readJson<string[]>(suggestionKey(patientId), []))
}

/** Remember that a suggestion was accepted or dismissed, so it isn't offered again. */
export async function markSuggestionHandled(patientId: string, code: string): Promise<void> {
  const handled = await loadHandledSuggestions(patientId)
  if (handled.has(code)) return
  handled.add(code)
  await setItem(suggestionKey(patientId), JSON.stringify([...handled]))
}
