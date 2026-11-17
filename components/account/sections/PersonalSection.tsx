/**
 * Profile → Personal Information: legal name, preferred name, date of birth,
 * gender, height and weight. One row per item; tapping opens a small dialog
 * that edits just that item, validates it and saves it.
 */
import React, { useCallback, useEffect, useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { ListSection, Row, Input, DateWheel, NumberWheel, OptionalNumberWheel } from '../../ui'
import { EditDialog } from '../EditDialog'
import { ChoiceDialog } from '../ChoiceDialog'
import { useAuthStore } from '../../../stores/authStore'
import { saveProfile, savePatient, loadBodyMeasures, saveHeight, saveWeight, type BodyMeasures } from '../../../lib/account/save'
import { genderChoices, genderLabel, type Gender } from '../../../lib/account/options'
import { localDateKey, parseDateKey } from '../../../lib/dates'
import { dobProblem, heightProblem, weightProblem, cleanName } from '../../../lib/account/validate'
import { fmtDate, t, tCount } from '../../../lib/i18n'

type Field = 'name' | 'preferred' | 'dob' | 'gender' | 'height' | 'weight' | null

export function PersonalSection() {
  const { profile, patient } = useAuthStore()
  const [measures, setMeasures] = useState<BodyMeasures>({ heightCm: null, weightKg: null })
  const [field, setField] = useState<Field>(null)

  // Drafts for the open dialog.
  const [text, setText] = useState('')
  const [dob, setDob] = useState<Date | null>(null)
  const [height, setHeight] = useState<number | null>(null)
  const [weight, setWeight] = useState<number | null>(null)

  const loadMeasures = useCallback(async () => {
    if (!patient?.id) return
    setMeasures(await loadBodyMeasures(patient.id))
  }, [patient?.id])
  useEffect(() => { loadMeasures() }, [loadMeasures])

  const open = (f: Exclude<Field, null>) => {
    if (f === 'name') setText(profile?.name ?? '')
    if (f === 'preferred') setText(profile?.preferred_name ?? '')
    if (f === 'dob') setDob(patient?.date_of_birth ? parseDateKey(patient.date_of_birth.slice(0, 10)) : null)
    if (f === 'height') setHeight(measures.heightCm)
    if (f === 'weight') setWeight(measures.weightKg)
    setField(f)
  }
  const close = () => setField(null)

  const dobValue = patient?.date_of_birth
    ? fmtDate(parseDateKey(patient.date_of_birth.slice(0, 10)), { day: 'numeric', month: 'long', year: 'numeric' })
    : t('acct.notSet')

  return (
    <View>
      <ListSection footer={t('acct.personalFooter')}>
        <Row label={t('acct.legalName')} value={profile?.name || t('acct.notSet')} onPress={() => open('name')} />
        <Row label={t('acct.preferredName')} value={profile?.preferred_name || t('acct.notSet')} onPress={() => open('preferred')} />
        <Row label={t('acct.dob')} value={dobValue} onPress={() => open('dob')} />
        <Row label={t('acct.gender')} value={genderLabel(patient?.gender)} onPress={() => open('gender')} />
        <Row
          label={t('acct.height')}
          value={measures.heightCm != null ? t('acct.cmValue', { n: measures.heightCm }) : t('acct.notSet')}
          onPress={() => open('height')}
        />
        <Row
          label={t('acct.weight')}
          value={measures.weightKg != null ? t('acct.kgValue', { n: measures.weightKg }) : t('acct.notSet')}
          onPress={() => open('weight')}
        />
      </ListSection>

      {/* Legal name */}
      <EditDialog
        open={field === 'name'}
        title={t('acct.legalName')}
        description={t('acct.legalNameHelp')}
        onClose={close}
        onSave={async () => {
          const v = cleanName(text)
          if (!v) return t('acct.nameRequired')
          if (v === profile?.name) return null
          return (await saveProfile({ name: v }, { quiet: true })) ? null : t('acct.saveFailedBody')
        }}
      >
        <Input value={text} onChangeText={setText} placeholder={t('acct.legalNamePlaceholder')}
          accessibilityLabel={t('acct.legalName')} autoCapitalize="words" textContentType="name" />
      </EditDialog>

      {/* Preferred name */}
      <EditDialog
        open={field === 'preferred'}
        title={t('acct.whatShouldWeCallYou')}
        description={t('acct.preferredNameHelp')}
        onClose={close}
        onSave={async () => {
          const v = cleanName(text)
          if ((v || null) === (profile?.preferred_name || null)) return null
          return (await saveProfile({ preferred_name: v || null }, { quiet: true })) ? null : t('acct.saveFailedBody')
        }}
      >
        <Input value={text} onChangeText={setText} placeholder={t('acct.preferredNamePlaceholder')}
          accessibilityLabel={t('acct.preferredName')} autoCapitalize="words" textContentType="nickname" />
      </EditDialog>

      {/* Date of birth */}
      <EditDialog
        open={field === 'dob'}
        title={t('acct.dob')}
        onClose={close}
        onSave={async () => {
          const problem = dobProblem(dob)
          if (problem) return problem
          const key = localDateKey(dob!)
          if (key === patient?.date_of_birth?.slice(0, 10)) return null
          return (await savePatient({ date_of_birth: key }, { recalcTier: true, quiet: true })) ? null : t('acct.saveFailedBody')
        }}
      >
        <DateWheel value={dob} onChange={setDob} />
      </EditDialog>

      {/* Gender */}
      <ChoiceDialog<Gender>
        open={field === 'gender'}
        title={t('acct.gender')}
        options={genderChoices()}
        value={(patient?.gender as Gender) ?? null}
        onClose={close}
        onSave={(v) => savePatient({ gender: v }, { quiet: true })}
      />

      {/* Height — optional; a wheel always shows a number, so it is opt-in */}
      <EditDialog
        open={field === 'height'}
        title={t('acct.height')}
        description={t('acct.heightHelp')}
        onClose={close}
        onSave={async () => {
          if (!patient?.id) return t('acct.noRecordBody')
          const problem = heightProblem(height)
          if (problem) return problem
          if (height === measures.heightCm) return null
          const ok = await saveHeight(patient.id, height)
          if (ok) await loadMeasures()
          return ok ? null : t('acct.saveFailedBody')
        }}
      >
        <OptionalNumberWheel
          value={height}
          onChange={setHeight}
          min={120} max={220} step={1} initial={165}
          unit={t('acct.unitCm')}
          addLabel={t('acct.addHeight')}
          clearLabel={t('acct.clearHeight')}
          accessibilityLabel={t('acct.height')}
        />
      </EditDialog>

      {/* Weight — the heart-failure baseline; a change also adds a trend point */}
      <EditDialog
        open={field === 'weight'}
        title={t('acct.weight')}
        description={t('acct.weightHelp')}
        onClose={close}
        onSave={async () => {
          if (!patient?.id) return t('acct.noRecordBody')
          const problem = weightProblem(weight)
          if (problem) return problem
          if (weight === measures.weightKg) return null
          const ok = await saveWeight(patient.id, weight!)
          if (ok) await loadMeasures()
          return ok ? null : t('acct.saveFailedBody')
        }}
      >
        <NumberWheel
          value={weight}
          onChange={setWeight}
          min={30} max={200} step={0.5} initial={70}
          unit={t('acct.unitKg')}
          accessibilityLabel={t('acct.weight')}
        />
      </EditDialog>
    </View>
  )
}

const styles = StyleSheet.create({
  gap: { marginTop: 28 },
})

export default PersonalSection
