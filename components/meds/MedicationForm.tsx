/**
 * The fields of a medication course, shared by Add and Edit: strength/dose,
 * duration (Ongoing / Temporary with a course length / As needed), the
 * times of day, how often (every day / week / 2 weeks / month, counted from
 * the start date; founder, 23 Nov 2026), the start date, food instructions and
 * the "critical" flag. As needed has no times and no reminders.
 */
import React, { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { AppText, Body, Button, DateWheel, Footnote, Input, NumberWheel, iOS } from '../ui'
import { TOUCH } from '../../constants/design'
import { t, fmtClock, fmtDate } from '../../lib/i18n'
import { localDateKey, parseDateKey } from '../../lib/dates'
import { REPEAT_CHOICES, courseLengthDays, endDateFor, normaliseTimes, repeatChoiceOf, type MedicationDraft, type RepeatChoiceId } from '../../lib/meds/courses'
import type { MedicationDurationType, MedicationInstructions } from '../../types/database'
import { CheckRow, ChoiceChips, TimeOfDayPicker } from './ui'

export const emptyDraft = (): MedicationDraft => ({
  name: '',
  dosage: '',
  times: ['08:00'],
  duration_type: 'ongoing',
  start_date: localDateKey(),
  end_date: null,
  instructions: 'none',
  is_critical: false,
  repeat_every: 1,
  repeat_unit: 'day',
})

const PRESETS = ['08:00', '12:00', '18:00', '22:00']

/** Chosen times as removable chips, quick presets, and a custom time. */
export function TimesEditor({ value, onChange, error }: { value: string[]; onChange: (v: string[]) => void; error?: string }) {
  const [custom, setCustom] = useState<string | null>(null)
  const set = (v: string[]) => onChange(normaliseTimes(v))
  const presets = PRESETS.filter((p) => !value.includes(p))
  return (
    <View>
      <AppText variant="subhead" weight="500" color={iOS.secondaryLabel} style={{ marginBottom: 6 }}>{t('med.timesLabel')}</AppText>
      <View style={styles.wrap}>
        {value.map((v) => (
          <Pressable key={v} onPress={() => set(value.filter((x) => x !== v))} accessibilityRole="button"
            accessibilityLabel={t('med.removeTimeA11y', { time: fmtClock(v) })} style={[styles.chip, styles.chipOn]}>
            <AppText variant="body" weight="600">{fmtClock(v)}</AppText>
            <View style={{ width: 6 }} />
            <Ionicons name="close-circle" size={18} color={iOS.secondaryLabel} />
          </Pressable>
        ))}
        {!value.length ? <Footnote color={iOS.secondaryLabel}>{t('med.noTimes')}</Footnote> : null}
      </View>
      {presets.length ? (
        <View style={[styles.wrap, { marginTop: 8 }]}>
          {presets.map((p) => (
            <Pressable key={p} onPress={() => set([...value, p])} accessibilityRole="button"
              accessibilityLabel={t('med.addTimeA11y', { time: fmtClock(p) })} style={styles.chip}>
              <Ionicons name="add" size={16} color={iOS.link} />
              <View style={{ width: 4 }} />
              <AppText variant="subhead" weight="500" color={iOS.link}>{fmtClock(p)}</AppText>
            </Pressable>
          ))}
        </View>
      ) : null}
      {custom == null ? (
        <Button variant="plain" size="sm" icon="plus" onPress={() => setCustom('09:00')} className="self-start mt-2">{t('med.addOtherTime')}</Button>
      ) : (
        <View style={styles.customBox}>
          <TimeOfDayPicker label={t('med.pickTime')} value={custom} onChange={setCustom} />
          <View style={[styles.wrap, { marginTop: 8 }]}>
            <Button variant="gray" size="sm" onPress={() => setCustom(null)}>{t('med.cancel')}</Button>
            <Button size="sm" onPress={() => { set([...value, custom]); setCustom(null) }}>{t('med.addThisTime')}</Button>
          </View>
        </View>
      )}
      {error ? <Footnote color={iOS.label} style={{ marginTop: 6 }}>{error}</Footnote> : null}
    </View>
  )
}

export function MedicationForm({ draft, onChange, showName, errors = {} }: {
  draft: MedicationDraft
  onChange: (d: MedicationDraft) => void
  showName?: boolean
  errors?: Partial<Record<'name' | 'times', string>>
}) {
  const [pickStart, setPickStart] = useState(false)
  const set = (patch: Partial<MedicationDraft>) => onChange({ ...draft, ...patch })
  const days = draft.duration_type === 'temporary' && draft.end_date ? courseLengthDays(draft.start_date, draft.end_date) : 7

  const setDuration = (d: MedicationDurationType) => {
    if (d === 'temporary') set({ duration_type: d, end_date: draft.end_date ?? endDateFor(draft.start_date, 7), times: draft.times.length ? draft.times : ['08:00'] })
    else if (d === 'as_needed') set({ duration_type: d, end_date: null })
    else set({ duration_type: d, end_date: null, times: draft.times.length ? draft.times : ['08:00'] })
  }

  return (
    <View style={{ gap: 18 }}>
      {showName ? (
        <Input label={t('med.nameLabel')} value={draft.name} onChangeText={(v) => set({ name: v })} error={errors.name}
          placeholder={t('med.namePlaceholder')} autoCapitalize="words" autoCorrect={false} />
      ) : null}
      <Input label={t('med.doseLabel')} value={draft.dosage} onChangeText={(v) => set({ dosage: v })}
        placeholder={t('med.dosePlaceholder')} autoCorrect={false} />

      <View>
        <AppText variant="subhead" weight="500" color={iOS.secondaryLabel} style={{ marginBottom: 6 }}>{t('med.durationLabel')}</AppText>
        <ChoiceChips<MedicationDurationType>
          accessibilityLabel={t('med.durationLabel')}
          value={draft.duration_type}
          onChange={setDuration}
          options={[
            { value: 'ongoing', label: t('med.durationOngoing') },
            { value: 'temporary', label: t('med.durationTemporary') },
            { value: 'as_needed', label: t('med.asNeeded') },
          ]}
        />
        {draft.duration_type === 'temporary' ? (
          <View style={{ marginTop: 12 }}>
            <Footnote color={iOS.secondaryLabel}>{t('med.courseLength')}</Footnote>
            <NumberWheel value={days} min={1} max={180} unit={t('med.daysUnit')} accessibilityLabel={t('med.courseLength')}
              onChange={(n) => set({ end_date: endDateFor(draft.start_date, n) })} />
            {draft.end_date ? <Body style={{ marginTop: 6 }}>{t('med.untilDate', { date: fmtDate(parseDateKey(draft.end_date), { day: 'numeric', month: 'short', year: 'numeric' }) })}</Body> : null}
          </View>
        ) : null}
        {draft.duration_type === 'as_needed' ? <Footnote color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{t('med.asNeededHelp')}</Footnote> : null}
      </View>

      {draft.duration_type !== 'as_needed' ? (
        <TimesEditor value={draft.times} onChange={(times) => set({ times })} error={errors.times} />
      ) : null}

      {draft.duration_type !== 'as_needed' ? (
        <View>
          <AppText variant="subhead" weight="500" color={iOS.secondaryLabel} style={{ marginBottom: 6 }}>{t('med.repeatLabel')}</AppText>
          <ChoiceChips<RepeatChoiceId>
            accessibilityLabel={t('med.repeatLabel')}
            value={repeatChoiceOf(draft.repeat_every, draft.repeat_unit)}
            onChange={(id) => {
              const c = REPEAT_CHOICES.find((x) => x.id === id)!
              set({ repeat_every: c.every, repeat_unit: c.unit })
            }}
            options={REPEAT_CHOICES.map((c) => ({ value: c.id, label: t(`med.repeat_${c.id}`) }))}
          />
          {repeatChoiceOf(draft.repeat_every, draft.repeat_unit) !== 'daily' ? (
            <Footnote color={iOS.secondaryLabel} style={{ marginTop: 8 }}>
              {t('med.repeatFrom', { date: fmtDate(parseDateKey(draft.start_date), { day: 'numeric', month: 'long' }) })}
            </Footnote>
          ) : null}
        </View>
      ) : null}

      <View>
        <AppText variant="subhead" weight="500" color={iOS.secondaryLabel} style={{ marginBottom: 2 }}>{t('med.startDate')}</AppText>
        <View style={styles.inline}>
          <Body style={{ flex: 1 }}>{fmtDate(parseDateKey(draft.start_date), { day: 'numeric', month: 'long', year: 'numeric' })}</Body>
          <Button variant="plain" size="sm" onPress={() => setPickStart((v) => !v)}>{pickStart ? t('med.done') : t('med.change')}</Button>
        </View>
        {pickStart ? (
          <DateWheel value={parseDateKey(draft.start_date)} onChange={(d) => {
            const start = localDateKey(d)
            set({ start_date: start, end_date: draft.duration_type === 'temporary' ? endDateFor(start, days) : draft.end_date })
          }} />
        ) : null}
      </View>

      <View>
        <AppText variant="subhead" weight="500" color={iOS.secondaryLabel} style={{ marginBottom: 6 }}>{t('med.instructionsLabel')}</AppText>
        <ChoiceChips<MedicationInstructions>
          accessibilityLabel={t('med.instructionsLabel')}
          value={draft.instructions}
          onChange={(instructions) => set({ instructions })}
          options={[
            { value: 'none', label: t('med.instrChipNone') },
            { value: 'with_food', label: t('med.instrChipWithFood') },
            { value: 'before_food', label: t('med.instrChipBeforeFood') },
            { value: 'after_food', label: t('med.instrChipAfterFood') },
            { value: 'empty_stomach', label: t('med.instrChipEmptyStomach') },
          ]}
        />
      </View>

      <View>
        <CheckRow label={t('med.criticalLabel')} checked={draft.is_critical} onChange={(is_critical) => set({ is_critical })} />
        <Footnote color={iOS.secondaryLabel}>{t('med.criticalHelp')}</Footnote>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  chip: {
    minHeight: TOUCH.min, paddingHorizontal: 12, borderRadius: 999, flexDirection: 'row', alignItems: 'center',
    backgroundColor: iOS.fillSecondary,
  },
  chipOn: { backgroundColor: iOS.cardRaised, borderWidth: 1, borderColor: iOS.separator },
  customBox: { marginTop: 10, padding: 12, borderRadius: 14, backgroundColor: iOS.fillSecondary },
  inline: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH.min },
})

export default MedicationForm
