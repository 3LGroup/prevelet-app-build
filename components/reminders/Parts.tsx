/**
 * Small pieces shared by the reminder screens. Everything reads theme roles
 * (no colour literals), keeps 44pt targets, and lays out with start/end
 * spacers so Arabic mirrors by itself.
 */
import React from 'react'
import { View, Pressable, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { AppText, iOS } from '../ui'
import { ForwardChevron } from '../ui/DirectionalIcon'
import { LAYOUT, CONTROL, TOUCH } from '../../constants/design'
import { theme } from '../../lib/theme'
import type { ReminderKind } from '../../types/database'

export const KIND_ICON: Record<ReminderKind, keyof typeof Ionicons.glyphMap> = {
  appointment: 'calendar',
  lab: 'flask',
  personal: 'notifications',
}

/** The list tile behind a glyph (29pt, the system's list icon tile). */
export function IconTile({ name, muted }: { name: keyof typeof Ionicons.glyphMap; muted?: boolean }) {
  return (
    <View style={[styles.tile, { backgroundColor: muted ? iOS.gray : iOS.tint }]} accessibilityElementsHidden importantForAccessibility="no">
      <Ionicons name={name} size={17} color={theme.text.onTint} />
    </View>
  )
}

/** A label above a group of controls (16pt, never smaller than body minimum). */
export function FieldLabel({ children, style }: { children: string; style?: any }) {
  return <AppText variant="callout" weight="600" color={iOS.label} style={[{ marginBottom: 8 }, style]}>{children}</AppText>
}

/** Secondary explanatory text, 16pt. */
export function Hint({ children, icon, style }: { children: string; icon?: keyof typeof Ionicons.glyphMap; style?: any }) {
  return (
    <View style={[styles.hint, style]}>
      {icon ? <Ionicons name={icon} size={18} color={iOS.secondaryLabel} style={{ marginTop: 2 }} /> : null}
      {icon ? <View style={{ width: 8 }} /> : null}
      <AppText variant="callout" color={iOS.secondaryLabel} style={{ flex: 1 }}>{children}</AppText>
    </View>
  )
}

/** A validation or save problem — icon AND words, never colour alone. */
export function InlineError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <View style={[styles.hint, { marginBottom: 12 }]} accessibilityLiveRegion="polite" accessibilityRole="alert">
      <Ionicons name="alert-circle" size={20} color={theme.status.redText} />
      <View style={{ width: 8 }} />
      <AppText variant="callout" color={theme.status.redText} style={{ flex: 1 }}>{message}</AppText>
    </View>
  )
}

export function Separator() {
  return <View style={styles.sep} />
}

/** A selectable pill (specialties). */
export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.chip, { backgroundColor: selected ? iOS.tint : iOS.fill }]}
    >
      {selected ? <Ionicons name="checkmark" size={16} color={theme.text.onTint} /> : null}
      {selected ? <View style={{ width: 4 }} /> : null}
      <AppText variant="callout" weight={selected ? '600' : '500'} color={selected ? theme.text.onTint : iOS.label}>{label}</AppText>
    </Pressable>
  )
}

/**
 * One choice in a list: optional icon tile, a label that may wrap (Dynamic
 * Type up to 200%), a secondary line, an optional trailing control (e.g. an
 * info button) and a checkmark or chevron.
 */
export function OptionRow({
  label, subtitle, icon, selected, onPress, trailing, accessory = 'check', role = 'radio',
}: {
  label: string
  subtitle?: string
  icon?: keyof typeof Ionicons.glyphMap
  selected?: boolean
  onPress: () => void
  trailing?: React.ReactNode
  accessory?: 'check' | 'chevron'
  role?: 'radio' | 'button'
}) {
  return (
    <View style={styles.optionWrap}>
      <Pressable
        onPress={onPress}
        accessibilityRole={role}
        accessibilityState={role === 'radio' ? { checked: !!selected } : undefined}
        accessibilityLabel={subtitle ? `${label}, ${subtitle}` : label}
        style={styles.option}
      >
        {/* The checkmark leads, so a trailing info button never sits between
            a choice and its mark. */}
        {accessory === 'check' ? (
          <View style={{ width: 24, alignItems: 'center' }}>
            {selected ? <Ionicons name="checkmark" size={22} color={iOS.tint} /> : null}
          </View>
        ) : null}
        {accessory === 'check' ? <View style={{ width: 10 }} /> : null}
        {icon ? <IconTile name={icon} /> : null}
        {icon ? <View style={{ width: 12 }} /> : null}
        <View style={{ flex: 1 }}>
          <AppText variant="body" weight={selected ? '600' : '400'}>{label}</AppText>
          {subtitle ? <AppText variant="callout" color={iOS.secondaryLabel}>{subtitle}</AppText> : null}
        </View>
        {accessory === 'chevron' ? <View style={{ width: 8 }} /> : null}
        {accessory === 'chevron' ? <ForwardChevron size={18} color={iOS.quaternary} /> : null}
      </Pressable>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </View>
  )
}

/** A 44pt icon-only button; `label` is what assistive tech reads. */
export function IconButton({ icon, label, onPress, color = iOS.link }: {
  icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; color?: string
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4} style={styles.iconBtn}>
      <Ionicons name={icon} size={24} color={color} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  tile: {
    width: CONTROL.listIconTile.size, height: CONTROL.listIconTile.size, borderRadius: CONTROL.listIconTile.radius,
    alignItems: 'center', justifyContent: 'center',
  },
  hint: { flexDirection: 'row', alignItems: 'flex-start' },
  sep: { height: LAYOUT.separator, backgroundColor: iOS.separator, marginVertical: 4 },
  chip: {
    minHeight: TOUCH.min, paddingHorizontal: 14, borderRadius: 999,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
  },
  optionWrap: { flexDirection: 'row', alignItems: 'center' },
  option: {
    flex: 1, minHeight: Math.max(LAYOUT.rowHeight, 52), flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: LAYOUT.margin, paddingVertical: 10,
  },
  trailing: { paddingEnd: 8 },
  iconBtn: { minWidth: TOUCH.min, minHeight: TOUCH.min, alignItems: 'center', justifyContent: 'center' },
})
