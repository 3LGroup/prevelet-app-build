import React, { useEffect, useState, useCallback } from 'react'
import { View, Pressable, ActivityIndicator, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Button } from '../ui/button'
import { iOS, radius } from '../ui/ios'
import { AppText, Body, Caption, Footnote, Subhead, TextInput } from '../ui/Text'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/authStore'
import { theme } from '../../lib/theme'
import type { MedicationQuestion } from '../../types/database'
import { t } from '../../lib/i18n'

interface Props {
  medicationId: string
  patientId: string
}

/**
 * Caregiver-facing editor for a medication's contextual pre-dose questions
 * ("Have you eaten?" etc). Add / toggle / delete; mark a question as "blocking"
 * so an unsafe answer warns the wearer before they take the dose.
 * (Key Meeting Takeaways §2)
 */
export function MedicationQuestionsEditor({ medicationId, patientId }: Props) {
  const { user } = useAuthStore()
  const [questions, setQuestions] = useState<MedicationQuestion[]>([])
  const [loading, setLoading] = useState(true)
  const [prompt, setPrompt] = useState('')
  const [expectedYes, setExpectedYes] = useState(true)
  const [blocking, setBlocking] = useState(false)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const { data } = await supabase
      .from('medication_questions')
      .select('*')
      .eq('medication_id', medicationId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true })
    setQuestions((data as MedicationQuestion[]) || [])
    setLoading(false)
  }, [medicationId])

  useEffect(() => { load() }, [load])

  const addQuestion = async () => {
    if (!prompt.trim()) return
    setSaving(true)
    try {
      await supabase.from('medication_questions').insert({
        medication_id: medicationId,
        patient_id: patientId,
        prompt: prompt.trim(),
        expected_answer: expectedYes,
        blocking,
        enabled: true,
        sort_order: questions.length,
        created_by: user?.id || null,
      })
      setPrompt('')
      setExpectedYes(true)
      setBlocking(false)
      await load()
    } finally {
      setSaving(false)
    }
  }

  const toggleEnabled = async (q: MedicationQuestion) => {
    await supabase.from('medication_questions').update({ enabled: !q.enabled }).eq('id', q.id)
    load()
  }

  const remove = async (q: MedicationQuestion) => {
    await supabase.from('medication_questions').delete().eq('id', q.id)
    load()
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Ionicons name="help-buoy" size={17} color={iOS.tint} />
        <Subhead weight="700" color={iOS.label} style={{ marginStart: 8 }}>{t('cgc.preDoseQuestions')}</Subhead>
      </View>
      <Footnote color={iOS.secondaryLabel} style={{ marginBottom: 12 }}>
        {t('cgc.preDoseQuestionsDesc')}
      </Footnote>

      {loading ? (
        <ActivityIndicator color={iOS.tint} />
      ) : questions.length === 0 ? (
        <Footnote color={iOS.secondaryLabel} style={{ marginBottom: 12 }}>{t('cgc.noQuestions')}</Footnote>
      ) : (
        <View style={{ gap: 8, marginBottom: 12 }}>
          {questions.map((q) => (
            <View key={q.id} style={styles.questionRow}>
              <Pressable onPress={() => toggleEnabled(q)} hitSlop={8} style={{ marginEnd: 12 }}
                  accessibilityRole="checkbox" accessibilityState={{ checked: q.enabled }}
                  accessibilityLabel={q.enabled ? t('cgc.disableQuestion') : t('cgc.enableQuestion')}>
                <Ionicons
                  name={q.enabled ? 'checkmark-circle' : 'ellipse-outline'}
                  size={22}
                  color={q.enabled ? iOS.green : iOS.secondaryLabel}
                />
              </Pressable>
              <View style={{ flex: 1 }}>
                <Body
                  color={q.enabled ? iOS.label : iOS.secondaryLabel}
                  style={q.enabled ? undefined : styles.strike}
                >
                  {q.prompt}
                </Body>
                <Caption color={iOS.secondaryLabel}>
                  {q.blocking
                    ? (q.expected_answer ? t('cgc.safeAnswerYesBlocking') : t('cgc.safeAnswerNoBlocking'))
                    : (q.expected_answer ? t('cgc.safeAnswerYes') : t('cgc.safeAnswerNo'))}
                </Caption>
              </View>
              <Pressable onPress={() => remove(q)} hitSlop={10} style={styles.deleteBtn}
                  accessibilityRole="button" accessibilityLabel={t('cgc.removeQuestion')}>
                <Ionicons name="trash-outline" size={18} color={iOS.red} />
              </Pressable>
            </View>
          ))}
        </View>
      )}

      <TextInput
        placeholder={t('cgc.questionPlaceholder')}
        placeholderTextColor={iOS.tertiaryLabel}
        value={prompt}
        onChangeText={setPrompt}
        style={styles.input}
      />
      <View style={styles.optionsRow}>
        <Pressable onPress={() => setExpectedYes((v) => !v)} style={styles.optionChip}>
          <Ionicons name="swap-horizontal" size={16} color={iOS.secondaryLabel} />
          <Footnote color={iOS.label} style={{ marginStart: 6 }}>{expectedYes ? t('cgc.safeAnswerYes') : t('cgc.safeAnswerNo')}</Footnote>
        </Pressable>
        <Pressable
          onPress={() => setBlocking((v) => !v)}
          style={[styles.optionChip, blocking ? styles.optionChipDanger : null]}
        >
          <Ionicons name="hand-left" size={16} color={blocking ? iOS.red : iOS.secondaryLabel} />
          <Footnote color={blocking ? iOS.red : iOS.label} style={{ marginStart: 6 }}>
            {blocking ? t('cgc.blocking') : t('cgc.advisory')}
          </Footnote>
        </Pressable>
      </View>
      <Button onPress={addQuestion} loading={saving} variant="outline" size="sm">
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Ionicons name="add" size={16} color={iOS.tint} />
          <AppText variant="footnote" weight="600" color={iOS.link} style={{ marginStart: 4 }}>{t('cgc.addQuestion')}</AppText>
        </View>
      </Button>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { padding: 14, borderRadius: radius.card, backgroundColor: iOS.fillSecondary },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  questionRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: iOS.card, borderRadius: radius.card, padding: 12 },
  strike: { textDecorationLine: 'line-through' },
  deleteBtn: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  input: { backgroundColor: iOS.card, borderRadius: radius.card, paddingHorizontal: 14, height: 44, fontSize: 17, color: iOS.label, marginBottom: 8 },
  optionsRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  optionChip: { flexDirection: 'row', alignItems: 'center', backgroundColor: iOS.card, borderRadius: radius.button, paddingHorizontal: 12, paddingVertical: 8 },
  optionChipDanger: { backgroundColor: theme.status.roseWash },
})

export default MedicationQuestionsEditor
