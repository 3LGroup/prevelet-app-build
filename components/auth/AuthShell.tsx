/**
 * The shared frame for Sign in and Create account.
 *
 * No card: the form sits straight on the soft ground, the way the brand
 * board's onboarding does — a back chevron in a glass circle, the mark, one
 * Poppins headline and a line of help, then the fields. Everything enters
 * with the app's single staggered fade-rise.
 */
import React from 'react'
import { View, ScrollView, KeyboardAvoidingView, Platform, Pressable, Animated, StyleSheet } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { ScreenGround } from '../ui/Aura'
import { Glass } from '../ui/Material'
import { AppText } from '../ui'
import { iOS } from '../ui/ios'
import { useStagger, riseOnly } from '../ui/motion'
import { PreveletMark } from '../brand/PreveletMark'
import { BRAND, dyn, BRAND_EXT, tintAlpha, FONT } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { IS_RTL } from '../../lib/locale'
import { BackChevron } from '../ui/DirectionalIcon'

interface Props {
  title: string
  subtitle: string
  children: React.ReactNode
  footer?: React.ReactNode
}

export function AuthShell({ title, subtitle, children, footer }: Props) {
  const [a, b, c, d] = useStagger(4)
  const back = () => (router.canGoBack() ? router.back() : router.replace('/(auth)/welcome'))

  return (
    <ScreenGround>
      <SafeAreaView style={styles.safe}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.column}>
              <Pressable onPress={back} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('auth.back')} style={styles.backHit}>
                <Glass material="regular" radius={22} interactive style={styles.back}>
                  <BackChevron size={22} color={iOS.label} />
                </Glass>
              </Pressable>

              <Animated.View style={[styles.head, a]}>
                <PreveletMark size={52} />
                <AppText style={styles.title} accessibilityRole="header">{title}</AppText>
                <AppText style={styles.subtitle}>{subtitle}</AppText>
              </Animated.View>

              <Animated.View style={riseOnly(b)}>{children}</Animated.View>

              {footer ? <Animated.View style={[styles.footer, riseOnly(c)]}>{footer}</Animated.View> : null}

              <Animated.View style={[styles.trust, d]}>
                <Ionicons name="lock-closed" size={13} color={iOS.secondaryLabel} />
                <AppText style={styles.trustText}>{t('auth.trustNote')}</AppText>
              </Animated.View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ScreenGround>
  )
}

export const authStyles = StyleSheet.create({
  error: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: tintAlpha(0.07, theme.status.redText), borderRadius: 14, padding: 14, marginBottom: 16,
  },
  field: { marginBottom: 14 },
  primary: { marginTop: 10 },
  switchRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap' },
})

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: 'transparent' },
  scroll: { flexGrow: 1, paddingHorizontal: 24, paddingBottom: 24 },
  column: { width: '100%', maxWidth: 440, alignSelf: 'center', flexGrow: 1 },
  backHit: { alignSelf: 'flex-start', marginTop: 8 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  head: { marginTop: 22, marginBottom: 26 },
  title: {
    fontFamily: FONT.BRAND.semibold, fontWeight: '600', fontSize: 30, lineHeight: 38, letterSpacing: IS_RTL ? 0 : -0.5,
    color: dyn(BRAND.midnight, BRAND_EXT.onMidnight), marginTop: 20,
  },
  subtitle: { fontSize: 17, lineHeight: 24, color: iOS.secondaryLabel, marginTop: 6 },
  footer: { marginTop: 22 },
  trust: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 'auto', paddingTop: 28 },
  trustText: { fontSize: 16, color: iOS.secondaryLabel, textAlign: 'center', flexShrink: 1 },
})
