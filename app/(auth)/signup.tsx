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

type Errors = { name?: string; email?: string; password?: string; confirmPassword?: string }

export default function SignupScreen() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const emailRef = useRef<TextInput>(null)
  const passwordRef = useRef<TextInput>(null)
  const confirmRef = useRef<TextInput>(null)

  const { signUp, signIn, isLoading, error, clearError } = useAuthStore()
  const [demoLoading, setDemoLoading] = useState<DemoKind | null>(null)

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

  const clear = (k: keyof Errors) => { if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined })) }

  const validate = () => {
    const next: Errors = {}
    if (!name.trim()) next.name = t('auth.nameRequired')
    else if (name.trim().length < 2) next.name = t('auth.nameTooShort')
    if (!email.trim()) next.email = t('auth.enterEmail')
    else if (!/\S+@\S+\.\S+/.test(email)) next.email = t('auth.invalidEmail')
    if (!password) next.password = t('auth.choosePassword')
    else if (password.length < 6) next.password = t('auth.passwordTooShort')
    if (!confirmPassword) next.confirmPassword = t('auth.confirmPasswordRequired')
    else if (password !== confirmPassword) next.confirmPassword = t('auth.passwordsDontMatch')
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSignup = async () => {
    clearError()
    if (!validate()) return
    const result = await signUp(email.trim(), password, name.trim())
    // New accounts choose their role next.
    if (!result.error) router.replace('/onboarding')
  }

  return (
    <AuthShell
      title={t('auth.createYourAccount')}
      subtitle={t('auth.signupSubtitle')}
      footer={
        <>
          <View style={authStyles.switchRow}>
            <Body color={iOS.secondaryLabel}>{t('auth.alreadyHaveAccount')}</Body>
            <Link href="/(auth)/login" replace asChild>
              <Pressable hitSlop={8} accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center' }}>
                <Body color={iOS.link} weight="600">{t('auth.signIn')}</Body>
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
        label={t('auth.yourName')}
        placeholder={t('auth.namePlaceholder')}
        value={name}
        onChangeText={(v) => { setName(v); clear('name') }}
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        returnKeyType="next"
        onSubmitEditing={() => emailRef.current?.focus()}
        error={errors.name}
        leftIcon="person-outline"
        variant="filled"
        className="mb-4"
      />
      <Input
        ref={emailRef}
        label={t('auth.emailLabel')}
        placeholder="you@example.com"
        value={email}
        onChangeText={(v) => { setEmail(v); clear('email') }}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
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
        placeholder={t('auth.passwordMinPlaceholder')}
        value={password}
        onChangeText={(v) => { setPassword(v); clear('password') }}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        onSubmitEditing={() => confirmRef.current?.focus()}
        error={errors.password}
        leftIcon="lock-closed-outline"
        variant="filled"
        className="mb-4"
      />
      <Input
        ref={confirmRef}
        label={t('auth.confirmPassword')}
        placeholder={t('auth.confirmPasswordPlaceholder')}
        value={confirmPassword}
        onChangeText={(v) => { setConfirmPassword(v); clear('confirmPassword') }}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={handleSignup}
        error={errors.confirmPassword}
        leftIcon="lock-closed-outline"
        variant="filled"
      />

      <View style={authStyles.primary}>
        <Button onPress={handleSignup} loading={isLoading && !demoLoading} disabled={isLoading} fullWidth>
          {t('auth.createAccount')}
        </Button>
      </View>
    </AuthShell>
  )
}
