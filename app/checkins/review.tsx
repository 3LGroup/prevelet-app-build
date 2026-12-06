/**
 * Monthly Health Review V1.0 questionnaire (docs/v1-spec; BUILD_PLAN item 22). The questions,
 * their follow-up prompts and every label come from the server's `route` (configuration 1.0);
 * the phone walks them, autosaves the draft (06.04) and asks the server to evaluate on Finish.
 * Nothing is scored here (02, 13.03).
 *
 * No reminder sentence at the start (REM01 removed, founder's addendum G09); a saved draft offers
 * "Resume Review" instead of "Start Review". Every required answer
 * must be given before Finish (03.03); there is no "I don't know", including for the Care Admin
 * (13.04), who opens this with ?patientId= and is told whose answers they are entering.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from 'react-native'
import { router, type Href } from 'expo-router'
import { Body, Button, Callout, Screen, Title2, iOS } from '../../components/ui'
import { QuestionBlock, StepActions, StepProgress } from '../../components/checkin/Step'
import { MultiChoiceList, type Choice } from '../../components/checkin/ChoiceList'
import { StatusView } from '../../components/checkin/StatusView'
import { SafetyFooter } from '../../components/checkin/SafetyFooter'
import { useTargetPatient } from '../../hooks/useTargetPatient'
import { AUTO_ADVANCE_MS } from '../../lib/checkin/config'
import { fetchRoute, loadDraft, saveDraft, submitReview } from '../../lib/review/api'
import {
  emptyAnswers, isAnswered, isComplete, pruneAnswers, resumeIndex, stepsFor, toggleCondition,
  type ReviewAnswers, type ReviewRoute, type Step,
} from '../../lib/review/flow'
import { pairText, textOf } from '../../lib/review/text'
import { useReviewStatusStore } from '../../stores/reviewStatusStore'
import { t } from '../../lib/i18n'

type Phase =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'intro' }
  | { kind: 'questions' }
  | { kind: 'processing' }
  | { kind: 'failed' }

const SAVE_DELAY_MS = 600

export default function MonthlyHealthReviewScreen() {
  const { patient, viewer, displayName, params } = useTargetPatient()
  const helping = viewer === 'caregiver'
  const patientId = patient?.id ?? null
  const refreshStatus = useReviewStatusStore((s) => s.refresh)

  const [phase, setPhase] = useState<Phase>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [route, setRoute] = useState<ReviewRoute | null>(null)
  const [answers, setAnswers] = useState<ReviewAnswers>(emptyAnswers())
  const [index, setIndex] = useState(0)
  const [error, setError] = useState('')

  const draftId = useRef<string | null>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const advance = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<Promise<void> | null>(null)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      if (saveTimer.current) clearTimeout(saveTimer.current)
      if (advance.current) clearTimeout(advance.current)
    }
  }, [])

  // Load the questions and any saved draft (06.04: resume from saved progress).
  useEffect(() => {
    if (!patientId) return
    let cancelled = false
    setPhase({ kind: 'loading' })
    ;(async () => {
      const r = await fetchRoute(patientId)
      if (cancelled) return
      if (r.kind === 'submitted') {
        router.replace({ pathname: '/checkins/review-result', params: { id: r.reviewId, ...params } } as unknown as Href)
        return
      }
      if (r.kind !== 'open') { setPhase({ kind: 'unavailable' }); return }
      const draft = await loadDraft(patientId, r.route.period)
      if (cancelled) return
      const saved = draft ? pruneAnswers(r.route, draft.answers) : emptyAnswers()
      draftId.current = draft?.id ?? null
      setRoute(r.route)
      setAnswers(saved)
      setIndex(resumeIndex(stepsFor(r.route, saved), saved))
      setPhase({ kind: 'intro' })
    })().catch((e) => {
      console.warn('[review] load failed:', e)
      if (!cancelled) setPhase({ kind: 'unavailable' })
    })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patientId, attempt])

  const steps: Step[] = useMemo(() => (route ? stepsFor(route, answers) : []), [route, answers])
  const total = steps.length
  const step: Step | undefined = steps[Math.min(index, Math.max(0, total - 1))]
  const last = index >= total - 1

  /** Writes the draft now; one save at a time, the newest answers win. */
  const persist = useCallback(async (next: ReviewAnswers) => {
    if (!patientId || !route) return
    const run = (async () => {
      if (pending.current) await pending.current.catch(() => {})
      draftId.current = await saveDraft(patientId, route, next, draftId.current)
    })()
    pending.current = run
    await run
  }, [patientId, route])

  const scheduleSave = (next: ReviewAnswers) => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      persist(next).then(() => { if (alive.current) setError('') }).catch((e) => {
        console.warn('[review] autosave failed:', e)
        if (alive.current) setError(t('ci.saveFailed'))
      })
    }, SAVE_DELAY_MS)
  }

  const update = (fn: (a: ReviewAnswers) => ReviewAnswers, autoAdvance: boolean) => {
    if (!route) return
    const next = pruneAnswers(route, fn(answers))
    setAnswers(next)
    scheduleSave(next)
    if (advance.current) clearTimeout(advance.current)
    const nextSteps = stepsFor(route, next)
    if (autoAdvance && index < nextSteps.length - 1) {
      const from = index
      advance.current = setTimeout(() => {
        if (alive.current) setIndex((i) => (i === from ? i + 1 : i))
      }, AUTO_ADVANCE_MS)
    }
  }

  const finish = async () => {
    if (!patientId || !route || !isComplete(steps, answers)) return
    if (saveTimer.current) clearTimeout(saveTimer.current)
    setError('')
    try {
      await persist(answers)
    } catch (e) {
      console.warn('[review] save before submit failed:', e)
      setError(t('ci.saveFailed'))
      return
    }
    await send()
  }

  /** Submit, or retry the same submission after a failure (15.04: never a new questionnaire). */
  const send = async () => {
    if (!patientId || !route) return
    setPhase({ kind: 'processing' })
    const r = await submitReview(patientId)
    if (!alive.current) return
    if (r.kind === 'stored') {
      refreshStatus(patientId).catch(() => {})
      router.replace({ pathname: '/checkins/review-result', params: { id: r.reviewId, ...params } } as unknown as Href)
      return
    }
    if (r.kind === 'blocked') {
      // Something required is missing: back to the first unanswered step (03.04).
      const gap = steps.findIndex((s) => !isAnswered(s, answers) || r.blocked.some((b) => b.display_id === s.key))
      if (gap >= 0 && !isAnswered(steps[gap], answers)) {
        setIndex(gap)
        setPhase({ kind: 'questions' })
        return
      }
    }
    setPhase({ kind: 'failed' })
  }

  const done = () => {
    if (router.canGoBack()) router.back()
    else router.replace((helping ? '/(caregiver)' : '/(patient)/checkin') as Href)
  }

  const choicesFor = (answerSetId: string): Choice[] =>
    (route?.labels.answerSets[answerSetId] ?? []).map((code) => ({ value: code, label: pairText(route?.labels.answers[code], code) }))

  const eyebrow = helping ? t('ci.helpRelay', { name: displayName ?? t('ci.helpSomeone') }) : undefined

  let content: React.ReactNode
  if (!patient || phase.kind === 'loading') {
    content = (
      <View style={styles.center}>
        <ActivityIndicator color={iOS.secondaryLabel} accessibilityLabel={t('ci.loading')} />
      </View>
    )
  } else if (phase.kind === 'unavailable') {
    content = (
      <StatusView icon="cloud-offline-outline" title={t('rev.SCREEN_REVIEW_TITLE')} body={t('ci.loadFailed')}>
        <Button onPress={() => setAttempt((n) => n + 1)} fullWidth>{t('ci.tryAgain')}</Button>
        <Button onPress={done} variant="plain" fullWidth>{t('ci.done')}</Button>
      </StatusView>
    )
  } else if (phase.kind === 'processing') {
    content = (
      <View style={styles.center} accessibilityLiveRegion="polite">
        <ActivityIndicator color={iOS.secondaryLabel} />
        <Body color={iOS.secondaryLabel} style={styles.processing}>{t('rev.UI001')}</Body>
      </View>
    )
  } else if (phase.kind === 'failed') {
    content = (
      <StatusView icon="cloud-offline-outline" title={t('rev.SCREEN_REVIEW_TITLE')} body={t('rev.UI003')}>
        <Button onPress={() => { void send() }} fullWidth>{t('rev.UI004')}</Button>
        <SafetyFooter />
      </StatusView>
    )
  } else if (phase.kind === 'intro') {
    content = (
      <View style={styles.intro}>
        {eyebrow ? <Callout color={iOS.secondaryLabel}>{eyebrow}</Callout> : null}
        <Body color={iOS.label}>{t('rev.SCREEN_REVIEW_INTRO')}</Body>
        <View style={styles.introAction}>
          <Button onPress={() => setPhase({ kind: 'questions' })} fullWidth>{t(draftId.current ? 'rev.UI_RESUME' : 'rev.UI_START')}</Button>
        </View>
      </View>
    )
  } else if (step && route) {
    const answered = isAnswered(step, answers)
    let block: React.ReactNode
    if (step.kind === 'item') {
      block = (
        <QuestionBlock
          stepKey={step.key}
          eyebrow={eyebrow}
          title={textOf(step.item)}
          choices={choicesFor(step.item.answer_set_id)}
          value={answers.main[step.item.display_id]}
          onSelect={(v) => update((a) => ({ ...a, main: { ...a.main, [step.item.display_id]: v } }), true)}
        />
      )
    } else if (step.kind === 'rate') {
      block = (
        <QuestionBlock
          stepKey={step.key}
          eyebrow={eyebrow}
          title={textOf(step.prompt)}
          choices={choicesFor(step.prompt.answer_set_id)}
          value={answers.rate}
          onSelect={(v) => update((a) => ({ ...a, rate: v }), true)}
        />
      )
    } else {
      const forId = step.prompt.for_display_id
      const sel = answers.conditions?.[forId]
      const options: Choice[] = [
        ...(step.prompt.options ?? []).map((c) => ({ value: c, label: pairText(route.labels.conditions[c], c) })),
        ...(step.prompt.allow_unsure ? [{ value: 'UNSURE', label: pairText(route.labels.answers.UNSURE, 'UNSURE') }] : []),
      ]
      block = (
        <View>
          {eyebrow ? <Callout color={iOS.secondaryLabel} style={styles.eyebrow}>{eyebrow}</Callout> : null}
          <Title2 accessibilityRole="header">{textOf(step.prompt)}</Title2>
          <View style={styles.beforeChoices} />
          <MultiChoiceList
            label={textOf(step.prompt)}
            choices={options}
            values={sel === 'UNSURE' ? ['UNSURE'] : sel ?? []}
            onToggle={(v) => update((a) => {
              const next = toggleCondition(a.conditions?.[forId], v)
              const conditions = { ...(a.conditions ?? {}) }
              if (next === undefined) delete conditions[forId]
              else conditions[forId] = next
              return { ...a, conditions }
            }, false)}
          />
        </View>
      )
    }
    content = (
      <>
        <StepProgress current={index + 1} total={total} />
        {block}
        <StepActions
          primaryLabel={last ? t('ci.finish') : t('ci.next')}
          onPrimary={last ? () => { void finish() } : () => {
            if (advance.current) clearTimeout(advance.current)
            setIndex((i) => Math.min(total - 1, i + 1))
          }}
          primaryDisabled={!answered || (last && !isComplete(steps, answers))}
          onPrevious={index > 0 ? () => {
            if (advance.current) clearTimeout(advance.current)
            setIndex((i) => Math.max(0, i - 1))
          } : undefined}
          error={error}
        />
      </>
    )
  } else {
    content = <Body color={iOS.secondaryLabel}>{t('ci.loading')}</Body>
  }

  return (
    <Screen back title={t('rev.SCREEN_REVIEW_TITLE')} scroll={false} maxWidth={640}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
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
  center: { paddingVertical: 64, alignItems: 'center' },
  processing: { marginTop: 16, textAlign: 'center' },
  intro: { gap: 16 },
  introAction: { marginTop: 8 },
  eyebrow: { marginBottom: 6 },
  beforeChoices: { height: 20 },
  disclaimer: { textAlign: 'center' },
})
