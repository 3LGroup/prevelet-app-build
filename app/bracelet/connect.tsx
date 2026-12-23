/**
 * Connect your bracelet — the brand board's pairing step, shown once setup
 * is done (and from Profile → My Bracelet any time after). Copy follows the
 * Language & Personality library ("Connect your bracelet.", "Keep your
 * bracelet nearby.", "Searching for your bracelet…"). No location is asked
 * for here — pairing doesn't need it.
 *
 * The search is real. It goes through every band family in lib/ble/drivers, in
 * order (the VB10 through Veepoo's SDK first, then the H59; on web, the browser's
 * own Bluetooth chooser, which needs a tap to open): the first family with a band
 * in range wins, and with two or more the person chooses. A found band is
 * connected once to check it answers; we remember which one it is (its name,
 * family and, where it has one, its address) and let go of the link — the home
 * screen owns the live connection and reconnects to the remembered band on
 * its own. If nothing answers in ~12s the screen says so plainly and offers
 * Try again / Skip for now; it never pretends a band was found.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { View, Pressable, Animated, Easing, StyleSheet, Platform } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router, useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { LinearGradient } from 'expo-linear-gradient'
import * as Haptics from 'expo-haptics'
import { ScreenGround } from '../../components/ui/Aura'
import { Button, AppText } from '../../components/ui'
import { iOS } from '../../components/ui/ios'
import { BRAND, GRADIENT, dyn, BRAND_EXT, tintAlpha, FONT } from '../../constants/design'
import { anyBandAvailable, searchBands, verifyBand, type FoundBand } from '../../lib/ble/drivers'
import { useSettingsStore } from '../../stores/settingsStore'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { IS_RTL } from '../../lib/locale'
import { afterBracelet } from '../../lib/membership'

type Phase = 'ready' | 'searching' | 'notfound' | 'choose'

const SEARCH_MS = 12000
/** The first family gets the full search; each later one a shorter look. */
const LATER_FAMILY_MS = 8000
const RING = 250

/** Three rings breathing outward from the band, staggered — the radar. */
function Radar({ active }: { active: boolean }) {
  const rings = useRef([0, 1, 2].map(() => new Animated.Value(0))).current
  useEffect(() => {
    if (!active) { rings.forEach((r) => r.setValue(0)); return }
    const loops = rings.map((r, i) =>
      Animated.loop(Animated.sequence([
        Animated.delay(i * 700),
        Animated.timing(r, { toValue: 1, duration: 2100, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ])),
    )
    loops.forEach((l) => l.start())
    return () => loops.forEach((l) => l.stop())
  }, [active, rings])

  return (
    <View style={styles.radar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {/* the resting rings — visible whether or not we're searching */}
      {[1, 0.74, 0.5].map((k) => (
        <View key={k} style={[styles.staticRing, { width: RING * k, height: RING * k, borderRadius: RING * k / 2 }]} />
      ))}
      {rings.map((r, i) => (
        <Animated.View key={i} style={[styles.pulse, {
          opacity: r.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.55, 0] }),
          transform: [{ scale: r.interpolate({ inputRange: [0, 1], outputRange: [0.42, 1] }) }],
        }]} />
      ))}
      <LinearGradient colors={GRADIENT.identity as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.core}>
        <Ionicons name="watch-outline" size={44} color={theme.text.onTint} />
      </LinearGradient>
    </View>
  )
}

export default function ConnectBracelet() {
  // While setting up, Skip leads Home; a bracelet that connects starts the free year on the next
  // screen (founder, 23 Dec 2026).
  const { onboarding } = useLocalSearchParams<{ onboarding?: string }>()
  const fromOnboarding = onboarding === '1'
  const setPairedBand = useSettingsStore((s) => s.setPairedBand)
  const available = anyBandAvailable()
  // Web Bluetooth's chooser can only open from a tap, so web waits for one.
  const [phase, setPhase] = useState<Phase>(Platform.OS === 'web' ? 'ready' : 'searching')
  const [detail, setDetail] = useState<string | null>(null)
  // Bands found when more than one answers, kept for the choice buttons.
  const [choices, setChoices] = useState<FoundBand[]>([])
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])

  const found = useCallback((name: string) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
    router.replace({ pathname: '/bracelet/connected', params: fromOnboarding ? { name, onboarding: '1' } : { name } })
  }, [fromOnboarding])

  /** Check a found band answers, then remember it. */
  const pair = useCallback(async (band: FoundBand) => {
    await verifyBand(band)
    if (!alive.current) return
    setPairedBand(band.name, band.kind, band.id)
    found(band.name)
  }, [setPairedBand, found])

  /** Nothing paired: say why, plainly (a band of another make answers no password: not_veepoo). */
  const notFound = useCallback((e: unknown) => {
    const msg = e instanceof Error ? e.message : ''
    setDetail(/permission|unauthor/i.test(msg)
      ? t('auth.blePermission')
      : /cancel/i.test(msg) ? null
      : /not_(veepoo|iwown)/.test(msg) ? t('auth.braceletNotSupported')
      : t('auth.braceletTips'))
    setPhase('notfound')
  }, [])

  const search = useCallback(async () => {
    setPhase('searching')
    setDetail(null)
    if (!available) {
      // Give the radar a beat so the result doesn't flash, then be honest.
      await new Promise((r) => setTimeout(r, 1600))
      if (!alive.current) return
      setDetail(Platform.OS === 'web'
        ? t('auth.bleBrowserUnsupported')
        : t('auth.bleUnavailable'))
      setPhase('notfound')
      return
    }
    // Every band in range of the first family that answers; with two or more the person
    // chooses (25 Nov 2026).
    const { bands, error } = await searchBands({ firstMs: SEARCH_MS, laterMs: LATER_FAMILY_MS })
    if (!alive.current) return
    if (bands.length > 1) { setChoices(bands); setPhase('choose'); return }
    if (!bands.length) { notFound(error); return }
    try {
      await pair(bands[0])
    } catch (e) {
      if (alive.current) notFound(e)
    }
  }, [available, pair, notFound])

  // Native starts looking straight away, as the brand board shows.
  useEffect(() => { if (Platform.OS !== 'web') search() }, [search])

  // Back to where the bracelet flow was opened (Profile), or Home after onboarding.
  const skip = () => { afterBracelet(fromOnboarding) }
  const searching = phase === 'searching'

  return (
    <ScreenGround variant="home">
      <SafeAreaView style={styles.safe}>
        <View style={styles.top}>
          <Pressable onPress={skip} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('auth.skipPairingA11y')}>
            <AppText weight="500" style={styles.skip}>{t('auth.skip')}</AppText>
          </Pressable>
        </View>

        <View style={styles.copy}>
          <AppText style={styles.title} accessibilityRole="header">
            {phase === 'notfound' ? t('acct.braceletNotFoundTitle') : t('acct.connectYourBracelet')}
          </AppText>
          <AppText style={styles.body}>
            {phase === 'notfound'
              ? (detail ?? t('auth.braceletTips'))
              : t('acct.keepBraceletNearby')}
          </AppText>
          {phase !== 'notfound' ? (
            <AppText style={styles.hint}>{t('acct.braceletPairingHint')}</AppText>
          ) : null}
        </View>

        <View style={styles.center}>
          <Radar active={searching} />
          <View style={styles.statusRow} accessibilityLiveRegion="polite">
            {searching ? <View style={styles.statusDot} /> : (
              <Ionicons
                name={phase === 'notfound' ? 'close-circle-outline' : 'ellipse-outline'}
                size={18}
                color={iOS.secondaryLabel}
              />
            )}
            <AppText style={styles.status}>
              {searching ? t('acct.searchingBracelet')
                : phase === 'notfound' ? t('acct.braceletNotConnected')
                : t('acct.braceletNotConnectedYet')}
            </AppText>
          </View>
        </View>

        {/* What Skip means, said before it is tapped (founder, 23 Dec 2026). */}
        {fromOnboarding ? <AppText style={[styles.hint, styles.skipNote]}>{t('mem.skipNote')}</AppText> : null}

        <View style={styles.actions}>
          {phase === 'ready' && (
            <Button onPress={search} fullWidth>{t('auth.searchMyBracelet')}</Button>
          )}
          {phase === 'notfound' && (
            <Button onPress={search} fullWidth>{t('auth.tryAgain')}</Button>
          )}
          {phase === 'choose' && (
            <>
              <AppText style={styles.hint}>{t('acct.chooseBand')}</AppText>
              {choices.map((b) => (
                <Button key={`${b.kind}:${b.id ?? b.name}`} variant="tinted" icon="applewatch" fullWidth
                  onPress={async () => {
                    setPhase('searching')
                    try { await pair(b) } catch (e) { if (alive.current) notFound(e) }
                  }}>
                  {b.name}
                </Button>
              ))}
            </>
          )}
          {phase !== 'searching' && (
            <Button onPress={skip} variant="plain" fullWidth>{t('auth.skipForNow')}</Button>
          )}
        </View>
      </SafeAreaView>
    </ScreenGround>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1, paddingHorizontal: 24, backgroundColor: 'transparent' },
  top: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 8, minHeight: 36 },
  skip: { fontSize: 17, color: iOS.secondaryLabel, padding: 6 },
  copy: { marginTop: 20, alignItems: 'center' },
  title: {
    fontFamily: FONT.BRAND.semibold, fontWeight: '600', fontSize: 28, lineHeight: 36, letterSpacing: IS_RTL ? 0 : -0.5,
    color: dyn(BRAND.midnight, BRAND_EXT.onMidnight), textAlign: 'center',
  },
  body: { fontSize: 17, lineHeight: 24, color: iOS.secondaryLabel, textAlign: 'center', marginTop: 10, maxWidth: 320 },
  hint: { fontSize: 16, lineHeight: 22, color: iOS.secondaryLabel, textAlign: 'center', marginTop: 6, maxWidth: 320 },
  skipNote: { alignSelf: 'center', marginBottom: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  radar: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  staticRing: {
    position: 'absolute', borderWidth: 1, borderColor: tintAlpha(0.16),
    backgroundColor: tintAlpha(0.07, BRAND.soft),
  },
  pulse: {
    position: 'absolute', width: RING, height: RING, borderRadius: RING / 2,
    borderWidth: 2, borderColor: BRAND.periwinkle,
  },
  core: {
    width: 104, height: 104, borderRadius: 52, alignItems: 'center', justifyContent: 'center',
    shadowColor: BRAND.indigo, shadowOpacity: 0.35, shadowRadius: 22, shadowOffset: { width: 0, height: 10 },
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 28 },
  statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: BRAND.indigo },
  status: { fontSize: 16, color: iOS.secondaryLabel },
  actions: { gap: 6, paddingBottom: 12 },
})
