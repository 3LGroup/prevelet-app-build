import React, { useMemo } from 'react'
import { View, ScrollView, StyleSheet, useColorScheme, Platform, RefreshControlProps } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { iOS } from './ios'
import { LargeTitle, AppText } from './Text'
import { useResponsive } from '../../hooks/useResponsive'
import { LinearGradient } from 'expo-linear-gradient'
import { GRADIENT, LAYOUT, DARK_MODE_SUPPORTED, BRAND } from '../../constants/design'
import { t } from '../../lib/i18n'
import { FIXED_SIDES, WEB_LTR } from '../../lib/direction'
import { Stack } from 'expo-router'

type Props = {
  title?: string
  subtitle?: string
  /** Small caps line ABOVE the large title (Apple Fitness pattern: "SUNDAY, JULY 26"). */
  eyebrow?: string
  /**
   * A pushed screen. Its back button, title and headerRight go in the REAL
   * navigation bar (register the route with nativeHeader() in app/_layout):
   * large title that collapses on scroll, system back button, swipe-back.
   */
  back?: boolean
  /** Trailing nav control. On a `back` screen it goes in the bar — memoize it
   *  (useMemo) so the bar isn't rebuilt on every render. */
  headerRight?: React.ReactNode
  /** Leading control in the nav row of a tab-root screen (e.g. the logo on
   *  Home). Not used on `back` screens, which have the system back button. */
  headerLeft?: React.ReactNode
  /** The title is a Home greeting: smaller and Medium, so it doesn't dominate
   *  the screen (Nov 2026 updates, item 10). */
  greeting?: boolean
  children: React.ReactNode
  scroll?: boolean
  refreshControl?: React.ReactElement<RefreshControlProps>
  contentClassName?: string
  bg?: string
  /** Wide-web max content width. Dashboards ~1280 (default); settings/forms pass ~720. */
  maxWidth?: number
  /**
   * Retained for call-site compatibility; the screen ground is a fixed
   * gradient in v2, so nothing reads this. The Aura, which this used to damp,
   * is now placed per screen by whatever owns the hero.
   */
  calm?: boolean
  /** 'home' takes the longer ramp that opens in Soft Indigo. */
  ground?: 'default' | 'home'
}

/**
 * iOS-native screen scaffold: safe-area, warm grouped background, and a
 * scroll-away large title (34pt) with optional back chevron / trailing control.
 * Content is padded to the 16pt iOS gutter.
 */
export function Screen({ title, subtitle, eyebrow, back, headerRight, headerLeft, greeting, children, scroll = true, refreshControl, contentClassName, bg, maxWidth, calm = true, ground = 'default' }: Props) {
  const { isWide, contentMaxWidth } = useResponsive()
  // The hook must run UNCONDITIONALLY — `DARK_MODE_SUPPORTED && useColorScheme()`
  // short-circuits on non-iOS and changes the hook count between renders,
  // which React reports as "rendered fewer hooks than expected".
  const scheme = useColorScheme()
  const deep = DARK_MODE_SUPPORTED && scheme === 'dark'
  const insets = useSafeAreaInsets()
  // Pushed screens have a real navigation bar, which brings its own edge.
  const underStatusBar = scroll && Platform.OS === 'ios' && !back
  const fadeFrom: string = bg && bg.startsWith('#') && bg.length === 7 ? bg
    : deep ? BRAND.midnight
    : ground === 'home' ? GRADIENT.screenHome[0] : GRADIENT.screen[0]
  // Pushed screens: the navigation bar draws the back button, title and
  // trailing control; only the eyebrow / subtitle stay in the page.
  // The options object must keep its identity between renders: expo-router
  // re-applies options whenever it changes, and rebuilding the bar on every
  // render swallows taps on its buttons (the back button stopped working).
  // Callers pass a memoized headerRight (useMemo) so this stays stable.
  const barOptions = useMemo(
    () => ({ title: title ?? '', headerRight: headerRight ? () => <>{headerRight}</> : undefined }),
    [title, headerRight],
  )
  const nativeBar = back ? <Stack.Screen options={barOptions} /> : null
  const header = back ? ((eyebrow || subtitle) ? (
    <View style={styles.underBar}>
      {eyebrow ? (
        <AppText variant="footnote" weight="600" color={iOS.secondaryLabel} style={{ letterSpacing: 0.6, marginBottom: 1 }}>
          {eyebrow.toUpperCase()}
        </AppText>
      ) : null}
      {subtitle ? <AppText variant="subhead" color={iOS.secondaryLabel}>{subtitle}</AppText> : null}
    </View>
  ) : null) : (title || headerRight || headerLeft) ? (
    // A Home header keeps the logo left and Help / switcher right in Arabic too
    // (founder's handoff, 15 Nov 2026). The greeting itself reads from the right in
    // Arabic, like any Arabic text (16 Nov 2026 review).
    <View style={styles.headerWrap}>
      {headerRight || headerLeft ? (
        <View {...(greeting ? WEB_LTR : null)} style={[styles.navRow, greeting ? FIXED_SIDES : null]}>
          {headerLeft ? <View style={greeting ? styles.navLeadingFixed : styles.navLeading}>{headerLeft}</View> : <View />}
          {headerRight ?? <View />}
        </View>
      ) : null}
      {title ? (
        <View style={[styles.titleWrap, greeting ? styles.greetingWrap : null]}>
          {eyebrow ? (
            <AppText variant="footnote" weight="600" color={iOS.secondaryLabel} style={{ letterSpacing: 0.6, marginBottom: 1 }}>
              {eyebrow.toUpperCase()}
            </AppText>
          ) : null}
          {greeting ? <AppText variant="title2" weight="500" accessibilityRole="header" style={styles.greeting}>{title}</AppText> : <LargeTitle>{title}</LargeTitle>}
          {subtitle ? <AppText variant="subhead" color={iOS.secondaryLabel} style={{ marginTop: 2 }}>{subtitle}</AppText> : null}
        </View>
      ) : null}
    </View>
  ) : null

  const body = (
    <>
      {nativeBar}
      {header}
      {children}
    </>
  )

  // Web ≥900px: roomier gutters + a centered max-width so content fills the area
  // next to the sidebar without stretching edge-to-edge on huge monitors.
  const wideContent = isWide
    ? { paddingHorizontal: 40, paddingTop: 12, paddingBottom: 56, width: '100%' as const, maxWidth: maxWidth ?? contentMaxWidth ?? 1280, alignSelf: 'center' as const }  // the rail is not floating, so no extra clearance
    : null

  // The screen ground.
  //
  // v2 replaces systemGroupedBackground with a single vertical gradient
  // in the theme's indigo ramp (surface.ground / groundHome). This is NOT the Aura:
  // the Aura is one hero visual per screen and is placed by whatever owns the
  // hero. A previous revision washed every screen in it, which is what made
  // the brand read as decoration rather than as atmosphere.
  return (
    <View style={[styles.root, deep ? { backgroundColor: iOS.deepBg } : null]}>
      {bg ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: bg }]} />
      ) : deep ? null : (
        <LinearGradient
          colors={ground === 'home' ? GRADIENT.screenHome : GRADIENT.screen}
          locations={ground === 'home' ? [0, 0.45, 0.8, 1] : [0, 0.55, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
      )}
      {/* On iOS a scrolling screen runs UNDER the status bar, as native
          screens do: UIKit's automatic content inset keeps the first line
          clear of it, and content then scrolls up beneath it rather than
          stopping at a hard edge. */}
      {/* Under a native bar the scroll view's automatic inset already clears it. */}
      <SafeAreaView style={styles.safe} edges={underStatusBar || back ? ['left', 'right'] : ['top', 'left', 'right']}>
        {scroll ? (
          <ScrollView
            style={styles.transparent}
            contentContainerStyle={[styles.scrollContent, wideContent]}
            refreshControl={refreshControl}
            showsVerticalScrollIndicator={false}
            contentInsetAdjustmentBehavior="automatic"
          >
            {body}
          </ScrollView>
        ) : (
          <View style={[styles.scrollContent, wideContent, { flex: 1 }]}>{body}</View>
        )}
      </SafeAreaView>
      {underStatusBar ? (
        // The status bar's scroll-edge effect. UIKit draws one only under a
        // bar, and these screens have none — so without it, text scrolling
        // up collides with the clock. A soft fade in the ground's own top
        // colour, the height of the status bar plus a little, like iOS 26's
        // soft edge style.
        <LinearGradient
          pointerEvents="none"
          colors={[fadeFrom, fadeFrom, withAlpha(fadeFrom, 0)]}
          locations={[0, 0.55, 1]}
          style={[styles.statusFade, { height: insets.top + 18 }]}
        />
      ) : null}
    </View>
  )
}

/** '#RRGGBB' → 'rgba(r,g,b,a)' — a fade must end in the SAME hue at zero
 *  alpha, never in 'transparent' (which is transparent black, and greys the
 *  midpoint on some renderers). */
function withAlpha(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: iOS.groupedBg },
  safe: { flex: 1, backgroundColor: 'transparent' },
  transparent: { backgroundColor: 'transparent' },
  statusFade: { position: 'absolute', top: 0, left: 0, right: 0 },
  /**
   * Bottom clearance. On native the tab bar is UIKit's own, and a ScrollView
   * with contentInsetAdjustmentBehavior="automatic" is inset for it by the
   * system — so only a little breathing room is needed. On web the JS tab bar
   * floats (absolute, ~76 tall) and the content has to clear it by hand.
   */
  scrollContent: { paddingHorizontal: LAYOUT.margin, paddingBottom: Platform.OS === 'web' ? 108 : 28 },
  headerWrap: { paddingTop: 8 },
  navRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, marginLeft: -6 },
  // The row is pulled 6pt toward the edge for the trailing buttons' hit area;
  // a leading logo has none, so it goes back onto the 16pt gutter.
  navLeading: { marginStart: 6 },
  // Inside FIXED_SIDES: a physical side, so the web (which bakes start/end into
  // left/right by language) can't move it.
  navLeadingFixed: { marginLeft: 6 },
  titleWrap: { paddingTop: 4, paddingBottom: 12 },
  // Her Home header: 20 pt from the logo row to a 20 pt greeting (15 Nov 2026
  // handoff). The 44 pt row already leaves 2 pt under the 40 pt logo.
  greetingWrap: { paddingTop: 18 },
  greeting: { fontSize: 20, lineHeight: 26 },
  underBar: { paddingBottom: 12 },
})
