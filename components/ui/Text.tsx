import React, { forwardRef } from 'react'
import { Platform, Text as RNText, TextInput as RNTextInput, TextProps, TextInputProps, StyleSheet, StyleProp, TextStyle } from 'react-native'
import { cssInterop } from 'nativewind'
import { iOS, type as T } from './ios'
import { RTL_TEXT } from '../../lib/direction'
import { IS_RTL } from '../../lib/locale'
import { arabicFaceFor, arabicLineHeight, isArabicFace } from '../../lib/arabicType'
import { geistFaceFor, isGeistFace } from '../../lib/latinType'

/**
 * Arabic text in IBM Plex Sans Arabic, at the font its weight calls for, with lines tall
 * enough for its marks. A face set on purpose (the logo, a monospace log, Geist
 * digits) keeps itself. letterSpacing is cleared because it pulls connected Arabic
 * letters apart.
 */
function withArabicFace<S extends TextStyle>(style: StyleProp<S>): StyleProp<TextStyle> {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle
  if (flat.fontFamily && !isArabicFace(flat.fontFamily)) return style
  const family = flat.fontFamily && flat.fontWeight == null ? flat.fontFamily : arabicFaceFor(flat.fontWeight)
  const lineHeight = arabicLineHeight(flat.fontSize, flat.lineHeight)
  return [style, { fontFamily: family, fontWeight: 'normal', letterSpacing: 0 }, lineHeight !== flat.lineHeight ? { lineHeight } : null]
}

const ArabicText = forwardRef<RNText, TextProps>(({ style, ...rest }, ref) => <RNText ref={ref} style={withArabicFace(style)} {...rest} />)
ArabicText.displayName = 'Text'
// A browser starts an empty Arabic field from the left; iOS and Android place it themselves.
const WEB_FIELD = Platform.OS === 'web' ? RTL_TEXT : null
const ArabicTextInput = forwardRef<RNTextInput, TextInputProps>(({ style, ...rest }, ref) => <RNTextInput ref={ref} style={[WEB_FIELD, withArabicFace(style)]} {...rest} />)
ArabicTextInput.displayName = 'TextInput'
if (IS_RTL) {
  cssInterop(ArabicText, { className: 'style' })
  cssInterop(ArabicTextInput, { className: 'style' })
}

/**
 * English text in Geist (founder's handoff, 15 Nov 2026), at the font its weight
 * calls for. A face set on purpose (the logo, the editorial serif, a monospace
 * log) keeps itself.
 */
function withLatinFace<S extends TextStyle>(style: StyleProp<S>): StyleProp<TextStyle> {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle
  if (flat.fontFamily && !isGeistFace(flat.fontFamily)) return style
  const family = flat.fontFamily && flat.fontWeight == null ? flat.fontFamily : geistFaceFor(flat.fontWeight)
  return [style, { fontFamily: family, fontWeight: 'normal' }]
}

const LatinText = forwardRef<RNText, TextProps>(({ style, ...rest }, ref) => <RNText ref={ref} style={withLatinFace(style)} {...rest} />)
LatinText.displayName = 'Text'
const LatinTextInput = forwardRef<RNTextInput, TextInputProps>(({ style, ...rest }, ref) => <RNTextInput ref={ref} style={withLatinFace(style)} {...rest} />)
LatinTextInput.displayName = 'TextInput'
if (!IS_RTL) {
  cssInterop(LatinText, { className: 'style' })
  cssInterop(LatinTextInput, { className: 'style' })
}

/**
 * Use these instead of react-native's Text and TextInput (a test enforces it):
 * IBM Plex Sans Arabic in Arabic, Geist in English.
 */
export const Text = IS_RTL ? ArabicText : LatinText
export const TextInput = IS_RTL ? ArabicTextInput : LatinTextInput
export type Text = RNText
export type TextInput = RNTextInput

type Variant = keyof typeof T
type Props = TextProps & {
  variant?: Variant
  color?: string
  weight?: '400' | '500' | '600' | '700'
  center?: boolean
}

/**
 * iOS type-ramp text in the app's face (Geist / IBM Plex Sans Arabic). Defaults to `body` at the
 * primary label color. e.g. <AppText variant="largeTitle">…</AppText>
 */
export function AppText({ variant = 'body', color, weight, center, style, ...rest }: Props) {
  return (
    <Text
      style={[
        T[variant],
        RTL_TEXT,
        { color: color ?? iOS.label },
        weight ? { fontWeight: weight } : null,
        center ? styles.center : null,
        style,
      ]}
      {...rest}
    />
  )
}

// Named shortcuts for the common roles.
export const LargeTitle = (p: Props) => <AppText variant="largeTitle" {...p} />
export const Title1 = (p: Props) => <AppText variant="title1" {...p} />
export const Title2 = (p: Props) => <AppText variant="title2" {...p} />
export const Title3 = (p: Props) => <AppText variant="title3" {...p} />
export const Headline = (p: Props) => <AppText variant="headline" {...p} />
export const Body = (p: Props) => <AppText variant="body" {...p} />
export const Callout = (p: Props) => <AppText variant="callout" {...p} />
export const Subhead = (p: Props) => <AppText variant="subhead" {...p} />
export const Footnote = (p: Props) => <AppText variant="footnote" {...p} />
export const Caption = (p: Props) => <AppText variant="caption1" {...p} />
/** Secondary-colored footnote — the iOS "secondary label". */
export const SecondaryText = (p: Props) => <AppText variant="subhead" color={iOS.secondaryLabel} {...p} />

const styles = StyleSheet.create({ center: { textAlign: 'center' } })
