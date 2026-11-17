/**
 * The app theme — Prevelet (the brand board's indigo) or Classic (the
 * original warm copper-and-navy look the app was rebranded from).
 *
 * A theme changes the design tokens themselves (constants/design.ts), and
 * those are module-level constants every stylesheet reads once at load. So
 * the choice is read SYNCHRONOUSLY here, before design.ts evaluates — from a
 * small file on native, localStorage on web — and a change
 * saves and restarts the app so every screen is drawn in the new palette,
 * rather than half the app updating live and half not.
 *
 * Native storage is a one-line file in the app's documents folder, read with
 * expo-file-system's synchronous API. (Not the keychain: a theme is not a
 * secret, and keychain access fails outright in unsigned builds.)
 */
import { Platform, DevSettings } from 'react-native'
import { THEMES as REGISTRY, THEME_ORDER, type Theme, type ThemeId } from '../theme/themes'

export type ThemeName = ThemeId
export type { Theme }

const KEY = 'prevelet.theme'

/** Required lazily so web never evaluates the native module. */
function themeFile() {
  const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system')
  return new File(Paths.document, `${KEY}.txt`)
}

function readSync(): ThemeName {
  try {
    if (Platform.OS === 'web') {
      const v = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null
      return v && v in REGISTRY ? (v as ThemeName) : 'prevelet'
    }
    const file = themeFile()
    const v = file.exists ? file.textSync().trim() : ''
    return v in REGISTRY ? (v as ThemeName) : 'prevelet'
  } catch {
    return 'prevelet'
  }
}

/** The theme this launch is drawn in. Fixed for the life of the JS bundle. */
export const THEME: ThemeName = readSync()
export const CLASSIC = THEME === 'classic'

/**
 * THE ACTIVE THEME — every colour role, from theme/themes.ts (the control
 * center). Screens read `theme.text.primary`, `theme.button.filled.fill`…
 */
export const theme: Theme = REGISTRY[THEME]

/** For Settings → Appearance: every theme, with a swatch of its own colours. */
export const THEMES = THEME_ORDER.map((id) => {
  const t = REGISTRY[id]
  return { id, name: t.name, description: t.description, swatch: [t.brand.tint, t.brand.ink, t.brand.canvas] as [string, string, string] }
})

/** Save the theme and restart so every screen redraws in it. */
export async function applyTheme(next: ThemeName): Promise<void> {
  if (next === THEME) return
  try {
    if (Platform.OS === 'web') {
      localStorage.setItem(KEY, next)
      window.location.reload()
      return
    }
    const file = themeFile()
    if (!file.exists) file.create()
    file.write(next)
  } catch {
    return
  }
  try {
    const Updates = require('expo-updates') as typeof import('expo-updates')
    await Updates.reloadAsync()
  } catch {
    // Development builds without expo-updates: the dev reload does the same.
    DevSettings.reload()
  }
}
