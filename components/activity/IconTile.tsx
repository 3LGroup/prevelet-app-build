/**
 * A small rounded tile with one icon, beside a measurement's label (founder, 20 Dec 2026: icons for
 * deep sleep, light sleep, calories and the workout list). Decorative: the row it sits in carries the
 * accessibility label, so the tile is hidden from assistive tech.
 */
import React from 'react'
import { View, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { iOS } from '../ui'
import { theme } from '../../lib/theme'

export function IconTile({ name, size = 32 }: { name: React.ComponentProps<typeof Ionicons>['name']; size?: number }) {
  return (
    <View style={[styles.tile, { width: size, height: size, borderRadius: Math.round(size * 0.28) }]}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Ionicons name={name} size={Math.round(size * 0.56)} color={theme.brand.tintText} />
    </View>
  )
}

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', backgroundColor: iOS.fillSecondary },
})
