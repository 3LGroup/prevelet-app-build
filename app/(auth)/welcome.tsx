/**
 * Welcome — the brand board's first onboarding screen.
 *
 *   [mark]              [English | العربية]   Skip
 *   A healthier tomorrow is
 *   always within reach.
 *   Continuous monitoring.
 *   Personalized insights.
 *   Proactive care.
 *                 ( glowing mark )
 *   [          Get started          ]
 *   [   I already have an account   ]
 *
 * The language switch is here so the choice is made BEFORE onboarding
 * (File 01 §02); choosing the other language restarts the app in it.
 *
 * Motion is the app's one staggered entrance (components/ui/motion) — each
 * element fades and rises 14pt over 260ms, 70ms apart — then stillness. Nothing loops, nothing
 * bounces: the design system's motion rule, and what "smooth, soft" means for
 * the people this is for.
 */
import React from 'react'
import { View, Pressable, Animated, StyleSheet, useWindowDimensions } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import Svg, { Defs, RadialGradient, Stop, Circle } from 'react-native-svg'
import { ScreenGround } from '../../components/ui/Aura'
import { Button, AppText } from '../../components/ui'
import { PreveletMark } from '../../components/brand/PreveletMark'
import { LanguagePills } from '../../components/account/LanguageSwitch'
import { useStagger, riseOnly } from '../../components/ui/motion'
import { BRAND, dyn, BRAND_EXT, FONT } from '../../constants/design'
import { iOS } from '../../components/ui/ios'
import { t } from '../../lib/i18n'
import { IS_RTL } from '../../lib/locale'

export default function WelcomeScreen() {
  const { height } = useWindowDimensions()
  const [a, c, d] = useStagger(3)
  const hero = Math.min(260, height * 0.3)

  return (
    <ScreenGround variant="home">
      <SafeAreaView style={styles.safe}>
        <View style={styles.top}>
          <PreveletMark size={38} />
          <View style={styles.topEnd}>
            <LanguagePills />
            <Pressable onPress={() => router.push('/(auth)/login')} hitSlop={12}
              accessibilityRole="button" accessibilityLabel={t('auth.skipToSignIn')}>
              <AppText weight="500" style={styles.skip}>{t('auth.skip')}</AppText>
            </Pressable>
          </View>
        </View>

        <Animated.View style={[styles.copy, a]}>
          <AppText allowFontScaling style={styles.headline}>
            {t('auth.welcomeToPrevelet')}
          </AppText>
          <AppText allowFontScaling style={styles.tagline}>{t('auth.welcomeTagline')}</AppText>
        </Animated.View>

        <Animated.View style={[styles.heroWrap, c]}>
          <View style={{ width: hero * 1.35, height: hero * 1.35, alignItems: 'center', justifyContent: 'center' }}>
            <Svg width={hero * 1.35} height={hero * 1.35} style={StyleSheet.absoluteFill as any}>
              <Defs>
                <RadialGradient id="welcomeHalo" cx="50%" cy="50%" r="50%">
                  <Stop offset="0%" stopColor={BRAND.indigo} stopOpacity={0.30} />
                  <Stop offset="55%" stopColor={BRAND.soft} stopOpacity={0.16} />
                  <Stop offset="100%" stopColor={BRAND.soft} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Circle cx={hero * 0.675} cy={hero * 0.675} r={hero * 0.675} fill="url(#welcomeHalo)" />
              <Circle cx={hero * 0.675} cy={hero * 0.675} r={hero * 0.46} fill="none"
                stroke={BRAND.indigo} strokeOpacity={0.12} strokeWidth={1} />
            </Svg>
            <PreveletMark size={hero * 0.52} />
          </View>
        </Animated.View>

        <Animated.View style={[styles.actions, riseOnly(d)]}>
          <Button onPress={() => router.push('/(auth)/signup')} fullWidth>{t('auth.getStarted')}</Button>
          <Button onPress={() => router.push('/(auth)/login')} variant="glass" fullWidth>
            {t('auth.haveAccount')}
          </Button>
        </Animated.View>
      </SafeAreaView>
    </ScreenGround>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1, paddingHorizontal: 24, backgroundColor: 'transparent' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  topEnd: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  skip: { fontSize: 17, color: iOS.secondaryLabel, padding: 6 },
  copy: { marginTop: 36 },
  tagline: { fontSize: 20, lineHeight: 26, marginTop: 8, color: iOS.secondaryLabel },
  headline: {
    fontFamily: FONT.BRAND.semibold, fontWeight: '600', fontSize: 32, lineHeight: 40,
    letterSpacing: IS_RTL ? 0 : -0.6, color: dyn(BRAND.midnight, BRAND_EXT.onMidnight),
  },
  heroWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  actions: { gap: 12, paddingBottom: 12 },
})
