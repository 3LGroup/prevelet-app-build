/**
 * Daily Check-in (File 04 §09 — its answer sets override File 01's): exactly
 * three fixed questions, one per step, under 30 seconds. One per actual local
 * day — once saved it is locked until tomorrow, with no backfill and no
 * archive. Self-reflection, not a diagnostic exam: it raises no alerts.
 *
 * Saves daily_checkins plus, for the caregiver screens, a legacy check_ins
 * row, three check_in_responses and the patients check-in fields
 * (lib/checkin/data.ts).
 *
 * A caregiver can help from their own phone (File 02 §11, ?patientId=…): one
 * small choice first — "Patient told me these answers" or "I'm reporting what
 * I observed". Observed skips the two questions about how the person feels;
 * the caregiver reports only the third. The source is saved with the answers.
 */
import React, { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from 'react-native'
import { router, type Href } from 'expo-router'
import { Button, Screen, iOS } from '../../components/ui'
import { NoteField, QuestionBlock, StepActions, StepProgress } from '../../components/checkin/Step'
import { SafetyNotice } from '../../components/checkin/SafetyNotice'
import { StatusView } from '../../components/checkin/StatusView'
import type { Choice } from '../../components/checkin/ChoiceList'
import { useTargetPatient } from '../../hooks/useTargetPatient'
import { shouldSkipCheckin } from '../../lib/checkin-questions'
import { DAILY_QUESTIONS, type DailyAnswers, type DailyField, type ResponseSource } from '../../lib/checkin/daily'
import { AUTO_ADVANCE_MS } from '../../lib/checkin/config'
import { isDailyCheckinDone, saveDailyCheckin } from '../../lib/checkin/data'
import { cancelTodaysDailyReminder } from '../../lib/checkin/notifications'
import { t } from '../../lib/i18n'

/** Scale position of each answer (decorative level glyph). Q3 isn't a scale. */
const LEVEL: Record<string, 1 | 2 | 3 | undefined> = {
  good: 3, okay: 2, not_great: 1,
  high: 3, moderate: 2, low: 1,
}

type Phase = 'loading' | 'source' | 'questions' | 'saved' | 'done'

export default function DailyCheckinScreen() {
  const { patient, viewer, displayName, refresh } = useTargetPatient()
  const helping = viewer === 'caregiver'
  const [source, setSource] = useState<ResponseSource>('self')
  const questions = source === 'caregiver_observed' ? DAILY_QUESTIONS.filter((x) => x.field === 'unusual') : DAILY_QUESTIONS
  const skip = !!patient && shouldSkipCheckin({
    chronicIllnesses: patient.chronic_illnesses ?? [],
    cognitiveStatus: patient.cognitive_status,
  })

  const [phase, setPhase] = useState<Phase>('loading')
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<Partial<Record<DailyField, string>>>({})
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const advance = useRef<ReturnType<typeof setTimeout> | null>(null)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      if (advance.current) clearTimeout(advance.current)
    }
  }, [])

  // Already checked in today? Then it's the calm done state, locked until tomorrow.
  const patientId = patient?.id
  const patientTz = patient?.timezone ?? null
  useEffect(() => {
    if (!patientId) return
    let cancelled = false
    isDailyCheckinDone(patientId, new Date(), patientTz).then((done) => {
      if (!cancelled) setPhase(done ? 'done' : helping ? 'source' : 'questions')
    })
    return () => { cancelled = true }
  }, [patientId, patientTz, helping])

  const chooseSource = (value: string) => {
    setSource(value as ResponseSource)
    setAnswers({})
    setStep(0)
    setPhase('questions')
  }

  const q = questions[step]
  const total = questions.length
  const last = step === total - 1
  const current = answers[q.field]

  const choices: Choice[] = q.options.map((o) => ({
    value: o,
    label: t(`ci.a_${q.field}_${o}`),
    level: LEVEL[o],
  }))

  const select = (value: string) => {
    setAnswers((a) => ({ ...a, [q.field]: value }))
    setError('')
    if (advance.current) clearTimeout(advance.current)
    // Q1 and Q2 move on by themselves after a short beat; Q3 waits for Save.
    if (!last) {
      const from = step
      advance.current = setTimeout(() => {
        if (alive.current) setStep((s) => (s === from ? s + 1 : s))
      }, AUTO_ADVANCE_MS)
    }
  }

  const goNext = () => {
    if (advance.current) clearTimeout(advance.current)
    if (!last) setStep((s) => Math.min(total - 1, s + 1))
  }

  const goBack = () => {
    if (advance.current) clearTimeout(advance.current)
    setError('')
    setStep((s) => Math.max(0, s - 1))
  }

  const save = async () => {
    if (!patient || saving) return
    const { feeling, energy, unusual } = answers
    const observed = source === 'caregiver_observed'
    if (!unusual || (!observed && (!feeling || !energy))) return
    setSaving(true)
    setError('')
    try {
      const result = await saveDailyCheckin(patient, {
        feeling: observed ? null : feeling, energy: observed ? null : energy, unusual, note,
      } as DailyAnswers, new Date(), source)
      // The reminder lives on the patient's own phone, not the caregiver's.
      if (!helping) await cancelTodaysDailyReminder().catch(() => {})
      await refresh().catch(() => {})
      if (alive.current) setPhase(result === 'saved' ? 'saved' : 'done')
    } catch (e) {
      console.warn('[checkin] daily save failed:', e)
      if (alive.current) setError(t('ci.saveFailed'))
    } finally {
      if (alive.current) setSaving(false)
    }
  }

  const finish = () => {
    if (router.canGoBack()) router.back()
    else router.replace('/(patient)/checkin' as Href)
  }

  let content: React.ReactNode
  if (!patient || (phase === 'loading' && !skip)) {
    content = (
      <View style={styles.loading}>
        <ActivityIndicator color={iOS.secondaryLabel} accessibilityLabel={t('ci.loading')} />
      </View>
    )
  } else if (skip) {
    content = (
      <StatusView icon="shield-checkmark-outline" title={t('ci.noCheckinNeeded')} body={t('ci.noCheckinNeededBody')}>
        <Button onPress={finish} variant="gray" fullWidth>{t('ci.done')}</Button>
      </StatusView>
    )
  } else if (phase === 'source') {
    content = (
      <QuestionBlock
        stepKey="source"
        title={t('ci.helpTitle', { name: displayName ?? t('ci.helpSomeone') })}
        hint={t('ci.helpBody')}
        choices={[
          { value: 'caregiver_told', label: t('ci.helpTold', { name: displayName ?? t('ci.helpSomeone') }) },
          { value: 'caregiver_observed', label: t('ci.helpObserved') },
        ]}
        value={undefined}
        onSelect={chooseSource}
      />
    )
  } else if (phase === 'saved' || phase === 'done') {
    content = (
      <>
        <StatusView
          title={t('ci.saved')}
          body={phase === 'saved' ? t('ci.savedThanks') : t('ci.dailyDoneBody')}
        >
          <Button onPress={finish} fullWidth>{t('ci.done')}</Button>
        </StatusView>
        {/* Something unusual was noted: the safety line stays in view. */}
        {phase === 'saved' && answers.unusual === 'yes_note' ? <SafetyNotice /> : null}
      </>
    )
  } else {
    content = (
      <>
        <StepProgress current={step + 1} total={total} />
        <QuestionBlock
          stepKey={q.id}
          // Observed: the caregiver answers about the person, not themself.
          title={source === 'caregiver_observed'
            ? t('ci.q_unusualObserved', { name: displayName ?? t('ci.helpSomeone') })
            : t(`ci.q_${q.field}`)}
          choices={choices}
          value={current}
          onSelect={select}
        />
        {q.field === 'unusual' && current === 'yes_note' ? (
          <>
            <NoteField label={t('ci.noteLabel')} placeholder={t('ci.notePlaceholder')} value={note} onChange={setNote} />
            <SafetyNotice />
          </>
        ) : null}
        <StepActions
          primaryLabel={last ? t('ci.saveCheckin') : t('ci.next')}
          onPrimary={last ? save : goNext}
          primaryDisabled={!current}
          loading={saving}
          onPrevious={step > 0 ? goBack : undefined}
          error={error}
        />
      </>
    )
  }

  return (
    <Screen back title={t('ci.dailyTitle')} scroll={false} maxWidth={640}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        {content}
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingTop: 8, paddingBottom: Platform.OS === 'web' ? 48 : 32 },
  loading: { paddingVertical: 64, alignItems: 'center' },
})
