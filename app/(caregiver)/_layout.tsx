import React from 'react'
import { StyleSheet, Platform, Image } from 'react-native'
import { Tabs } from 'expo-router'
import { NativeTabs, Icon, Label, VectorIcon } from 'expo-router/unstable-native-tabs'
import { IS_RTL } from '../../lib/locale'
import { ARABIC_FACE } from '../../lib/arabicType'
import { Ionicons } from '@expo/vector-icons'
import { t } from '../../lib/i18n'
import { useResponsive } from '../../hooks'
import { BRAND, SYSTEM, MATERIAL, SHADOW, RADIUS, CONTROL, tintAlpha } from '../../constants/design'
import { Glass } from '../../components/ui/Material'
import { theme } from '../../lib/theme'

const ARABIC_TAB_LABEL = { fontFamily: ARABIC_FACE.regular, fontWeight: '400' as const }

/** The Prevelet continuous-P mark (template image) — Home wears it, never a house. */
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

// Nav colours. The active LABEL stays the system label colour so it keeps its
// contrast at every Dynamic Type size; the tint rides on the active GLYPH.
const ACTIVE = SYSTEM.label
const ACTIVE_ICON = BRAND.indigo
const INACTIVE = theme.text.secondaryStrong

// Phone: iOS bottom tab bar. Web ≥900px: left sidebar rail.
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
 * The real native tab bar — see the patient layout for why. On iOS 26 this is
 * UIKit's own Liquid Glass tab bar, not a view drawn to resemble it.
 */
function CaregiverNativeTabs() {
  // Labels in the system's own face and size in both languages: Noto's tall Arabic
  // lines made them big and close to the icons (founder, 18 Nov 2026). The order of
  // the tabs stays the same in Arabic (modules/prevelet-rtl).
  return (
    <NativeTabs minimizeBehavior="onScrollDown" tintColor={BRAND.indigo}>
      {/* File 02 §3 / File 03a: Notifications · HOME (centre, the Prevelet
          mark) · Profile — only three. Each person's medications, tasks,
          records and check-ins live in their dashboard (app/patient/[id]);
          SOS and falls interrupt from the root UrgentAlertHost. */}
      <NativeTabs.Trigger name="notifications">
        <Icon sf={{ default: 'bell', selected: 'bell.fill' }} androidSrc={{ default: <VectorIcon family={Ionicons} name="notifications-outline" />, selected: <VectorIcon family={Ionicons} name="notifications" /> }} />
        <Label>{t('cgd.tabNotifications')}</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="index">
        <Icon src={HOME_MARK} />
        <Label>{t('tab_home')}</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile">
        <Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} androidSrc={{ default: <VectorIcon family={Ionicons} name="person-circle-outline" />, selected: <VectorIcon family={Ionicons} name="person-circle" /> }} />
        <Label>{t('tab_profile')}</Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  )
}

// Home is the centre tab and the one the app opens on.
export const unstable_settings = { initialRouteName: 'index' }

export default function CaregiverLayout() {
  if (Platform.OS !== 'web') return <CaregiverNativeTabs />
  return <CaregiverWebTabs />
}

function CaregiverWebTabs() {
  const { isWide, width } = useResponsive()
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: ACTIVE,
        tabBarInactiveTintColor: INACTIVE,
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
        tabBarItemStyle: isWide ? { height: 44, borderRadius: 14, justifyContent: 'flex-start', paddingStart: 12, marginBottom: 4 } : { paddingTop: 6 },
        // Caption 2 · 11pt is the system's tab-label size.
        tabBarLabelStyle: [isWide ? { fontSize: 15, fontWeight: '500', marginStart: 6 } : { fontSize: width >= 360 ? 14 : 12, fontWeight: '500' }, IS_RTL ? ARABIC_TAB_LABEL : null],
      }}
    >
      <Tabs.Screen
        name="notifications"
        options={{
          title: t('cgd.tabNotifications'),
          tabBarAccessibilityLabel: t('cgd.tabNotifications'),
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'notifications' : 'notifications-outline'} size={size} color={focused ? ACTIVE_ICON : color} />
          ),
        }}
      />
      <Tabs.Screen
        name="index"
        options={{
          title: t('tab_home'),
          tabBarAccessibilityLabel: t('tab_home'),
          tabBarIcon: ({ color, size, focused }) => (
            <Image
              source={HOME_MARK}
              accessibilityIgnoresInvertColors
              style={{ width: size + 4, height: size + 4, tintColor: focused ? ACTIVE_ICON : color }}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tab_profile'),
          tabBarAccessibilityLabel: t('tab_profile'),
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'person-circle' : 'person-circle-outline'} size={size} color={focused ? ACTIVE_ICON : color} />
          ),
        }}
      />
      {/* Patient detail, clinical and thresholds live OUTSIDE (caregiver)
          (app/patient, app/clinical, app/thresholds) and push over the tabs
          from the root stack — so nothing here needs hiding. */}
    </Tabs>
  )
}
