/**
 * A single choice from a short list, as an inset grouped list of radio rows.
 *
 *   ( ) I walk on my own
 *   (✓) I use a wheelchair
 *       short plain-language description
 *
 * Every row is ≥ 44pt, announces itself as a radio button with its checked
 * state, and the selection is marked by an icon as well as colour.
 */
import React from 'react'
import { View, Pressable, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { ListSection, AppText, iOS } from '../ui'
import { LAYOUT, TOUCH } from '../../constants/design'
import type { Choice } from '../../lib/account/options'

export function ChoiceRow({
  label, description, selected, onPress, icon, disabled,
}: {
  label: string
  description?: string
  selected: boolean
  onPress: () => void
  icon?: keyof typeof Ionicons.glyphMap
  disabled?: boolean
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled: !!disabled }}
      accessibilityLabel={description ? `${label}. ${description}` : label}
      style={[styles.row, disabled ? styles.disabled : null]}
    >
      {icon ? (
        <>
          <Ionicons name={icon} size={22} color={selected ? iOS.tint : iOS.secondaryLabel} />
          <View style={styles.gap12} />
        </>
      ) : null}
      <View style={styles.text}>
        <AppText variant="body" weight={selected ? '600' : '400'}>{label}</AppText>
        {description ? (
          <AppText variant="callout" color={iOS.secondaryLabel} style={styles.desc}>{description}</AppText>
        ) : null}
      </View>
      <View style={styles.gap12} />
      <Ionicons
        name={selected ? 'checkmark-circle' : 'ellipse-outline'}
        size={26}
        color={selected ? iOS.tint : iOS.tertiaryLabel}
      />
    </Pressable>
  )
}

export function ChoiceList<V extends string>({
  options, value, onChange, header, footer, icons, disabled, style,
}: {
  options: Choice<V>[]
  value: V | null | undefined
  onChange: (value: V) => void
  header?: string
  footer?: string
  icons?: Partial<Record<V, keyof typeof Ionicons.glyphMap>>
  disabled?: boolean
  style?: any
}) {
  return (
    <ListSection header={header} footer={footer} style={style}>
      {options.map((o) => (
        <ChoiceRow
          key={o.value}
          label={o.label}
          description={o.description}
          selected={value === o.value}
          onPress={() => onChange(o.value)}
          icon={icons?.[o.value]}
          disabled={disabled}
        />
      ))}
    </ListSection>
  )
}

const styles = StyleSheet.create({
  row: {
    minHeight: TOUCH.min + 8,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: LAYOUT.margin,
    paddingVertical: 12,
  },
  disabled: { opacity: 0.5 },
  text: { flex: 1 },
  desc: { marginTop: 2 },
  gap12: { width: 12 },
})

export default ChoiceList
