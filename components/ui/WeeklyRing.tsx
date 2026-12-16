/**
 * The Weekly Progress ring: n of 7 days this week with band readings.
 *
 * Founder's UI handoff (15 Nov 2026, Weekly Insights): 88 pt while in progress
 * (1/7–6/7, periwinkle), 104 pt at 7/7 in Vibrant Green, ring stroke 7, track
 * #C2C8E6, number in Deep Indigo at 7/7. A gentle pulse marks 7/7, never a flash,
 * and none at all with Reduce Motion. The number is always written, so the state
 * never rests on colour alone. Flat colours only (no gradient), from theme.progress.
 *
 * The ring fills clockwise from the top in both languages: a progress dial, like
 * a chart, doesn't mirror (CHART_DIRECTION).
 */
import React, { useEffect, useRef } from 'react'
import { View, Animated, Easing, Platform, StyleSheet } from 'react-native'
import Svg, { Circle } from 'react-native-svg'
import { AppText } from './Text'
import { theme } from '../../lib/theme'
import { CHART_DIRECTION, WEB_LTR } from '../../lib/direction'
import { useReduceMotion } from './motion'
import { GEIST_FACE } from '../../lib/latinType'

export const RING_SIZE = 88
export const RING_SIZE_DONE = 104
const STROKE = 7

export function WeeklyRing({ days }: { days: number }) {
  const n = Math.max(0, Math.min(7, Math.round(days)))
  const done = n === 7
  const size = done ? RING_SIZE_DONE : RING_SIZE
  const r = (size - STROKE) / 2
  const circ = 2 * Math.PI * r
  const color = done ? theme.progress.complete : theme.progress.fill

  // 7/7: two gentle swells, 250 ms each way, ease in and out. No spring, no bounce.
  const reduce = useReduceMotion()
  const scale = useRef(new Animated.Value(1)).current
  useEffect(() => {
    if (!done || reduce) return
    const swell = Animated.sequence([
      Animated.timing(scale, { toValue: 1.04, duration: 250, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(scale, { toValue: 1, duration: 250, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }),
    ])
    const run = Animated.sequence([Animated.delay(300), swell, swell])
    run.start()
    return () => run.stop()
  }, [done, reduce, scale])

  return (
    <Animated.View
      {...WEB_LTR}
      style={[{ width: size, height: size, transform: [{ scale }] }, CHART_DIRECTION]}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    >
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={done ? color : theme.progress.track} strokeWidth={STROKE} fill="none" />
        {!done && n > 0 ? (
          <Circle
            cx={size / 2} cy={size / 2} r={r}
            stroke={color} strokeWidth={STROKE} fill="none" strokeLinecap="round"
            strokeDasharray={`${(circ * n) / 7} ${circ}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        ) : null}
      </Svg>
      <View style={styles.center}>
        {/* Geist digits in both languages, with a line tall enough for them: the
            Arabic face's tighter line cut "0/7" in half (16 Nov 2026 review). */}
        <AppText weight="600" maxFontSizeMultiplier={1.3}
          style={{ fontFamily: GEIST_FACE.semibold, fontWeight: 'normal', fontSize: done ? 30 : 26, lineHeight: done ? 38 : 34,
            color: done ? theme.text.primary : theme.progress.fill, writingDirection: 'ltr' }}>
          {`${n}/7`}
        </AppText>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
})
