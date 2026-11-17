/**
 * Profile → Privacy & Settings: data permissions (PDPL consents), the
 * privacy policy, appearance, the account itself (email, account type,
 * password) and data & support (FHIR export, diagnostics, updates, version).
 */
import React, { useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { ListSection, Row, Input, FullScreenDialog, AppText } from '../../ui'
import { ConsentCard } from '../../patient'
import { SupportCard } from '../../common'
import { ThemePicker } from '../../common/ThemePicker'
import { EditDialog } from '../EditDialog'
import { useAuthStore } from '../../../stores/authStore'
import { supabase } from '../../../lib/supabase'
import { notify } from '../../../lib/account/notify'
import { PRIVACY_POLICY } from '../../../constants/privacy'
import { t } from '../../../lib/i18n'

export function PrivacySection() {
  const { profile, patient } = useAuthStore()
  const [policyOpen, setPolicyOpen] = useState(false)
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
        <Row label={t('acct.privacyPolicy')} icon="document-text-outline" onPress={() => setPolicyOpen(true)} />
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

      <FullScreenDialog open={policyOpen} onClose={() => setPolicyOpen(false)} title={t('acct.privacyPolicy')}>
        <View style={styles.policy}>
          <AppText variant="body" selectable>{PRIVACY_POLICY}</AppText>
        </View>
      </FullScreenDialog>
    </View>
  )
}

const styles = StyleSheet.create({
  gap: { marginTop: 28 },
  fields: { gap: 16 },
  policy: { padding: 16, paddingBottom: 40 },
})

export default PrivacySection
