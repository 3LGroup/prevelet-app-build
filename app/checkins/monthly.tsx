/**
 * Monthly Health Review (File 04 §09–§10, File 01 §07). Locked before its due
 * date; once due it stays open until finished; Finish locks it until next
 * month's due date. Five core questions + at most three condition items in
 * total, from the fixed bank (lib/checkin/monthlyBank.ts). No "Prefer not to
 * answer". Scoring is silent: the person sees one short outcome line, then
 * returns to Check-in — no extra prompts, no follow-up questionnaire.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from 'react-native'
import { router, type Href } from 'expo-router'
import { Body, Button, Callout, Screen, iOS } from '../../components/ui'
import { NoteField, QuestionBlock, StepActions, StepProgress } from '../../components/checkin/Step'
import { SafetyNotice } from '../../components/checkin/SafetyNotice'
import { StatusView } from '../../components/checkin/StatusView'
import { fmtDueDate } from '../../components/checkin/format'
import type { Choice } from '../../components/checkin/ChoiceList'
import { clinicalFlagConditions, mergeConditions } from '../../lib/conditions'
import { useTargetPatient } from '../../hooks/useTargetPatient'
import { shouldSkipCheckin } from '../../lib/checkin-questions'
import { AUTO_ADVANCE_MS } from '../../lib/checkin/config'
import { fetchLastReview, saveMonthlyReview, type LastReview } from '../../lib/checkin/data'
import { cancelMonthlyReminders } from '../../lib/checkin/notifications'
import {
  SCALE_OPTIONS, conditionGroupsFor, isConditionQuestion, selectMonthlyQuestions, type MonthlyQuestion,
} from '../../lib/checkin/monthlyBank'
import { monthlyStatus } from '../../lib/checkin/schedule'
import { outcomeFor, scoreReview, type MonthlyOutcome } from '../../lib/checkin/scoring'
import { t } from '../../lib/i18n'

type Phase =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'locked'; dueOn: string }
  | { kind: 'questions'; dueOn: string; questions: MonthlyQuestion[]; previousScore: number | null }
  | { kind: 'complete'; outcome: MonthlyOutcome; severe: boolean }
  | { kind: 'already' }

/** G4 answered Sometimes/Often → the optional explanatory note. */
const wantsNote = (q: MonthlyQuestion, answer: string | undefined) =>
  !!q.allowsNote && (answer === 'sometimes' || answer === 'often')

export default function MonthlyReviewScreen() {
  // A caregiver can relay the review for the person they care for (File 02
  // §11) — every question is about how that person feels, so only "Patient
  // told me these answers" applies here; it's saved as caregiver_told.
  const { patient, viewer, displayName, refresh } = useTargetPatient()
  const helping = viewer === 'caregiver'
  const patientRef = useRef(patient)
  patientRef.current = patient
  const skip = !!patient && shouldSkipCheckin({
    chronicIllnesses: patient.chronic_illnesses ?? [],
    cognitiveStatus: patient.cognitive_status,
  })

  const [phase, setPhase] = useState<Phase>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<Record<string, string>>({})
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

  // Load once per visit: the due status and this month's questions are fixed
  // for the whole review, even if the patient record refreshes underneath.
  const patientId = patient?.id
  useEffect(() => {
    const p = patientRef.current
    if (!p || skip) return
    let cancelled = false
    setPhase({ kind: 'loading' })
    Promise.all([fetchLastReview(p.id), clinicalFlagConditions(p.id).catch(() => [] as string[])])
      .then(([last, flags]: [LastReview | null, string[]]) => {
        if (cancelled) return
        const status = monthlyStatus({
          dueOn: p.monthly_review_due_on ?? null,
          createdAt: p.created_at,
          lastCycleDueOn: last?.cycle_due_on ?? null,
        })
        if (status.status === 'locked') {
          setPhase({ kind: 'locked', dueOn: status.dueOn })
          return
        }
        const questions = selectMonthlyQuestions({
          // Caregiver-set clinical flags count as registered conditions too.
          groups: conditionGroupsFor({ ...p, other_conditions: mergeConditions(p.other_conditions, flags) }),
          previousIds: (last?.answers ?? []).map((a) => a.id).filter(isConditionQuestion),
        })
        setPhase({ kind: 'questions', dueOn: status.dueOn, questions, previousScore: last?.score ?? null })
      })
      .catch((e) => {
        console.warn('[checkin] monthly review failed to load:', e)
        if (!cancelled) setPhase({ kind: 'error' })
      })
    return () => { cancelled = true }
  }, [patientId, skip, attempt])

  const questions = phase.kind === 'questions' ? phase.questions : []
  const total = questions.length
  const q: MonthlyQuestion | undefined = questions[step]
  const last = step === total - 1
  const current = q ? answers[q.id] : undefined

  const choices: Choice[] = useMemo(
    () => (q ? SCALE_OPTIONS[q.scale].map((o) => ({ value: o, label: t(`ci.a_${o}`) })) : []),
    [q],
  )

  const select = (value: string) => {
    if (!q) return
    setAnswers((a) => ({ ...a, [q.id]: value }))
    setError('')
    if (advance.current) clearTimeout(advance.current)
    if (!last && !wantsNote(q, value)) {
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

  const finishReview = async () => {
    if (!patient || phase.kind !== 'questions' || saving) return
    if (questions.some((x) => !answers[x.id])) return
    setSaving(true)
    setError('')
    try {
      const scored = scoreReview(questions.map((x) => ({
        id: x.id,
        answer: answers[x.id],
        note: wantsNote(x, answers[x.id]) ? note : undefined,
      })))
      const outcome = outcomeFor(scored.score, phase.previousScore)
      const result = await saveMonthlyReview(patient.id, {
        cycleDueOn: phase.dueOn,
        answers: scored.answers,
        score: scored.score,
        outcome,
      }, new Date(), helping ? 'caregiver_told' : 'self')
      // The reminders live on the patient's own phone.
      if (!helping) await cancelMonthlyReminders().catch(() => {})
      await refresh().catch(() => {})
      if (!alive.current) return
      setPhase(result === 'saved'
        // Severe symptoms have their own safety logic, not a delayed score.
        ? { kind: 'complete', outcome, severe: answers.G4 === 'often' }
        : { kind: 'already' })
    } catch (e) {
      console.warn('[checkin] monthly save failed:', e)
      if (alive.current) setError(t('ci.saveFailed'))
    } finally {
      if (alive.current) setSaving(false)
    }
  }

  const done = () => {
    if (router.canGoBack()) router.back()
    else router.replace('/(patient)/checkin' as Href)
  }

  let content: React.ReactNode
  if (skip) {
    content = (
      <StatusView icon="shield-checkmark-outline" title={t('ci.noCheckinNeeded')} body={t('ci.noCheckinNeededBody')}>
        <Button onPress={done} variant="gray" fullWidth>{t('ci.done')}</Button>
      </StatusView>
    )
  } else if (!patient || phase.kind === 'loading') {
    content = (
      <View style={styles.loading}>
        <ActivityIndicator color={iOS.secondaryLabel} accessibilityLabel={t('ci.loading')} />
      </View>
    )
  } else if (phase.kind === 'error') {
    content = (
      <StatusView icon="cloud-offline-outline" title={t('ci.monthlyTitle')} body={t('ci.loadFailed')}>
        <Button onPress={() => setAttempt((n) => n + 1)} fullWidth>{t('ci.tryAgain')}</Button>
      </StatusView>
    )
  } else if (phase.kind === 'locked') {
    content = (
      <StatusView
        icon="lock-closed-outline"
        title={t('ci.monthlyNext', { date: fmtDueDate(phase.dueOn) })}
        body={t('ci.monthlyLockedBody')}
      >
        <Button onPress={done} variant="gray" fullWidth>{t('ci.done')}</Button>
      </StatusView>
    )
  } else if (phase.kind === 'complete') {
    content = (
      <>
        <StatusView title={t('ci.monthlyCompleteTitle')} body={t(`ci.outcome_${phase.outcome}`)}>
          <Button onPress={done} fullWidth>{t('ci.done')}</Button>
        </StatusView>
        {phase.severe ? <SafetyNotice /> : null}
      </>
    )
  } else if (phase.kind === 'already') {
    content = (
      <StatusView title={t('ci.monthlyCompleteTitle')} body={t('ci.monthlyAlready')}>
        <Button onPress={done} fullWidth>{t('ci.done')}</Button>
      </StatusView>
    )
  } else if (q) {
    content = (
      <>
        <Callout color={iOS.secondaryLabel} style={styles.intro}>{t('ci.monthlyIntro')}</Callout>
        <StepProgress current={step + 1} total={total} />
        <QuestionBlock
          stepKey={q.id}
          eyebrow={helping
            ? t('ci.helpRelay', { name: displayName ?? t('ci.helpSomeone') })
            : q.group ? t('ci.pastMonth') : undefined}
          title={t(`ci.mq_${q.id}`)}
          examples={q.enExamples ? t(`ci.mq_${q.id}_ex`) : undefined}
          choices={choices}
          value={current}
          onSelect={select}
        />
        {wantsNote(q, current) ? (
          <NoteField
            label={t('ci.monthlyNoteLabel')}
            placeholder={t('ci.monthlyNotePlaceholder')}
            value={note}
            onChange={setNote}
          />
        ) : null}
        <StepActions
          primaryLabel={last ? t('ci.finish') : t('ci.next')}
          onPrimary={last ? finishReview : goNext}
          primaryDisabled={!current}
          loading={saving}
          onPrevious={step > 0 ? goBack : undefined}
          error={error}
        />
      </>
    )
  } else {
    content = <Body color={iOS.secondaryLabel}>{t('ci.loading')}</Body>
  }

  return (
    <Screen back title={t('ci.monthlyTitle')} scroll={false} maxWidth={640}>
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
  intro: { marginBottom: 12 },
  loading: { paddingVertical: 64, alignItems: 'center' },
})
