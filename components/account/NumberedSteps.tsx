/** A short numbered "how it works" list, read out one step at a time. */
import React from 'react'
import { View, StyleSheet } from 'react-native'
import { AppText, iOS } from '../ui'
import { tintAlpha } from '../../constants/design'
import { theme } from '../../lib/theme'

export function NumberedSteps({ title, steps }: { title: string; steps: string[] }) {
  return (
    <View>
      <AppText variant="headline" accessibilityRole="header" style={styles.title}>{title}</AppText>
      {steps.map((text, i) => (
        <View key={text} style={styles.row} accessible accessibilityLabel={`${i + 1}. ${text}`}>
          <View style={styles.badge}>
            <AppText variant="subhead" weight="600" color={theme.brand.tintText}>{String(i + 1)}</AppText>
          </View>
          <AppText variant="callout" color={iOS.label} style={styles.text}>{text}</AppText>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  title: { marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 12 },
  badge: {
    minWidth: 28, minHeight: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    backgroundColor: tintAlpha(0.12), marginEnd: 12,
  },
  text: { flex: 1, paddingTop: 2 },
})
