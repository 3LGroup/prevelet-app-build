/**
 * The visual medication alert (Profile → Accessibility, File 01 §08).
 *
 * When a dose is due, the medication card can carry a visual cue:
 *   'highlight' · a steady accent frame — never animated (the safe choice)
 *   'flash'     · the frame pulses; opt-in only, after the photosensitivity
 *                 warning in Accessibility
 *   'standard'  · nothing extra
 * The frame never replaces the text — the dose still says it is due.
 */
import React, { useEffect, useRef } from 'react'
import { Animated, View, Easing } from 'react-native'
import { SYSTEM } from '../../constants/design'
import { useVisualAlertMode } from '../../lib/account/alertStyle'

export function AlertFrame({ active, children }: { active: boolean; children: React.ReactNode }) {
  const mode = useVisualAlertMode()
  const pulse = useRef(new Animated.Value(1)).current
  const flashing = active && mode === 'flash'

  useEffect(() => {
    if (!flashing) { pulse.setValue(1); return }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.15, duration: 600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]))
    loop.start()
    return () => loop.stop()
  }, [flashing, pulse])

  if (!active || mode === 'standard') return <>{children}</>
  return (
    <View>
      {children}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute', top: -4, left: -4, right: -4, bottom: -4,
          borderRadius: 26, borderWidth: 3, borderColor: SYSTEM.orange,
          opacity: flashing ? pulse : 1,
        }}
      />
    </View>
  )
}
