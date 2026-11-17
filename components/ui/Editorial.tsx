/**
 * The editorial voice — Playfair Display.
 *
 * THIS IS THE ONLY COMPONENT PERMITTED TO SET THE SERIF. The design system is
 * unusually strict about it, and the rule is quoted here so it survives:
 *
 *   "Only for one hero line per screen and a single emotional word inside a
 *    card. Never for nav bars, lists, buttons or controls, those stay SF Pro
 *    so Dynamic Type and accessibility sizes scale correctly."
 *
 * Two variants, matching the two permitted uses:
 *   <EditorialHero>  the one hero line on a screen
 *   <EditorialWord>  the single emotional word inside a card (italic, tinted)
 *
 * Both opt into Dynamic Type via allowFontScaling, which is the RN equivalent
 * of the system's "register via UIFontMetrics so the serif scales too".
 *
 * Arabic never takes the serif: Playfair has no Arabic coverage, so an Arabic
 * hero falls back to the Arabic face at the same size and the screen still reads.
 */
import React from 'react'
import { type TextStyle, type StyleProp } from 'react-native'
import { Text } from './Text'
import { FONT, EDITORIAL_TYPE, BRAND, MAX_TEXT_SCALE } from '../../constants/design'
import { IS_RTL } from '../../lib/locale'
import { RTL_TEXT } from '../../lib/direction'

type Size = keyof typeof EDITORIAL_TYPE

interface Props {
  children: React.ReactNode
  size?: Size
  italic?: boolean
  color?: string
  center?: boolean
  numberOfLines?: number
  style?: StyleProp<TextStyle>
}

function useSerif(italic: boolean): string | undefined {
  // Playfair carries no Arabic. In Arabic the hero line takes the Arabic face.
  if (IS_RTL) return FONT.BRAND.semibold
  return italic ? FONT.EDITORIAL.italic : FONT.EDITORIAL.regular
}

/**
 * The one hero line on a screen. If you are reaching for a second one, the
 * screen wants a headline in SF Pro instead.
 */
export function EditorialHero({
  children, size = 'hero', italic = false, color = BRAND.midnight,
  center, numberOfLines, style,
}: Props) {
  const family = useSerif(italic)
  const t = EDITORIAL_TYPE[size]
  return (
    <Text
      allowFontScaling
      maxFontSizeMultiplier={MAX_TEXT_SCALE}
      numberOfLines={numberOfLines}
      style={[
        RTL_TEXT,
        {
          fontFamily: family,
          fontWeight: IS_RTL ? '600' : undefined,
          fontSize: t.size,
          lineHeight: t.lineHeight,
          letterSpacing: 0,
          color,
          textAlign: center ? 'center' : RTL_TEXT?.textAlign,
        },
        style,
      ]}
    >
      {children}
    </Text>
  )
}

/**
 * A single emotional word inside a card — "Active", "Steady", "Resting".
 * Italic and tinted, per the system's own specimen. One per card.
 */
export function EditorialWord({
  children, color = BRAND.indigo, size = 'accent', style, ...rest
}: Props) {
  return (
    <EditorialHero size={size} italic color={color} style={style} {...rest}>
      {children}
    </EditorialHero>
  )
}

export default EditorialHero
