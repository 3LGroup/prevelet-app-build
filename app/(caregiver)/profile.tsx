import React, { useState } from 'react'
import { View, ScrollView, Alert, Platform, Switch, Linking, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import {
  Screen,
  ListSection,
  Row,
  Button,
  Input,
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogContent,
  DialogFooter,
  AppText,
  Title2,
  Body,
  Footnote,
  SecondaryText,
  iOS,
} from '../../components/ui'
import { AccessibilityCard, FeedbackCard, SupportCard, InsurancePicker } from '../../components/common'
import { insuranceLabel } from '../../constants/insurance'
import { PRIVACY_POLICY } from '../../constants/privacy'
import { useSettingsStore } from '../../stores/settingsStore'
import { useAuthStore } from '../../stores/authStore'
import { PHONE_VERIFY_ENABLED } from '../../lib/phone'
import { router } from 'expo-router'
import { supabase } from '../../lib/supabase'
import { startMyHealth } from '../../lib/my-health'
import { GradientFill } from '../../components/ui/GradientFill'
import { SHADOW } from '../../constants/design'
import { ThemePicker } from '../../components/common/ThemePicker'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'

export default function SettingsScreen() {
  const { profile, patient: ownRecord, signOut, fetchProfile, user } = useAuthStore()
  const [startingHealth, setStartingHealth] = useState(false)
  const openMyHealth = async () => {
    if (startingHealth) return
    setStartingHealth(true)
    const res = await startMyHealth() // AuthGuard then routes to setup or My Health
    setStartingHealth(false)
    if (!res.ok) {
      const m = t('acct.switchFailed')
      if (Platform.OS === 'web') window.alert(m); else Alert.alert(t('acct.startMyHealth'), m)
    }
  }

  // Dialog states
  const [showEditProfile, setShowEditProfile] = useState(false)
  const [showChangePassword, setShowChangePassword] = useState(false)
  const [showEmailSettings, setShowEmailSettings] = useState(false)
  const [newEmail, setNewEmail] = useState('')
  const [emailMsg, setEmailMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [emailSaving, setEmailSaving] = useState(false)
  const [showNotificationSettings, setShowNotificationSettings] = useState(false)
  const [showHelpFAQ, setShowHelpFAQ] = useState(false)
  const [showContactSupport, setShowContactSupport] = useState(false)
  const [showTerms, setShowTerms] = useState(false)
  const [showPrivacy, setShowPrivacy] = useState(false)
  const [showInsurance, setShowInsurance] = useState(false)

  const saveInsurance = async (provider: string, other: string | null) => {
    if (!profile) return
    await supabase.from('profiles').update({ insurance_provider: provider, insurance_provider_other: other }).eq('id', profile.id)
    setShowInsurance(false)
    await fetchProfile()
  }

  // Form states
  const [editName, setEditName] = useState(profile?.name || '')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Notification preferences — saved on this device (stores/settingsStore).
  const { notifPush: pushEnabled, notifSound: soundEnabled, notifHigh: highAlerts, notifMedium: mediumAlerts, notifLow: lowAlerts, setNotif } = useSettingsStore()
  const setPushEnabled = (v: boolean) => setNotif({ notifPush: v })
  const setSoundEnabled = (v: boolean) => setNotif({ notifSound: v })
  const setHighAlerts = (v: boolean) => setNotif({ notifHigh: v })
  const setMediumAlerts = (v: boolean) => setNotif({ notifMedium: v })
  const setLowAlerts = (v: boolean) => setNotif({ notifLow: v })

  const handleSignOut = () => {
    if (Platform.OS === 'web') {
      if (window.confirm(t('cg.signOutConfirm'))) {
        signOut()
      }
    } else {
      Alert.alert(
        t('cg.signOut'),
        t('cg.signOutConfirm'),
        [
          { text: t('cg.cancel'), style: 'cancel' },
          { text: t('cg.signOut'), style: 'destructive', onPress: signOut },
        ]
      )
    }
  }

  const handleUpdateProfile = async () => {
    if (!editName.trim()) {
      setError(t('cg.nameEmpty'))
      return
    }

    setLoading(true)
    setError('')

    try {
      const { error: updateError } = await supabase
        .from('profiles')
        .update({ name: editName.trim() })
        .eq('id', profile?.id)

      if (updateError) throw updateError

      await fetchProfile()
      setShowEditProfile(false)

      if (Platform.OS === 'web') {
        window.alert(t('cg.profileUpdated'))
      } else {
        Alert.alert(t('cg.success'), t('cg.profileUpdated'))
      }
    } catch (err: any) {
      setError(err.message || t('cg.profileUpdateFailed'))
    } finally {
      setLoading(false)
    }
  }

  const handleChangePassword = async () => {
    if (!newPassword || !confirmPassword) {
      setError(t('cg.fillAllFields'))
      return
    }

    if (newPassword.length < 6) {
      setError(t('cg.passwordMinLength'))
      return
    }

    if (newPassword !== confirmPassword) {
      setError(t('cg.passwordsMismatch'))
      return
    }

    setLoading(true)
    setError('')

    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword
      })

      if (updateError) throw updateError

      setShowChangePassword(false)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')

      if (Platform.OS === 'web') {
        window.alert(t('cg.passwordChanged'))
      } else {
        Alert.alert(t('cg.success'), t('cg.passwordChanged'))
      }
    } catch (err: any) {
      setError(err.message || t('cg.passwordChangeFailed'))
    } finally {
      setLoading(false)
    }
  }

  const handleContactSupport = () => {
    const email = 'support@prevelet.com'
    const subject = t('cg.supportEmailSubject')
    const mailtoUrl = `mailto:${email}?subject=${encodeURIComponent(subject)}`

    Linking.openURL(mailtoUrl).catch(() => {
      if (Platform.OS === 'web') {
        window.alert(t('cg.emailUsAt', { email }))
      } else {
        Alert.alert(t('cg.contactSupport'), t('cg.emailUsAt', { email }))
      }
    })
  }

  type SettingsSection = { title: string; items: { icon: string; label: string; action: () => void }[] }

  // High-value groups, shown right after profile identity: account details, then
  // notification/alert preferences (what a caregiver needs to touch most often).
  const primarySections: SettingsSection[] = [
    {
      title: t('cg.account'),
      items: [
        { icon: 'person', label: t('cg.editProfile'), action: () => {
          setEditName(profile?.name || '')
          setError('')
          setShowEditProfile(true)
        }},
        { icon: 'key', label: t('cg.changePassword'), action: () => {
          setCurrentPassword('')
          setNewPassword('')
          setConfirmPassword('')
          setError('')
          setShowChangePassword(true)
        }},
        { icon: 'mail', label: t('cg.emailSettings'), action: () => setShowEmailSettings(true) },
        ...(PHONE_VERIFY_ENABLED && !user?.phoneConfirmed
          ? [{ icon: 'call', label: t('auth.verifyPhoneRow'), action: () => router.push('/onboarding/phone?from=profile' as any) }]
          : []),
        { icon: 'shield-checkmark', label: t('cg.insurance'), action: () => setShowInsurance(true) },
      ],
    },
    {
      title: t('cg.notifications'),
      items: [
        { icon: 'notifications', label: t('cg.notificationSettings'), action: () => setShowNotificationSettings(true) },
      ],
    },
  ]

  // Low-value tail: support & legal reference material. Kept as a single group (as
  // originally grouped) but demoted below accessibility, and rendered near the very
  // bottom of the page alongside feedback, diagnostics, app version and sign out.
  const secondarySections: SettingsSection[] = [
    {
      title: t('cg.support'),
      items: [
        { icon: 'help-circle', label: t('cg.helpFaq'), action: () => setShowHelpFAQ(true) },
        { icon: 'chatbubble', label: t('cg.contactSupport'), action: handleContactSupport },
        { icon: 'document-text', label: t('cg.termsOfService'), action: () => setShowTerms(true) },
        { icon: 'shield-checkmark', label: t('cg.privacyPolicy'), action: () => setShowPrivacy(true) },
      ],
    },
  ]

  const renderSection = (section: SettingsSection) => (
    <View key={section.title} className="mt-7">
      <ListSection header={section.title}>
        {section.items.map((item) => (
          <Row
            key={item.label}
            label={item.label}
            icon={item.icon as any}
            onPress={item.action}
          />
        ))}
      </ListSection>
    </View>
  )

  return (
    <Screen title={t('tab_profile')} maxWidth={760}>
      {/* Profile Header */}
      <View className="items-center pt-2 pb-2">
        <View
          className="w-24 h-24 rounded-full items-center justify-center mb-4"
          style={{ backgroundColor: iOS.navy, overflow: 'hidden', ...SHADOW.control }}
        >
          <GradientFill kind="identity" radius={999} />
          <AppText variant="largeTitle" color={theme.text.onTint}>
            {profile?.name?.[0]?.toUpperCase() || '?'}
          </AppText>
        </View>
        <Title2>{profile?.name || t('cg.caregiver')}</Title2>
        <SecondaryText style={{ marginTop: 2 }}>{profile?.email}</SecondaryText>
        <View style={styles.rolePill}>
          <Footnote weight="600" color={iOS.secondaryLabel}>{t('cg.caregiver')}</Footnote>
        </View>
      </View>

      {/* High-value: account identity, then notification/alert preferences */}
      {primarySections.map(renderSection)}

      {/* File 02 §12: the same account can monitor its own health too. */}
      <View className="mt-7">
        <ListSection header={t('acct.myHealthHeader')} footer={t('acct.startMyHealthSub')}>
          <Row
            label={ownRecord ? t('acct.switchToHealth') : t('acct.startMyHealth')}
            icon="heart-outline"
            onPress={openMyHealth}
          />
        </ListSection>
      </View>

      {/* Accessibility & language — still a frequently-used preference, so it stays
          above the low-value tail below */}
      <View className="mt-7">
        <AccessibilityCard />
      </View>

      {/* --- Low-value tail: support/legal reference, feedback, diagnostics, app
          version, and sign out — demoted to the bottom since these are needed far
          less often than identity/notification/accessibility settings above. --- */}
      {secondarySections.map(renderSection)}

      {/* Feedback & survey */}
      <View className="mt-7">
        <FeedbackCard />
      </View>

      {/* Diagnostics & updates */}
      <View className="mt-7">
        <SupportCard />
      </View>

      {/* App Info */}
      <View className="mt-7 items-center">
        <Footnote color={iOS.secondaryLabel}>Prevelet Mobile</Footnote>
        <Footnote color={iOS.secondaryLabel}>{t('cg.version', { version: '1.0.0' })}</Footnote>
      </View>

      {/* Appearance — Prevelet or Classic */}
      <View style={{ marginTop: 28 }}>
        <ThemePicker />
      </View>

      {/* Sign Out — last: lowest-frequency, most consequential action */}
      <View className="mt-7">
        <ListSection>
          <Row
            label={t('cg.signOut')}
            icon="log-out-outline"
            iconColor={iOS.red}
            destructive
            accessory="none"
            onPress={handleSignOut}
          />
        </ListSection>
      </View>

      {/* Edit Profile Dialog */}
      <Dialog open={showEditProfile} onClose={() => setShowEditProfile(false)}>
        <DialogHeader onClose={() => setShowEditProfile(false)}>
          <DialogTitle>{t('cg.editProfile')}</DialogTitle>
        </DialogHeader>
        <DialogContent>
          <Input
            label={t('cg.name')}
            value={editName}
            onChangeText={setEditName}
            placeholder={t('cg.enterYourName')}
            error={error}
          />
        </DialogContent>
        <DialogFooter>
          <Button variant="ghost" onPress={() => setShowEditProfile(false)}>
            {t('cg.cancel')}
          </Button>
          <Button onPress={handleUpdateProfile} loading={loading}>
            {t('cg.save')}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Change Password Dialog */}
      <Dialog open={showChangePassword} onClose={() => setShowChangePassword(false)}>
        <DialogHeader onClose={() => setShowChangePassword(false)}>
          <DialogTitle>{t('cg.changePassword')}</DialogTitle>
        </DialogHeader>
        <DialogContent>
          <View className="gap-4">
            <Input
              label={t('cg.newPassword')}
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder={t('cg.enterNewPassword')}
              secureTextEntry
            />
            <Input
              label={t('cg.confirmPassword')}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder={t('cg.confirmNewPassword')}
              secureTextEntry
              error={error}
            />
          </View>
        </DialogContent>
        <DialogFooter>
          <Button variant="ghost" onPress={() => setShowChangePassword(false)}>
            {t('cg.cancel')}
          </Button>
          <Button onPress={handleChangePassword} loading={loading}>
            {t('cg.changePassword')}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Email Settings Dialog */}
      <Dialog open={showEmailSettings} onClose={() => setShowEmailSettings(false)}>
        <DialogHeader onClose={() => setShowEmailSettings(false)}>
          <DialogTitle>{t('cg.emailSettings')}</DialogTitle>
        </DialogHeader>
        <DialogContent>
          <View style={{ backgroundColor: iOS.fillSecondary, borderRadius: 14, padding: 16, marginBottom: 16 }}>
            <Footnote color={iOS.secondaryLabel} style={{ marginBottom: 2 }}>{t('cg.currentEmail')}</Footnote>
            <Body weight="500">{profile?.email}</Body>
          </View>
          {/* Supabase emails a confirmation link to the new address; the
              change takes effect once it's opened. */}
          <Input
            label={t('cg.newEmail')}
            value={newEmail}
            onChangeText={(v) => { setNewEmail(v); setEmailMsg(null) }}
            placeholder={t('cg.newEmailPlaceholder')}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />
          {emailMsg ? (
            <Footnote color={emailMsg.ok ? iOS.green : iOS.red} style={{ marginTop: 8 }}>{emailMsg.text}</Footnote>
          ) : (
            <Footnote color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{t('cg.changeEmailHint')}</Footnote>
          )}
        </DialogContent>
        <DialogFooter>
          <Button variant="ghost" onPress={() => { setShowEmailSettings(false); setNewEmail(''); setEmailMsg(null) }}>
            {t('cg.close')}
          </Button>
          <Button
            loading={emailSaving}
            disabled={!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail.trim()) || newEmail.trim() === profile?.email}
            onPress={async () => {
              setEmailSaving(true)
              const { error: e } = await supabase.auth.updateUser({ email: newEmail.trim() })
              setEmailSaving(false)
              setEmailMsg(e ? { ok: false, text: e.message } : { ok: true, text: t('cg.emailChangeSent', { email: newEmail.trim() }) })
            }}
          >
            {t('cg.changeEmail')}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Notification Settings Dialog */}
      <Dialog open={showNotificationSettings} onClose={() => setShowNotificationSettings(false)}>
        <DialogHeader onClose={() => setShowNotificationSettings(false)}>
          <DialogTitle>{t('cg.notificationSettings')}</DialogTitle>
        </DialogHeader>
        <DialogContent>
          <View className="gap-4">
            <View className="flex-row items-center justify-between py-2">
              <View className="flex-1">
                <Body weight="500">{t('cg.pushNotifications')}</Body>
                <Footnote color={iOS.secondaryLabel}>{t('cg.pushNotificationsDesc')}</Footnote>
              </View>
              <Switch
                accessibilityLabel={t('cg.pushNotifications')}
                value={pushEnabled}
                onValueChange={setPushEnabled}
                trackColor={{ false: iOS.fill, true: iOS.tint }}
                thumbColor={theme.surface.solid}
              />
            </View>

            <View className="flex-row items-center justify-between py-2">
              <View className="flex-1">
                <Body weight="500">{t('cg.alertSounds')}</Body>
                <Footnote color={iOS.secondaryLabel}>{t('cg.alertSoundsDesc')}</Footnote>
              </View>
              <Switch
                accessibilityLabel={t('cg.alertSounds')}
                value={soundEnabled}
                onValueChange={setSoundEnabled}
                trackColor={{ false: iOS.fill, true: iOS.tint }}
                thumbColor={theme.surface.solid}
              />
            </View>

            <View className="pt-4 mt-2" style={{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator }}>
              <Body weight="600" style={{ marginBottom: 10 }}>{t('cg.alertTypes')}</Body>

              <View className="flex-row items-center justify-between py-2">
                <Body>{t('cg.highPriorityAlerts')}</Body>
                <Switch
                  accessibilityLabel={t('cg.highPriorityAlerts')}
                  value={highAlerts}
                  onValueChange={setHighAlerts}
                  trackColor={{ false: iOS.fill, true: iOS.red }}
                  thumbColor={theme.surface.solid}
                />
              </View>

              <View className="flex-row items-center justify-between py-2">
                <Body>{t('cg.mediumPriorityAlerts')}</Body>
                <Switch
                  accessibilityLabel={t('cg.mediumPriorityAlerts')}
                  value={mediumAlerts}
                  onValueChange={setMediumAlerts}
                  trackColor={{ false: iOS.fill, true: iOS.amber }}
                  thumbColor={theme.surface.solid}
                />
              </View>

              <View className="flex-row items-center justify-between py-2">
                <Body>{t('cg.lowPriorityAlerts')}</Body>
                <Switch
                  accessibilityLabel={t('cg.lowPriorityAlerts')}
                  value={lowAlerts}
                  onValueChange={setLowAlerts}
                  trackColor={{ false: iOS.fill, true: iOS.green }}
                  thumbColor={theme.surface.solid}
                />
              </View>
            </View>
          </View>
        </DialogContent>
        <DialogFooter>
          <Button onPress={() => setShowNotificationSettings(false)}>
            {t('cg.done')}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Help & FAQ Dialog */}
      <Dialog open={showHelpFAQ} onClose={() => setShowHelpFAQ(false)}>
        <DialogHeader onClose={() => setShowHelpFAQ(false)}>
          <DialogTitle>{t('cg.helpFaq')}</DialogTitle>
        </DialogHeader>
        <DialogContent>
          <ScrollView className="max-h-80">
            <View className="gap-4">
              <View>
                <Body weight="600" style={{ marginBottom: 2 }}>{t('cg.faqAddPatientQ')}</Body>
                <Footnote color={iOS.secondaryLabel}>
                  {t('cg.faqAddPatientA')}
                </Footnote>
              </View>

              <View>
                <Body weight="600" style={{ marginBottom: 2 }}>{t('cg.faqRiskLevelsQ')}</Body>
                <Footnote color={iOS.secondaryLabel}>
                  {t('cg.faqRiskLevelsA')}
                </Footnote>
              </View>

              <View>
                <Body weight="600" style={{ marginBottom: 2 }}>{t('cg.faqAcknowledgeQ')}</Body>
                <Footnote color={iOS.secondaryLabel}>
                  {t('cg.faqAcknowledgeA')}
                </Footnote>
              </View>

              <View>
                <Body weight="600" style={{ marginBottom: 2 }}>{t('cg.faqMedicationsQ')}</Body>
                <Footnote color={iOS.secondaryLabel}>
                  {t('cg.faqMedicationsA')}
                </Footnote>
              </View>

              <View>
                <Body weight="600" style={{ marginBottom: 2 }}>{t('cg.faqHelpRequestQ')}</Body>
                <Footnote color={iOS.secondaryLabel}>
                  {t('cg.faqHelpRequestA')}
                </Footnote>
              </View>
            </View>
          </ScrollView>
        </DialogContent>
        <DialogFooter>
          <Button onPress={() => setShowHelpFAQ(false)}>
            {t('cg.close')}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Terms of Service Dialog */}
      <Dialog open={showTerms} onClose={() => setShowTerms(false)}>
        <DialogHeader onClose={() => setShowTerms(false)}>
          <DialogTitle>{t('cg.termsOfService')}</DialogTitle>
        </DialogHeader>
        <DialogContent>
          <ScrollView className="max-h-80">
            <Footnote color={iOS.secondaryLabel} style={{ marginBottom: 16 }}>{t('cg.termsLastUpdated')}</Footnote>

            <Body weight="600" style={{ marginBottom: 8 }}>{t('cg.terms1Title')}</Body>
            <Footnote color={iOS.secondaryLabel} style={{ marginBottom: 16 }}>
              {t('cg.terms1Body')}
            </Footnote>

            <Body weight="600" style={{ marginBottom: 8 }}>{t('cg.terms2Title')}</Body>
            <Footnote color={iOS.secondaryLabel} style={{ marginBottom: 16 }}>
              {t('cg.terms2Body')}
            </Footnote>

            <Body weight="600" style={{ marginBottom: 8 }}>{t('cg.terms3Title')}</Body>
            <Footnote color={iOS.secondaryLabel} style={{ marginBottom: 16 }}>
              {t('cg.terms3Body')}
            </Footnote>

            <Body weight="600" style={{ marginBottom: 8 }}>{t('cg.terms4Title')}</Body>
            <Footnote color={iOS.secondaryLabel} style={{ marginBottom: 16 }}>
              {t('cg.terms4Body')}
            </Footnote>
          </ScrollView>
        </DialogContent>
        <DialogFooter>
          <Button onPress={() => setShowTerms(false)}>
            {t('cg.close')}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Insurance picker (shared with onboarding) */}
      <InsurancePicker
        visible={showInsurance}
        provider={profile?.insurance_provider ?? null}
        other={profile?.insurance_provider_other ?? null}
        onCancel={() => setShowInsurance(false)}
        onSave={saveInsurance}
      />

      {/* Privacy Policy Dialog */}
      <Dialog open={showPrivacy} onClose={() => setShowPrivacy(false)}>
        <DialogHeader onClose={() => setShowPrivacy(false)}>
          <DialogTitle>{t('cg.privacyPolicy')}</DialogTitle>
        </DialogHeader>
        <DialogContent>
          <ScrollView className="max-h-80">
            <Body style={{ lineHeight: 22 }}>{PRIVACY_POLICY}</Body>
          </ScrollView>
        </DialogContent>
        <DialogFooter>
          <Button onPress={() => setShowPrivacy(false)}>
            {t('cg.close')}
          </Button>
        </DialogFooter>
      </Dialog>
    </Screen>
  )
}

const styles = StyleSheet.create({
  rolePill: {
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: iOS.fill,
  },
})
