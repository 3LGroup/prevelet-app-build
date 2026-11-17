/**
 * Custom app entry — sets layout direction BEFORE any module creates styles.
 *
 * Why this file exists:
 *
 * React Native Web resolves the logical style props (marginStart/marginEnd,
 * paddingStart/paddingEnd) down to physical left/right using
 * `I18nManager.isRTL`, and it does that resolution inside `StyleSheet.create`.
 * `StyleSheet.create` runs at MODULE LOAD.
 *
 * ES imports are hoisted and fully evaluated before any statement in the
 * importing module's body, so calling forceRTL from app/_layout.tsx — even on
 * its first line — is already too late: every component it imports has created
 * its styles by then. The symptom was Arabic list rows rendering with the gap
 * on the outer edge, so every label sat flush against its icon with no spacing.
 *
 * Requiring expo-router/entry only AFTER direction is set is what makes the
 * ordering correct. `main` in package.json points here.
 *
 * Uses require(), not import, precisely so the ordering is explicit and not
 * subject to hoisting.
 */
const { I18nManager, Platform } = require('react-native')

if (Platform.OS === 'web') {
  try {
    // Read the persisted language directly — importing the Zustand store here
    // would pull in the module graph we are trying to run ahead of.
    const raw =
      typeof localStorage !== 'undefined' ? localStorage.getItem('vitala-settings') : null
    const isArabic = !!raw && /"language"\s*:\s*"ar"/.test(raw)

    I18nManager.allowRTL(isArabic)
    I18nManager.forceRTL(isArabic)

    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.dir = isArabic ? 'rtl' : 'ltr'
      document.documentElement.lang = isArabic ? 'ar' : 'en'
    }
  } catch (e) {
    // Never block boot on a direction failure.
  }
}

require('expo-router/entry')
