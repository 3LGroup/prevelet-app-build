/**
 * NativeButton — a Liquid Glass button with an SF Symbol.
 *
 * Kept as a name for the call sites that want a symbol + label action; it is
 * the design system's Button, which on iOS 26 is a real `UIGlassEffect`
 * capsule with the system's interactive press response (see button.tsx).
 *
 * It used to be @expo/ui's SwiftUI Button. That control, in the 0.2.0-beta.9
 * this SDK can use, cannot stretch its glass capsule — `frame(maxWidth:)`
 * widens only the tap area — so full-width actions rendered as small fixed
 * pills. One glass button everywhere, sized by layout, replaced it.
 */
import React from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import type { SFSymbol } from 'expo-symbols'
import { Button } from './button'

export interface NativeButtonProps {
  label: string
  onPress?: () => void
  /** SF Symbol shown before the label, e.g. "checkmark". */
  systemImage?: SFSymbol
  /**
   * glass      · clear Liquid Glass — a secondary action
   * prominent  · Liquid Glass tinted with the colour — the primary action
   */
  variant?: 'glass' | 'prominent'
  /** Tint of a prominent button's glass. */
  tint?: string
  /** Colour of the symbol alone (e.g. a green checkmark on clear glass). */
  iconColor?: string
  size?: 'small' | 'regular' | 'large' | 'extraLarge'
  fullWidth?: boolean
  disabled?: boolean
  style?: StyleProp<ViewStyle>
  accessibilityLabel?: string
}

export function NativeButton({
  label, onPress, systemImage, variant = 'glass', tint, iconColor,
  size = 'large', fullWidth, disabled, style, accessibilityLabel,
}: NativeButtonProps) {
  const button = (
    <Button
      variant={variant === 'prominent' ? 'filled' : 'glass'}
      size={size === 'small' ? 'sm' : size === 'extraLarge' ? 'lg' : 'default'}
      icon={systemImage}
      iconColor={iconColor}
      tint={tint}
      onPress={onPress}
      disabled={disabled}
      fullWidth={fullWidth}
      accessibilityLabel={accessibilityLabel ?? label}
    >
      {label}
    </Button>
  )
  return style ? <View style={style}>{button}</View> : button
}

export default NativeButton
