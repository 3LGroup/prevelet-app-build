/**
 * Activity Trends bars (founder's concept video): tap a bar to read its value.
 * The newest bar is selected at first and drawn in full periwinkle; the rest are
 * the lighter accent. Bars run oldest → newest left to right in both languages
 * (charts don't mirror). Each bar is a button with its label and value for
 * screen readers, so nothing rests on colour alone.
 */
import React from 'react'
import { View, Pressable, StyleSheet } from 'react-native'
import { AppText } from '../ui'
import { theme } from '../../lib/theme'
import { CHART_DIRECTION, WEB_LTR } from '../../lib/direction'

export interface Bar { key: string; label: string; value: number; a11y: string }

const HEIGHT = 120

export function StepBars({ bars, selected, onSelect }: { bars: Bar[]; selected: number; onSelect: (i: number) => void }) {
  const max = Math.max(1, ...bars.map((b) => b.value))
  return (
    <View {...WEB_LTR} style={[styles.wrap, CHART_DIRECTION]}>
      <View style={styles.grid} pointerEvents="none">
        {[0, 1, 2].map((i) => <View key={i} style={styles.gridLine} />)}
      </View>
      <View style={styles.row}>
        {bars.map((b, i) => (
          <Pressable key={b.key} onPress={() => onSelect(i)} style={styles.col}
            accessibilityRole="button" accessibilityLabel={b.a11y} accessibilityState={{ selected: i === selected }}>
            <View style={styles.barArea}>
              <View style={[styles.bar, {
                height: Math.max(b.value > 0 ? 4 : 2, (b.value / max) * HEIGHT),
                backgroundColor: i === selected ? theme.progress.fill : theme.brand.tintLift,
                opacity: b.value > 0 ? 1 : 0.5,
              }]} />
            </View>
            <AppText style={[styles.label, i === selected ? { color: theme.text.primary } : null]} numberOfLines={1}>{b.label}</AppText>
          </Pressable>
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { marginTop: 12 },
  grid: { position: 'absolute', left: 0, right: 0, top: 0, height: HEIGHT, justifyContent: 'space-between' },
  gridLine: { borderTopWidth: StyleSheet.hairlineWidth, borderStyle: 'dashed', borderColor: theme.surface.separator },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  col: { flex: 1, alignItems: 'center', minHeight: 44 },
  barArea: { height: HEIGHT, width: '100%', justifyContent: 'flex-end', alignItems: 'center' },
  bar: { width: '70%', maxWidth: 28, borderRadius: 6 },
  label: { fontSize: 12, lineHeight: 16, color: theme.text.secondary, marginTop: 6 },
})
