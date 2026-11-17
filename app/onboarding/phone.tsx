/**
 * Verify your phone (Nov 2026 item 2): a Saudi mobile number, then the SMS code.
 *
 * People keep signing in with email. The number is confirmed with
 * updateUser({ phone }) and verifyOtp(type 'phone_change'); the office server
 * sends the code through Taqnyat (Send SMS hook). New accounts come here before
 * choosing a role (AuthGuard); existing accounts open it from Profile with
 * ?from=profile and go back afterwards.
 *
 * Off until PHONE_VERIFY_ENABLED (lib/phone.ts) is switched on.
 */
import React, { useEffect, useRef, useState } from 'react'
import { View, Pressable } from 'react-native'
import { Redirect, router, useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Button, Input, iOS, Body } from '../../components/ui'
import { AuthShell, authStyles } from '../../components/auth/AuthShell'
import { useAuthStore } from '../../stores/authStore'
import { supabase } from '../../lib/supabase'
import { t, LANG } from '../../lib/i18n'
import { theme } from '../../lib/theme'
import {
  CODE_LENGTH, MAX_WRONG_CODES, PHONE_VERIFY_ENABLED, RESEND_SECONDS,
  cleanCode, displaySaudiMobile, normalizeSaudiMobile, phoneErrorKey,
} from '../../lib/phone'

type Stage = 'number' | 'code'

export default function PhoneScreen() {
  const { from } = useLocalSearchParams<{ from?: string }>()
  const fromProfile = from === 'profile'
  const user = useAuthStore((s) => s.user)
  const markPhoneConfirmed = useAuthStore((s) => s.markPhoneConfirmed)
  const signOut = useAuthStore((s) => s.signOut)

  const [stage, setStage] = useState<Stage>('number')
  const [number, setNumber] = useState('')
  const [phone, setPhone] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [fieldError, setFieldError] = useState<string | undefined>()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [wait, setWait] = useState(0)
  const [wrong, setWrong] = useState(0)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => () => { if (timer.current) clearInterval(timer.current) }, [])

  if (!PHONE_VERIFY_ENABLED || !user) return <Redirect href="/onboarding" />

  const startWait = () => {
    setWait(RESEND_SECONDS)
    if (timer.current) clearInterval(timer.current)
    timer.current = setInterval(() => {
      setWait((w) => {
        if (w <= 1 && timer.current) { clearInterval(timer.current); timer.current = null }
        return Math.max(0, w - 1)
      })
    }, 1000)
  }

  const send = async (target: string) => {
    setError(null)
    setBusy(true)
    // data.language tells the SMS hook (server/sms-hook) which language to write the code in.
    const { error: e } = await supabase.auth.updateUser({ phone: target, data: { language: LANG } })
      .catch((err) => ({ error: err }))
    setBusy(false)
    if (e) { setError(t(phoneErrorKey(e, 'send'))); return false }
    setPhone(target)
    setCode('')
    setWrong(0)
    setStage('code')
    startWait()
    return true
  }

  const submitNumber = async () => {
    const e164 = normalizeSaudiMobile(number)
    if (!e164) { setFieldError(t('auth.phoneInvalid')); return }
    setFieldError(undefined)
    await send(e164)
  }

  const verify = async () => {
    if (!phone || code.length !== CODE_LENGTH) return
    if (wrong >= MAX_WRONG_CODES) { setError(t('auth.codeTooMany')); return }
    setError(null)
    setBusy(true)
    const { error: e } = await supabase.auth.verifyOtp({ phone, token: code, type: 'phone_change' })
      .catch((err) => ({ error: err }))
    if (e) {
      setBusy(false)
      const next = wrong + 1
      setWrong(next)
      setError(next >= MAX_WRONG_CODES ? t('auth.codeTooMany') : t(phoneErrorKey(e, 'verify')))
      return
    }
    // The number the person proved is theirs, for caregivers and the Call action.
    await supabase.from('profiles').update({ phone }).eq('id', user.id).then(() => {}, () => {})
    useAuthStore.setState((s) => (s.profile ? { profile: { ...s.profile, phone } as typeof s.profile } : {}))
    markPhoneConfirmed()
    setBusy(false)
    if (fromProfile && router.canGoBack()) router.back()
    else router.replace('/onboarding')
  }

  const changeNumber = () => { setStage('number'); setCode(''); setError(null); setWrong(0) }

  const footer = fromProfile ? null : (
    <View style={authStyles.switchRow}>
      <Pressable
        hitSlop={8}
        accessibilityRole="button"
        onPress={async () => { await signOut(); router.replace('/(auth)/welcome') }}
        style={{ minHeight: 44, justifyContent: 'center' }}
      >
        <Body color={iOS.link} weight="600">{t('auth.signOut')}</Body>
      </Pressable>
    </View>
  )

  return (
    <AuthShell
      title={stage === 'number' ? t('auth.phoneTitle') : t('auth.codeTitle')}
      subtitle={stage === 'number' ? t('auth.phoneSubtitle') : t('auth.codeSubtitle', { phone: displaySaudiMobile(phone ?? '') })}
      footer={footer}
    >
      {error ? (
        <View style={authStyles.error} accessibilityLiveRegion="polite">
          <Ionicons name="alert-circle" size={18} color={iOS.red} />
          <Body color={theme.status.redText} style={{ flex: 1 }}>{error}</Body>
        </View>
      ) : null}

      {stage === 'number' ? (
        <>
          <Input
            label={t('auth.phoneLabel')}
            placeholder="05X XXX XXXX"
            value={number}
            onChangeText={(v) => { setNumber(v); if (fieldError) setFieldError(undefined) }}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            returnKeyType="go"
            onSubmitEditing={submitNumber}
            error={fieldError}
            leftIcon="call-outline"
            variant="filled"
          />
          <View style={authStyles.primary}>
            <Button onPress={submitNumber} loading={busy} disabled={busy} fullWidth>
              {t('auth.phoneSendCode')}
            </Button>
          </View>
        </>
      ) : (
        <>
          <Input
            label={t('auth.codeLabel')}
            placeholder="••••••"
            value={code}
            onChangeText={(v) => setCode(cleanCode(v))}
            keyboardType="number-pad"
            autoComplete="sms-otp"
            textContentType="oneTimeCode"
            maxLength={CODE_LENGTH}
            returnKeyType="go"
            onSubmitEditing={verify}
            leftIcon="keypad-outline"
            variant="filled"
            accessibilityHint={t('auth.codeSubtitle', { phone: displaySaudiMobile(phone ?? '') })}
          />
          <View style={authStyles.primary}>
            <Button onPress={verify} loading={busy} disabled={busy || code.length !== CODE_LENGTH} fullWidth>
              {t('auth.codeVerify')}
            </Button>
          </View>
          <View style={[authStyles.switchRow, { marginTop: 12, gap: 16 }]}>
            <Pressable
              hitSlop={8}
              accessibilityRole="button"
              accessibilityState={{ disabled: wait > 0 || busy }}
              disabled={wait > 0 || busy}
              onPress={() => phone && send(phone)}
              style={{ minHeight: 44, justifyContent: 'center' }}
            >
              <Body color={wait > 0 ? iOS.secondaryLabel : iOS.link} weight="600">
                {wait > 0 ? t('auth.codeResendIn', { seconds: wait }) : t('auth.codeResend')}
              </Body>
            </Pressable>
            <Pressable hitSlop={8} accessibilityRole="button" onPress={changeNumber} style={{ minHeight: 44, justifyContent: 'center' }}>
              <Body color={iOS.link} weight="600">{t('auth.phoneChange')}</Body>
            </Pressable>
          </View>
        </>
      )}
    </AuthShell>
  )
}
