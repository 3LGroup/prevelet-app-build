/**
 * GlassIconButton — a round Liquid Glass button holding one SF Symbol, the
 * iOS 26 shape for a single-glyph action ("+", take a dose, close).
 *
 * `tint` fills the glass with a colour and draws the symbol white (the
 * primary action); without it the glass is clear and the symbol takes
 * `color`. Off iOS 26 it draws the same circle flat, with an Ionicons glyph.
 */
import React from 'react'
import { Pressable, Platform, View, StyleSheet } from 'react-native'
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect'
import { SymbolView, type SFSymbol } from 'expo-symbols'
import { Ionicons } from '@expo/vector-icons'
import { BRAND, SYSTEM } from '../../constants/design'
import { theme } from '../../lib/theme'

const LIQUID_GLASS = Platform.OS === 'ios' && isLiquidGlassAvailable()

interface Props {
  symbol: SFSymbol
  /** Ionicons glyph for web and Android. */
  fallbackIcon: keyof typeof Ionicons.glyphMap
  onPress?: () => void
  accessibilityLabel: string
  size?: number
  tint?: string
  color?: string
  disabled?: boolean
}

export function GlassIconButton({
  symbol, fallbackIcon, onPress, accessibilityLabel, size = 46, tint, color = BRAND.indigo, disabled,
}: Props) {
  const glyphColor = tint ? theme.text.onTint : color
  const glyphSize = Math.round(size * 0.42)
  const hit = Math.max(0, (44 - size) / 2)
  const press = (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={hit}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      style={[styles.center, { width: size, height: size }]}
    >
      {Platform.OS === 'ios' ? (
        <SymbolView name={symbol} size={glyphSize} weight="semibold" tintColor={glyphColor}
          fallback={<Ionicons name={fallbackIcon} size={glyphSize} color={glyphColor} />} />
      ) : (
        <Ionicons name={fallbackIcon} size={glyphSize} color={glyphColor} />
      )}
    </Pressable>
  )

  if (LIQUID_GLASS) {
    return (
      <GlassView glassEffectStyle="regular" tintColor={tint} isInteractive={!disabled}
        style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', opacity: disabled ? 0.45 : 1 }}>
        {press}
      </GlassView>
    )
  }
  return (
    <View style={{
      width: size, height: size, borderRadius: size / 2, opacity: disabled ? 0.45 : 1,
      backgroundColor: tint ?? SYSTEM.fill,
    }}>
      {press}
    </View>
  )
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
})

export default GlassIconButton
