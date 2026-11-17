/**
 * One of the four Medical Records rows: "01  Blood Glucose" with its
 * subtitle and a chevron. 44pt minimum, one accessible button.
 */
import React from 'react'
import { View, Pressable, StyleSheet } from 'react-native'
import { AppText, ForwardChevron, iOS } from '../ui'
import { LAYOUT } from '../../constants/design'

export function NumberedRow({ number, title, subtitle, onPress }: {
  number: string
  title: string
  subtitle: string
  onPress: () => void
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
      style={styles.row}
    >
      {/* Numbers keep their Western digits and their reading position (start). */}
      <AppText variant="headline" color={iOS.link} style={styles.num}>{number}</AppText>
      <View style={{ width: 8 }} />
      <View style={{ flex: 1 }}>
        <AppText variant="body" weight="600" color={iOS.label}>{title}</AppText>
        <AppText variant="callout" color={iOS.secondaryLabel}>{subtitle}</AppText>
      </View>
      <View style={{ width: 8 }} />
      <ForwardChevron size={18} color={iOS.quaternary} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: LAYOUT.margin, paddingVertical: 12 },
  num: { minWidth: 30, fontVariant: ['tabular-nums'] },
})
