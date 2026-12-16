/**
 * The daily step goal slider (Activity → Edit goal), 1,000–20,000 in 500s.
 * Drag the thumb or tap the track; screen readers get an adjustable control
 * (swipe up / down by 500). The track fills from the left in both languages,
 * like a number line, so it never mirrors.
 */
import React, { useRef, useState } from 'react'
import { View, PanResponder, StyleSheet, type LayoutChangeEvent, type GestureResponderEvent } from 'react-native'
import { theme } from '../../lib/theme'
import { CHART_DIRECTION, WEB_LTR } from '../../lib/direction'
import { clampGoal, STEP_GOAL_MAX, STEP_GOAL_MIN, STEP_GOAL_STEP } from '../../lib/activity'

const THUMB = 28

export function GoalSlider({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  const [width, setWidth] = useState(0)
  const widthRef = useRef(0)
  const fromX = (x: number) => {
    const w = widthRef.current - THUMB
    if (w <= 0) return value
    const share = Math.max(0, Math.min(1, (x - THUMB / 2) / w))
    return clampGoal(STEP_GOAL_MIN + share * (STEP_GOAL_MAX - STEP_GOAL_MIN))
  }
  const move = (e: GestureResponderEvent) => onChange(fromX(e.nativeEvent.locationX))
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (e) => move(e),
    onPanResponderMove: (e) => move(e),
    onPanResponderTerminationRequest: () => false,
  })).current

  const share = (value - STEP_GOAL_MIN) / (STEP_GOAL_MAX - STEP_GOAL_MIN)
  const left = Math.max(0, (width - THUMB) * share)

  return (
    <View
      {...WEB_LTR}
      style={[styles.wrap, CHART_DIRECTION]}
      onLayout={(e: LayoutChangeEvent) => { widthRef.current = e.nativeEvent.layout.width; setWidth(e.nativeEvent.layout.width) }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min: STEP_GOAL_MIN, max: STEP_GOAL_MAX, now: value, text: value.toLocaleString('en-US') }}
      // The web reads these; native reads accessibilityValue.
      aria-valuemin={STEP_GOAL_MIN} aria-valuemax={STEP_GOAL_MAX} aria-valuenow={value} aria-valuetext={value.toLocaleString('en-US')}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onChange(clampGoal(value + (e.nativeEvent.actionName === 'increment' ? STEP_GOAL_STEP : -STEP_GOAL_STEP)))}
      {...pan.panHandlers}
    >
      <View style={styles.track} pointerEvents="none">
        <View style={[styles.fill, { width: left + THUMB / 2 }]} />
      </View>
      <View style={[styles.thumb, { left }]} pointerEvents="none" />
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { height: 44, justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, backgroundColor: theme.progress.track, overflow: 'hidden' },
  fill: { height: 6, backgroundColor: theme.progress.fill },
  thumb: {
    position: 'absolute', top: (44 - THUMB) / 2, width: THUMB, height: THUMB, borderRadius: THUMB / 2,
    backgroundColor: theme.surface.solid, borderWidth: 1, borderColor: theme.surface.separator,
  },
})
