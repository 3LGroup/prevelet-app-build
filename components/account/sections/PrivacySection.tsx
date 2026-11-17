/**
 * Profile → Privacy & Settings: data permissions (PDPL consents), the
 * privacy policy, appearance, the account itself (email, account type,
 * password) and data & support (FHIR export, diagnostics, updates, version).
 */
import React, { useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { ListSection, Row, Input } from '../../ui'
import { ConsentCard } from '../../patient'
import { SupportCard } from '../../common'
import { ThemePicker } from '../../common/ThemePicker'
import { EditDialog } from '../EditDialog'
import { useAuthStore } from '../../../stores/authStore'
import { supabase } from '../../../lib/supabase'
import { notify } from '../../../lib/account/notify'
import { openTerms, openPrivacy } from '../../../lib/legal'
import { t } from '../../../lib/i18n'

export function PrivacySection() {
  const { profile, patient } = useAuthStore()
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')

  const changePassword = async (): Promise<string | null> => {
    if (!password || !confirm) return t('acct.passwordFillAll')
    if (password.length < 6) return t('acct.passwordTooShort')
    if (password !== confirm) return t('acct.passwordMismatch')
    const { error } = await supabase.auth.updateUser({ password })
    if (error) {
      console.warn('[account] password change failed:', error.message)
      return t('acct.passwordChangeFailed')
    }
    setPassword('')
    setConfirm('')
    notify(t('acct.passwordChanged'))
    return null
  }

  return (
    <View>
      <ConsentCard />

      <ListSection style={styles.gap}>
        {/* The two documents open as their own pages (lib/legal.ts), not long text here. */}
        <Row label={t('acct.legalTerms')} icon="document-text-outline" onPress={openTerms} />
        <Row label={t('acct.legalPrivacy')} icon="shield-checkmark-outline" onPress={openPrivacy} />
      </ListSection>

      <View style={styles.gap}>
        <ThemePicker />
      </View>

      <ListSection header={t('acct.account')} style={styles.gap}>
        <Row label={t('acct.email')} value={profile?.email ?? t('acct.notSet')} accessory="none" />
        <Row label={t('acct.accountType')} value={profile?.role === 'caregiver' ? t('acct.roleCaregiver') : t('acct.rolePatient')} accessory="none" />
        <Row
          label={t('acct.changePassword')}
          icon="key-outline"
          onPress={() => { setPassword(''); setConfirm(''); setPasswordOpen(true) }}
        />
      </ListSection>

      <View style={styles.gap}>
        <SupportCard patientId={patient?.id} />
      </View>

      <EditDialog
        open={passwordOpen}
        title={t('acct.changePassword')}
        onClose={() => setPasswordOpen(false)}
        onSave={changePassword}
        saveLabel={t('acct.changePassword')}
      >
        <View style={styles.fields}>
          <Input
            label={t('acct.newPassword')}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
          />
          <Input
            label={t('acct.confirmPassword')}
            value={confirm}
            onChangeText={setConfirm}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
          />
        </View>
      </EditDialog>

    </View>
  )
}

const styles = StyleSheet.create({
  gap: { marginTop: 28 },
  fields: { gap: 16 },
})

export default PrivacySection
