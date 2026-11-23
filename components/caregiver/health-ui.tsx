import React from 'react'
import { View, Pressable, ViewStyle, StyleSheet } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { cn } from '../../lib/utils'
import { iOS, radius, cardShadow } from '../ui/ios'
import { AppText, Text, Title3 } from '../ui/Text'
import { Glass } from '../ui/Material'
import { ScreenGround } from '../ui/Aura'
import { tintAlpha } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t as tr } from '../../lib/i18n'

/**
 * Shared caregiver-side primitives — native iOS look (Apple HIG), Prevelet
 * (copper/navy) palette. Same export names/props as before; internals now
 * delegate to the app's iOS design tokens (components/ui/ios.ts) so this
 * reads as one system with the rest of the app.
 */
// Kept as named exports for backward compatibility — values now mapped onto
// the shared iOS token set rather than a bespoke palette.
export const HEALTH_BG = iOS.groupedBg
export const HEALTH_CARD = iOS.card
export const HEALTH_LABEL = iOS.secondaryLabel
export const HEALTH_SEPARATOR = iOS.separator
export const NAVY = iOS.navy
export const GREY = iOS.secondaryLabel
export const COPPER = iOS.tint
export const CREME = iOS.creme
export const BIT_BLUE = iOS.groupedBg

export function CareScreen({ children, edges = ['top'] as ('top' | 'bottom' | 'left' | 'right')[] }: { children: React.ReactNode; edges?: ('top' | 'bottom' | 'left' | 'right')[] }) {
  return (
    <ScreenGround>
      <SafeAreaView style={{ flex: 1, backgroundColor: 'transparent' }} edges={edges}>
        {children}
      </SafeAreaView>
    </ScreenGround>
  )
}

/** Scroll-away large title row — standard iOS sizing, optional trailing control. */
export function LargeTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <View style={styles.titleRow}>
      <View style={{ flex: 1 }}>
        {subtitle ? <AppText variant="subhead" color={iOS.secondaryLabel} style={{ marginBottom: 2 }}>{subtitle}</AppText> : null}
        <AppText variant="largeTitle" color={iOS.label}>{title}</AppText>
      </View>
      {right ? <View style={{ marginStart: 12, marginBottom: 4 }}>{right}</View> : null}
    </View>
  )
}

/** Section title above a grouped card — standard (not oversized) iOS sizing. */
export function SectionHeader({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Title3 color={iOS.label}>{title}</Title3>
      {action}
    </View>
  )
}

/** Apple Health card elevation. */
export const SOFT_SHADOW = cardShadow

/**
 * Health-style card — the thick Liquid Glass material at the 26pt group
 * radius. No gradient face: v2 keeps the loop gradient for gauges and
 * progress, so a card is a material with a soft tinted lift under it.
 */
export function HealthCard({ children, className, style, onPress, accessibilityLabel }: { children: React.ReactNode; className?: string; style?: ViewStyle; onPress?: () => void; accessibilityLabel?: string }) {
  // Use a STATIC style array (never a function): NativeWind drops a function
  // `style` when it's combined with `className`, which silently removes the
  // card background/shadow. Works for both View and Pressable.
  const Comp: any = onPress ? Pressable : View
  return (
    <Glass material="thick" radius={radius.card} border={false} style={[styles.card, style]}>
      <Comp onPress={onPress} style={{ flex: 1 }} className={cn('p-4', className)}
        accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={accessibilityLabel}>
        {children}
      </Comp>
    </Glass>
  )
}

/** Flat metric tile: white card, secondary-label caption, standard-size navy value. */
export function MetricTile({ icon, label, value, unit, color }: { icon: React.ReactNode; label: string; value: string; unit?: string; color: string }) {
  void color
  return (
    <Glass material="thick" radius={radius.card} border={false} style={styles.tile}>
      <View style={styles.tileHead}>
        {icon}
        <AppText variant="caption1" color={iOS.secondaryLabel} style={{ marginStart: 6 }}>{label}</AppText>
      </View>
      <View style={styles.tileValueRow}>
        <Title3 color={iOS.label}>{value}</Title3>
        {unit ? <AppText variant="caption1" color={iOS.secondaryLabel} style={{ marginStart: 4 }}>{unit}</AppText> : null}
      </View>
    </Glass>
  )
}

/** Tiny inline vital chip used inside the patient row. */
export function VitalChip({ icon, value, color }: { icon: React.ReactNode; value: string; color?: string }) {
  return (
    <View style={styles.chip}>
      {icon}
      <AppText variant="footnote" weight="600" color={color ?? iOS.label} style={{ marginStart: 4 }}>{value}</AppText>
    </View>
  )
}

// Clinical severity/tier colors — reserved strictly for medical urgency, per the iOS tokens.
export const CARE_TIER = {
  3: { label: tr('cgc.tierHigh'), color: iOS.red, soft: theme.status.redWash },
  2: { label: tr('cgc.tierMedium'), color: iOS.amber, soft: tintAlpha(0.12) },
  1: { label: tr('cgc.tierStable'), color: iOS.green, soft: theme.status.greenWash },
} as const

export function TierPill({ tier }: { tier: 1 | 2 | 3 }) {
  const t = CARE_TIER[tier]
  return (
    <View style={[styles.pill, { backgroundColor: t.soft }]}>
      <AppText variant="caption1" weight="700" color={t.color}>{t.label}</AppText>
    </View>
  )
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
  sectionRow: { paddingHorizontal: 16, marginTop: 20, marginBottom: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  card: { ...cardShadow },
  cardPressed: { backgroundColor: iOS.fillSecondary },
  tile: { flex: 1, paddingHorizontal: 14, paddingVertical: 12, ...cardShadow },
  tileHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  tileValueRow: { flexDirection: 'row', alignItems: 'baseline' },
  chip: { flexDirection: 'row', alignItems: 'center', marginEnd: 14 },
  pill: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
})
