/**
 * "We've updated our Terms of Use and Privacy Policy": shown once to accounts whose
 * saved agreement is older than LEGAL_VERSION (AuthGuard sends them here; demo
 * accounts skip it). Same box as sign-up, links to the two pages, Agree & Continue.
 */
import React, { useState } from 'react'
import { View, ScrollView, StyleSheet, Pressable } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { Button, Title2, Body } from '../../components/ui'
import { PreveletLockup } from '../../components/brand/PreveletMark'
import { LegalConsent } from '../../components/legal/LegalConsent'
import { useAuthStore } from '../../stores/authStore'
import { saveLegalAgreement } from '../../lib/legal'
import { confirmAction } from '../../lib/account/notify'
import { TOUCH } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'

export default function LegalAcceptScreen() {
  const { user, signOut } = useAuthStore()
  const [agreed, setAgreed] = useState(false)
  const [marketing, setMarketing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const agree = async () => {
    if (!user || !agreed) return
    setBusy(true)
    setError(null)
    const failed = await saveLegalAgreement(user.id, marketing, 'update')
    setBusy(false)
    if (failed) { setError(t('acct.consentSaveFailed')); return }
    router.replace('/')
  }

  const handleSignOut = async () => {
    const ok = await confirmAction({
      title: t('acct.signOutTitle'),
      message: t('acct.signOutOnboardingBody'),
      confirmLabel: t('acct.signOut'),
      destructive: true,
    })
    if (ok) await signOut()
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.container}>
          <PreveletLockup markSize={40} />
          <Title2 color={theme.text.primary} style={{ marginTop: 28 }} accessibilityRole="header">
            {t('acct.legalUpdatedTitle')}
          </Title2>
          <Body color={theme.text.secondary} style={{ marginTop: 8, marginBottom: 24 }}>{t('acct.legalUpdatedBody')}</Body>

          <LegalConsent agreed={agreed} onAgreed={setAgreed} marketing={marketing} onMarketing={setMarketing} />

          {error ? (
            <Body color={theme.status.redText} style={{ marginTop: 16 }} accessibilityLiveRegion="assertive">{error}</Body>
          ) : null}

          <View style={{ marginTop: 24 }}>
            <Button onPress={agree} disabled={!agreed || busy} loading={busy} fullWidth>
              {t('acct.legalAgreeContinue')}
            </Button>
          </View>

          <View style={styles.signOutWrap}>
            <Pressable onPress={handleSignOut} accessibilityRole="button" style={styles.signOut}>
              <Body color={theme.status.redText} weight="500">{t('acct.signOut')}</Body>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.brand.canvas },
  content: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 24, paddingBottom: 32 },
  container: { width: '100%', maxWidth: 480, alignSelf: 'center' },
  signOutWrap: { alignItems: 'center', marginTop: 20 },
  signOut: { minHeight: TOUCH.min, justifyContent: 'center', paddingHorizontal: 12 },
})
