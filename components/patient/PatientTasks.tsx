import React, { useState } from 'react'
import { View, Pressable, ActivityIndicator, Alert, Platform, StyleSheet } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Card, Badge, Button, FullScreenDialog, iOS, Headline, Body, Footnote, Caption, SecondaryText, ForwardChevron, AppText } from '../ui'
import { TaskFormFields } from './TaskFormFields'
import { HomeSectionTitle } from '../home/HomeSectionTitle'
import { taskDetail, taskFields, taskName } from '../../lib/taskName'
import { supabase } from '../../lib/supabase'
import { theme } from '../../lib/theme'
import { t as tr, fmtTime } from '../../lib/i18n'
import type { Task, TaskType } from '../../types/database'

// Display names for the stored task type (the type value itself never changes).
const TASK_TYPE_LABEL: Record<TaskType, string> = {
  medication: 'home.taskTypeMedication',
  food: 'home.taskTypeFood',
  hydration: 'home.taskTypeHydration',
  toileting: 'home.taskTypeToileting',
  symptom_check: 'home.taskTypeSymptomCheck',
  exercise: 'home.taskTypeExercise',
  rest: 'home.taskTypeRest',
  personal: 'home.taskTypePersonal',
}

interface PatientTasksProps {
  tasks: Task[]
  patientId?: string
  onTaskCompleted?: () => void
  className?: string
  /** Individual Home: an 18 pt heading that opens and closes the card, open by
   *  itself while a task is pending (founder's handoff, 15 Nov 2026). */
  collapsible?: boolean
}

const taskIcons: Record<TaskType, keyof typeof Ionicons.glyphMap> = {
  medication: 'medical-outline',
  food: 'restaurant-outline',
  hydration: 'water-outline',
  toileting: 'body-outline',
  symptom_check: 'clipboard-outline',
  exercise: 'walk-outline',
  rest: 'bed-outline',
  personal: 'checkbox-outline',
}

interface TaskItemProps {
  task: Task
  last: boolean
  onCompleted?: () => void
}

function TaskItem({ task, last, onCompleted }: TaskItemProps) {
  const [loading, setLoading] = useState(false)
  const [completed, setCompleted] = useState(task.status === 'completed')

  const handleComplete = async () => {
    if (completed || loading) return

    setLoading(true)
    try {
      const { error } = await supabase
        .from('tasks')
        .update({
          status: 'completed',
          completed_at: new Date().toISOString(),
        })
        .eq('id', task.id)

      if (error) {
        console.error('Failed to complete task:', error)
        return
      }

      setCompleted(true)
      onCompleted?.()
    } catch (error) {
      console.error('Failed to complete task:', error)
    } finally {
      setLoading(false)
    }
  }

  const taskLabel = taskName(task, TASK_TYPE_LABEL[task.type] ? tr(TASK_TYPE_LABEL[task.type]) : task.type.replace('_', ' '))
  const detail = taskDetail(task)
  const icon = taskIcons[task.type] || 'checkbox-outline'

  return (
    <Pressable
      onPress={handleComplete}
      disabled={completed || loading}
      accessibilityLabel={completed ? tr('home.taskMarkCompleted', { task: taskLabel }) : tr('home.taskMarkAsComplete', { task: taskLabel })}
      style={[
        { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: iOS.separator },
        completed && { opacity: 0.55 },
      ]}
    >
      {/* Checkbox */}
      <View
        style={{ width: 28, height: 28, borderRadius: 14, marginEnd: 12, backgroundColor: completed ? iOS.green : iOS.fill }}
        className="items-center justify-center"
      >
        {loading ? (
          <ActivityIndicator size="small" color={completed ? theme.text.onTint : iOS.label} />
        ) : completed ? (
          <Ionicons name="checkmark" size={17} color={theme.text.onTint} />
        ) : null}
      </View>

      {/* Icon */}
      <View style={{ width: 28 }} className="items-center justify-center mr-2">
        <Ionicons name={icon} size={19} color={iOS.secondaryLabel} />
      </View>

      {/* Content */}
      <View className="flex-1">
        <Body
          weight="600"
          color={completed ? iOS.secondaryLabel : iOS.label}
          style={completed ? { textDecorationLine: 'line-through' } : undefined}
        >
          {taskLabel}
        </Body>
        {detail ? <Footnote color={iOS.secondaryLabel}>{detail}</Footnote> : null}
        <Caption color={iOS.secondaryLabel}>
          {tr('home.dueAt', { time: fmtTime(task.due_at) })}
        </Caption>
      </View>
    </Pressable>
  )
}

export function PatientTasks({ tasks, patientId, onTaskCompleted, className, collapsible = false }: PatientTasksProps) {
  const pendingTasks = tasks.filter((t) => t.status === 'pending')
  const completedCount = tasks.filter((t) => t.status === 'completed').length
  const [userOpen, setUserOpen] = useState<boolean | null>(null)
  const open = !collapsible || (userOpen ?? pendingTasks.length > 0)

  // Quick add dialog state
  const [showAddDialog, setShowAddDialog] = useState(false)
  const [addLoading, setAddLoading] = useState(false)
  const [newTaskType, setNewTaskType] = useState<TaskType | ''>('')
  const [newTaskWords, setNewTaskWords] = useState('')
  const [newTaskDueAt, setNewTaskDueAt] = useState('')
  const [formError, setFormError] = useState('')

  const resetAddForm = () => {
    setNewTaskType('')
    setNewTaskWords('')
    // Default to 1 hour from now
    const dueDate = new Date()
    dueDate.setHours(dueDate.getHours() + 1)
    dueDate.setMinutes(0)
    setNewTaskDueAt(dueDate.toISOString())
    setFormError('')
  }

  const handleQuickAdd = async () => {
    const fields = taskFields(newTaskWords, newTaskType)
    if (!fields) {
      setFormError(tr('ind.taskNameRequired'))
      return
    }

    if (!patientId) {
      console.error('No patient ID provided')
      return
    }

    setAddLoading(true)
    try {
      const { error } = await supabase.from('tasks').insert({
        patient_id: patientId,
        ...fields,
        due_at: new Date(newTaskDueAt).toISOString(),
        status: 'pending',
        source: 'manual', // a scheduled task notifies (V1 push #10)
      })

      if (error) throw error

      setShowAddDialog(false)
      resetAddForm()
      onTaskCompleted?.()
    } catch (error) {
      console.error('Failed to add task:', error)
      const message = tr('home.addTaskFailed')
      if (Platform.OS === 'web') {
        window.alert(message)
      } else {
        Alert.alert(tr('home.error'), message)
      }
    } finally {
      setAddLoading(false)
    }
  }

  const openAddDialog = () => {
    resetAddForm()
    setShowAddDialog(true)
  }

  return (
    <>
      <Card className={className}>
        {collapsible ? (
          <View style={{ marginBottom: open ? 8 : 0 }}>
            <HomeSectionTitle open={open} onToggle={() => setUserOpen(!open)}
              trailing={<Badge variant={completedCount === tasks.length && tasks.length > 0 ? 'success' : 'secondary'}>
                {tr('home.tasksDoneCount', { done: completedCount, total: tasks.length })}
              </Badge>}>
              {tr('home.todaysTasks')}
            </HomeSectionTitle>
          </View>
        ) : null}
        {open ? (<>
        <View className="flex-row items-center justify-between mb-2" style={collapsible ? { justifyContent: 'flex-end' } : undefined}>
          {collapsible ? null : <Headline>{tr('home.todaysTasks')}</Headline>}
          <View className="flex-row items-center" style={{ gap: 8 }}>
            {collapsible ? null : (
              <Badge variant={completedCount === tasks.length && tasks.length > 0 ? 'success' : 'secondary'}>
                {tr('home.tasksDoneCount', { done: completedCount, total: tasks.length })}
              </Badge>
            )}
            {patientId && (
              <Button size="sm" onPress={openAddDialog} accessibilityLabel={tr('home.addTaskA11y')}>
                {tr('home.add')}
              </Button>
            )}
          </View>
        </View>

        {tasks.length === 0 ? (
          <View className="py-8 items-center">
            <Ionicons name="checkbox-outline" size={30} color={iOS.tertiaryLabel} style={{ marginBottom: 12 }} />
            <Body weight="600" style={{ marginBottom: 6 }}>
              {tr('home.noTasksYet')}
            </Body>
            <SecondaryText center style={{ marginBottom: 16, paddingHorizontal: 16 }}>
              {tr('home.noTasksYetBody')}
            </SecondaryText>
            {patientId && (
              <Button onPress={openAddDialog}>
                {tr('home.addTask')}
              </Button>
            )}
          </View>
        ) : pendingTasks.length === 0 ? (
          <View className="py-8 items-center rounded-md mx-1" style={{ backgroundColor: `${iOS.green}0F` }}>
            <View className="flex-row items-center">
              <Ionicons name="checkmark-circle" size={22} color={iOS.green} />
              <Body weight="700" color={theme.status.greenText} style={{ marginStart: 8, fontSize: 19 }}>{tr('home.allDone')}</Body>
            </View>
            {/* "All Done!" is enough: no paragraph or count under it (16 Nov 2026 review). */}
          </View>
        ) : (
          <View>
            {pendingTasks.map((task, i) => (
              <TaskItem key={task.id} task={task} last={i === pendingTasks.length - 1} onCompleted={onTaskCompleted} />
            ))}
          </View>
        )}

        {/* Home shows today; every task and the history are on My tasks. */}
        <Pressable onPress={() => router.push('/tasks')} accessibilityRole="button"
          style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, marginTop: 4 }}>
          <AppText variant="subhead" weight="600" color={theme.brand.tintText} style={{ flex: 1 }}>{tr('ind.seeAllTasks')}</AppText>
          <ForwardChevron size={13} color={theme.brand.tintText} />
        </Pressable>
        </>) : null}
      </Card>

      {/* Quick Add Task Dialog */}
      <FullScreenDialog
        open={showAddDialog}
        onClose={() => {
          setShowAddDialog(false)
          resetAddForm()
        }}
        title={tr('home.addTask')}
      >
        <TaskFormFields
          words={newTaskWords}
          suggestion={newTaskType}
          dueAt={newTaskDueAt}
          error={formError}
          saving={addLoading}
          saveLabel={tr('home.addTask')}
          onWords={(text) => { setNewTaskWords(text); if (formError) setFormError('') }}
          onSuggestion={(type) => { setNewTaskType(type); if (formError) setFormError('') }}
          onDueAt={setNewTaskDueAt}
          onSave={handleQuickAdd}
        />
      </FullScreenDialog>
    </>
  )
}

export default PatientTasks
