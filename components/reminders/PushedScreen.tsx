/**
 * The scaffold for the pushed reminder screens (Add Reminder, a reminder's
 * detail): the real iOS navigation bar (nativeHeader in app/_layout) with a
 * large title, ONE ScrollView that stays mounted with the automatic content
 * inset, and keyboard handling for the form fields.
 *
 * `options` must keep its identity between renders (useMemo) — a new object
 * every render rebuilds the native bar and swallows taps on its buttons.
 */
import React from 'react'
import { ScrollView, StyleSheet, Platform, type RefreshControlProps } from 'react-native'
import { Stack } from 'expo-router'
import { ScreenGround } from '../ui/Aura'
import { LAYOUT } from '../../constants/design'
import { useResponsive } from '../../hooks/useResponsive'

export function PushedScreen({
  options, children, refreshControl,
}: {
  options: { title: string; headerRight?: () => React.ReactNode }
  children: React.ReactNode
  refreshControl?: React.ReactElement<RefreshControlProps>
}) {
  const { isWide } = useResponsive()
  return (
    <ScreenGround>
      <Stack.Screen options={options} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        showsVerticalScrollIndicator={false}
        refreshControl={refreshControl}
        contentContainerStyle={[styles.content, isWide ? styles.wide : null]}
      >
        {children}
      </ScrollView>
    </ScreenGround>
  )
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: LAYOUT.margin, paddingTop: 8, paddingBottom: 48 },
  wide: { width: '100%', maxWidth: LAYOUT.maxContentWidth, alignSelf: 'center', paddingHorizontal: 32 },
})
