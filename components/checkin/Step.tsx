/**
 * The building blocks of a check-in step: a subtle progress line, the
 * question with its answer cards (animated in on each new step), an optional
 * short note, and the step's actions. Buttons stay outside the animated block
 * so Liquid Glass always draws.
 */
import React, { useEffect } from 'react'
import { AccessibilityInfo, Animated, Platform, StyleSheet, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { AppText, Button, Callout, Input, Progress, Title2, iOS } from '../ui'
import { t } from '../../lib/i18n'
import { NOTE_MAX_LENGTH } from '../../lib/checkin/config'
import { ChoiceList, type Choice } from './ChoiceList'
import { useRise, useStepEntrance } from './motion'

export function StepProgress({ current, total }: { current: number; total: number }) {
  const label = t('ci.stepOf', { current, total })
  return (
    <View accessible accessibilityLabel={label} style={styles.progress}>
      <AppText variant="subhead" weight="500" color={iOS.secondaryLabel}>{label}</AppText>
      <Progress value={current / total} />
    </View>
  )
}

export function QuestionBlock({
  stepKey, eyebrow, title, examples, hint, choices, value, onSelect,
}: {
  stepKey: string
  eyebrow?: string
  title: string
  examples?: string
  /** A plain line under the title (not wrapped as examples). */
  hint?: string
  choices: Choice[]
  value: string | undefined
  onSelect: (value: string) => void
}) {
  const entrance = useStepEntrance(stepKey)
  // Screen readers: the old question's card is gone — say the new question.
  useEffect(() => {
    if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(title)
  }, [stepKey, title])
  return (
    <Animated.View style={entrance}>
      {eyebrow ? (
        <AppText variant="subhead" weight="600" color={iOS.secondaryLabel} style={styles.eyebrow}>{eyebrow}</AppText>
      ) : null}
      <Title2 accessibilityRole="header">{title}</Title2>
      {examples ? (
        <Callout color={iOS.secondaryLabel} style={styles.examples}>{t('ci.examples', { text: examples })}</Callout>
      ) : hint ? (
        <Callout color={iOS.secondaryLabel} style={styles.examples}>{hint}</Callout>
      ) : null}
      <View style={styles.beforeChoices} />
      <ChoiceList label={title} choices={choices} value={value} onSelect={onSelect} />
    </Animated.View>
  )
}

/** An optional short note that appears with a gentle rise (transform only). */
export function NoteField({
  label, placeholder, value, onChange,
}: { label: string; placeholder: string; value: string; onChange: (v: string) => void }) {
  const rise = useRise()
  return (
    <Animated.View style={[styles.note, rise]}>
      <Input
        label={label}
        placeholder={placeholder}
        value={value}
        onChangeText={onChange}
        multiline
        maxLength={NOTE_MAX_LENGTH}
        textAlignVertical="top"
        inputClassName="min-h-24"
        returnKeyType="default"
      />
    </Animated.View>
  )
}

export function StepActions({
  primaryLabel, onPrimary, primaryDisabled, loading, onPrevious, error,
}: {
  primaryLabel: string
  onPrimary: () => void
  primaryDisabled?: boolean
  loading?: boolean
  onPrevious?: () => void
  error?: string
}) {
  useEffect(() => {
    if (error && Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(error)
  }, [error])
  return (
    <View style={styles.actions}>
      {error ? (
        <View accessibilityLiveRegion="polite" style={styles.error}>
          <Ionicons name="alert-circle-outline" size={22} color={iOS.label} />
          <View style={styles.errorGap} />
          <Callout color={iOS.label} style={styles.errorText}>{error}</Callout>
        </View>
      ) : null}
      <Button onPress={onPrimary} disabled={primaryDisabled} loading={loading} fullWidth>{primaryLabel}</Button>
      {onPrevious ? (
        <Button onPress={onPrevious} variant="plain" fullWidth disabled={loading}>{t('ci.previous')}</Button>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  progress: { gap: 8, marginBottom: 24 },
  eyebrow: { marginBottom: 6 },
  examples: { marginTop: 6 },
  beforeChoices: { height: 20 },
  note: { marginTop: 20 },
  actions: { marginTop: 28, gap: 8 },
  error: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 4 },
  errorGap: { width: 8 },
  errorText: { flex: 1 },
})
