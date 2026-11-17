import React from 'react'
import { Pressable, View, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { AppText, iOS } from '../ui'
import { useAuthStore } from '../../stores/authStore'
import { useUnreadNotifications } from '../../lib/notifications/history'
import { TOUCH } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'

/** The bell that opens the notification history, with the unread count. */
export function NotificationBell() {
  const userId = useAuthStore((s) => s.user?.id)
  const unread = useUnreadNotifications(userId)
  return (
    <Pressable
      onPress={() => router.push('/notifications' as any)}
      hitSlop={6}
      style={styles.target}
      accessibilityRole="button"
      accessibilityLabel={unread > 0 ? t('notif.unreadA11y', { count: unread }) : t('notif.openA11y')}
    >
      <Ionicons name="notifications-outline" size={24} color={iOS.label} />
      {unread > 0 ? (
        <View style={[styles.badge, { backgroundColor: theme.status.redText }]}>
          <AppText variant="caption1" weight="700" color={theme.text.onTint} style={styles.badgeText} maxFontSizeMultiplier={1.2}>
            {unread > 9 ? '9+' : String(unread)}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  target: { minWidth: TOUCH.min, minHeight: TOUCH.min, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 4, end: 2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 11, lineHeight: 14 },
})
