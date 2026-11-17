/**
 * English / العربية — offered before onboarding (Welcome), during it (role
 * screen) and at the top of Profile (File 01 §02, §08).
 *
 * Choosing the other language saves it and restarts the app
 * (lib/account/language.ts → applyLanguage), so the whole interface —
 * text, fonts and direction — redraws in it from the first frame.
 */
import React, { useState } from 'react'
import { View, Pressable, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { AppText, Segmented, iOS } from '../ui'
import { Glass } from '../ui/Material'
import { LANG, t, type Language } from '../../lib/i18n'
import { LANGUAGES, languageName, switchLanguage } from '../../lib/account/language'
import { RADIUS, TOUCH, tintAlpha } from '../../constants/design'

/**
 * Two compact pills, the current language marked. For the Welcome screen and
 * the onboarding hero. `onDark` is for the midnight hero.
 */
export function LanguagePills({ tone = 'default', confirm = false }: { tone?: 'default' | 'onDark'; confirm?: boolean }) {
  const [busy, setBusy] = useState(false)
  const dark = tone === 'onDark'
  const choose = async (lang: Language) => {
    if (busy || lang === LANG) return
    setBusy(true)
    const changed = await switchLanguage(lang, { confirm })
    if (!changed) setBusy(false)
  }
  return (
    <View
      style={[styles.pills, { backgroundColor: dark ? tintAlpha(0.16, iOS.creme) : iOS.fill }]}
      accessibilityRole="radiogroup"
      accessibilityLabel={t('acct.language')}
    >
      {LANGUAGES.map((lang) => {
        const on = lang === LANG
        return (
          <Pressable
            key={lang}
            onPress={() => choose(lang)}
            disabled={busy}
            hitSlop={{ top: 3, bottom: 3 }}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={languageName(lang)}
            accessibilityHint={on ? undefined : t('acct.langSwitchHint')}
            style={[
              styles.pill,
              on ? { backgroundColor: dark ? iOS.creme : iOS.sheet } : null,
            ]}
          >
            <AppText
              variant="subhead"
              weight={on ? '600' : '500'}
              color={dark ? (on ? iOS.navy : iOS.onDeep) : (on ? iOS.label : iOS.secondaryLabel)}
            >
              {languageName(lang)}
            </AppText>
          </Pressable>
        )
      })}
    </View>
  )
}

/**
 * The prominent toggle at the top of Profile: a labelled card holding the
 * system segmented control. Cancelling the restart prompt puts the control
 * back (it is remounted, since the native control keeps its own selection).
 */
export function LanguageToggle() {
  const [nonce, setNonce] = useState(0)
  const options = LANGUAGES.map(languageName)
  const onChange = async (index: number) => {
    const lang = LANGUAGES[index]
    if (!lang || lang === LANG) return
    const changed = await switchLanguage(lang, { confirm: true })
    if (!changed) setNonce((n) => n + 1)
  }
  return (
    <Glass material="thick" radius={RADIUS.group} border={false} style={styles.card}>
      <View style={styles.cardHead}>
        <Ionicons name="globe-outline" size={20} color={iOS.secondaryLabel} />
        <View style={styles.gap8} />
        <AppText variant="body" weight="600">{t('acct.language')}</AppText>
      </View>
      <Segmented
        key={nonce}
        options={options}
        selectedIndex={Math.max(0, LANGUAGES.indexOf(LANG))}
        onChange={onChange}
        style={styles.segmented}
      />
    </Glass>
  )
}

const styles = StyleSheet.create({
  pills: { flexDirection: 'row', borderRadius: RADIUS.capsule, padding: 3, gap: 2 },
  pill: {
    minHeight: TOUCH.min - 6,
    minWidth: TOUCH.min,
    paddingHorizontal: 14,
    borderRadius: RADIUS.capsule,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { padding: 16 },
  cardHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  gap8: { width: 8 },
  segmented: { minHeight: 36 },
})
