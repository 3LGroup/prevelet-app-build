/**
 * Profile → Healthcare Information: health insurance (the shared
 * InsurancePicker) and the hospitals the person follows with.
 */
import React, { useMemo, useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { ListSection, Row, Button, FullScreenDialog, AppText, iOS } from '../../ui'
import { InsurancePicker } from '../../common'
import { HospitalPicker } from '../HospitalPicker'
import { useAuthStore } from '../../../stores/authStore'
import { saveProfile, savePatient } from '../../../lib/account/save'
import { useHospitalOptions } from '../../../lib/account/refData'
import { insuranceLabel } from '../../../constants/insurance'
import { IS_RTL, t } from '../../../lib/i18n'

export function HealthcareSection() {
  const { profile, patient } = useAuthStore()
  const [insuranceOpen, setInsuranceOpen] = useState(false)
  const [hospitalsOpen, setHospitalsOpen] = useState(false)
  const [draft, setDraft] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const { items } = useHospitalOptions()

  // Show Arabic hospital names in Arabic when we have them.
  const display = useMemo(() => {
    const ar = new Map(items.map((h) => [h.name, h.name_ar]))
    return (name: string) => (IS_RTL && ar.get(name)) || name
  }, [items])

  const hospitals = patient?.preferred_hospitals ?? []

  const saveInsurance = async (provider: string, other: string | null) => {
    const ok = await saveProfile({ insurance_provider: provider, insurance_provider_other: provider === 'other' ? other : null })
    if (ok) setInsuranceOpen(false)
  }

  const saveHospitals = async () => {
    setSaving(true)
    const ok = await savePatient({ preferred_hospitals: draft })
    setSaving(false)
    if (ok) setHospitalsOpen(false)
  }

  return (
    <View>
      <ListSection header={t('acct.insurance')} footer={t('acct.insuranceFooter')}>
        <Row
          label={t('acct.healthInsurance')}
          icon="shield-checkmark-outline"
          value={profile?.insurance_provider ? insuranceLabel(profile.insurance_provider, profile.insurance_provider_other) : t('acct.notSet')}
          onPress={() => setInsuranceOpen(true)}
        />
      </ListSection>

      <ListSection header={t('acct.hospitals')} style={styles.gap}>
        {hospitals.length === 0
          ? <Row label={t('acct.noHospitals')} accessory="none" />
          : hospitals.map((h) => <Row key={h} label={display(h)} icon="business-outline" accessory="none" />)}
        <Row
          label={t('acct.editHospitals')}
          icon="create-outline"
          onPress={() => { setDraft(hospitals); setHospitalsOpen(true) }}
        />
      </ListSection>

      <InsurancePicker
        visible={insuranceOpen}
        provider={profile?.insurance_provider ?? null}
        other={profile?.insurance_provider_other ?? null}
        onCancel={() => setInsuranceOpen(false)}
        onSave={saveInsurance}
      />

      <FullScreenDialog open={hospitalsOpen} onClose={() => setHospitalsOpen(false)} title={t('acct.hospitals')}>
        <View style={styles.sheet}>
          <AppText variant="callout" color={iOS.secondaryLabel} style={styles.sheetIntro}>{t('acct.hospitalsIntro')}</AppText>
          <HospitalPicker selected={draft} onChange={setDraft} />
          <Button onPress={saveHospitals} loading={saving} fullWidth>{t('acct.saveList')}</Button>
        </View>
      </FullScreenDialog>
    </View>
  )
}

const styles = StyleSheet.create({
  gap: { marginTop: 28 },
  sheet: { padding: 16, paddingBottom: 40 },
  sheetIntro: { marginBottom: 16 },
})

export default HealthcareSection
