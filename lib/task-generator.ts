import { supabase } from './supabase'
import type { TaskType } from '../types/database'

/**
 * Daily task schedule template
 * These tasks are auto-generated each day for patients who are active
 */
interface TaskTemplate {
  hour: number
  minute: number
  type: TaskType
  description: string
}

// Meal and water times are never created for the person: every meal, water,
// sleep and task reminder is set by the person (V1 backend spec 3.3, 5 Dec 2026).
// Only the daily check-in prompt remains, whose scheduling the spec leaves as is.
const DAILY_TASKS: TaskTemplate[] = [
  { hour: 10, minute: 0, type: 'symptom_check', description: 'Daily check-in' },
]

/**
 * Check if tasks have already been generated for today
 */
export async function hasTasksForToday(patientId: string): Promise<boolean> {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const tomorrow = new Date(today)
  tomorrow.setDate(tomorrow.getDate() + 1)

  const { data, error } = await supabase
    .from('tasks')
    .select('id')
    .eq('patient_id', patientId)
    .gte('due_at', today.toISOString())
    .lt('due_at', tomorrow.toISOString())
    .limit(1)

  if (error) {
    console.error('Error checking tasks for today:', error)
    return true // Assume tasks exist to avoid duplicates
  }

  return (data?.length ?? 0) > 0
}

/**
 * Generate daily routine tasks for a patient
 * Only generates if no tasks exist for today and patient is active
 */
export async function generateDailyTasks(
  patientId: string,
  patientState: string
): Promise<{ success: boolean; tasksCreated: number }> {
  // Don't generate tasks for admitted patients
  if (patientState === 'admitted') {
    return { success: true, tasksCreated: 0 }
  }

  // Check if tasks already exist for today
  const hasExisting = await hasTasksForToday(patientId)
  if (hasExisting) {
    return { success: true, tasksCreated: 0 }
  }

  const today = new Date()
  const tasks = DAILY_TASKS.map((template) => {
    const dueAt = new Date(today)
    dueAt.setHours(template.hour, template.minute, 0, 0)

    return {
      patient_id: patientId,
      type: template.type,
      description: template.description,
      due_at: dueAt.toISOString(),
      status: 'pending' as const,
      // The daily routine is never pushed (only tasks someone added are).
      source: 'routine',
    }
  })

  const { error } = await supabase.from('tasks').insert(tasks)

  if (error) {
    console.error('Error generating daily tasks:', error)
    return { success: false, tasksCreated: 0 }
  }

  console.log(`Generated ${tasks.length} daily tasks for patient ${patientId}`)
  return { success: true, tasksCreated: tasks.length }
}

/**
 * Check for missed tasks and mark them appropriately
 * Returns the count of newly missed tasks
 */
export async function checkMissedTasks(patientId: string): Promise<{
  missedCount: number
  shouldAlert: boolean
}> {
  const now = new Date()

  // Find pending tasks that are past due
  const { data: overdueTasks, error } = await supabase
    .from('tasks')
    .select('id')
    .eq('patient_id', patientId)
    .eq('status', 'pending')
    .lt('due_at', now.toISOString())

  if (error) {
    console.error('Error checking missed tasks:', error)
    return { missedCount: 0, shouldAlert: false }
  }

  if (!overdueTasks || overdueTasks.length === 0) {
    return { missedCount: 0, shouldAlert: false }
  }

  // Mark tasks as missed
  const overdueIds = overdueTasks.map((t) => t.id)
  const { error: updateError } = await supabase
    .from('tasks')
    .update({ status: 'missed' })
    .in('id', overdueIds)

  if (updateError) {
    console.error('Error marking tasks as missed:', updateError)
    return { missedCount: 0, shouldAlert: false }
  }

  const missedCount = overdueIds.length

  // Check total missed tasks today for alert threshold
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const { data: todayMissed } = await supabase
    .from('tasks')
    .select('id')
    .eq('patient_id', patientId)
    .eq('status', 'missed')
    .gte('due_at', today.toISOString())

  const totalMissedToday = todayMissed?.length ?? 0
  // Alert if 3 or more missed tasks today
  const shouldAlert = totalMissedToday >= 3

  return { missedCount, shouldAlert }
}

/**
 * Run task maintenance: generate daily tasks and check for missed
 * Call this on patient dashboard load
 */
export async function runTaskMaintenance(
  patientId: string,
  patientState: string
): Promise<void> {
  // Generate daily tasks if needed
  await generateDailyTasks(patientId, patientState)

  // Skip missed task check for admitted patients
  if (patientState === 'admitted') {
    return
  }

  // Mark overdue tasks missed. No "N missed tasks today" alert any more: the V1
  // backend spec (4.5) gives caregivers one Regular notice per task left
  // incomplete 24 h after its time (care-scheduler, task_incomplete).
  await checkMissedTasks(patientId)
}
