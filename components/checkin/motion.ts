/**
 * Check-in motion: gentle 150–250 ms ease, never a bounce or spring. Motion
 * explains a change of state (a new question, a finished review) and never
 * performs. Reduce Motion keeps a short fade only.
 *
 * Opacity animations must never wrap Liquid Glass buttons (the glass won't
 * draw — see components/ui/motion.ts), so screens keep their buttons OUTSIDE
 * the animated block.
 */
import { useEffect, useRef } from 'react'
import { Animated, Easing, Platform } from 'react-native'
import { useReduceMotion } from '../ui/motion'

const NATIVE_DRIVER = Platform.OS !== 'web'

export { useReduceMotion }

/** Fade + 10pt rise each time `key` changes (a new step). ~220 ms. */
export function useStepEntrance(key: string | number) {
  const reduce = useReduceMotion()
  const v = useRef(new Animated.Value(0)).current
  useEffect(() => {
    v.setValue(0)
    Animated.timing(v, {
      toValue: 1,
      duration: reduce ? 150 : 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: NATIVE_DRIVER,
    }).start()
  }, [key, reduce, v])
  return {
    opacity: v,
    transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [reduce ? 0 : 10, 0] }) }],
  }
}

/** The completion mark: fades in and settles from 92% to full size. ~240 ms, no overshoot. */
export function useSettle() {
  const reduce = useReduceMotion()
  const v = useRef(new Animated.Value(0)).current
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: reduce ? 150 : 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: NATIVE_DRIVER,
    }).start()
  }, [reduce, v])
  return {
    opacity: v,
    transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [reduce ? 1 : 0.92, 1] }) }],
  }
}

/** Transform-only rise (safe around Liquid Glass): for blocks that appear mid-step. */
export function useRise() {
  const reduce = useReduceMotion()
  const v = useRef(new Animated.Value(0)).current
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: reduce ? 0 : 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: NATIVE_DRIVER,
    }).start()
  }, [reduce, v])
  return { transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }
}
