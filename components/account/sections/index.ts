/**
 * The Profile sections, in hub order. The hub (app/(patient)/profile.tsx)
 * lists them; app/account/[section].tsx renders the one in the URL.
 */
import type { Ionicons } from '@expo/vector-icons'

export type AccountSection =
  | 'personal' | 'health' | 'healthcare' | 'bracelet' | 'caregivers' | 'subscription'
  | 'notifications' | 'accessibility' | 'privacy' | 'help'

export interface AccountSectionMeta {
  id: AccountSection
  titleKey: string
  subtitleKey: string
  icon: keyof typeof Ionicons.glyphMap
  /** Hub grouping: about you · devices & people · settings · help. */
  group: 'you' | 'connections' | 'settings' | 'help'
}

export const ACCOUNT_SECTIONS: AccountSectionMeta[] = [
  { id: 'personal', titleKey: 'acct.secPersonal', subtitleKey: 'acct.secPersonalSub', icon: 'person-outline', group: 'you' },
  { id: 'health', titleKey: 'acct.secHealth', subtitleKey: 'acct.secHealthSub', icon: 'heart-outline', group: 'you' },
  { id: 'healthcare', titleKey: 'acct.secHealthcare', subtitleKey: 'acct.secHealthcareSub', icon: 'business-outline', group: 'you' },
  { id: 'bracelet', titleKey: 'acct.secBracelet', subtitleKey: 'acct.secBraceletSub', icon: 'watch-outline', group: 'connections' },
  { id: 'caregivers', titleKey: 'acct.secCaregivers', subtitleKey: 'acct.secCaregiversSub', icon: 'people-outline', group: 'connections' },
  { id: 'subscription', titleKey: 'mem.mySubscription', subtitleKey: 'mem.mySubscriptionSub', icon: 'card-outline', group: 'connections' },
  { id: 'notifications', titleKey: 'acct.secNotifications', subtitleKey: 'acct.secNotificationsSub', icon: 'notifications-outline', group: 'settings' },
  { id: 'accessibility', titleKey: 'acct.secAccessibility', subtitleKey: 'acct.secAccessibilitySub', icon: 'accessibility-outline', group: 'settings' },
  { id: 'privacy', titleKey: 'acct.secPrivacy', subtitleKey: 'acct.secPrivacySub', icon: 'lock-closed-outline', group: 'settings' },
  { id: 'help', titleKey: 'acct.secHelp', subtitleKey: 'acct.secHelpSub', icon: 'help-circle-outline', group: 'help' },
]
