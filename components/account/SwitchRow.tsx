/**
 * An on/off setting inside a ListSection: label, an optional plain-language
 * explanation underneath (16pt — this is reading text, not a caption), and the
 * system switch. The whole row is ≥ 44pt and the switch carries the label for
 * assistive tech.
 */
import React from 'react'
import { View, Switch, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { AppText, iOS } from '../ui'
import { CONTROL, LAYOUT, TOUCH } from '../../constants/design'
import { theme } from '../../lib/theme'

export function SwitchRow({
  label, description, value, onChange, icon, iconColor = iOS.tint, disabled,
}: {
  label: string
  description?: string
  value: boolean
  onChange: (value: boolean) => void
  icon?: keyof typeof Ionicons.glyphMap
  iconColor?: string
  disabled?: boolean
}) {
  return (
    <View style={styles.row}>
      {icon ? (
        <>
          <View style={[styles.tile, { backgroundColor: iconColor }]}>
            <Ionicons name={icon} size={17} color={theme.text.onTint} />
          </View>
          <View style={styles.gap12} />
        </>
      ) : null}
      <View style={styles.text}>
        <AppText variant="body">{label}</AppText>
        {description ? (
          <AppText variant="callout" color={iOS.secondaryLabel} style={styles.desc}>{description}</AppText>
        ) : null}
      </View>
      <View style={styles.gap12} />
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={label}
        accessibilityHint={description}
        trackColor={{ false: iOS.fill, true: iOS.tint }}
        thumbColor={theme.surface.solid}
        ios_backgroundColor={iOS.fill}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    minHeight: TOUCH.min,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: LAYOUT.margin,
    paddingVertical: 11,
  },
  tile: {
    width: CONTROL.listIconTile.size,
    height: CONTROL.listIconTile.size,
    borderRadius: CONTROL.listIconTile.radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1 },
  desc: { marginTop: 2 },
  gap12: { width: 12 },
})

export default SwitchRow
