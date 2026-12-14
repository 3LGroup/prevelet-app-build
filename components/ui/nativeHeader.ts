import React from 'react'
import { Platform, Pressable } from 'react-native'
import { router } from 'expo-router'
import { BackChevron } from './DirectionalIcon'
import { BarButton } from './BarButton'
import type { NativeStackNavigationOptions } from '@react-navigation/native-stack'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { IS_RTL } from '../../lib/locale'

/**
 * A pushed detail screen with the real iOS navigation bar: a large title that
 * collapses into the bar as you scroll, the system (Liquid Glass) back button
 * and swipe-back. The screen supplies the title (<Stack.Screen options={{ title }} />)
 * and keeps ONE ScrollView mounted with contentInsetAdjustmentBehavior="automatic".
 *
 * iOS 26 style: the bar is transparent and the page's own ground shows through.
 * Legibility when collapsed comes from the scroll view's HARD top edge effect,
 * set natively (patches/react-native-screens: RNSScreen.mm). Don't give the
 * bar a background colour or blur — on iOS 26 that hides the large title.
 */
export function nativeHeader(opts: { largeTitle?: boolean } = {}): NativeStackNavigationOptions {
  const ios = Platform.OS === 'ios'
  return {
    headerShown: true,
    // Arabic keeps the small title in the bar. UIKit drew the large Arabic title
    // mirrored, letter by letter, under the app's forced right-to-left direction,
    // even in Apple's own font (founder, 23 Nov 2026: "Idk why this keeps
    // happening", build 241, Sleep Planner and My Tasks).
    headerLargeTitle: ios && !IS_RTL && (opts.largeTitle ?? true),
    headerTransparent: ios,
    headerStyle: ios ? undefined : { backgroundColor: theme.surface.ground[0] },
    headerShadowVisible: false,
    headerLargeTitleShadowVisible: false,
    headerBackButtonDisplayMode: 'minimal',
    // Read aloud by VoiceOver / TalkBack — never the previous route's group
    // name ("(patient), back").
    headerBackTitle: t('back'),
    headerTintColor: theme.brand.tint,
    // The system face in both languages (SF Pro / SF Arabic). Handing UIKit's bar
    // our Noto Sans Arabic garbled the large title on iPhone (founder, 18 Nov 2026:
    // "This still happens"), so the bar keeps Apple's own Arabic face.
    headerTitleStyle: { color: theme.text.primary },
    headerLargeTitleStyle: { color: theme.text.primary },
    contentStyle: { backgroundColor: theme.surface.ground[0] },
    // Arabic on iPhone: UIKit puts the back button on the right but keeps its
    // chevron pointing left (it takes the arrow from the phone's language, not
    // the app's), which read as "forward" (founder, 23 Nov 2026). Our own bar
    // button there instead, its chevron pointing right, at the right.
    ...(ios && IS_RTL ? {
      headerBackVisible: false,
      headerLeft: ({ canGoBack }: { canGoBack?: boolean }) => canGoBack
        ? React.createElement(BarButton, {
            symbol: 'chevron.right', fallbackIcon: 'chevron-forward', onPress: () => router.back(),
            accessibilityLabel: t('back'), round: true,
          })
        : null,
    } : {}),
    // Web: the stack's own back button is a 30px target. A 44px one instead
    // (iOS and Android keep their native buttons).
    ...(Platform.OS === 'web' ? {
      headerLeft: ({ canGoBack, tintColor }: { canGoBack?: boolean; tintColor?: string }) => canGoBack
        ? React.createElement(Pressable, {
            onPress: () => router.back(), accessibilityRole: 'button', accessibilityLabel: t('back'),
            style: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginStart: -8 },
          }, React.createElement(BackChevron, { size: 24, color: tintColor ?? theme.brand.tint }))
        : null,
    } : {}),
  }
}
