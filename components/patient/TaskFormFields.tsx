/**
 * The add / edit task form, on Home, on My tasks and for caregivers. The person writes the task
 * in their own words; the type list stays as optional suggestions (Nov 2026
 * updates, item 5).
 */
import React from 'react'
import { ScrollView } from 'react-native'
import { Button, Input, Select, Subhead, DateTimeWheel, iOS } from '../ui'
import { t } from '../../lib/i18n'
import { SPACE } from '../../constants/design'
import type { TaskType } from '../../types/database'

// 'personal' is what a task in the person's own words becomes, so it isn't a suggestion.
const SUGGESTIONS: { value: Exclude<TaskType, 'personal'>; key: string }[] = [
  { value: 'medication', key: 'patient.taskTypeMedication' },
  { value: 'food', key: 'patient.taskTypeFood' },
  { value: 'hydration', key: 'patient.taskTypeHydration' },
  { value: 'toileting', key: 'patient.taskTypeToileting' },
  { value: 'symptom_check', key: 'patient.taskTypeSymptomCheck' },
  { value: 'exercise', key: 'patient.taskTypeExercise' },
  { value: 'rest', key: 'patient.taskTypeRest' },
]

export function TaskFormFields({
  label, words, suggestion, dueAt, error, saving, saveLabel, onWords, onSuggestion, onDueAt, onSave,
}: {
  /** The question above the words, for someone adding a task for another person. */
  label?: string
  words: string
  suggestion: TaskType | ''
  dueAt: string
  error?: string
  saving: boolean
  saveLabel: string
  onWords: (text: string) => void
  onSuggestion: (type: TaskType) => void
  onDueAt: (iso: string) => void
  onSave: () => void
}) {
  return (
    // Padding goes on the content, not the scroll view: in Arabic, iOS shifted a
    // padded scroll view's content to the right edge (founder, 23 Nov 2026).
    <ScrollView contentContainerStyle={{ padding: SPACE[4] }} keyboardShouldPersistTaps="handled">
      <Input
        label={label ?? t('ind.taskNameLabel')}
        placeholder={t('ind.taskNamePlaceholder')}
        value={words}
        onChangeText={onWords}
        error={error}
        multiline
        numberOfLines={2}
        className="mb-4"
      />

      <Select
        label={t('ind.taskSuggestionLabel')}
        placeholder={t('ind.taskSuggestionPlaceholder')}
        options={SUGGESTIONS.map((s) => ({ label: t(s.key), value: s.value }))}
        value={suggestion === 'personal' ? '' : suggestion}
        onChange={(value) => onSuggestion(value as TaskType)}
        className="mb-4"
      />

      <Subhead weight="600" color={iOS.label} style={{ marginBottom: 4 }}>{t('patient.taskDueLabel')}</Subhead>
      <DateTimeWheel
        value={dueAt ? new Date(dueAt) : new Date()}
        onChange={(d) => onDueAt(d.toISOString())}
        style={{ marginBottom: 24 }}
      />

      <Button onPress={onSave} loading={saving} size="lg" fullWidth>{saveLabel}</Button>
    </ScrollView>
  )
}
