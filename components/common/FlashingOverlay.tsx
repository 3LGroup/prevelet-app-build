import React, { useEffect, useRef } from 'react'
import { Animated, StyleSheet } from 'react-native'
import { iOS } from '../ui'

/**
 * Full-bleed flashing border overlay for hearing-impairment support — a strong
 * VISUAL signal for alerts (used alongside vibration). Rendered only when the
 * user has opted into "Flashing alerts" in Accessibility settings.
 */
export function FlashingOverlay({ active, color = iOS.red }: { active: boolean; color?: string }) {
  const opacity = useRef(new Animated.Value(0)).current

  useEffect(() => {
    if (!active) return
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 400, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.15, duration: 400, useNativeDriver: true }),
      ])
    )
    loop.start()
    return () => { loop.stop(); opacity.setValue(0) }
  }, [active, opacity])

  if (!active) return null
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { borderWidth: 8, borderColor: color, opacity }]}
    />
  )
}

export default FlashingOverlay
