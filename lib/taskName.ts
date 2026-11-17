/**
 * What a task is called (Nov 2026 updates, item 5). People write their own tasks
 * freely; the type list stays as suggestions. A task in the person's own words
 * is stored as type 'personal' with the words in `description`, so no screen,
 * push or report needs a new column: the server already names a task from its
 * description first (notificationCopy, task_due).
 */
import type { TaskType } from '../types/database'

type NamedTask = { type: string; description?: string | null }

/** The task's title: the person's own words, or the translated type name. */
export function taskName(task: NamedTask, typeLabel: string): string {
  const words = task.description?.trim()
  return task.type === 'personal' && words ? words : typeLabel
}

/** The line under the title: extra words on a suggested task, nothing on a personal one. */
export function taskDetail(task: NamedTask): string | null {
  return task.type === 'personal' ? null : task.description?.trim() || null
}

/** What to save from the form, or null when there is nothing to save yet. */
export function taskFields(words: string, suggestion: TaskType | ''): { type: TaskType; description: string | null } | null {
  const text = words.trim()
  if (!text && !suggestion) return null
  return { type: suggestion || 'personal', description: text || null }
}
