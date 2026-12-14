import React, { useEffect } from 'react'
import { AppState, StyleSheet, Platform, Image } from 'react-native'
import { Tabs } from 'expo-router'
import { NativeTabs, Icon, Label, Badge, VectorIcon } from 'expo-router/unstable-native-tabs'
import { IS_RTL } from '../../lib/locale'
import { ARABIC_FACE } from '../../lib/arabicType'
import { Ionicons } from '@expo/vector-icons'
import { t } from '../../lib/i18n'
import { useAuthStore } from '../../stores/authStore'
import { shouldSkipCheckin } from '../../lib/checkin-questions'
import { useResponsive } from '../../hooks'
import { BRAND, SYSTEM, MATERIAL, SHADOW, RADIUS, CONTROL, tintAlpha } from '../../constants/design'
import { Glass } from '../../components/ui/Material'
import { theme } from '../../lib/theme'
import { showsReviewDot, useReviewStatusStore } from '../../stores/reviewStatusStore'

/**
 * The Monthly Health Review dot (master spec 06.03): a small #5A61AC dot on the existing
 * Check-in icon while this month's review is open and not submitted. Asked on launch and
 * when the app returns; opening or drafting the review does not clear it.
 */
function useReviewDot(patientId: string | null | undefined): { dot: boolean; offered: boolean } {
  const refresh = useReviewStatusStore((s) => s.refresh)
  const status = useReviewStatusStore((s) => (patientId ? s.byPatient[patientId] : undefined))
  useEffect(() => {
    if (!patientId) return
    refresh(patientId).catch(() => {})
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') refresh(patientId).catch(() => {}) })
    return () => sub.remove()
  }, [patientId, refresh])
  // Offered = the server shows this person the review (founder, 14 Dec 2026, Q1: the daily
  // Check-in restriction for dementia does not change monthly review eligibility).
  return { dot: showsReviewDot(status), offered: !!status && status.status !== 'OFF' }
}

const ARABIC_TAB_LABEL = { fontFamily: ARABIC_FACE.regular, fontWeight: '400' as const }

/** The Prevelet continuous-P mark knocked out of a disc (template image: the
 *  tab bar tints it — indigo when selected). */
const HOME_MARK = require('../../assets/images/tab-home.png')

/**
 * The tab bar.
 *
 * v2 floats it: a capsule of regular glass over the content, with the screen
 * ground continuing underneath, rather than an opaque strip welded to the
 * bottom edge. Blur is real on iOS only, so `fill` is opaque enough to carry
 * the look by itself everywhere else.
 *
 * The active item is marked by the tint on the glyph and a systemFill pill —
 * never by colour on the label, which stays the system label colour so it
 * keeps its contrast at every Dynamic Type size.
 */
const TAB_SURFACE = {
  floating: {
    position: 'absolute' as const,
    left: 12,
    right: 12,
    bottom: 12,
    // Her bottom bar: 64 pt, icons only (founder's handoff, 15 Nov 2026).
    height: 64,
    borderRadius: RADIUS.capsule,
    paddingTop: CONTROL.tabBar.inset,
    paddingBottom: CONTROL.tabBar.inset,
    backgroundColor: 'transparent',
    borderTopWidth: 0,
    // Same tab order in Arabic as in English (founder, 18 Nov 2026).
    direction: 'ltr' as const,
    ...SHADOW.bar,
  },
  rail: {
    width: 240,
    backgroundColor: MATERIAL.thick.flat,   // rail: light-only, it is a web layout
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: SYSTEM.separator,
    borderTopWidth: 0,
    paddingTop: 24,
    paddingHorizontal: 12,
    ...SHADOW.control,
  },
} as const

/**
 * The bar's surface is the REAL material, rendered through tabBarBackground
 * so Apple's Liquid Glass composites against the content scrolling underneath.
 * `tabBarStyle` therefore carries only geometry and a transparent background —
 * a colour there would sit on top of the effect and flatten it.
 */
function TabBarSurface() {
  return (
    <Glass
      material="regular"
      radius={RADIUS.capsule}
      interactive
      style={StyleSheet.absoluteFill}
    />
  )
}

/**
 * THE REAL NATIVE TAB BAR.
 *
 * On iOS and Android this is `NativeTabs`: an actual UITabBarController /
 * Material bottom navigation, not a React view drawn to look like one. On
 * iOS 26 that means genuine Liquid Glass — the lensing selection indicator,
 * the refraction of content scrolling underneath, and the bar minimising as
 * you scroll down — all done by UIKit, none of it reproducible in JS.
 *
 * Icons are SF Symbols for the same reason: they are the system's own glyphs,
 * weighted and optically sized by the OS.
 *
 * Web keeps the JS tab bar below, because the wide-screen layout turns it into
 * a sidebar rail and a native tab bar has no web equivalent of that.
 */
function PatientNativeTabs() {
  const patient = useAuthStore((s) => s.patient)
  const skipCheckin = patient
    ? shouldSkipCheckin({
        chronicIllnesses: patient.chronic_illnesses,
        cognitiveStatus: patient.cognitive_status,
      })
    : false
  const { dot: reviewDot, offered: reviewOffered } = useReviewDot(patient?.id)
  // The daily Check-in stays hidden for dementia, but the tab shows when the monthly review is offered.
  const hideCheckinTab = skipCheckin && !reviewOffered
  // Labels in the system's own face and size in both languages: Noto's tall Arabic
  // lines made them big and close to the icons (founder, 18 Nov 2026). The order of
  // the tabs stays the same in Arabic (modules/prevelet-rtl).
  return (
    <NativeTabs minimizeBehavior="onScrollDown" tintColor={BRAND.indigo} badgeBackgroundColor={theme.notice.regular}>
      {/* File 01 §01: Records · Reminders · HOME · Check-in · Profile. Home
          sits in the centre and wears the Prevelet mark — never a generic
          house. Insights, Medications and Tasks live inside Home, not here. */}
      <NativeTabs.Trigger name="records">
        <Icon sf={{ default: 'folder', selected: 'folder.fill' }} androidSrc={{ default: <VectorIcon family={Ionicons} name="folder-outline" />, selected: <VectorIcon family={Ionicons} name="folder" /> }} />
        <Label>{t('ind.tabRecords')}</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="reminders">
        <Icon sf={{ default: 'bell', selected: 'bell.fill' }} androidSrc={{ default: <VectorIcon family={Ionicons} name="notifications-outline" />, selected: <VectorIcon family={Ionicons} name="notifications" /> }} />
        <Label>{t('ind.tabReminders')}</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="index">
        <Icon src={HOME_MARK} />
        <Label>{t('tab_home')}</Label>
      </NativeTabs.Trigger>
      {/* Dementia / cognitive-impairment patients aren't asked to check in,
          so the tab disappears for them. */}
      <NativeTabs.Trigger name="checkin" hidden={hideCheckinTab}>
        <Icon sf={{ default: 'checklist', selected: 'checklist.checked' }} androidSrc={{ default: <VectorIcon family={Ionicons} name="clipboard-outline" />, selected: <VectorIcon family={Ionicons} name="clipboard" /> }} />
        <Label>{t('tab_checkin')}</Label>
        {reviewDot ? <Badge /> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile">
        <Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} androidSrc={{ default: <VectorIcon family={Ionicons} name="person-outline" />, selected: <VectorIcon family={Ionicons} name="person" /> }} />
        <Label>{t('tab_profile')}</Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  )
}

export default function PatientLayout() {
  if (Platform.OS !== 'web') return <PatientNativeTabs />
  return <PatientWebTabs />
}

function PatientWebTabs() {
  const { isWide, width } = useResponsive()
  const patient = useAuthStore((s) => s.patient)
  // Dementia / cognitive-impairment patients aren't asked to check in, so we
  // don't surface the tab at all. (Product/clinical review, item 5.)
  const skipCheckin = patient
    ? shouldSkipCheckin({
        chronicIllnesses: patient.chronic_illnesses,
        cognitiveStatus: patient.cognitive_status,
      })
    : false
  const { dot: reviewDot, offered: reviewOffered } = useReviewDot(patient?.id)
  // The daily Check-in stays hidden for dementia, but the tab shows when the monthly review is offered.
  const hideCheckinTab = skipCheckin && !reviewOffered

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        // Active LABEL takes the system label colour; the tint rides on the
        // glyph, so contrast holds at every Dynamic Type size.
        tabBarActiveTintColor: SYSTEM.label,
        tabBarInactiveTintColor: theme.text.secondaryStrong,
        // Web ≥900px: render the tab bar as a left sidebar rail; phones keep the bottom bar.
        // Nav position mirrors with direction (Phase 8). Keep this as 'left':
        // it means the LEADING edge, and with document dir=rtl the browser
        // already mirrors the row, placing the rail on the right in Arabic.
        // Passing 'right' here double-flips it back to the visual left.
        tabBarPosition: isWide ? 'left' : 'bottom',
        tabBarLabelPosition: isWide ? 'beside-icon' : 'below-icon',
        tabBarActiveBackgroundColor: isWide ? tintAlpha(0.12) : undefined,
        tabBarStyle: isWide ? TAB_SURFACE.rail : TAB_SURFACE.floating,
        // Icons only on the bottom bar; each tab keeps its name for screen readers
        // (react-navigation uses the title as the button's label). The wide rail keeps words.
        tabBarShowLabel: isWide,
        tabBarBackground: isWide ? undefined : TabBarSurface,
        tabBarItemStyle: isWide ? { height: 44, borderRadius: 14, justifyContent: 'flex-start', paddingStart: 12, marginBottom: 4 } : undefined,
        // Caption 2 · 11pt is the system's tab-label size.
        tabBarLabelStyle: [isWide ? { fontSize: 15, fontWeight: '500', marginStart: 6 } : { fontSize: width >= 360 ? 14 : 12, fontWeight: '500' }, IS_RTL ? ARABIC_TAB_LABEL : null],
      }}
    >
      <Tabs.Screen
        name="records"
        options={{
          title: t('ind.tabRecords'),
          tabBarAccessibilityLabel: t('ind.tabRecords'),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'folder' : 'folder-outline'} size={24} color={focused ? BRAND.indigo : color} />
          ),
        }}
      />
      <Tabs.Screen
        name="reminders"
        options={{
          title: t('ind.tabReminders'),
          tabBarAccessibilityLabel: t('ind.tabReminders'),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'notifications' : 'notifications-outline'} size={24} color={focused ? BRAND.indigo : color} />
          ),
        }}
      />
      <Tabs.Screen
        name="index"
        options={{
          title: t('tab_home'),
          tabBarAccessibilityLabel: t('tab_home'),
          // The Prevelet continuous-P mark, never a generic house (Language & Personality).
          tabBarIcon: ({ color, focused }) => (
            <Image
              source={HOME_MARK}
              accessibilityIgnoresInvertColors
              style={{ width: 28, height: 28, tintColor: focused ? BRAND.indigo : color }}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="checkin"
        options={{
          title: t('tab_checkin'),
          tabBarAccessibilityLabel: t('tab_checkin'),
          href: hideCheckinTab ? null : undefined, // hidden for dementia/impaired patients unless the monthly review is offered
          tabBarBadge: reviewDot ? '' : undefined,
          tabBarBadgeStyle: { backgroundColor: theme.notice.regular, minWidth: 10, maxHeight: 10, borderRadius: 5, top: 2 },
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'clipboard' : 'clipboard-outline'} size={24} color={focused ? BRAND.indigo : color} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tab_profile'),
          tabBarAccessibilityLabel: t('tab_profile'),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'person' : 'person-outline'} size={24} color={focused ? BRAND.indigo : color} />
          ),
        }}
      />
    </Tabs>
  )
}
