import React, { useState } from 'react'
import { Modal, View, Pressable, ScrollView } from 'react-native'
import { Text } from '../ui/Text'
import { Ionicons } from '@expo/vector-icons'
import { supabase } from '../../lib/supabase'
import { cn } from '../../lib/utils'
import { BRAND } from '../../constants/design'
import { theme } from '../../lib/theme'
import type { MedicationQuestion } from '../../types/database'
import { t } from '../../lib/i18n'
import { RTL_TEXT } from '../../lib/direction'

interface Props {
  visible: boolean
  medicationName: string
  patientId: string
  questions: MedicationQuestion[]
  onProceed: () => void   // safe to take
  onCancel: () => void    // don't take now
}

/**
 * Contextual pre-medication questions shown before a dose is taken
 * (e.g. "Have you eaten?"). Caregiver-configured per medication.
 * A "blocking" question answered unsafely warns the wearer and requires an
 * explicit confirm. All answers are logged. (Key Meeting Takeaways §2)
 */
export function PreDoseQuestionsModal({ visible, medicationName, patientId, questions, onProceed, onCancel }: Props) {
  const [answers, setAnswers] = useState<Record<string, boolean>>({})
  const [warn, setWarn] = useState(false)
  const [saving, setSaving] = useState(false)

  const reset = () => { setAnswers({}); setWarn(false) }

  const allAnswered = questions.every((q) => answers[q.id] !== undefined)

  const logResponses = async () => {
    const rows = questions
      .filter((q) => answers[q.id] !== undefined)
      .map((q) => ({
        question_id: q.id,
        medication_id: q.medication_id,
        patient_id: patientId,
        answer: answers[q.id],
        safe: answers[q.id] === q.expected_answer,
      }))
    if (rows.length) {
      await supabase.from('medication_question_responses').insert(rows).then(undefined, () => {})
    }
  }

  const handleContinue = async () => {
    const unsafeBlocking = questions.some(
      (q) => q.blocking && answers[q.id] !== undefined && answers[q.id] !== q.expected_answer
    )
    if (unsafeBlocking && !warn) {
      setWarn(true) // show the warning, require explicit confirm
      return
    }
    setSaving(true)
    try {
      await logResponses()
      reset()
      onProceed()
    } finally {
      setSaving(false)
    }
  }

  const handleCancel = () => { reset(); onCancel() }

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
      <View className="flex-1 items-center justify-center px-6" style={{ backgroundColor: theme.surface.scrim }}>
        <View className="w-full max-w-md bg-card dark:bg-dark-card rounded-card p-6" style={{ maxHeight: '85%' }}>
          <Text className="text-2xl font-bold text-text mb-1" style={RTL_TEXT}>{t('patient.preDoseTitle')}</Text>
          <Text className="text-base text-muted-foreground dark:text-dark-ink-dim mb-4" style={RTL_TEXT}>{medicationName}</Text>

          <ScrollView className="mb-4" style={{ maxHeight: 360 }}>
            {questions.map((q) => (
              <View key={q.id} className="mb-4">
                <Text className="text-lg text-text mb-2" style={RTL_TEXT}>{q.prompt}</Text>
                <View className="flex-row gap-3">
                  {[true, false].map((val) => {
                    const selected = answers[q.id] === val
                    return (
                      <Pressable
                        key={String(val)}
                        onPress={() => { setAnswers((a) => ({ ...a, [q.id]: val })); setWarn(false) }}
                        className={cn(
                          'flex-1 py-3 rounded-card items-center',
                          selected ? 'bg-primary/10' : 'bg-muted dark:bg-dark-muted/40'
                        )}
                        style={{ minHeight: 52 }}
                      >
                        <Text className={cn('text-lg font-semibold', selected ? 'text-primary dark:text-dark-tint' : 'text-text')} style={RTL_TEXT}>
                          {val ? t('patient.yes') : t('patient.no')}
                        </Text>
                      </Pressable>
                    )
                  })}
                </View>
              </View>
            ))}
          </ScrollView>

          {warn && (
            <View className="bg-warning/10 rounded-card p-3 mb-3 flex-row items-center">
              <Ionicons name="warning" size={20} color={BRAND.indigo} />
              <Text className="text-base text-primary dark:text-dark-tint flex-1 ms-2" style={RTL_TEXT}>
                {t('patient.preDoseWarning')}
              </Text>
            </View>
          )}

          <Pressable
            onPress={handleContinue}
            disabled={!allAnswered || saving}
            className={cn(
              'rounded-card py-4 items-center mb-2',
              !allAnswered ? 'bg-muted dark:bg-dark-muted' : warn ? 'bg-warning' : 'bg-success'
            )}
            style={{ minHeight: 56 }}
          >
            <Text className="text-lg font-bold" style={[RTL_TEXT, { color: theme.text.onTint }]}>
              {warn ? t('patient.preDoseTakeAnyway') : t('patient.preDoseContinue')}
            </Text>
          </Pressable>
          <Pressable onPress={handleCancel} className="py-3 items-center" style={{ minHeight: 48 }}>
            <Text className="text-base text-muted-foreground dark:text-dark-ink-dim font-medium" style={RTL_TEXT}>{t('patient.preDoseNotNow')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  )
}

export default PreDoseQuestionsModal
