/**
 * Settings → Appearance: choose the app's theme.
 *
 *   Prevelet · Indigo and lavender, Liquid Glass     ✓
 *   Classic  · The original warm copper and navy
 *
 * Each row's tile is painted in that theme's own tint, so the choice is
 * visible before it is made. Switching saves and restarts the app (the theme
 * is part of the design tokens every screen reads at launch — lib/theme.ts),
 * so it asks first on native.
 */
import React from 'react'
import { Alert, Platform } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { ListSection, Row } from '../ui/List'
import { iOS } from '../ui/ios'
import { THEME, THEMES, applyTheme, type ThemeName } from '../../lib/theme'
import { t as tr } from '../../lib/i18n'

/** Theme names and blurbs in the app language (theme/themes.ts stays English). */
const themeName = (id: string, fallback: string) => {
  const key = `common.theme_${id}_name`
  const s = tr(key)
  return s === key ? fallback : s
}
const themeDesc = (id: string, fallback: string) => {
  const key = `common.theme_${id}_desc`
  const s = tr(key)
  return s === key ? fallback : s
}

export function ThemePicker() {
  const choose = (id: ThemeName, name: string) => {
    if (id === THEME) return
    if (Platform.OS === 'web') { applyTheme(id); return }
    Alert.alert(
      tr('common.switchToTheme', { name }),
      tr('common.themeRestartNote'),
      [
        { text: tr('cancel'), style: 'cancel' },
        { text: tr('common.switch'), onPress: () => { applyTheme(id) } },
      ],
    )
  }
  return (
    <ListSection header={tr('common.appearance')} footer={tr('common.themeFooter')}>
      {THEMES.map((t) => (
        <Row
          key={t.id}
          label={themeName(t.id, t.name)}
          subtitle={themeDesc(t.id, t.description)}
          icon="color-palette"
          iconColor={t.swatch[0]}
          onPress={() => choose(t.id, themeName(t.id, t.name))}
          accessory={t.id === THEME
            ? <Ionicons name="checkmark" size={22} color={iOS.tint} accessibilityLabel={tr('common.selected')} />
            : 'none'}
        />
      ))}
    </ListSection>
  )
}

export default ThemePicker
