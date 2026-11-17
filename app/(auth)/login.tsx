import React, { useRef, useState } from 'react'
import { View, Pressable } from 'react-native'
import { TextInput } from '../../components/ui/Text'
import { Link, router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Button, Input, iOS, Body } from '../../components/ui'
import { AuthShell, authStyles } from '../../components/auth/AuthShell'
import { DemoAccess, DEMO_EMAIL, DEMO_PASSWORD, type DemoKind } from '../../components/auth/DemoAccess'
import { useAuthStore } from '../../stores/authStore'
import { t } from '../../lib/i18n'
import { theme } from '../../lib/theme'

export default function LoginScreen() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})
  const passwordRef = useRef<TextInput>(null)

  const { signIn, isLoading, error, clearError } = useAuthStore()
  const [demoLoading, setDemoLoading] = useState<DemoKind | null>(null)

  // Route to the right home once a session + profile are loaded.
  const routeAfterLogin = () => {
    const { profile, patient } = useAuthStore.getState()
    if (!profile?.role) {
      router.replace('/onboarding')
    } else if (profile.role === 'patient') {
      const complete = patient?.date_of_birth && patient?.mobility_status && patient?.cognitive_status
      router.replace(complete ? '/(patient)' : '/onboarding/patient-setup')
    } else {
      router.replace('/(caregiver)')
    }
  }

  const demoLogin = async (kind: DemoKind) => {
    clearError()
    setDemoLoading(kind)
    const result = await signIn(DEMO_EMAIL[kind], DEMO_PASSWORD)
    setDemoLoading(null)
    if (!result.error) routeAfterLogin()
  }

  const validate = () => {
    const next: { email?: string; password?: string } = {}
    if (!email.trim()) next.email = t('auth.enterEmail')
    else if (!/\S+@\S+\.\S+/.test(email)) next.email = t('auth.invalidEmail')
    if (!password) next.password = t('auth.enterPassword')
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleLogin = async () => {
    clearError()
    if (!validate()) return
    const result = await signIn(email.trim(), password)
    if (!result.error) routeAfterLogin()
  }

  return (
    <AuthShell
      title={t('auth.welcomeBack')}
      subtitle={t('auth.signInSubtitle')}
      footer={
        <>
          <View style={authStyles.switchRow}>
            <Body color={iOS.secondaryLabel}>{t('auth.newToPrevelet')}</Body>
            <Link href="/(auth)/signup" replace asChild>
              <Pressable hitSlop={8} accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center' }}>
                <Body color={iOS.link} weight="600">{t('auth.createAnAccount')}</Body>
              </Pressable>
            </Link>
          </View>
          <DemoAccess onPick={demoLogin} loading={demoLoading} disabled={isLoading} />
        </>
      }
    >
      {error ? (
        <View style={authStyles.error} accessibilityLiveRegion="polite">
          <Ionicons name="alert-circle" size={18} color={iOS.red} />
          <Body color={theme.status.redText} style={{ flex: 1 }}>{error}</Body>
        </View>
      ) : null}

      <Input
        label={t('auth.emailLabel')}
        placeholder="you@example.com"
        value={email}
        onChangeText={(v) => { setEmail(v); if (errors.email) setErrors((e) => ({ ...e, email: undefined })) }}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="username"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        error={errors.email}
        leftIcon="mail-outline"
        variant="filled"
        className="mb-4"
      />
      <Input
        ref={passwordRef}
        label={t('auth.passwordLabel')}
        placeholder={t('auth.passwordPlaceholder')}
        value={password}
        onChangeText={(v) => { setPassword(v); if (errors.password) setErrors((e) => ({ ...e, password: undefined })) }}
        secureTextEntry
        autoComplete="password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={handleLogin}
        error={errors.password}
        leftIcon="lock-closed-outline"
        variant="filled"
      />

      <View style={authStyles.primary}>
        <Button onPress={handleLogin} loading={isLoading && !demoLoading} disabled={isLoading} fullWidth>
          {t('auth.signIn')}
        </Button>
      </View>
    </AuthShell>
  )
}
