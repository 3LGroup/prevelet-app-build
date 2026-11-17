/**
 * Switching the app language from Profile, the Welcome screen or onboarding.
 *
 * The language is fixed per launch (lib/locale.ts): `applyLanguage` saves the
 * choice and restarts the app so text, fonts and native direction are right
 * from the first frame. Before that we also
 *   · mirror it into the settings store (voice guidance reads it there), and
 *   · save it on the person's profile (`profiles.language`) when signed in,
 *     so the server and other devices know which language to use.
 */
import { supabase } from '../supabase'
import { applyLanguage, LANG, t, type Language } from '../i18n'
import { useSettingsStore } from '../../stores/settingsStore'
import { useAuthStore } from '../../stores/authStore'
import { speak } from '../voice'
import { confirmAction } from './notify'

/** Language names are always shown in their own script (the same in both
 *  dictionaries), so someone who can't read the current one finds theirs. */
export function languageName(lang: Language): string {
  return t(lang === 'ar' ? 'acct.langNameAr' : 'acct.langNameEn')
}

export const LANGUAGES: Language[] = ['en', 'ar']

/**
 * Switch to `lang`. Returns false when nothing changed (same language, or
 * the person cancelled the confirmation). With `confirm`, native asks first
 * because the app restarts and anything unsaved on screen is lost.
 */
export async function switchLanguage(lang: Language, opts: { confirm?: boolean } = {}): Promise<boolean> {
  if (lang === LANG) return false
  if (opts.confirm) {
    const ok = await confirmAction({
      title: t('acct.langSwitchTitle', { language: languageName(lang) }),
      message: t('acct.langSwitchBody'),
      confirmLabel: t('acct.langSwitchConfirm'),
    })
    if (!ok) return false
  }

  const settings = useSettingsStore.getState()
  settings.setLanguage(lang)

  // Best effort: a failed save must never trap someone in a language they
  // can't read. The device choice (applyLanguage) is what the app uses.
  const profile = useAuthStore.getState().profile
  if (profile?.id) {
    const { error } = await supabase.from('profiles').update({ language: lang }).eq('id', profile.id)
    if (error) console.warn('[account] language not saved on profile:', error.message)
  }

  if (settings.voiceGuidance) {
    // Spoken in the NEW language, so both dictionaries carry both phrases.
    speak(t(lang === 'ar' ? 'acct.langSpokenAr' : 'acct.langSpokenEn'), { force: true })
  }
  await applyLanguage(lang)
  return true
}
