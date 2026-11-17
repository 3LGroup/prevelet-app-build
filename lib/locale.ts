/**
 * The app language — English or Arabic — fixed for the life of a launch.
 *
 * Like the theme (lib/theme.ts), the language is read SYNCHRONOUSLY at start,
 * before any screen module evaluates: strings, fonts and the layout direction
 * are all resolved from it, and iOS only mirrors its native chrome (the tab
 * bar, SwiftUI controls, navigation) from the first frame. So a change saves,
 * sets React Native's RTL flag, and restarts the app — never a half-flipped
 * screen.
 *
 * Storage: a one-line file on native (expo-file-system, sync), localStorage on
 * web. First launch after this shipped, with no file yet: fall back to React
 * Native's own persisted RTL flag, so someone who had already chosen Arabic
 * stays in Arabic.
 *
 * This module imports nothing from the app, so constants/design.ts and
 * lib/i18n.ts can both read it without a cycle.
 */
import { I18nManager, Platform, DevSettings } from 'react-native'
import { setNativeRTL } from '../modules/prevelet-rtl'

export type Language = 'en' | 'ar'

const KEY = 'prevelet.language'

function langFile() {
  const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system')
  return new File(Paths.document, `${KEY}.txt`)
}

function readSync(): Language {
  try {
    if (Platform.OS === 'web') {
      if (typeof localStorage === 'undefined') return 'en'
      const v = localStorage.getItem(KEY)
      if (v === 'ar' || v === 'en') return v
      // Older builds kept it only inside the persisted settings blob.
      const raw = localStorage.getItem('vitala-settings')
      return raw && /"language"\s*:\s*"ar"/.test(raw) ? 'ar' : 'en'
    }
    const file = langFile()
    const v = file.exists ? file.textSync().trim() : ''
    if (v === 'ar' || v === 'en') return v
    return I18nManager.isRTL ? 'ar' : 'en'
  } catch {
    return 'en'
  }
}

/** The language this launch is drawn in. */
export const LANG: Language = readSync()

/**
 * Has a language ever been chosen on THIS device? False on a fresh install —
 * only then may the language saved on the account (profiles.language) be
 * applied automatically; an explicit choice here always wins.
 */
export function hasLocalLanguageChoice(): boolean {
  try {
    if (Platform.OS === 'web') return typeof localStorage !== 'undefined' && localStorage.getItem(KEY) != null
    return langFile().exists
  } catch {
    return true
  }
}
export const IS_RTL = LANG === 'ar'

/** BCP-47 locale for dates and times: Arabic month names, Gregorian calendar,
 *  Western digits (numerals never localise — see lib/direction.ts). */
export const DATE_LOCALE = IS_RTL ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB'

/** Point React Native's layout direction at a language. */
function setNativeDirection(lang: Language) {
  const rtl = lang === 'ar'
  try {
    I18nManager.allowRTL(rtl)
    I18nManager.forceRTL(rtl)
    I18nManager.swapLeftAndRightInRTL(true)
  } catch {}
  // UIKit/SwiftUI chrome (tab bar, native controls, SF Symbols) — RN's new
  // architecture doesn't pass the direction to them on its own.
  setNativeRTL(rtl)
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    document.documentElement.dir = rtl ? 'rtl' : 'ltr'
    document.documentElement.lang = lang
  }
}

// Every launch: make RN's direction agree with the stored language (it also
// persists its own flag, but the file is the source of truth).
setNativeDirection(LANG)

/** Save a language and restart so every screen redraws in it, mirrored. */
export async function applyLanguage(next: Language): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      localStorage.setItem(KEY, next)
    } else {
      const file = langFile()
      if (!file.exists) file.create()
      file.write(next)
    }
  } catch {
    return
  }
  setNativeDirection(next)
  if (next === LANG) return
  if (Platform.OS === 'web') {
    window.location.reload()
    return
  }
  try {
    const Updates = require('expo-updates') as typeof import('expo-updates')
    await Updates.reloadAsync()
  } catch {
    DevSettings.reload()
  }
}
