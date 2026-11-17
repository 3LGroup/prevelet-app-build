/**
 * The one entrance the app uses: each element fades in and rises 14pt over
 * 260ms, 70ms after the one before, then stays still. Nothing loops and
 * nothing overshoots — soft, and quick enough never to be waited on.
 *
 * Reduce Motion drops the rise and keeps a short fade.
 */
import { useEffect, useRef, useState } from 'react'
import { Animated, Easing, AccessibilityInfo } from 'react-native'

/** Live Reduce Motion setting (follows the OS switch while the app is open). */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false)
  useEffect(() => {
    let alive = true
    AccessibilityInfo.isReduceMotionEnabled().then((r) => { if (alive) setReduce(!!r) }).catch(() => {})
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (r) => setReduce(!!r))
    return () => { alive = false; sub?.remove?.() }
  }, [])
  return reduce
}

export function useStagger(count: number, { delay = 70, duration = 260, rise = 14 } = {}) {
  const values = useRef(Array.from({ length: count }, () => new Animated.Value(0))).current
  const reduce = useRef(false)

  useEffect(() => {
    let cancelled = false
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((r) => {
        if (cancelled) return
        reduce.current = !!r
        Animated.stagger(r ? 0 : delay, values.map((v) =>
          Animated.timing(v, {
            toValue: 1, duration: r ? 150 : duration,
            easing: Easing.out(Easing.cubic), useNativeDriver: true,
          }),
        )).start()
      })
    return () => { cancelled = true }
  }, [values, delay, duration])

  return values.map((v) => ({
    opacity: v,
    transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [reduce.current ? 0 : rise, 0] }) }],
  }))
}

/**
 * The same entrance WITHOUT the fade — for blocks that contain Liquid Glass
 * buttons. iOS's glass effect (UIVisualEffectView) does not draw if any
 * ancestor is partly transparent when it appears, and it doesn't recover when
 * the fade finishes: buttons inside a fading block rendered as bare text.
 * Moving (transform) is safe; only opacity breaks it.
 */
export function riseOnly(style: { transform: unknown }): { transform: any } {
  return { transform: style.transform as any }
}
