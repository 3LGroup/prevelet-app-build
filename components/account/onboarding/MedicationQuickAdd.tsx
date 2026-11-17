/**
 * Onboarding's light medication list (File 01 §02 step 3): name, dose, when
 * it's taken, and whether it's daily (ongoing) or only when needed. Each
 * medicine is shown back to the person to CONFIRM before it joins the list;
 * nothing is saved until setup finishes. Manual entry is always available.
 *
 * Deliberately minimal — the full add-medication flow (search, package
 * scan, schedules, temporary courses) lives in My Medications.
 */
import React, { useState } from 'react'
import { View, Pressable, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Card, Input, Button, MenuPicker, AppText, ListSection, iOS } from '../../ui'
import { ChoiceRow } from '../ChoiceList'
import { Field } from './Field'
import { DEFAULT_DOSE_TIMES, DOSE_TIMES, type DraftMed } from '../../../lib/account/onboarding'
import { fmtClock, t } from '../../../lib/i18n'
import { TOUCH } from '../../../constants/design'
import { theme } from '../../../lib/theme'

const MAX_TIMES = 3

interface Form { name: string; dose: string; asNeeded: boolean; times: string[] }
const emptyForm = (): Form => ({ name: '', dose: '', asNeeded: false, times: [DEFAULT_DOSE_TIMES[0]] })

/** "Every day at 8:00 AM, 8:00 PM" / "Only when needed". */
export function medSchedule(m: { asNeeded: boolean; times: string[] }): string {
  if (m.asNeeded) return t('acct.medAsNeeded')
  return t('acct.medEveryDayAt', { times: [...m.times].sort().map(fmtClock).join(', ') })
}

export function MedicationQuickAdd({
  meds, onChange, onPendingChange,
}: {
  meds: DraftMed[]
  onChange: (next: DraftMed[]) => void
  /** True while a medicine is being typed but not yet confirmed. */
  onPendingChange: (pending: boolean) => void
}) {
  const [form, setForm] = useState<Form | null>(meds.length === 0 ? emptyForm() : null)
  const [reviewing, setReviewing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const update = (patch: Partial<Form>) => {
    const next = { ...(form ?? emptyForm()), ...patch }
    setForm(next)
    onPendingChange(!!next.name.trim())
    setError(null)
  }
  const openForm = () => { setForm(emptyForm()); setReviewing(false); setError(null) }
  const closeForm = () => { setForm(null); setReviewing(false); setError(null); onPendingChange(false) }

  const review = () => {
    if (!form) return
    if (!form.name.trim()) { setError(t('acct.medNameRequired')); return }
    if (!form.asNeeded && form.times.length === 0) { setError(t('acct.medTimeRequired')); return }
    setReviewing(true)
  }
  const confirm = () => {
    if (!form) return
    const times = form.asNeeded ? [] : [...new Set(form.times)].sort()
    onChange([...meds, { key: `${Date.now()}-${meds.length}`, name: form.name.trim(), dose: form.dose.trim(), asNeeded: form.asNeeded, times }])
    closeForm()
  }

  const setTime = (i: number, v: string) => update({ times: form!.times.map((x, j) => (j === i ? v : x)) })
  const addTime = () => {
    const next = DEFAULT_DOSE_TIMES.find((d) => !form!.times.includes(d)) ?? DOSE_TIMES[0]
    update({ times: [...form!.times, next] })
  }
  const removeTime = (i: number) => update({ times: form!.times.filter((_, j) => j !== i) })
  const timeOptions = DOSE_TIMES.map((v) => ({ value: v, label: fmtClock(v) }))

  return (
    <View>
      {meds.length > 0 ? (
        <ListSection header={t('acct.medYourList')} style={styles.block}>
          {meds.map((m) => (
            <View key={m.key} style={styles.medRow}>
              <Ionicons name="medical-outline" size={22} color={iOS.secondaryLabel} />
              <View style={styles.gap12} />
              <View style={styles.flex}>
                <AppText variant="body" weight="600">{m.dose ? `${m.name} · ${m.dose}` : m.name}</AppText>
                <AppText variant="callout" color={iOS.secondaryLabel}>{medSchedule(m)}</AppText>
                <AppText variant="callout" color={iOS.secondaryLabel}>{m.asNeeded ? t('acct.medDurationAsNeeded') : t('acct.medDurationOngoing')}</AppText>
              </View>
              <Pressable
                onPress={() => onChange(meds.filter((x) => x.key !== m.key))}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('acct.removeItem', { name: m.name })}
                style={styles.iconBtn}
              >
                <Ionicons name="trash-outline" size={22} color={iOS.red} />
              </Pressable>
            </View>
          ))}
        </ListSection>
      ) : null}

      {form && !reviewing ? (
        <Card style={styles.block}>
          <AppText variant="headline" style={styles.formTitle}>{t('acct.medAddTitle')}</AppText>
          <Field label={t('acct.medName')}>
            <Input
              value={form.name}
              onChangeText={(v) => update({ name: v })}
              placeholder={t('acct.medNamePlaceholder')}
              accessibilityLabel={t('acct.medName')}
              autoCapitalize="words"
              autoCorrect={false}
            />
          </Field>
          <Field label={t('acct.medDose')} optional={t('acct.optional')}>
            <Input
              value={form.dose}
              onChangeText={(v) => update({ dose: v })}
              placeholder={t('acct.medDosePlaceholder')}
              accessibilityLabel={t('acct.medDose')}
              autoCorrect={false}
            />
          </Field>
          <Field label={t('acct.medHowOften')}>
            <ListSection>
              <ChoiceRow label={t('acct.medDaily')} description={t('acct.medDailyDesc')} selected={!form.asNeeded} onPress={() => update({ asNeeded: false })} />
              <ChoiceRow label={t('acct.medAsNeeded')} description={t('acct.medAsNeededDesc')} selected={form.asNeeded} onPress={() => update({ asNeeded: true })} />
            </ListSection>
          </Field>
          {!form.asNeeded ? (
            <Field label={t('acct.medTimes')} help={t('acct.medTimesHelp')}>
              {form.times.map((time, i) => (
                <View key={i} style={styles.timeRow}>
                  <View style={styles.flex}>
                    <MenuPicker
                      options={timeOptions}
                      value={time}
                      onChange={(v) => setTime(i, v)}
                      placeholder={t('acct.medPickTime')}
                    />
                  </View>
                  {form.times.length > 1 ? (
                    <Pressable
                      onPress={() => removeTime(i)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={t('acct.medRemoveTime', { time: fmtClock(time) })}
                      style={styles.iconBtn}
                    >
                      <Ionicons name="remove-circle-outline" size={24} color={iOS.secondaryLabel} />
                    </Pressable>
                  ) : null}
                </View>
              ))}
              {form.times.length < MAX_TIMES ? (
                <Button variant="plain" size="sm" onPress={addTime}>{t('acct.medAddTime')}</Button>
              ) : null}
            </Field>
          ) : null}
          {error ? (
            <View accessibilityLiveRegion="polite">
              <AppText variant="callout" color={theme.status.redText} style={styles.error}>{error}</AppText>
            </View>
          ) : null}
          <View style={styles.formActions}>
            {meds.length > 0 ? (
              <View style={styles.flex}><Button variant="plain" onPress={closeForm} fullWidth>{t('acct.cancel')}</Button></View>
            ) : null}
            <View style={styles.flex}><Button variant="tinted" onPress={review} fullWidth>{t('acct.medReview')}</Button></View>
          </View>
        </Card>
      ) : null}

      {form && reviewing ? (
        <Card style={styles.block}>
          <AppText variant="headline">{t('acct.medConfirmTitle')}</AppText>
          <AppText variant="callout" color={iOS.secondaryLabel} style={styles.mt4}>{t('acct.medConfirmBody')}</AppText>
          <View style={styles.summary}>
            <SummaryLine label={t('acct.medName')} value={form.name.trim()} />
            <SummaryLine label={t('acct.medDose')} value={form.dose.trim() || t('acct.notSet')} />
            <SummaryLine label={t('acct.medWhen')} value={medSchedule(form)} />
            <SummaryLine label={t('acct.medDuration')} value={form.asNeeded ? t('acct.medDurationAsNeeded') : t('acct.medDurationOngoing')} />
          </View>
          <View style={styles.formActions}>
            <View style={styles.flex}><Button variant="plain" onPress={() => setReviewing(false)} fullWidth>{t('acct.edit')}</Button></View>
            <View style={styles.flex}><Button onPress={confirm} fullWidth>{t('acct.medConfirm')}</Button></View>
          </View>
        </Card>
      ) : null}

      {!form ? (
        <Button variant="tinted" icon="plus" onPress={openForm} fullWidth>
          {meds.length > 0 ? t('acct.medAddAnother') : t('acct.medAdd')}
        </Button>
      ) : null}
    </View>
  )
}

function SummaryLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryLine}>
      <AppText variant="callout" color={iOS.secondaryLabel}>{label}</AppText>
      <AppText variant="body" weight="600">{value}</AppText>
    </View>
  )
}

const styles = StyleSheet.create({
  block: { marginBottom: 16 },
  flex: { flex: 1 },
  gap12: { width: 12 },
  medRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, minHeight: TOUCH.min },
  iconBtn: { minWidth: TOUCH.min, minHeight: TOUCH.min, alignItems: 'center', justifyContent: 'center' },
  formTitle: { marginBottom: 16 },
  timeRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, gap: 4 },
  error: { marginBottom: 8 },
  formActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  mt4: { marginTop: 4 },
  summary: { marginVertical: 16, gap: 10 },
  summaryLine: { gap: 2 },
})

export default MedicationQuickAdd
