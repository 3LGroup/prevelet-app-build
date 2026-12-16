import React from 'react'
import { View, Image } from 'react-native'
import { Text } from '../ui/Text'
import { LOGO_DIRECTION, WEB_LTR } from '../../lib/direction'
import { theme } from '../../lib/theme'
import { FONT } from '../../constants/design'
import { IS_RTL } from '../../lib/locale'

/**
 * Prevelet brand mark — the approved logo: a continuous indigo ribbon that
 * loops back on itself, reading as both a P and an unbroken cycle. It ships as
 * the supplied raster at 1024 rather than a traced path, because tracing a
 * hand-drawn ribbon into SVG path data is how a logo quietly stops matching
 * the brand book.
 *
 * Inside the app the ribbon stands on its own: never on the app icon's square
 * (Nov 2026 item 8). `tone` picks the ribbon for the surface it sits on:
 *  - 'navy'  → the dark ribbon, for light grounds
 *  - 'creme' → the pale ribbon, for dark grounds
 * The app's auth screens stay light in dark mode, so the tone follows the ground, not the phone.
 */
const RIBBON = require('../../assets/images/brand-mark.png')
const PALE_RIBBON = require('../../assets/images/splash-mark.png')
const RIBBON_ASPECT = 1024 / 942 // brand-mark.png, built from the founder's 15 Nov 2026 P Logo.svg
/** The ribbon's width inside splash-mark.png, which keeps a margin around it. */
const PALE_RIBBON_SHARE = 476 / 1024

export function PreveletMark({ size = 80, tone = 'navy' }: { size?: number; tone?: 'navy' | 'creme' }) {
  const pale = tone === 'creme'
  const whole = size / PALE_RIBBON_SHARE
  return (
    <View style={{ width: size, height: size }} accessible accessibilityRole="image" accessibilityLabel="Prevelet">
      {pale ? (
        <Image
          source={PALE_RIBBON}
          resizeMode="contain"
          style={{ position: 'absolute', left: (size - whole) / 2, top: (size - whole) / 2, width: whole, height: whole }}
        />
      ) : (
        <Image source={RIBBON} resizeMode="contain" style={{ width: size, height: size }} />
      )}
    </View>
  )
}

/**
 * Full vertical lockup: the mark and "Prevelet" in Poppins SemiBold, mixed
 * case, Deep Indigo. No tagline by default — none is approved yet (Language &
 * Personality, "Brand decisions"); pass one only once the team has chosen it.
 */
export function PreveletLockup({
  markSize = 76,
  tone = 'navy',
  tagline = null,
  showMark = true,
  wordSize,
}: {
  markSize?: number
  /** The name's size; by default it follows the mark. */
  wordSize?: number
  tone?: 'navy' | 'creme'
  tagline?: string | null
  showMark?: boolean
}) {
  const word = tone === 'creme' ? theme.brand.onInk : theme.brand.ink
  const tag = tone === 'creme' ? theme.brand.tintLift : theme.brand.tint
  const size = wordSize ?? Math.max(30, markSize * 0.5)
  return (
    // The logo is NEVER mirrored — pin its direction regardless of locale.
    <View {...WEB_LTR} style={[{ alignItems: 'center' }, LOGO_DIRECTION]}>
      {showMark ? <PreveletMark size={markSize} tone={tone} /> : null}
      <Text
        allowFontScaling={false}
        style={{ fontFamily: FONT.LOGO.semibold, fontSize: size, lineHeight: size * 1.15, color: word, marginTop: showMark ? 14 : 0, letterSpacing: -0.5 }}
      >
        Prevelet
      </Text>
      {tagline ? (
        <Text
          allowFontScaling={false}
          style={{ fontFamily: FONT.BRAND.regular, fontSize: Math.max(10, size * 0.28), letterSpacing: IS_RTL ? 0 : size * 0.14, paddingStart: IS_RTL ? 0 : size * 0.14, color: tag, marginTop: 2 }}
        >
          {tagline}
        </Text>
      ) : null}
    </View>
  )
}

/**
 * Horizontal lockup — the ribbon followed by "Prevelet", for the Home header
 * above the greeting (Nov 2026 updates, item 8). Proportions follow the
 * supplied horizontal logo: the name's cap height is 0.8× the ribbon's height,
 * 0.1× apart, caps centred on the ribbon. Built from the 1024 ribbon (brand-
 * mark.png, the supplied raster with its plate removed) and live text, so it
 * stays sharp at any size; the supplied file is only 306 px wide.
 */
// Poppins' cap height is ~0.7 em; the text box is taller than the caps, so
// the name is nudged to put its caps (not its line box) on the ribbon's centre.
const CAP_EM = 0.7

export function PreveletWordmark({ height = 24, wordSize }: {
  height?: number
  /** The word's size in pt when it is set apart from the symbol's height
   *  (Home: symbol 40, word 20 — founder's handoff, 15 Nov 2026). */
  wordSize?: number
}) {
  const fontSize = wordSize ?? (height * 0.8) / CAP_EM
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Prevelet"
      {...WEB_LTR}
      style={[{ flexDirection: 'row', alignItems: 'center' }, LOGO_DIRECTION]}
    >
      <Image source={RIBBON} style={{ width: wordSize ? height : height * RIBBON_ASPECT, height }} resizeMode="contain" />
      <Text
        allowFontScaling={false}
        style={{
          fontFamily: FONT.LOGO.medium,
          fontSize,
          lineHeight: fontSize * 1.2,
          color: theme.brand.ink,
          // Open tracking and a tight gap, as in the supplied logo (the P's
          // own side bearing supplies most of the 0.1× gap).
          letterSpacing: fontSize * 0.015,
          marginStart: wordSize ? 6 : height * 0.02,
          transform: [{ translateY: fontSize * 0.04 }],
        }}
      >
        Prevelet
      </Text>
    </View>
  )
}
