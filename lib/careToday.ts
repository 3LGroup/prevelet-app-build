/**
 * What a caregiver's two cards say about a person's day: the rings on Home and the Overview
 * card on the person's screen. Both read these counts, so they can't disagree. They did on
 * 15 Dec 2026 (2/8 doses on Home, 1 of 8 on Overview): Home counted every dose recorded since
 * the phone's midnight, yesterday's late ones included, against every active medicine, even
 * one not due that day. A day is the person's own day (`tz`), not the phone's.
 */
import type { Medication, MedicationLog, Task } from '../types/database'
import { isResolved, type AttentionLike } from './caregiverInbox'
import { dosesForDay } from './meds/doses'
import { dayKeyIn } from './meds/zone'

/** Overview is a card about today (founder, 14 Dec 2026): an older alert stays in Notifications. */
export const OVERVIEW_ALERT_HOURS = 24

export interface MedsToday { taken: number; total: number }
export interface TasksToday { done: number; pending: number; total: number }

export function medsToday(meds: Medication[], logs: MedicationLog[], now: Date = new Date(), tz?: string): MedsToday {
  const doses = dosesForDay(meds, logs, now, tz)
  return { taken: doses.filter((d) => d.log?.status === 'taken').length, total: doses.length }
}

/** `tasks` may hold other days: only those due on the person's today count. */
export function tasksToday(tasks: Pick<Task, 'status' | 'due_at'>[], now: Date = new Date(), tz?: string): TasksToday {
  const today = dayKeyIn(now, tz)
  const mine = tasks.filter((x) => x.due_at && dayKeyIn(new Date(x.due_at), tz) === today)
  return {
    done: mine.filter((x) => x.status === 'completed').length,
    pending: mine.filter((x) => x.status === 'pending').length,
    total: mine.length,
  }
}

/** The window to load so that any time zone's "today" is inside it. */
export function tasksWindow(now: Date = new Date()): { from: string; to: string } {
  return { from: new Date(now.getTime() - 36 * 3600_000).toISOString(), to: new Date(now.getTime() + 36 * 3600_000).toISOString() }
}

/** Alerts from the last 24 hours that nobody has answered yet. */
export function overviewAlerts<T extends AttentionLike & { created_at: string }>(alerts: T[], now: Date = new Date()): T[] {
  const since = now.getTime() - OVERVIEW_ALERT_HOURS * 3600_000
  return alerts.filter((a) => a.state !== 'pending' && !isResolved(a) && Date.parse(a.created_at) >= since)
}
