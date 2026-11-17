/**
 * BrandSplash: what's on screen while the app first starts. It matches the settled
 * frame of LaunchIntro exactly (same ground, ribbon and size, symbol only, no name),
 * so the opening animation never appears to jump to a different screen.
 */
import React from 'react'
import { View, StyleSheet } from 'react-native'
import { PreveletMark } from './PreveletMark'
import { theme } from '../../lib/theme'

export function BrandSplash() {
  return (
    <View style={styles.root}>
      <PreveletMark size={112} tone="creme" />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.brand.ink },
})

export default BrandSplash
