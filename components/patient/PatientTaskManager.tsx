import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { Stack } from 'expo-router'
import { View, ScrollView, Pressable, Alert, Platform, RefreshControl } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import {
  Button,
  Badge,
  Card,
  FullScreenDialog,
  iOS,
  BarButton,
  Headline,
  Body,
  Footnote,
  SecondaryText,
} from '../ui'
import { TaskFormFields } from './TaskFormFields'
import { inTaskList, taskDetail, taskFields, taskName } from '../../lib/taskName'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/authStore'
import { theme } from '../../lib/theme'
import type { Task, TaskType } from '../../types/database'
// `t` is a local name in tasks.filter((t) => …) below, so the translator is `tr` here.
import { t as tr, fmtWhen } from '../../lib/i18n'

// Stored task types / statuses → translation keys (the stored values never change).
const TASK_TYPE_LABEL_KEY: Record<string, string> = {
  medication: 'patient.taskTypeMedication',
  food: 'patient.taskTypeFood',
  hydration: 'patient.taskTypeHydration',
  toileting: 'patient.taskTypeToileting',
  symptom_check: 'patient.taskTypeSymptomCheck',
  exercise: 'patient.taskTypeExercise',
  rest: 'patient.taskTypeRest',
  personal: 'patient.taskTypePersonal',
}
const TASK_STATUS_LABEL_KEY: Record<string, string> = {
  pending: 'patient.taskStatusPending',
  completed: 'patient.taskStatusCompleted',
  missed: 'patient.taskStatusMissed',
}

const taskTypeLabel = (type: string) => (TASK_TYPE_LABEL_KEY[type] ? tr(TASK_TYPE_LABEL_KEY[type]) : type.replace('_', ' '))
const nameOf = (task: Task) => taskName(task, taskTypeLabel(task.type))
const HISTORY_PAGE = 20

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

export function PatientTaskManager() {
  const { patient } = useAuthStore()
  const [tasks, setTasks] = useState<Task[]>([])
  const [loaded, setLoaded] = useState(false)
  const [showAddDialog, setShowAddDialog] = useState(false)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [formData, setFormData] = useState<TaskFormData>(initialFormData)
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [errors, setErrors] = useState<TaskFormErrors>({})
  const [historyShown, setHistoryShown] = useState(HISTORY_PAGE)

  const fetchTasks = useCallback(async () => {
    if (!patient) return

    try {
      const { data, error } = await supabase
        .from('tasks')
        .select('*')
        .eq('patient_id', patient.id)
        // Newest first: the API returns at most 1,000 rows, so the oldest are
        // the ones to lose. Pending tasks are re-sorted below.
        .order('due_at', { ascending: false })

      if (error) throw error
      setTasks(data || [])
    } catch (error) {
      console.error('Failed to fetch tasks:', error)
    } finally {
      setLoaded(true)
    }
  }, [patient])

  useEffect(() => {
    fetchTasks()
  }, [fetchTasks])

  const onRefresh = async () => {
    setRefreshing(true)
    await fetchTasks()
    setRefreshing(false)
  }

  const getDefaultDueAt = () => {
    const dueDate = new Date()
    dueDate.setHours(dueDate.getHours() + 1)
    dueDate.setMinutes(0, 0, 0)
    return dueDate.toISOString()
  }

  const resetForm = () => {
    setFormData({
      ...initialFormData,
      due_at: getDefaultDueAt(),
    })
    setErrors({})
    setEditingTask(null)
  }

  const openAddDialog = () => {
    resetForm()
    setShowAddDialog(true)
  }

  const openEditDialog = (task: Task) => {
    setEditingTask(task)
    setFormData({
      type: task.type === 'personal' ? '' : task.type,
      description: task.description || '',
      due_at: new Date(task.due_at).toISOString(),
    })
    setShowAddDialog(true)
  }

  const closeDialog = () => {
    setShowAddDialog(false)
    resetForm()
  }

  const validate = () => {
    const newErrors: TaskFormErrors = {}
    if (!taskFields(formData.description, formData.type)) newErrors.words = tr('ind.taskNameRequired')
    if (!formData.due_at) newErrors.due_at = tr('patient.taskDueRequired')
    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSave = async () => {
    if (!validate() || !patient) return

    setLoading(true)
    try {
      const taskData = {
        patient_id: patient.id,
        ...taskFields(formData.description, formData.type)!,
        due_at: new Date(formData.due_at).toISOString(),
        status: 'pending' as const,
      }

      if (editingTask) {
        const { error } = await supabase
          .from('tasks')
          .update({
            type: taskData.type,
            description: taskData.description,
            due_at: taskData.due_at,
          })
          .eq('id', editingTask.id)

        if (error) throw error
      } else {
        const { error } = await supabase
          .from('tasks')
          .insert({ ...taskData, source: 'manual' }) // a scheduled task notifies (V1 push #10)

        if (error) throw error
      }

      closeDialog()
      fetchTasks()
    } catch (error) {
      console.error('Failed to save task:', error)
      const message = tr('patient.taskSaveFailed')
      if (Platform.OS === 'web') {
        window.alert(message)
      } else {
        Alert.alert(tr('patient.error'), message)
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
        const message = tr('patient.taskDeleteFailed')
        if (Platform.OS === 'web') {
          window.alert(message)
        } else {
          Alert.alert(tr('patient.error'), message)
        }
        return
      }
      fetchTasks()
    }

    if (Platform.OS === 'web') {
      if (window.confirm(tr('patient.taskDeleteConfirm'))) {
        doDelete()
      }
    } else {
      Alert.alert(
        tr('patient.taskDeleteTitle'),
        tr('patient.taskDeleteConfirm'),
        [
          { text: tr('patient.cancel'), style: 'cancel' },
          { text: tr('patient.delete'), style: 'destructive', onPress: doDelete },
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
    fetchTasks()
  }

  // Group tasks by status
  // A task more than 24 hours past its time is history only (founder, 24 Nov 2026).
  const pendingTasks = tasks.filter((t) => t.status === 'pending' && inTaskList(t))
    .sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime())
  // Everything already done or past, newest first (the query's order).
  const historyTasks = tasks.filter((t) => t.status !== 'pending' || !inTaskList(t))

  const renderTask = (task: Task) => {
    const icon = taskIcons[task.type] || 'checkbox-outline'
    const detail = taskDetail(task)

    return (
      <Pressable
        key={task.id}
        onPress={() => task.status === 'pending' && openEditDialog(task)}
        style={{ marginBottom: 12 }}
      >
        <Card>
          <View className={task.status !== 'pending' ? 'flex-row items-center opacity-60' : 'flex-row items-center'}>
            {/* Icon */}
            <View style={{ width: 32 }} className="items-center justify-center mr-2">
              <Ionicons name={icon} size={20} color={iOS.secondaryLabel} />
            </View>

            {/* Content */}
            <View className="flex-1">
              <Body weight="600">{nameOf(task)}</Body>
              {detail ? <Footnote color={iOS.secondaryLabel}>{detail}</Footnote> : null}
              <Footnote color={iOS.secondaryLabel} style={{ marginTop: 2 }}>
                {tr('patient.taskDue', { time: fmtWhen(task.due_at) })}
              </Footnote>
            </View>

            {/* Actions */}
            {task.status === 'pending' && (
              <View className="flex-row" style={{ gap: 8 }}>
                <Pressable
                  onPress={() => handleMarkComplete(task)}
                  accessibilityLabel={tr('patient.taskMarkCompleteA11y', { type: nameOf(task) })}
                  style={{ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: iOS.green, borderRadius: 14 }}
                >
                  <Ionicons name="checkmark" size={19} color={theme.text.onTint} />
                </Pressable>
                <Pressable
                  onPress={() => handleDelete(task)}
                  accessibilityLabel={tr('patient.taskDeleteA11y', { type: nameOf(task) })}
                  style={{ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Ionicons name="trash-outline" size={19} color={iOS.red} />
                </Pressable>
              </View>
            )}

            {task.status !== 'pending' && (
              <Badge
                variant={task.status === 'completed' ? 'success' : 'destructive'}
                size="sm"
              >
                {TASK_STATUS_LABEL_KEY[task.status] ? tr(TASK_STATUS_LABEL_KEY[task.status]) : task.status}
              </Badge>
            )}
          </View>
        </Card>
      </Pressable>
    )
  }

  // Stable bar options (see components/ui/Screen.tsx): the Add button calls
  // the latest openAddDialog through a ref.
  const openAddRef = useRef(openAddDialog)
  openAddRef.current = openAddDialog
  const barOptions = useMemo(() => ({
    title: tr('patient.taskTitle'),
    headerRight: () => <BarButton symbol="plus" fallbackIcon="add" onPress={() => openAddRef.current()} accessibilityLabel={tr('patient.taskAddA11y')} />,
  }), [])

  return (
    <View className="flex-1">
      {/* The navigation bar (nativeHeader, app/_layout): large title + Add. */}
      <Stack.Screen options={barOptions} />

      {/* List */}
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerClassName="p-4"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={iOS.label} />
        }
      >
        {!loaded ? null : tasks.length === 0 ? (
          <Card>
            <View className="py-8 items-center">
              <Ionicons name="checkbox-outline" size={28} color={iOS.tertiaryLabel} style={{ marginBottom: 12 }} />
              <Body weight="600" style={{ marginBottom: 6 }}>
                {tr('patient.taskEmptyTitle')}
              </Body>
              <SecondaryText center style={{ marginBottom: 16 }}>
                {tr('patient.taskEmptyHint')}
              </SecondaryText>
              <Button onPress={openAddDialog}>
                {tr('patient.taskAddFirst')}
              </Button>
            </View>
          </Card>
        ) : (
          <View>
            {/* Pending Tasks */}
            {pendingTasks.length > 0 && (
              <View className="mb-4">
                <Headline style={{ marginBottom: 10, marginStart: 2 }}>
                  {tr('patient.taskPendingCount', { count: pendingTasks.length })}
                </Headline>
                {pendingTasks.map(renderTask)}
              </View>
            )}

            {/* History: everything done or past; each row carries its status. */}
            {historyTasks.length > 0 && (
              <View>
                <Headline style={{ marginBottom: 10, marginStart: 2 }}>{tr('ind.taskHistory')}</Headline>
                {historyTasks.slice(0, historyShown).map(renderTask)}
                {historyTasks.length > historyShown ? (
                  <Button variant="plain" fullWidth onPress={() => setHistoryShown((n) => n + HISTORY_PAGE)}>
                    {tr('ind.taskShowMore')}
                  </Button>
                ) : null}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      {/* Add/Edit Dialog */}
      <FullScreenDialog
        open={showAddDialog}
        onClose={closeDialog}
        title={editingTask ? tr('patient.taskEditTitle') : tr('patient.taskAddTitle')}
      >
        <TaskFormFields
          words={formData.description}
          suggestion={formData.type}
          dueAt={formData.due_at}
          error={errors.words}
          saving={loading}
          saveLabel={editingTask ? tr('patient.saveChanges') : tr('patient.taskAddTitle')}
          onWords={(text) => { setFormData({ ...formData, description: text }); setErrors({}) }}
          onSuggestion={(type) => { setFormData({ ...formData, type }); setErrors({}) }}
          onDueAt={(iso) => setFormData({ ...formData, due_at: iso })}
          onSave={handleSave}
        />
      </FullScreenDialog>
    </View>
  )
}

export default PatientTaskManager
