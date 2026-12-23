/**
 * Bracelet connected. — the pairing step's resolution. One check mark
 * settling in, "Your health monitoring has started." / "We're collecting
 * your first readings.", the band's name, and Continue. A Prevelet bracelet also starts its free
 * year here, with nothing to scan (founder, 23 Dec 2026): when it does, the words say so and the
 * button opens it. Anything else (no connection, another band) just continues.
 */
import React, { useEffect, useRef, useState } from 'react'
import { View, Animated, Easing, StyleSheet } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router, useLocalSearchParams, type Href } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { LinearGradient } from 'expo-linear-gradient'
import { ScreenGround } from '../../components/ui/Aura'
import { Button, AppText } from '../../components/ui'
import { iOS } from '../../components/ui/ios'
import { BRAND, GRADIENT, dyn, BRAND_EXT, tintAlpha, FONT } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { IS_RTL } from '../../lib/locale'
import { afterBracelet, claimBraceletYear, type ClaimResult } from '../../lib/membership'

/** A slow server never holds anyone here: after this, Continue works and the year starts in the background. */
const CLAIM_WAIT_MS = 6000

export default function BraceletConnected() {
  const { name, onboarding } = useLocalSearchParams<{ name?: string; onboarding?: string }>()
  const mark = useRef(new Animated.Value(0)).current
  const copy = useRef(new Animated.Value(0)).current
  const [claim, setClaim] = useState<ClaimResult | null>(null)
  useEffect(() => {
    let alive = true
    const timer = setTimeout(() => { if (alive) setClaim((c) => c ?? 'none') }, CLAIM_WAIT_MS)
    claimBraceletYear().then((r) => { if (alive) setClaim(r) })
    return () => { alive = false; clearTimeout(timer) }
  }, [])
  const offer = claim === 'offer'
  useEffect(() => {
    // A gentle ease, never a spring (the motion rule: 150–250ms, no bounce);
    // the words follow a beat later.
    Animated.parallel([
      Animated.timing(mark, { toValue: 1, duration: 250, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(copy, { toValue: 1, duration: 260, delay: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start()
  }, [mark, copy])

  return (
    <ScreenGround variant="home">
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <Animated.View style={{ opacity: mark, transform: [{ scale: mark.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }}>
            <View style={styles.halo}>
              <LinearGradient colors={GRADIENT.identity as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.core}>
                <Ionicons name="checkmark" size={56} color={theme.text.onTint} />
              </LinearGradient>
            </View>
          </Animated.View>
          <Animated.View style={{ opacity: copy, transform: [{ translateY: copy.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }], alignItems: 'center' }}>
            <AppText style={styles.title} accessibilityRole="header">{offer ? t('mem.braceletConnectedTitle') : t('acct.braceletConnected')}</AppText>
            <AppText style={styles.body}>{offer ? t('mem.yearAdded') : t('acct.monitoringStarted')}</AppText>
            <AppText style={styles.hint}>{claim === 'used' ? t('mem.braceletUsed') : t('acct.collectingFirstReadings')}</AppText>
            {!!name && (
              <View style={styles.chip}>
                <Ionicons name="watch-outline" size={16} color={iOS.link} />
                <AppText style={styles.chipText}>{name}</AppText>
              </View>
            )}
          </Animated.View>
        </View>
        <View style={styles.actions}>
          <Button
            onPress={() => { if (offer) router.replace('/membership/free-year' as Href); else afterBracelet(onboarding === '1') }}
            loading={claim === null} disabled={claim === null} fullWidth
          >
            {offer ? t('mem.seeFreeYear') : t('auth.continue')}
          </Button>
        </View>
      </SafeAreaView>
    </ScreenGround>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1, paddingHorizontal: 24, backgroundColor: 'transparent' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  halo: {
    width: 180, height: 180, borderRadius: 90, alignItems: 'center', justifyContent: 'center',
    backgroundColor: tintAlpha(0.16, BRAND.soft), borderWidth: 1, borderColor: tintAlpha(0.14),
  },
  core: {
    width: 116, height: 116, borderRadius: 58, alignItems: 'center', justifyContent: 'center',
    shadowColor: BRAND.indigo, shadowOpacity: 0.35, shadowRadius: 24, shadowOffset: { width: 0, height: 10 },
  },
  title: {
    fontFamily: FONT.BRAND.semibold, fontWeight: '600', fontSize: 30, lineHeight: 38, letterSpacing: IS_RTL ? 0 : -0.5,
    color: dyn(BRAND.midnight, BRAND_EXT.onMidnight), textAlign: 'center', marginTop: 36,
  },
  body: { fontSize: 17, lineHeight: 24, color: iOS.label, textAlign: 'center', marginTop: 10 },
  hint: { fontSize: 17, lineHeight: 24, color: iOS.secondaryLabel, textAlign: 'center', marginTop: 4 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 20,
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: tintAlpha(0.12),
  },
  chipText: { fontSize: 16, color: iOS.link, fontWeight: '600' },
  actions: { paddingBottom: 12 },
})
