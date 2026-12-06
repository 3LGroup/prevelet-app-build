/**
 * Activate Your Membership (founder's handoff, 24 Nov 2026). The step after the bracelet screen
 * on the onboarding path, and from Profile › My Subscription when there is no membership yet.
 *
 * One screen, four states, all in her copy: start (scan or enter by hand), scan (the camera reads
 * the QR code inside the bracelet box), manual (type the code), error ("Unable to Activate").
 * The server checks the code (single use); success opens Membership Activated!. No skip here:
 * her rule is that a valid activation comes before Home.
 */
import React, { useCallback, useRef, useState } from 'react'
import { View, StyleSheet, Platform, ActivityIndicator } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router, type Href } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Haptics from 'expo-haptics'
import { ScreenGround } from '../../components/ui/Aura'
import { Button, AppText } from '../../components/ui'
import { TextInput } from '../../components/ui/Text'
import { iOS } from '../../components/ui/ios'
import { BRAND, dyn, BRAND_EXT, FONT, tintAlpha } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { IS_RTL } from '../../lib/locale'
import { redeemCode, normalizeCode } from '../../lib/membership'

type Phase = 'start' | 'scan' | 'manual' | 'error'

export default function ActivateMembership() {
  const [phase, setPhase] = useState<Phase>('start')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [permission, requestPermission] = useCameraPermissions()
  const handling = useRef(false)
  // The last QR that wasn't ours, so the camera doesn't repeat the same message every frame.
  const lastForeign = useRef<string | null>(null)

  const submit = useCallback(async (value: string) => {
    if (handling.current || !value.trim()) return
    const normal = normalizeCode(value)
    if (!normal) { setNote(t('mem.checkCode')); return }
    handling.current = true
    setBusy(true)
    setNote(null)
    const res = await redeemCode(normal)
    setBusy(false)
    handling.current = false
    if (res.ok) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      router.replace('/membership/activated' as Href)
      return
    }
    if (res.reason === 'too_many') setNote(t('mem.tooMany'))
    setPhase('error')
  }, [])

  const openScanner = async () => {
    setNote(null)
    const granted = permission?.granted || (await requestPermission()).granted
    if (!granted) { setNote(t('mem.cameraDenied')); setPhase('manual'); return }
    lastForeign.current = null
    setPhase('scan')
  }

  const contactSupport = () => router.push('/account/help' as Href)

  return (
    <ScreenGround variant="home">
      <SafeAreaView style={styles.safe}>
        {phase === 'scan' ? (
          <View style={styles.scanWrap}>
            <AppText style={styles.title} accessibilityRole="header">{t('mem.scanQr')}</AppText>
            <AppText style={styles.body}>{t('mem.cameraHint')}</AppText>
            {note ? <AppText style={styles.note} accessibilityLiveRegion="polite">{note}</AppText> : null}
            <View style={styles.camera}>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={busy ? undefined : ({ data }) => {
                  if (!data || handling.current) return
                  // Another QR (the box's own app link, a menu…): say so and keep scanning.
                  if (!normalizeCode(data)) {
                    if (lastForeign.current !== data) { lastForeign.current = data; setNote(t('mem.notOurQr')) }
                    return
                  }
                  submit(data)
                }}
              />
              {busy ? <View style={styles.cameraBusy}><ActivityIndicator color={theme.text.onTint} /></View> : null}
            </View>
          </View>
        ) : (
          <View style={styles.center}>
            <View style={styles.badge} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Ionicons name={phase === 'error' ? 'alert-circle-outline' : 'qr-code-outline'} size={40} color={theme.brand.tintText} />
            </View>
            {phase === 'start' ? (
              <>
                <AppText style={styles.title} accessibilityRole="header">{t('mem.activateTitle')}</AppText>
                <AppText style={styles.body}>{t('mem.activateBody')}</AppText>
                <AppText style={styles.hint}>{t('mem.firstYearIncluded')}</AppText>
              </>
            ) : phase === 'manual' ? (
              <>
                <AppText style={styles.title} accessibilityRole="header">{t('mem.enterCodeTitle')}</AppText>
                <AppText style={styles.body}>{t('mem.enterCodeBody')}</AppText>
                <View style={styles.field}>
                  <AppText weight="500" style={styles.label}>{t('mem.codeLabel')}</AppText>
                  <TextInput
                    value={code}
                    onChangeText={(v) => { setCode(v.toUpperCase()); setNote(null) }}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    autoComplete="off"
                    placeholder="XXXX-XXXX-XXXX"
                    placeholderTextColor={iOS.tertiaryLabel}
                    accessibilityLabel={t('mem.codeLabel')}
                    returnKeyType="done"
                    onSubmitEditing={() => submit(code)}
                    style={styles.input}
                  />
                </View>
              </>
            ) : (
              <>
                <AppText style={styles.title} accessibilityRole="header">{t('mem.errorTitle')}</AppText>
                <AppText style={styles.body}>{t('mem.errorBody')}</AppText>
              </>
            )}
            {note ? <AppText style={styles.note} accessibilityLiveRegion="polite">{note}</AppText> : null}
          </View>
        )}

        <View style={styles.actions}>
          {phase === 'start' && (
            <>
              <Button onPress={openScanner} fullWidth>{t('mem.scanQr')}</Button>
              <Button onPress={() => setPhase('manual')} variant="plain" fullWidth>{t('mem.enterManually')}</Button>
            </>
          )}
          {phase === 'scan' && (
            <Button onPress={() => { setNote(null); setPhase('manual') }} variant="plain" fullWidth>{t('mem.enterManually')}</Button>
          )}
          {phase === 'manual' && (
            <>
              <Button onPress={() => submit(code)} loading={busy} disabled={busy || code.replace(/[^A-Z0-9]/gi, '').length < 6} fullWidth>
                {t('mem.activateMembership')}
              </Button>
              {Platform.OS !== 'web' ? (
                <Button onPress={openScanner} variant="plain" fullWidth>{t('mem.scanInstead')}</Button>
              ) : null}
            </>
          )}
          {phase === 'error' && (
            <>
              <Button onPress={() => { setNote(null); setPhase(code ? 'manual' : 'start') }} fullWidth>{t('mem.retry')}</Button>
              <Button onPress={contactSupport} variant="plain" fullWidth>{t('mem.contactSupport')}</Button>
            </>
          )}
        </View>
      </SafeAreaView>
    </ScreenGround>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1, paddingHorizontal: 24, backgroundColor: 'transparent' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scanWrap: { flex: 1, alignItems: 'center', paddingTop: 32 },
  badge: {
    width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center',
    backgroundColor: tintAlpha(0.1, BRAND.soft), marginBottom: 24,
  },
  title: {
    fontFamily: FONT.BRAND.semibold, fontWeight: '600', fontSize: 28, lineHeight: 36, letterSpacing: IS_RTL ? 0 : -0.5,
    color: dyn(BRAND.midnight, BRAND_EXT.onMidnight), textAlign: 'center',
  },
  body: { fontSize: 17, lineHeight: 24, color: iOS.secondaryLabel, textAlign: 'center', marginTop: 10, maxWidth: 340 },
  hint: { fontSize: 16, lineHeight: 22, color: iOS.secondaryLabel, textAlign: 'center', marginTop: 16, maxWidth: 340 },
  note: { fontSize: 16, lineHeight: 22, color: theme.status.redText, textAlign: 'center', marginTop: 16, maxWidth: 340 },
  field: { alignSelf: 'stretch', marginTop: 28, gap: 8 },
  label: { fontSize: 14, color: iOS.secondaryLabel },
  input: {
    minHeight: 52, borderRadius: 12, paddingHorizontal: 16, fontSize: 20, letterSpacing: 2,
    color: iOS.label, backgroundColor: iOS.fill, textAlign: 'center',
  },
  camera: {
    marginTop: 24, width: '100%', maxWidth: 320, aspectRatio: 1, borderRadius: 20, overflow: 'hidden',
    backgroundColor: iOS.fill,
  },
  cameraBusy: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: tintAlpha(0.35, BRAND.midnight) },
  actions: { gap: 6, paddingBottom: 12 },
})
