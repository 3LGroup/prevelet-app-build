/**
 * Card — a Liquid Glass group.
 *
 * v2 gives a card three properties and no more: a THICK material face, the
 * 22pt group radius (founder's handoff), and the soft tinted lift from the elevation table.
 * It does NOT get a gradient face. The loop gradient is for gauges and
 * progress; a gradient on every card is what the system means when it says
 * brand character lives only in the serif, the Aura and a few custom widgets.
 *
 * Padding is 16, so a control nested directly inside lands on the concentric
 * inner radius of 22 − 16 = 6; controls keep the system's `inner` 14 for now. Use
 * `concentric()` rather than guessing when nesting at other paddings.
 */
import React from 'react'
import { View, Pressable, StyleSheet, useColorScheme, type ViewStyle } from 'react-native'
import { Text } from './Text'
import { cn } from '../../lib/utils'
import { iOS, radius, cardShadow } from './ios'
import { Glass } from './Material'
import { SPACE, DARK_MODE_SUPPORTED, BRAND } from '../../constants/design'
import { RTL_TEXT } from '../../lib/direction'

export interface CardProps {
  children: React.ReactNode
  className?: string
  onPress?: () => void
  /**
   * default  · thick glass, the standard group
   * elevated · the same face with the raised lift, for one card per screen
   * outlined · no fill, hairline only
   * filled   · systemFill, for a well INSIDE another card
   */
  variant?: 'default' | 'elevated' | 'outlined' | 'filled'
  /**
   * Extra STATIC style, appended to the internal style array.
   * Must stay a plain object — a function style is dropped by NativeWind when
   * combined with className.
   */
  style?: ViewStyle | null
}

export function Card({ children, className, onPress, variant = 'default', style }: CardProps) {
  // The hook must run UNCONDITIONALLY — `DARK_MODE_SUPPORTED && useColorScheme()`
  // short-circuits on non-iOS and changes the hook count between renders,
  // which React reports as "rendered fewer hooks than expected".
  const scheme = useColorScheme()
  const deep = DARK_MODE_SUPPORTED && scheme === 'dark'
  const Comp: any = onPress ? Pressable : View

  // Outlined and filled are flat by definition — no material, no lift.
  if (variant === 'outlined' || variant === 'filled') {
    return (
      <Comp
        onPress={onPress}
        className={className}
        style={[
          styles.base,
          variant === 'outlined' ? styles.outlined : (deep ? styles.filledDeep : styles.filled),
          style ?? null,
        ]}
      >
        {children}
      </Comp>
    )
  }

  // Dark mode has no glass: Midnight is the ground and a translucent white
  // face over it reads as haze rather than as a surface.
  if (deep) {
    return (
      <Comp onPress={onPress} className={className} style={[styles.base, styles.deep, style ?? null]}>
        {children}
      </Comp>
    )
  }

  // Split the className: classes that position the card among its SIBLINGS
  // (flex, margin, size, self-alignment) must sit on the outermost element or
  // they never reach the parent's layout. Putting `flex-1` on the inner view
  // is what collapsed the check-in question card to zero height on iOS — web's
  // CSS flex happened to paper over it, so it only showed up on device.
  const { outer, inner } = splitLayoutClasses(className)

  return (
    <View className={outer} style={[variant === 'elevated' ? styles.elevated : cardShadow, style as ViewStyle]}>
      {/* A solid card, never see-through glass: the founder's palette fixes cards at
          the theme's card surface (#FFFFFF) with its thin outline (#DFD9E9), on every
          device (15 Nov 2026 handoff, Color Tokens). */}
      <Glass material="card" flat radius={radius.card} border style={styles.grow}>
        <Comp onPress={onPress} className={inner} style={[styles.inner, styles.grow]}>
          {children}
        </Comp>
      </Glass>
    </View>
  )
}

const OUTER_PREFIX = /^(flex|grow|shrink|basis|self|m[trblxyse]?-|w-|h-|min-|max-|z-|absolute|relative|top-|bottom-|left-|right-|inset)/

/** Route layout classes to the outer wrapper and content classes inside. */
function splitLayoutClasses(className?: string): { outer?: string; inner?: string } {
  if (!className) return {}
  const outer: string[] = [], inner: string[] = []
  for (const c of className.split(/\s+/).filter(Boolean)) {
    (OUTER_PREFIX.test(c.replace(/^-/, '')) ? outer : inner).push(c)
  }
  return { outer: outer.join(' ') || undefined, inner: inner.join(' ') || undefined }
}

export function CardHeader({ children, className }: { children: React.ReactNode; className?: string }) {
  return <View className={cn('mb-3', className)}>{children}</View>
}
export function CardTitle({ children, className }: { children: React.ReactNode; className?: string }) {
  return <Text style={[RTL_TEXT, styles.title]} className={className}>{children}</Text>
}
export function CardDescription({ children, className }: { children: React.ReactNode; className?: string }) {
  return <Text style={[RTL_TEXT, styles.desc]} className={className}>{children}</Text>
}
export function CardContent({ children, className }: { children: React.ReactNode; className?: string }) {
  return <View className={className}>{children}</View>
}
export function CardFooter({ children, className }: { children: React.ReactNode; className?: string }) {
  return <View style={styles.footer} className={className}>{children}</View>
}

export interface SectionCardProps {
  title: string
  subtitle?: string
  icon?: React.ReactNode
  children: React.ReactNode
  className?: string
  action?: React.ReactNode
}

export function SectionCard({ title, subtitle, icon, children, className, action }: SectionCardProps) {
  return (
    <Card className={className}>
      <View style={styles.sectionHead}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
          {icon ? <View style={{ marginEnd: 10 }}>{icon}</View> : null}
          <View style={{ flex: 1 }}>
            <Text style={[RTL_TEXT, styles.title]}>{title}</Text>
            {subtitle ? <Text style={[RTL_TEXT, styles.desc]}>{subtitle}</Text> : null}
          </View>
        </View>
        {action}
      </View>
      {children}
    </Card>
  )
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.card, padding: SPACE[4] },
  inner: { padding: SPACE[4] },
  // flexGrow, not flex:1 — flex:1 sets flexBasis 0, which collapses a
  // content-sized card to nothing when its parent has no fixed height.
  grow: { flexGrow: 1 },
  elevated: { shadowColor: BRAND.indigo, shadowOpacity: 0.14, shadowRadius: 30, shadowOffset: { width: 0, height: 10 }, elevation: 6 },
  deep: { backgroundColor: iOS.deepCard, borderWidth: StyleSheet.hairlineWidth, borderColor: iOS.deepSeparator },
  outlined: { backgroundColor: 'transparent', borderWidth: StyleSheet.hairlineWidth, borderColor: iOS.separator },
  filled: { backgroundColor: iOS.fill },
  filledDeep: { backgroundColor: iOS.deepSunken },
  title: { fontSize: 17, fontWeight: '600', color: iOS.label },
  desc: { fontSize: 16, color: iOS.secondaryLabel, marginTop: 2 },
  footer: { marginTop: 14, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator, flexDirection: 'row', alignItems: 'center' },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
})

export default Card
