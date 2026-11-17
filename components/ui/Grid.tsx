import React from 'react'
import { View } from 'react-native'
import { useResponsive } from '../../hooks/useResponsive'

/**
 * Responsive columns for the web build. On wide web, lays children into `cols`
 * equal columns (flex-wrap grid); on phones/narrow it stacks to a single column.
 * Use to fill desktop width instead of stretching one card edge-to-edge.
 */
export function Columns({ children, cols = 2, gap = 16 }: { children: React.ReactNode; cols?: number; gap?: number }) {
  const { isWide } = useResponsive()
  const items = React.Children.toArray(children).filter(Boolean)
  if (!isWide) {
    return <View style={{ gap }}>{items.map((c, i) => <View key={i}>{c}</View>)}</View>
  }
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -gap / 2 }}>
      {items.map((c, i) => (
        <View key={i} style={{ width: `${100 / cols}%`, paddingHorizontal: gap / 2, marginBottom: gap }}>{c}</View>
      ))}
    </View>
  )
}

/**
 * Two-column split (main + side) on wide web, stacked on phones.
 * `ratio` is the main column flex vs side (default 2:1).
 */
export function Split({ main, side, gap = 20, ratio = 2 }: { main: React.ReactNode; side: React.ReactNode; gap?: number; ratio?: number }) {
  const { isWide } = useResponsive()
  if (!isWide) return <View style={{ gap }}>{main}{side}</View>
  return (
    <View style={{ flexDirection: 'row', gap }}>
      <View style={{ flex: ratio }}>{main}</View>
      <View style={{ flex: 1 }}>{side}</View>
    </View>
  )
}
