import React, { useState } from 'react'
import { View, Pressable, Alert, Platform, Modal, SafeAreaView, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Button } from '../ui/button'
import { iOS, radius } from '../ui/ios'
import { Body, Caption, Footnote, Headline, Subhead } from '../ui/Text'
import { supabase } from '../../lib/supabase'
import { theme } from '../../lib/theme'
import type { Task, TaskType, TaskStatus } from '../../types/database'
import { inTaskList, taskDetail, taskFields, taskName } from '../../lib/taskName'
import { t as tr, fmtWhen } from '../../lib/i18n'
import { TaskFormFields } from '../patient/TaskFormFields'
import { SheetSafeArea } from '../ui/AndroidSafe'

interface TaskManagerProps {
  patientId: string
  tasks: Task[]
  onUpdate: () => void
  /** Add and delete: the Care Admin only (File 02). Everyone linked marks tasks done. */
  canEdit?: boolean
}

/** Display labels for stored task types / statuses (the stored values never change). */
const TASK_TYPE_KEYS: Record<string, string> = {
  medication: 'cgc.taskMedication',
  food: 'cgc.taskFood',
  hydration: 'cgc.taskHydration',
  toileting: 'cgc.taskToileting',
  symptom_check: 'cgc.taskSymptomCheck',
  exercise: 'cgc.taskExercise',
  rest: 'cgc.taskRest',
  personal: 'cgc.taskPersonal',
}
const TASK_STATUS_KEYS: Record<string, string> = {
  pending: 'cgc.statusPending',
  completed: 'cgc.statusCompleted',
  missed: 'cgc.statusMissed',
}

const taskIcons: Record<TaskType, keyof typeof Ionicons.glyphMap> = {
  medication: 'medical',
  food: 'restaurant',
  hydration: 'water',
  toileting: 'body',
  symptom_check: 'clipboard',
  exercise: 'walk',
  rest: 'bed',
  personal: 'checkbox',
}

// Vital-type accent colors (not severity) — consistent with the rest of the caregiver UI.
const taskColors: Record<TaskType, string> = {
  medication: iOS.red,
  food: iOS.amber,
  hydration: iOS.navy,
  toileting: iOS.navy,
  symptom_check: iOS.green,
  exercise: iOS.green,
  rest: iOS.navy,
  personal: iOS.navy,
}

const statusColors: Record<TaskStatus, string> = {
  pending: iOS.secondaryLabel,
  completed: iOS.green,
  missed: iOS.red,
}
/** The chip's TEXT takes the AA text role; the bright colour stays for the wash. */
const statusTextColors: Record<TaskStatus, string> = {
  pending: theme.text.secondaryStrong,
  completed: theme.status.greenText,
  missed: theme.status.redText,
}

interface TaskFormData {
  type: TaskType | ''
  description: string
  due_at: string
}

interface TaskFormErrors {
  words?: string
  due_at?: string
}

const initialFormData: TaskFormData = {
  type: '',
  description: '',
  due_at: '',
}

export function TaskManager({ patientId, tasks, onUpdate, canEdit = true }: TaskManagerProps) {
  const [showAddDialog, setShowAddDialog] = useState(false)
  const [formData, setFormData] = useState<TaskFormData>(initialFormData)
  const [loading, setLoading] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [errors, setErrors] = useState<TaskFormErrors>({})

  const resetForm = () => {
    // Set default due time to 1 hour from now
    const dueDate = new Date()
    dueDate.setHours(dueDate.getHours() + 1)
    dueDate.setMinutes(0)

    setFormData({
      ...initialFormData,
      due_at: dueDate.toISOString(), // a real instant; the wheel shows it in local time
    })
    setErrors({})
  }

  const openAddDialog = () => {
    resetForm()
    setShowAddDialog(true)
  }

  const closeDialog = () => {
    setShowAddDialog(false)
    resetForm()
  }

  const validate = () => {
    const newErrors: TaskFormErrors = {}
    if (!taskFields(formData.description, formData.type)) newErrors.words = tr('ind.taskNameRequired')
    if (!formData.due_at) newErrors.due_at = tr('cgc.dueTimeRequired')
    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSave = async () => {
    if (!validate()) return

    setLoading(true)
    try {
      const { error } = await supabase
        .from('tasks')
        .insert({
          patient_id: patientId,
          ...taskFields(formData.description, formData.type)!,
          due_at: new Date(formData.due_at).toISOString(),
          status: 'pending',
          source: 'manual', // a scheduled task notifies (V1 push #10)
        })

      if (error) throw error

      closeDialog()
      onUpdate()
    } catch (error) {
      console.error('Failed to create task:', error)
      const message = tr('cgc.createTaskFailed')
      if (Platform.OS === 'web') {
        window.alert(message)
      } else {
        Alert.alert(tr('cgc.error'), message)
      }
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = (task: Task) => {
    const doDelete = async () => {
      const { error } = await supabase.from('tasks').delete().eq('id', task.id)
      if (error) {
        console.error('Failed to delete task:', error)
        const message = tr('cgc.deleteTaskFailed')
        if (Platform.OS === 'web') {
          window.alert(message)
        } else {
          Alert.alert(tr('cgc.error'), message)
        }
        return
      }
      onUpdate()
    }

    if (Platform.OS === 'web') {
      if (window.confirm(tr('cgc.deleteTaskConfirm'))) {
        doDelete()
      }
    } else {
      Alert.alert(
        tr('cgc.deleteTaskTitle'),
        tr('cgc.deleteTaskConfirm'),
        [
          { text: tr('cgc.cancel'), style: 'cancel' },
          { text: tr('cgc.delete'), style: 'destructive', onPress: doDelete },
        ]
      )
    }
  }

  const handleMarkComplete = async (task: Task) => {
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
    onUpdate()
  }

  // Group tasks by status
  // 24 hours after its time a task leaves these groups for History (founder, 24 Nov 2026).
  const listed = tasks.filter((t) => inTaskList(t))
  const olderTasks = tasks.filter((t) => !inTaskList(t))
  const pendingTasks = listed.filter((t) => t.status === 'pending')
  const completedTasks = listed.filter((t) => t.status === 'completed')
  const missedTasks = listed.filter((t) => t.status === 'missed')

  const renderTask = (task: Task) => {
    const icon = taskIcons[task.type] || 'checkbox'
    const color = taskColors[task.type] || iOS.navy

    return (
      <View key={task.id} style={[styles.taskCard, task.status !== 'pending' ? styles.taskCardMuted : null]}>
        {/* Icon */}
        <View style={[styles.taskIcon, { backgroundColor: `${color}20` }]}>
          <Ionicons name={icon} size={19} color={color} />
        </View>

        {/* Content */}
        <View style={{ flex: 1 }}>
          <Body weight="500" color={iOS.label}>
            {taskName(task, TASK_TYPE_KEYS[task.type] ? tr(TASK_TYPE_KEYS[task.type]) : task.type.replace('_', ' '))}
          </Body>
          {taskDetail(task) ? <Footnote color={iOS.secondaryLabel}>{taskDetail(task)}</Footnote> : null}
          <Footnote color={iOS.secondaryLabel}>{tr('cgc.due', { time: fmtWhen(task.due_at) })}</Footnote>
        </View>

        {/* Actions */}
        {task.status === 'pending' && (
          <View style={styles.taskActions}>
            <Pressable onPress={() => handleMarkComplete(task)} style={styles.completeBtn}
                accessibilityRole="button" accessibilityLabel={tr('cgc.markCompleteA11y', { task: task.description ?? '' })}>
              <Ionicons name="checkmark" size={19} color={theme.text.onTint} />
            </Pressable>
            {canEdit ? (
              <Pressable onPress={() => handleDelete(task)} style={styles.deleteBtn}
                  accessibilityRole="button" accessibilityLabel={tr('cgc.deleteTaskA11y', { task: task.description ?? '' })}>
                <Ionicons name="trash-outline" size={19} color={iOS.red} />
              </Pressable>
            ) : null}
          </View>
        )}

        {task.status !== 'pending' && (
          <View style={[styles.statusPill, { backgroundColor: `${statusColors[task.status]}1F` }]}>
            <Caption weight="700" color={statusTextColors[task.status]} style={styles.capitalize}>{TASK_STATUS_KEYS[task.status] ? tr(TASK_STATUS_KEYS[task.status]) : task.status}</Caption>
          </View>
        )}
      </View>
    )
  }

  return (
    <View>
      {/* Header */}
      <View style={styles.listHeader}>
        <Headline color={iOS.label}>{tr('cgc.tasks')}</Headline>
        {canEdit ? <Button size="sm" icon="plus" onPress={openAddDialog}>{tr('cgc.add')}</Button> : null}
      </View>

      {/* Task List */}
      {tasks.length === 0 ? (
        <View style={styles.emptyState}>
          <Ionicons name="checkbox-outline" size={40} color={iOS.secondaryLabel} />
          <Footnote color={iOS.secondaryLabel} center style={{ marginTop: 12 }}>
            {tr('cgc.noTasks')}
          </Footnote>
        </View>
      ) : (
        <View>
          {/* Pending Tasks */}
          {pendingTasks.length > 0 && (
            <View style={{ marginBottom: 16 }}>
              <Subhead weight="600" color={iOS.label} style={{ marginBottom: 8 }}>
                {tr('cgc.pendingCount', { count: pendingTasks.length })}
              </Subhead>
              <View style={{ gap: 10 }}>{pendingTasks.map(renderTask)}</View>
            </View>
          )}

          {/* Completed Tasks */}
          {completedTasks.length > 0 && (
            <View style={{ marginBottom: 16 }}>
              <Subhead weight="600" color={iOS.secondaryLabel} style={{ marginBottom: 8 }}>
                {tr('cgc.completedCount', { count: completedTasks.length })}
              </Subhead>
              <View style={{ gap: 10 }}>{completedTasks.slice(0, 5).map(renderTask)}</View>
            </View>
          )}

          {/* Missed Tasks */}
          {missedTasks.length > 0 && (
            <View>
              <Subhead weight="600" color={theme.status.redText} style={{ marginBottom: 8 }}>
                {tr('cgc.missedCount', { count: missedTasks.length })}
              </Subhead>
              <View style={{ gap: 10 }}>{missedTasks.slice(0, 5).map(renderTask)}</View>
            </View>
          )}

          {/* History: everything more than 24 hours old, folded away. */}
          {olderTasks.length > 0 && (
            <View style={{ marginTop: 16 }}>
              <Pressable
                onPress={() => setHistoryOpen((v) => !v)}
                accessibilityRole="button"
                accessibilityState={{ expanded: historyOpen }}
                style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44 }}
              >
                <Subhead weight="600" color={iOS.secondaryLabel} style={{ flex: 1 }}>
                  {tr('cgc.taskHistoryCount', { count: olderTasks.length })}
                </Subhead>
                <Ionicons name={historyOpen ? 'chevron-up' : 'chevron-down'} size={16} color={iOS.secondaryLabel} />
              </Pressable>
              {historyOpen ? <View style={{ gap: 10, marginTop: 8 }}>{olderTasks.map(renderTask)}</View> : null}
            </View>
          )}
        </View>
      )}

      {/* Add Task Sheet */}
      <Modal visible={showAddDialog} animationType="slide" onRequestClose={closeDialog}>
        <SheetSafeArea color={iOS.groupedBg}>
        <SafeAreaView style={styles.fullScreen}>
          <View style={styles.navBar}>
            <Pressable onPress={closeDialog} hitSlop={10} style={styles.navBtn}
                accessibilityRole="button" accessibilityLabel={tr('cgc.close')}>
              <Ionicons name="close" size={24} color={iOS.label} />
            </Pressable>
            <Headline color={iOS.label}>{tr('cgc.addTask')}</Headline>
            <View style={styles.navBtn} />
          </View>

          <TaskFormFields
            label={tr('cgc.taskWordsLabel')}
            words={formData.description}
            suggestion={formData.type}
            dueAt={formData.due_at}
            error={errors.words || errors.due_at}
            saving={loading}
            saveLabel={tr('cgc.addTask')}
            onWords={(text) => { setFormData({ ...formData, description: text }); setErrors({}) }}
            onSuggestion={(type) => { setFormData({ ...formData, type }); setErrors({}) }}
            onDueAt={(iso) => setFormData({ ...formData, due_at: iso })}
            onSave={handleSave}
          />
        </SafeAreaView>
        </SheetSafeArea>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  listHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  emptyState: { paddingVertical: 32, alignItems: 'center' },
  taskCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: iOS.card, borderRadius: radius.card, padding: 14 },
  taskCardMuted: { opacity: 0.6 },
  taskIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', marginEnd: 12 },
  capitalize: { textTransform: 'capitalize' },
  taskActions: { flexDirection: 'row', gap: 8 },
  completeBtn: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: iOS.green, borderRadius: radius.button },
  deleteBtn: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  statusPill: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  fullScreen: { flex: 1, backgroundColor: iOS.groupedBg },
  navBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, height: 48, backgroundColor: iOS.card, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: iOS.separator },
  navBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
})

export default TaskManager
