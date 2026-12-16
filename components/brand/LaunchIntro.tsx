/**
 * LaunchIntro — the opening transition, at every cold start and for every later
 * wait on sign-in, sign-up or a role change, so all of them look the same (Nov 2026
 * item 8). A later wait starts from the settled lockup. It never plays over the
 * admin portal.
 *
 *   native splash ─▶ mark ─▶ · ─▶ circle opens onto the app
 *
 * The opening shows the logo symbol only, never the "Prevelet" name (founder's 15 Nov
 * 2026 revision: "splash symbol only"; the Home header carries the name).
 *
 * Frame 0 is drawn exactly like the native splash (same ground, same image,
 * full-screen "contain", which is what app.json's legacy splash produces), so
 * hiding the native splash is invisible. The mark settles into the lockup,
 * holds while sign-in finishes (it covers that wait, never adds to it),
 * condenses into a dot, and the dot opens into a circle that reveals the first
 * real screen already rendered beneath.
 *
 * The opening is a vector ring: an SVG circle whose very wide stroke is the
 * ground, leaving a dot-sized hole at the centre. Its radius grows on the UI
 * thread (Reanimated), so the hole stays a crisp circle at every size and the
 * reveal stays smooth while the first screen is still loading its data.
 * (Scaling a bordered view instead upscales a 14 px circle — lumpy edges.)
 *
 * Calm, not performed: each step is 150–250 ms on a cubic ease (the reveal
 * ~350 ms), never a spring or bounce. Reduce Motion: hold, then a 200 ms fade.
 * Opened by tapping a notification: no animation — an alert never waits
 * behind the brand. Urgent alerts are a native Modal, so they sit above this.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Animated, Easing, Platform, StatusBar, StyleSheet, useWindowDimensions } from 'react-native'
import * as SplashScreen from 'expo-splash-screen'
import { usePathname } from 'expo-router'
import Svg, { Circle } from 'react-native-svg'
import Reanimated, { Easing as REasing, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated'
import { theme } from '../../lib/theme'
import { LOGO_DIRECTION, WEB_LTR } from '../../lib/direction'
import { useAuthStore } from '../../stores/authStore'
import { notificationService } from '../../services/notifications'
import { useReduceMotion } from '../ui/motion'

const NATIVE = Platform.OS !== 'web'
const DOT = 7                    // radius of the dot the lockup condenses into
const MIN_HOLD = 700             // ms on screen before the reveal may start
const SETTLE_PAINT = 150         // ms for the routed first screen to paint
const MAX_WAIT = 12000           // reveal anyway; BrandSplash shows the wait
const MARK_SHARE = 476 / 1024    // the mark's width inside splash-mark.png
const MARK_SIZE = 112            // the mark's settled size

const REVEAL = 350               // ms for the dot to open past the corners

let played = false               // module state: the cold-start play has finished

const RingCircle = Reanimated.createAnimatedComponent(Circle)

type Exit = 'reveal' | 'fade' | 'skip'

export function LaunchIntro() {
  const [done, setDone] = useState(played)
  const [painted, setPainted] = useState(false)
  const [exiting, setExiting] = useState(false)
  const [timedOut, setTimedOut] = useState(false)
  // null until we know whether a notification tap opened the app.
  const [fromPush, setFromPush] = useState<boolean | null>(NATIVE ? null : false)
  const loading = useAuthStore((s) => s.isLoading)
  const ready = useAuthStore((s) => s.isInitialized && !s.isLoading)
  const inAdmin = usePathname().startsWith('/admin')
  const reduce = useReduceMotion()
  const { width: W, height: H } = useWindowDimensions()

  const settle = useRef(new Animated.Value(0)).current    // mark → lockup
  const condense = useRef(new Animated.Value(0)).current  // lockup → dot
  const backdrop = useRef(new Animated.Value(1)).current  // solid ground over the ring
  const hole = useSharedValue(DOT)                        // radius of the opening
  const fade = useRef(new Animated.Value(1)).current      // whole overlay
  const reach = Math.hypot(W, H) / 2 + 2   // centre to the farthest corner
  const stroke = reach * 2 + 4             // wide enough to cover every corner
  const ringProps = useAnimatedProps(() => ({ r: hole.value + stroke / 2 }))
  const t0 = useRef(0)
  const exitStarted = useRef(false)
  const armed = useRef(true) // one play per wait, even if a wait outlasts MAX_WAIT

  useEffect(() => { if (!loading) armed.current = true }, [loading])

  // A later wait: back over the screen, from the settled lockup.
  useEffect(() => {
    if (!done || !loading || inAdmin || !armed.current) return
    armed.current = false
    exitStarted.current = false
    t0.current = Date.now()
    settle.setValue(1)
    condense.setValue(0)
    backdrop.setValue(1)
    hole.value = DOT
    fade.setValue(0)
    setFromPush(false)
    setTimedOut(false)
    setExiting(false)
    setDone(false)
    Animated.timing(fade, { toValue: 1, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start()
  }, [done, loading, inAdmin]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!NATIVE) return
    let alive = true
    // A cold start from a tap has a response waiting; a normal launch has none.
    const give = setTimeout(() => { if (alive) setFromPush((v) => (v === null ? false : v)) }, 300)
    notificationService.getLastResponse()
      .then((r) => { if (alive) setFromPush((v) => (v === null ? !!r : v)) })
      .catch(() => { if (alive) setFromPush(false) })
    return () => { alive = false; clearTimeout(give) }
  }, [])

  const onFirstLayout = useCallback(() => {
    if (t0.current) return
    t0.current = Date.now()
    SplashScreen.hideAsync().catch(() => {})
    setPainted(true)
  }, [])

  const exit = useCallback((kind: Exit) => {
    if (exitStarted.current) return
    exitStarted.current = true
    setExiting(true)
    const finish = () => { played = true; setDone(true) }
    const timing = (v: Animated.Value, toValue: number, duration: number, easing = Easing.out(Easing.cubic)) =>
      Animated.timing(v, { toValue, duration, easing, useNativeDriver: NATIVE })
    if (kind !== 'reveal') {
      timing(fade, 0, kind === 'skip' ? 150 : 200).start(finish)
      return
    }
    Animated.parallel([
      timing(condense, 1, 250, Easing.in(Easing.cubic)),
      timing(backdrop, 0, 250),
    ]).start(() => {
      hole.value = withTiming(reach, { duration: REVEAL, easing: REasing.inOut(REasing.cubic) })
      setTimeout(finish, REVEAL + 20)
    })
  }, [condense, backdrop, fade, hole, reach])

  // Entrance: the mark settles into the lockup.
  useEffect(() => {
    if (!painted || fromPush === null) return
    if (fromPush) { exit('skip'); return }
    if (!reduce) {
      Animated.timing(settle, { toValue: 1, duration: 250, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start()
    }
  }, [painted, fromPush]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!painted || done) return
    const t = setTimeout(() => setTimedOut(true), MAX_WAIT)
    return () => clearTimeout(t)
  }, [painted, done])

  // Exit once sign-in has settled and the first screen has had a moment to paint.
  useEffect(() => {
    if (done || !painted || fromPush !== false || exitStarted.current) return
    if (!ready && !timedOut) return
    const wait = Math.max(0, MIN_HOLD - (Date.now() - t0.current)) + SETTLE_PAINT
    const t = setTimeout(() => exit(reduce ? 'fade' : 'reveal'), wait)
    return () => clearTimeout(t)
  }, [done, painted, fromPush, ready, timedOut, reduce, exit])

  if (done) return null

  // The legacy splash fits the square image to the screen ("contain").
  const img = Math.min(W, H)
  // The mark stays centred, so it condenses into the dot where the circle opens.
  const markScale = MARK_SIZE / (img * MARK_SHARE)

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { opacity: fade }]}
      pointerEvents={exiting ? 'none' : 'auto'}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={onFirstLayout}
    >
      <StatusBar barStyle="light-content" />

      {/* The ring: ground everywhere except a dot-sized hole at the centre. */}
      <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
        <RingCircle cx={W / 2} cy={H / 2} fill="none" stroke={theme.brand.ink} strokeWidth={stroke} animatedProps={ringProps} />
      </Svg>

      {/* Solid ground over the ring until the lockup has condensed. */}
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: theme.brand.ink, opacity: backdrop }]} />

      {/* The lockup, drawn from the splash image so frame 0 matches it.
          splash-mark.png is splash-icon.png with its plate made transparent,
          so no square shows around the mark on the ground. */}
      <Animated.View
        {...WEB_LTR}
        style={[StyleSheet.absoluteFill, LOGO_DIRECTION, {
          opacity: condense.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 0.25, 0] }),
          transform: [{ scale: condense.interpolate({ inputRange: [0, 1], outputRange: [1, 0.06] }) }],
        }]}
      >
        <Animated.Image
          source={require('../../assets/images/splash-mark.png')}
          resizeMode="contain"
          style={{
            position: 'absolute',
            left: (W - img) / 2,
            top: (H - img) / 2,
            width: img,
            height: img,
            transform: [
              { scale: settle.interpolate({ inputRange: [0, 1], outputRange: [1, markScale] }) },
            ],
          }}
        />
      </Animated.View>
    </Animated.View>
  )
}

export default LaunchIntro
