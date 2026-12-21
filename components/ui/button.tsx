/**
 * Button — the six stock SwiftUI styles, tinted Prevelet Indigo.
 *
 * On iOS 26 every style except the bare text ones is a real Liquid Glass
 * capsule: `GlassView` (UIGlassEffect, the material SwiftUI's .glass and
 * .glassProminent styles are made of) with the system's interactive press
 * response. Filled = glass tinted Indigo with a white label; tinted, gray and
 * glass = clear glass with an Indigo or label-colour title. Unlike the
 * SwiftUI Button in @expo/ui beta.9 — which could not stretch its capsule —
 * these fill any width, hold a spinner, and carry an SF Symbol.
 *
 * v2: "Every control below maps 1:1 to a stock SwiftUI view." The six styles
 * on the components page, and what each one is:
 *
 *   filled   · Indigo capsule, white label     — the primary action
 *   tinted   · Indigo at 15%, Indigo label     — a secondary action
 *   gray     · systemFill, Indigo label        — a tertiary action
 *   glass    · regular glass, label colour     — an action floating over content
 *   plain    · no fill, Indigo label           — an inline action
 *   delete   · no fill, systemRed label        — destructive
 *
 * No gradient. The previous revision put the brand gradient on the fill of
 * every primary button; in v2 the gradient belongs to gauges and progress, and
 * a filled button is a flat tint exactly as it is in UIKit.
 *
 * `prominent` adds the one loud treatment the system does sanction: the CTA
 * ringed in Soft Indigo. It is for a screen's single most important action and
 * nothing else.
 */
import React from 'react'
import { Pressable, View, ActivityIndicator, StyleSheet, Platform } from 'react-native'
import { Text } from './Text'
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect'
import { SymbolView, type SFSymbol } from 'expo-symbols'
import { Ionicons } from '@expo/vector-icons'
import { radius } from './ios'
import { Glass } from './Material'
import { SHADOW, CTA_RING, CONTROL, TOUCH } from '../../constants/design'
import { theme } from '../../lib/theme'
import { RTL_TEXT } from '../../lib/direction'

/** Real Liquid Glass is available: iOS 26+. */
const LIQUID_GLASS = Platform.OS === 'ios' && isLiquidGlassAvailable()

/** The Ionicons stand-in for each SF Symbol we use, for web and Android. */
const ICON_FALLBACK: Record<string, keyof typeof Ionicons.glyphMap> = {
  'checkmark': 'checkmark', 'xmark': 'close', 'arrow.right': 'arrow-forward',
  'chevron.left': 'chevron-back', 'chevron.right': 'chevron-forward', 'plus': 'add',
  'magnifyingglass': 'search', 'square.and.arrow.down': 'download-outline', 'square.and.arrow.up': 'share-outline',
  'arrow.clockwise': 'refresh', 'trash': 'trash-outline', 'pencil': 'pencil',
  'bell': 'notifications-outline', 'phone.fill': 'call', 'heart.fill': 'heart',
  'checkmark.circle.fill': 'checkmark-circle', 'exclamationmark.circle.fill': 'alert-circle',
  'pills.fill': 'medical', 'applewatch': 'watch-outline', 'camera': 'camera-outline',
  'envelope': 'mail-outline', 'list.bullet': 'list', 'location.fill': 'location',
  'figure.run': 'walk', 'flag.fill': 'flag',
  'play': 'play-outline', 'pause': 'pause', 'square': 'square-outline', 'chevron.up': 'chevron-up',
  'clock.arrow.circlepath': 'time-outline',
}

export interface ButtonProps {
  children: React.ReactNode
  onPress?: () => void
  /**
   * The six system styles. The legacy names map onto them so the ~40 existing
   * call sites keep their meaning:
   *   default -> filled · secondary -> gray · outline -> glass
   *   ghost/link -> plain · destructive -> delete (filled when prominent)
   */
  variant?:
    | 'filled' | 'tinted' | 'gray' | 'glass' | 'plain' | 'delete'
    | 'default' | 'secondary' | 'outline' | 'ghost' | 'link' | 'destructive'
    /** @deprecated Status colour is not a button fill. Both render as `gray`. */
    | 'success' | 'warning'
  size?: 'default' | 'sm' | 'lg' | 'icon' | 'critical'
  /** The Soft-Indigo-ringed CTA. One per screen, at most. */
  prominent?: boolean
  disabled?: boolean
  loading?: boolean
  className?: string
  textClassName?: string
  fullWidth?: boolean
  accessibilityLabel?: string
  accessibilityHint?: string
  /** An SF Symbol before the title (Ionicons stand-in off iOS). */
  icon?: SFSymbol
  /** Colour for the symbol alone — e.g. a green checkmark on a neutral button. */
  iconColor?: string
  /** Tint for a filled button's glass (default Indigo). */
  tint?: string
  /**
   * On iOS 26, draw the capsule in real Liquid Glass (default true). Off, the
   * design system's flat fallback is drawn instead.
   */
  nativeGlass?: boolean
}

type Style = 'filled' | 'tinted' | 'gray' | 'glass' | 'plain' | 'delete'

const ALIAS: Record<string, Style> = {
  filled: 'filled', tinted: 'tinted', gray: 'gray',
  glass: 'glass', plain: 'plain', delete: 'delete',
  default: 'filled',
  secondary: 'gray',
  outline: 'glass',
  ghost: 'plain',
  link: 'plain',
  destructive: 'delete',
  success: 'gray',
  warning: 'gray',
}

/** Every button colour comes from the theme's `button` roles (theme/themes.ts). */
const B = theme.button

const BG: Record<Style, string> = {
  filled: B.filled.fill,
  tinted: B.tinted.fill,
  gray: B.gray.fill,
  glass: 'transparent',   // painted by <Glass>
  plain: 'transparent',
  delete: 'transparent',
}

const FG: Record<Style, string> = {
  filled: B.filled.title,
  tinted: B.tinted.title,
  gray: B.gray.title,
  glass: B.glass.title,
  plain: B.plain.title,
  delete: B.delete.title,
}

/** Every size clears the 44pt hit minimum. */
const HEIGHT: Record<string, number> = {
  default: CONTROL.button.height,  // 44, her primary/secondary height
  sm: CONTROL.button.small,        // 34 visual; hit is padded below
  lg: 56,
  icon: TOUCH.min,
  critical: TOUCH.critical,
}
/** Her button text: 14 pt Semibold. Safety-critical controls keep 17. */
const FONTSIZE: Record<string, number> = {
  default: 14, sm: 14, lg: 14, icon: 17, critical: 17,
}
/** `sm` is 34pt tall by the spec, so it takes hitSlop to reach 44. */
const HIT_PAD = { top: 5, bottom: 5, left: 4, right: 4 }

export function Button({
  children, onPress, variant = 'filled', size = 'default', prominent = false,
  disabled = false, loading = false, fullWidth = false, className,
  accessibilityLabel, accessibilityHint, icon, iconColor, tint, nativeGlass = true,
}: ButtonProps) {
  const s: Style = ALIAS[variant] ?? 'filled'

  const isDisabled = disabled || loading
  const label = accessibilityLabel || (typeof children === 'string' ? children : undefined)
  const bare = s === 'plain' || s === 'delete'

  // A prominent delete is the one case that takes a fill rather than a label
  // colour: a confirmed destructive action should look like one.
  const fill = prominent && s === 'delete' ? B.delete.fill : s === 'filled' && tint ? tint : BG[s]
  const fg = prominent && s === 'delete' ? theme.text.onTint : FG[s]

  const glyph = icon ? (
    Platform.OS === 'ios' ? (
      <SymbolView name={icon} size={size === 'sm' ? 15 : 18} weight="semibold" tintColor={iconColor ?? fg}
        fallback={null} />
    ) : ICON_FALLBACK[icon] ? (
      <Ionicons name={ICON_FALLBACK[icon]} size={size === 'sm' ? 16 : 20} color={iconColor ?? fg} />
    ) : null
  ) : null

  const body = loading ? (
    <ActivityIndicator color={fg} size="small" />
  ) : typeof children === 'string' ? (
    <Text
      allowFontScaling
      style={[RTL_TEXT, {
        color: fg,
        fontSize: FONTSIZE[size],
        fontWeight: s === 'glass' ? '500' : '600',
        textAlign: 'center',
      }]}
    >
      {children}
    </Text>
  ) : (
    children
  )
  const content = glyph && !loading ? <>{glyph}{body}</> : body

  const frame = [
    styles.base,
    {
      height: HEIGHT[size],
      paddingHorizontal: bare ? 6 : size === 'sm' ? CONTROL.button.smallPaddingX : CONTROL.button.paddingX,
      borderRadius: radius.pill,
      opacity: isDisabled ? 0.4 : 1,
    },
    fullWidth ? styles.full : null,
  ]

  // ── iOS 26: a real Liquid Glass capsule ───────────────────────────────────
  // Filled (and a prominent delete) is glass tinted with the colour and a
  // white title — what .glassProminent is. Tinted, gray and glass are clear
  // glass with a coloured title — what .glass is. Bare text styles stay text.
  if (nativeGlass && LIQUID_GLASS && s !== 'plain' && !(s === 'delete' && !prominent)) {
    const glassTint = s === 'filled' || (prominent && s === 'delete')
      ? (tint ?? (s === 'delete' ? B.delete.fill : B.filled.fill))
      : s === 'tinted' ? B.tinted.glass : undefined
    const titleColor = glassTint && s !== 'tinted' ? B.filled.title
      : s === 'glass' ? B.glass.title : s === 'gray' ? B.gray.title : B.tinted.title
    const h = HEIGHT[size]
    // Layout classes (margins, flex-grow, self-start) belong on the capsule's
    // OUTSIDE. On the Pressable inside the fixed-height glass they pushed the
    // label down and clipped it (founder, 23 Nov 2026: "Continue" sat on the
    // button's bottom edge). A button told to grow fills its share of the row.
    const grows = !!className && /(^|\s)(flex-1|flex-grow|grow)(\s|$)/.test(className)
    const title = loading ? (
      <ActivityIndicator color={titleColor} size="small" />
    ) : typeof children === 'string' ? (
      <Text allowFontScaling style={[RTL_TEXT, { color: titleColor, fontSize: FONTSIZE[size], fontWeight: '600', textAlign: 'center' }]}>
        {children}
      </Text>
    ) : children
    const glassBody = (
      <GlassView
        glassEffectStyle="regular"
        tintColor={glassTint}
        isInteractive={!isDisabled}
        style={[
          { height: h, borderRadius: h / 2, overflow: 'hidden', opacity: isDisabled ? 0.45 : 1 },
          fullWidth || grows ? styles.full : { alignSelf: 'center' },
        ]}
      >
        <Pressable
          onPress={onPress}
          disabled={isDisabled}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={accessibilityHint}
          accessibilityState={{ disabled: isDisabled, busy: loading }}
          hitSlop={size === 'sm' ? HIT_PAD : undefined}
          style={[styles.base, { height: h, paddingHorizontal: size === 'sm' ? CONTROL.button.smallPaddingX : 24 }]}
        >
          {icon && !loading ? (
            <SymbolView name={icon} size={size === 'sm' ? 15 : 19} weight="semibold"
              tintColor={iconColor ?? titleColor} fallback={null} />
          ) : null}
          {title}
        </Pressable>
      </GlassView>
    )
    const capsule = prominent && !isDisabled ? (
      <View style={[{ borderRadius: radius.pill, padding: 5, backgroundColor: CTA_RING }, SHADOW.cta, fullWidth || grows ? styles.full : null]}>
        {glassBody}
      </View>
    ) : glassBody
    return className ? <View className={className} style={fullWidth ? styles.full : null}>{capsule}</View> : capsule
  }

  // Glass is a material, not a colour, so it needs the real component.
  if (s === 'glass') {
    const glass = (
      <Glass
        material="card"
        radius={radius.pill}
        interactive={!isDisabled}
        style={[isDisabled ? null : SHADOW.control, fullWidth ? styles.full : null]}
      >
        <Pressable
          onPress={onPress}
          disabled={isDisabled}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={accessibilityHint}
          accessibilityState={{ disabled: isDisabled, busy: loading }}
          hitSlop={size === 'sm' ? HIT_PAD : undefined}
          style={frame}
        >
          {content}
        </Pressable>
      </Glass>
    )
    return className ? <View className={className} style={fullWidth ? styles.full : null}>{glass}</View> : glass
  }

  const pressable = (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      hitSlop={size === 'sm' ? HIT_PAD : undefined}
      className={prominent && !isDisabled ? undefined : className}
      style={[...frame, { backgroundColor: fill }]}
    >
      {content}
    </Pressable>
  )

  // The CTA ring. Drawn as a padded backing rather than a border so it sits
  // OUTSIDE the capsule, which is what `0 0 0 5px` does in the source.
  if (prominent && !isDisabled) {
    return (
      <View
        className={className}
        style={[
          { borderRadius: radius.pill, padding: 5, backgroundColor: CTA_RING },
          SHADOW.cta,
          fullWidth ? styles.full : null,
        ]}
      >
        {pressable}
      </View>
    )
  }
  return pressable
}

const styles = StyleSheet.create({
  base: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  full: { alignSelf: 'stretch', width: '100%' },
})

export default Button
