/**
 * Role first (File 01 §02 step 0):
 *
 *   Welcome to Prevelet.                         [English | العربية]
 *   How will you use Prevelet?
 *     ( ) Monitor my health      → Individual (role 'patient') → patient-setup
 *     ( ) Care for someone       → Caregiver (role 'caregiver') → caregiver app
 *   [Health insurance]           caregiver path only (required there, as before;
 *                                the Individual answers it later, optionally)
 *   [✓] PDPL consent             required for everyone
 *   [ Continue ]
 *
 * The language can be changed here as well as on Welcome and in Profile.
 */
import React, { useState } from 'react'
import { View, Pressable, ScrollView, StyleSheet, Modal } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Button, Card, iOS, radius, Title2, Title3, Body, Subhead, AppText } from '../../components/ui'
import { ForwardChevron } from '../../components/ui'
import { PreveletLockup } from '../../components/brand/PreveletMark'
import { InsurancePicker } from '../../components/common'
import { LanguagePills } from '../../components/account/LanguageSwitch'
import { useAuthStore } from '../../stores/authStore'
import { supabase } from '../../lib/supabase'
import { insuranceLabel } from '../../constants/insurance'
import { CONSENT_SUMMARY, PRIVACY_POLICY, PRIVACY_POLICY_VERSION } from '../../constants/privacy'
import type { UserRole } from '../../types/database'
import { TOUCH, tintAlpha } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { confirmAction } from '../../lib/account/notify'
import { leaveOnboarding } from '../../lib/plans'

interface RoleOption {
  role: UserRole
  title: string
  description: string
  icon: keyof typeof Ionicons.glyphMap
}

const roleOptions: RoleOption[] = [
  { role: 'patient', title: t('acct.roleMonitorMyHealth'), description: t('acct.roleMonitorMyHealthDesc'), icon: 'heart-outline' },
  { role: 'caregiver', title: t('acct.roleCareForSomeone'), description: t('acct.roleCareForSomeoneDesc'), icon: 'people-outline' },
]

export default function OnboardingScreen() {
  const [selectedRole, setSelectedRole] = useState<UserRole | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { setRole, signOut, isLoading, user } = useAuthStore()

  // Insurance — asked here on the caregiver path only (required; 'none' is
  // a valid answer). The Individual answers it in setup step 5, optionally.
  const [insurance, setInsurance] = useState<string | null>(null)
  const [insuranceOther, setInsuranceOther] = useState<string | null>(null)
  const [showInsurance, setShowInsurance] = useState(false)
  const needsInsurance = selectedRole === 'caregiver'

  // PDPL consent (required before any health-data processing)
  const [consented, setConsented] = useState(false)
  const [showPolicy, setShowPolicy] = useState(false)

  const canContinue = !!selectedRole && consented && (!needsInsurance || !!insurance)

  const handleSignOut = async () => {
    const ok = await confirmAction({
      title: t('acct.signOutTitle'),
      message: t('acct.signOutOnboardingBody'),
      confirmLabel: t('acct.signOut'),
      destructive: true,
    })
    if (ok) await signOut()
  }

  const handleContinue = async () => {
    if (!canContinue || !selectedRole) return
    setError(null)
    setBusy(true)
    try {
      if (user) {
        if (needsInsurance) {
          const { error: insError } = await supabase.from('profiles').update({
            insurance_provider: insurance,
            insurance_provider_other: insurance === 'other' ? insuranceOther : null,
          }).eq('id', user.id)
          if (insError) {
            console.warn('[onboarding] insurance save failed:', insError.message)
            setError(t('acct.saveFailedBody'))
            return
          }
        }
        // Versioned PDPL consent — must be on record before role routing.
        const { error: consentError } = await supabase.from('consents').upsert(
          {
            profile_id: user.id,
            consent_type: 'pdpl_data_processing',
            granted: true,
            version: PRIVACY_POLICY_VERSION,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'profile_id,consent_type' },
        )
        if (consentError) {
          console.warn('[onboarding] consent save failed:', consentError.message)
          setError(t('acct.consentSaveFailed'))
          return
        }
      }

      const result = await setRole(selectedRole)
      if (result.error) {
        setError(result.error)
        return
      }
      if (selectedRole === 'patient') router.replace('/onboarding/patient-setup')
      else leaveOnboarding('/(caregiver)')
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.root}>
      {/* Header on her one warm canvas: no dark block (founder's handoff, 15 Nov
          2026, "Avoid dark headers"). Deep Indigo is for the words, not the ground. */}
      <SafeAreaView edges={['top']} style={{ backgroundColor: theme.brand.canvas }}>
        <View style={styles.hero}>
          <View style={styles.heroTop}>
            <PreveletLockup markSize={44} />
            <LanguagePills />
          </View>
          <Title2 color={theme.text.primary} style={{ marginTop: 20 }} accessibilityRole="header">
            {t('acct.welcomeToPrevelet')}
          </Title2>
        </View>
      </SafeAreaView>

      {/* Content sheet */}
      <View style={styles.sheet}>
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <View style={styles.container}>
            <View style={{ marginBottom: 20, paddingHorizontal: 4 }}>
              <Title3 accessibilityRole="header">{t('acct.howWillYouUse')}</Title3>
            </View>

            {error ? (
              <View style={styles.errorBanner} accessibilityLiveRegion="assertive">
                <Ionicons name="alert-circle-outline" size={20} color={iOS.red} />
                <Body style={{ flex: 1, marginStart: 10 }}>{error}</Body>
              </View>
            ) : null}

            {/* Role choice */}
            <View style={{ gap: 14, marginBottom: 24 }} accessibilityRole="radiogroup">
              {roleOptions.map((option) => {
                const isSelected = selectedRole === option.role
                return (
                  <Pressable
                    key={option.role}
                    onPress={() => setSelectedRole(option.role)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: isSelected }}
                    accessibilityLabel={`${option.title}. ${option.description}`}
                  >
                    <View style={[styles.selectRing, { borderColor: isSelected ? iOS.tint : 'transparent' }]}>
                      <Card>
                        <View style={styles.roleRow}>
                          <View style={[styles.roleIconTile, { backgroundColor: tintAlpha(isSelected ? 0.14 : 0.08) }]}>
                            <Ionicons name={option.icon} size={24} color={iOS.tint} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <AppText variant="headline">{option.title}</AppText>
                            <AppText variant="callout" color={iOS.secondaryLabel} style={{ marginTop: 2 }}>
                              {option.description}
                            </AppText>
                          </View>
                          <View style={[styles.radioDot, { backgroundColor: isSelected ? iOS.tint : iOS.fill }]}>
                            {isSelected && <Ionicons name="checkmark" size={16} color={theme.text.onTint} />}
                          </View>
                        </View>
                      </Card>
                    </View>
                  </Pressable>
                )
              })}
            </View>

            {/* Health insurance — caregiver path (required there) */}
            {needsInsurance ? (
              <View style={{ marginBottom: 14 }}>
                <Card>
                  <Pressable
                    onPress={() => setShowInsurance(true)}
                    accessibilityRole="button"
                    accessibilityLabel={t('acct.healthInsurance')}
                    style={styles.insuranceRow}
                  >
                    <View style={[styles.roleIconTile, { backgroundColor: theme.status.tealWash }]}>
                      <Ionicons name="shield-checkmark-outline" size={22} color={iOS.metric.meds} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Body weight="600">{t('acct.healthInsurance')}</Body>
                      <AppText variant="callout" color={insurance ? iOS.link : iOS.secondaryLabel} style={{ marginTop: 2 }}>
                        {insurance ? insuranceLabel(insurance, insuranceOther) : t('acct.chooseInsurance')}
                      </AppText>
                    </View>
                    <ForwardChevron size={18} color={iOS.quaternary} />
                  </Pressable>
                </Card>
              </View>
            ) : null}

            {/* PDPL consent (explicit, versioned; required to proceed) */}
            <View style={{ marginBottom: 24 }}>
              <Card>
                <AppText variant="callout" color={iOS.secondaryLabel}>{CONSENT_SUMMARY}</AppText>
                <Pressable
                  onPress={() => setShowPolicy(true)}
                  accessibilityRole="button"
                  style={styles.policyLink}
                >
                  <AppText variant="callout" weight="600" color={iOS.link}>{t('acct.readPrivacyPolicy')}</AppText>
                </Pressable>
                <Pressable
                  onPress={() => setConsented(!consented)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: consented }}
                  style={styles.consentRow}
                >
                  <View style={[styles.radioDot, { backgroundColor: consented ? iOS.tint : iOS.fill, marginStart: 0, marginEnd: 12 }]}>
                    {consented && <Ionicons name="checkmark" size={16} color={theme.text.onTint} />}
                  </View>
                  <Body style={{ flex: 1 }}>{t('acct.consentCheckbox')}</Body>
                </Pressable>
              </Card>
            </View>

            <Button onPress={handleContinue} disabled={!canContinue || isLoading || busy} loading={isLoading || busy} fullWidth>
              {t('acct.continue')}
            </Button>

            <View style={styles.signOutWrap}>
              <Pressable onPress={handleSignOut} accessibilityRole="button" style={styles.signOut}>
                <Body color={theme.status.redText} weight="500">{t('acct.signOut')}</Body>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </View>

      <InsurancePicker
        visible={showInsurance}
        provider={insurance}
        other={insuranceOther}
        onCancel={() => setShowInsurance(false)}
        onSave={(p, o) => { setInsurance(p); setInsuranceOther(o); setShowInsurance(false) }}
      />

      {/* Full privacy policy sheet */}
      <Modal visible={showPolicy} transparent animationType="slide" onRequestClose={() => setShowPolicy(false)}>
        <View style={styles.policyScrim}>
          <View style={styles.policySheet}>
            <View style={styles.policyHeader}>
              <Title3>{t('acct.privacyPolicy')}</Title3>
              <Pressable
                onPress={() => setShowPolicy(false)}
                hitSlop={10}
                style={styles.closeBtn}
                accessibilityRole="button"
                accessibilityLabel={t('acct.closePrivacyPolicy')}
              >
                <Ionicons name="close" size={24} color={iOS.secondaryLabel} />
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false}>
              <Body style={{ lineHeight: 24 }}>{PRIVACY_POLICY}</Body>
            </ScrollView>
            <View style={{ marginTop: 14 }}>
              <Button fullWidth onPress={() => { setConsented(true); setShowPolicy(false) }}>{t('acct.iAgree')}</Button>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.brand.canvas },
  hero: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 16 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  sheet: { flex: 1, backgroundColor: theme.brand.canvas },
  scrollContent: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 28, paddingBottom: 32 },
  container: { width: '100%', maxWidth: 480, alignSelf: 'center' },
  errorBanner: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: theme.status.alertRose, borderRadius: radius.row, padding: 14, marginBottom: 16,
  },
  selectRing: { borderRadius: radius.card + 2, borderWidth: 2, overflow: 'hidden' },
  roleRow: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH.min },
  roleIconTile: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginEnd: 14 },
  radioDot: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginStart: 8 },
  insuranceRow: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH.min },
  policyLink: { minHeight: TOUCH.min, justifyContent: 'center', alignSelf: 'flex-start' },
  consentRow: {
    flexDirection: 'row', alignItems: 'center', minHeight: TOUCH.min, marginTop: 6, paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator,
  },
  signOutWrap: { alignItems: 'center', marginTop: 24, marginBottom: 4 },
  signOut: { minHeight: TOUCH.min, justifyContent: 'center', paddingHorizontal: 12 },
  policyScrim: { flex: 1, backgroundColor: theme.surface.scrim, justifyContent: 'flex-end' },
  policySheet: { backgroundColor: iOS.groupedBg, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 34 },
  policyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  closeBtn: { minWidth: TOUCH.min, minHeight: TOUCH.min, alignItems: 'center', justifyContent: 'center' },
})
