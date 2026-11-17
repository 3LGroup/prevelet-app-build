/**
 * A calm full-step state: a mark, a heading, one line, then whatever actions
 * the screen passes. Used for "Check-in saved.", the monthly outcome, the
 * locked review and "No check-in needed". The mark settles in once (fade +
 * 92→100%, no overshoot); actions sit outside the animation.
 */
import React, { useEffect } from 'react'
import { AccessibilityInfo, Animated, Platform, StyleSheet, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Body, Title2, iOS } from '../ui'
import { tintAlpha } from '../../constants/design'
import { useSettle } from './motion'

export function StatusView({
  icon = 'checkmark', title, body, children, announce = true,
}: {
  icon?: keyof typeof Ionicons.glyphMap
  title: string
  body?: string
  children?: React.ReactNode
  /** Read the result aloud on arrival (VoiceOver / TalkBack). */
  announce?: boolean
}) {
  const settle = useSettle()
  useEffect(() => {
    if (announce && Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(body ? `${title} ${body}` : title)
  }, [announce, title, body])
  return (
    <View style={styles.wrap}>
      <Animated.View style={[styles.mark, settle]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Ionicons name={icon} size={34} color={iOS.tint} />
      </Animated.View>
      <Title2 center accessibilityRole="header">{title}</Title2>
      {body ? <Body center color={iOS.secondaryLabel} style={styles.body}>{body}</Body> : null}
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingTop: 24, paddingBottom: 8 },
  mark: {
    width: 72, height: 72, borderRadius: 36, marginBottom: 20,
    alignItems: 'center', justifyContent: 'center', backgroundColor: tintAlpha(0.12),
  },
  body: { marginTop: 8 },
  actions: { alignSelf: 'stretch', marginTop: 28, gap: 8 },
})
