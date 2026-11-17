import React, { useEffect, useState } from 'react'
import { Platform, Pressable, ScrollView, View } from 'react-native'
import { router } from 'expo-router'
import { LinearGradient } from 'expo-linear-gradient'
import { AppText, TextInput } from '../ui/Text'
import { iOS } from '../ui/ios'
import { GRADIENT, RADIUS, SPACE, TOUCH } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { IS_RTL } from '../../lib/locale'
import { isDemoViewer, isPlatformAdmin } from '../../lib/admin/api'
import { takeDemoAdminRequest } from '../../lib/admin/demoEntry'
import { useAuthStore } from '../../stores/authStore'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../auth/DemoAccess'
import { ADMIN_BRAND, AdminBrand } from './AdminBrand'
import { DemoViewerContext, useAdminSignOut } from './AdminContext'
import { Loading, Panel, PlainButton, StatusTag } from './ui'

const SEPARATOR = iOS.separator as string

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ flex: 1, backgroundColor: theme.brand.ink }}>
      <LinearGradient colors={GRADIENT.midnight as unknown as [string, string, string]} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }} pointerEvents="none" />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: SPACE[4] }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ width: '100%', maxWidth: 420, gap: SPACE[4] }}>
          <View style={{ alignItems: 'center' }}><AdminBrand size={56} stacked /></View>
          <Panel style={{ gap: SPACE[3] }}>{children}</Panel>
          <AppText variant="subhead" color={theme.brand.onInkDim} center>{t('adm.privacyNote')}</AppText>
        </View>
      </ScrollView>
    </View>
  )
}

function Field({ label, ...props }: { label: string } & React.ComponentProps<typeof TextInput>) {
  return (
    <View style={{ gap: SPACE[1] }}>
      <AppText variant="subhead" color={theme.text.secondaryStrong}>{label}</AppText>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        style={{
          height: TOUCH.min, fontSize: 16, paddingHorizontal: SPACE[3], borderRadius: RADIUS.inner, borderWidth: 1, borderColor: SEPARATOR,
          color: iOS.label as string, backgroundColor: iOS.sheet as string, textAlign: IS_RTL ? 'right' : 'left',
        }}
        {...props}
      />
    </View>
  )
}

function SignIn() {
  const signIn = useAuthStore((s) => s.signIn)
  const storeError = useAuthStore((s) => s.error)
  const signingIn = useAuthStore((s) => s.isLoading)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [missing, setMissing] = useState(false)
  const tryDemo = () => signIn(DEMO_EMAIL.caregiver, DEMO_PASSWORD)

  useEffect(() => {
    if (takeDemoAdminRequest()) tryDemo()
    // Once, when the portal opens from the Demo Admin tile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const submit = () => {
    if (!email.trim() || !password) { setMissing(true); return }
    setMissing(false)
    signIn(email.trim(), password)
  }

  const message = missing ? t('adm.signInMissing') : storeError

  // The phone apps offer the demo only: staff sign in on the website.
  if (Platform.OS !== 'web') {
    return (
      <Centered>
        <AppText variant="title3" weight="600" accessibilityRole="header">{t('adm.title', { brand: ADMIN_BRAND })}</AppText>
        <AppText variant="subhead" color={theme.text.secondaryStrong}>{t('adm.tryDemoNote')}</AppText>
        {message ? <StatusTag level="elevated" label={message} /> : null}
        {signingIn ? <Loading /> : <PlainButton label={t('adm.tryDemo')} onPress={tryDemo} />}
        <PlainButton label={t('auth.back')} onPress={() => router.replace('/(auth)/welcome')} disabled={signingIn} />
      </Centered>
    )
  }

  return (
    <Centered>
      <AppText variant="title3" weight="600" accessibilityRole="header">{t('adm.signInTitle', { brand: ADMIN_BRAND })}</AppText>
      <AppText variant="subhead" color={theme.text.secondaryStrong}>{t('adm.signInBody', { brand: ADMIN_BRAND })}</AppText>
      <Field label={t('adm.email')} value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" textContentType="username" />
      <Field label={t('adm.password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" onSubmitEditing={submit} />
      {message ? <StatusTag level="elevated" label={message} /> : null}
      <Pressable
        onPress={submit}
        disabled={signingIn}
        accessibilityRole="button"
        aria-busy={signingIn}
        style={{ minHeight: TOUCH.min, borderRadius: RADIUS.capsule, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.brand.tintText, opacity: signingIn ? 0.6 : 1 }}
      >
        <AppText weight="600" color={theme.button.filled.title}>{t('adm.signIn')}</AppText>
      </Pressable>
      <PlainButton label={t('adm.tryDemo')} onPress={tryDemo} />
      <AppText variant="subhead" color={theme.text.secondaryStrong} center>{t('adm.tryDemoNote')}</AppText>
    </Centered>
  )
}

type Access = 'checking' | 'allowed' | 'denied' | 'failed'

/**
 * Who gets past this screen. It decides what to draw, not what's allowed: the
 * database refuses every admin function to anyone not in platform_admins.
 */
export function AdminGate({ children }: { children: React.ReactNode }) {
  const userId = useAuthStore((s) => s.user?.id)
  const signOut = useAdminSignOut()
  const [access, setAccess] = useState<Access>('checking')
  const [attempt, setAttempt] = useState(0)
  const [demo, setDemo] = useState(false)

  useEffect(() => {
    if (!userId) return
    let live = true
    setAccess('checking')
    Promise.all([isPlatformAdmin(), isDemoViewer()])
      .then(([allowed, demoOnly]) => {
        if (!live) return
        setDemo(demoOnly)
        setAccess(allowed ? 'allowed' : 'denied')
      })
      .catch(() => { if (live) setAccess('failed') })
    return () => { live = false }
  }, [userId, attempt])

  if (!userId) return <SignIn />
  if (access === 'allowed') return <DemoViewerContext.Provider value={demo}>{children}</DemoViewerContext.Provider>
  if (access === 'checking') {
    return (
      <Centered>
        <AppText center color={theme.text.secondaryStrong}>{t('adm.checkingAccess')}</AppText>
        <Loading />
      </Centered>
    )
  }
  return (
    <Centered>
      {access === 'denied' ? (
        <>
          <AppText variant="title3" weight="600" accessibilityRole="header">{t('adm.noAccessTitle')}</AppText>
          <AppText color={theme.text.secondaryStrong}>{t('adm.noAccessBody', { brand: ADMIN_BRAND })}</AppText>
        </>
      ) : (
        <>
          <StatusTag level="elevated" label={t('adm.accessFailed')} />
          <PlainButton label={t('adm.tryAgain')} onPress={() => setAttempt((n) => n + 1)} />
        </>
      )}
      <PlainButton label={t('adm.signOut')} onPress={signOut} />
    </Centered>
  )
}
