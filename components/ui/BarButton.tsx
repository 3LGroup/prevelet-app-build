/**
 * A navigation-bar button — what goes in a native bar's headerRight. Just the
 * glyph (an SF Symbol on iOS) or a short label: on iOS 26 the system draws the
 * Liquid Glass around bar items itself, so the button must not bring its own
 * capsule (that would be glass on glass).
 */
import React from 'react'
import { Pressable, Platform, StyleSheet, View } from 'react-native'
import { SymbolView, type SFSymbol } from 'expo-symbols'
import { Ionicons } from '@expo/vector-icons'
import { AppText } from './Text'
import { theme } from '../../lib/theme'
import { tintAlpha } from '../../constants/design'

export function BarButton({
  symbol, fallbackIcon, label, onPress, accessibilityLabel, color = theme.brand.tint, round = false,
}: {
  /** SF Symbol (iOS) + Ionicons stand-in (web/Android). Omit both for a text label. */
  symbol?: SFSymbol
  fallbackIcon?: keyof typeof Ionicons.glyphMap
  /** Text instead of a glyph — e.g. an initial for the profile button. */
  label?: string
  onPress: () => void
  accessibilityLabel: string
  color?: string
  /**
   * Narrow enough that iOS 26's glass around it is a 44-pt circle, like Apple's own back
   * button, not a wider capsule (founder, 14 Dec 2026: the Arabic back button's size). The
   * touch area stays 44 pt and more through hitSlop.
   */
  round?: boolean
}) {
  return (
    <Pressable onPress={onPress} hitSlop={round ? 10 : 8} style={round && Platform.OS === 'ios' ? styles.round : styles.hit} accessibilityRole="button" accessibilityLabel={accessibilityLabel}>
      {label ? (
        // iOS 26 draws the glass circle round the bar button itself; elsewhere
        // the initial gets its own tinted disc, or it reads as a stray letter.
        // A word ("Cancel", "Edit") stays plain text: it doesn't fit the disc.
        <View style={Platform.OS === 'ios' || label.length > 2 ? null : styles.disc}>
          <AppText weight="600" style={{ fontSize: 17, color: Platform.OS === 'ios' ? theme.text.primary : theme.brand.tintText }}>{label}</AppText>
        </View>
      ) : symbol && Platform.OS === 'ios' ? (
        <SymbolView name={symbol} size={20} tintColor={color} weight="semibold" />
      ) : fallbackIcon ? (
        <Ionicons name={fallbackIcon} size={24} color={color} />
      ) : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  hit: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  // iOS 26 adds about 3 pt of glass on each side of a bar button's own view: 38 + 6 = 44.
  round: { width: 38, height: 44, alignItems: 'center', justifyContent: 'center' },
  disc: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: tintAlpha(0.14) },
})

export default BarButton
