/**
 * The frame every onboarding step sits in: clear progress, one short title,
 * a sentence of context, the step's content, and a footer that stays put
 * (Back · Skip · Next). Short grouped screens, nothing else competing.
 */
import React from 'react'
import { View, ScrollView, Pressable, KeyboardAvoidingView, Platform, StyleSheet } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { AppText, Button, iOS } from '../../ui'
import { ScreenGround } from '../../ui/Aura'
import { BackArrow } from '../../ui/DirectionalIcon'
import { t } from '../../../lib/i18n'
import { theme } from '../../../lib/theme'
import { RADIUS, TOUCH } from '../../../constants/design'

export function OnboardingShell({
  step, total, eyebrow, title, subtitle, children,
  onBack, onSkip, skipLabel, onNext, nextLabel, nextLoading, nextDisabled, onSignOut, signOutLabel,
}: {
  step?: number
  total?: number
  eyebrow?: string
  title: string
  subtitle?: string
  children?: React.ReactNode
  onBack?: () => void
  onSkip?: () => void
  skipLabel?: string
  onNext?: () => void
  nextLabel?: string
  nextLoading?: boolean
  nextDisabled?: boolean
  onSignOut?: () => void
  /** Overrides the bottom link's label (default "Sign out"); it's red only for sign-out. */
  signOutLabel?: string
}) {
  const showProgress = step != null && total != null
  return (
    <ScreenGround>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.container}>
              {showProgress ? (
                <View
                  style={styles.progressWrap}
                  accessible
                  accessibilityRole="progressbar"
                  accessibilityLabel={t('acct.stepOf', { step: step!, total: total! })}
                  accessibilityValue={{ min: 1, max: total, now: step }}
                >
                  <View style={styles.track}>
                    {Array.from({ length: total! }, (_, i) => (
                      <View key={i} style={[styles.segment, { backgroundColor: i < step! ? iOS.tint : iOS.separator }]} />
                    ))}
                  </View>
                  <AppText variant="subhead" color={iOS.secondaryLabel} style={styles.stepText}>
                    {t('acct.stepOf', { step: step!, total: total! })}
                  </AppText>
                </View>
              ) : null}

              {eyebrow ? (
                <AppText variant="subhead" weight="600" color={iOS.secondaryLabel} style={styles.eyebrow}>{eyebrow}</AppText>
              ) : null}
              <AppText variant="title1" accessibilityRole="header">{title}</AppText>
              {subtitle ? (
                <AppText variant="body" color={iOS.secondaryLabel} style={styles.subtitle}>{subtitle}</AppText>
              ) : null}

              <View style={styles.content}>{children}</View>

              {onSignOut ? (
                <View style={styles.signOutWrap}>
                  <Pressable
                    onPress={onSignOut}
                    hitSlop={8}
                    accessibilityRole="button"
                    style={styles.signOut}
                  >
                    <AppText variant="body" weight="500" color={signOutLabel ? theme.brand.tintText : iOS.red}>{signOutLabel ?? t('acct.signOut')}</AppText>
                  </Pressable>
                </View>
              ) : null}
            </View>
          </ScrollView>

          {onNext || onBack || onSkip ? (
            <View style={styles.footer}>
              <View style={[styles.container, styles.footerRow]}>
                {onBack ? (
                  <Pressable
                    onPress={onBack}
                    accessibilityRole="button"
                    accessibilityLabel={t('acct.back')}
                    style={styles.backBtn}
                  >
                    <BackArrow size={22} color={iOS.link} />
                  </Pressable>
                ) : null}
                {onSkip ? (
                  <View style={styles.flex}>
                    <Button variant="plain" onPress={onSkip} fullWidth>{skipLabel ?? t('acct.skip')}</Button>
                  </View>
                ) : null}
                {onNext ? (
                  <View style={styles.next}>
                    <Button onPress={onNext} loading={nextLoading} disabled={nextDisabled} fullWidth>
                      {nextLabel ?? t('acct.next')}
                    </Button>
                  </View>
                ) : null}
              </View>
            </View>
          ) : null}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ScreenGround>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: 'transparent' },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 24 },
  container: { width: '100%', maxWidth: 520, alignSelf: 'center' },
  progressWrap: { marginBottom: 24 },
  track: { flexDirection: 'row', gap: 6 },
  segment: { flex: 1, height: 4, borderRadius: 2 },
  stepText: { marginTop: 8 },
  eyebrow: { marginBottom: 6 },
  subtitle: { marginTop: 8 },
  content: { marginTop: 24 },
  signOutWrap: { alignItems: 'center', marginTop: 32 },
  signOut: { minHeight: TOUCH.min, justifyContent: 'center', paddingHorizontal: 12 },
  footer: {
    paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator,
  },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  backBtn: {
    width: TOUCH.min + 6, height: TOUCH.min + 6, borderRadius: RADIUS.capsule,
    alignItems: 'center', justifyContent: 'center', backgroundColor: iOS.fill,
  },
  next: { flex: 1.4 },
})

export default OnboardingShell
