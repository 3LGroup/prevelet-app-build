/**
 * Profile sections — one pushed screen per section, rendered by param:
 *
 *   /account/personal       Personal Information
 *   /account/health         My Health Profile
 *   /account/healthcare     Healthcare Information
 *   /account/bracelet       My Bracelet
 *   /account/caregivers     Caregivers & Sharing
 *   /account/notifications  Notifications
 *   /account/accessibility  Accessibility
 *   /account/privacy        Privacy & Settings
 *   /account/help           Contact Help
 *
 * Registered with the native iOS bar in app/_layout (nativeHeader()). The
 * title is the only bar option and is a plain string, so the options object
 * <Screen back> builds keeps its identity between renders.
 */
import React from 'react'
import { View, StyleSheet } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { Screen, AppText, Button, iOS } from '../../components/ui'
import { PersonalSection } from '../../components/account/sections/PersonalSection'
import { HealthSection } from '../../components/account/sections/HealthSection'
import { HealthcareSection } from '../../components/account/sections/HealthcareSection'
import { BraceletSection } from '../../components/account/sections/BraceletSection'
import { CaregiversSection } from '../../components/account/sections/CaregiversSection'
import { NotificationsSection } from '../../components/account/sections/NotificationsSection'
import { AccessibilitySection } from '../../components/account/sections/AccessibilitySection'
import { PrivacySection } from '../../components/account/sections/PrivacySection'
import { HelpSection } from '../../components/account/sections/HelpSection'
import { SubscriptionSection } from '../../components/account/sections/SubscriptionSection'
import { ACCOUNT_SECTIONS, type AccountSection } from '../../components/account/sections'
import { goBack } from '../../lib/nav'
import { t } from '../../lib/i18n'

const BODY: Record<AccountSection, React.ComponentType> = {
  personal: PersonalSection,
  health: HealthSection,
  healthcare: HealthcareSection,
  bracelet: BraceletSection,
  caregivers: CaregiversSection,
  notifications: NotificationsSection,
  accessibility: AccessibilitySection,
  privacy: PrivacySection,
  help: HelpSection,
  subscription: SubscriptionSection,
}

export default function AccountSectionScreen() {
  const { section } = useLocalSearchParams<{ section?: string }>()
  const meta = ACCOUNT_SECTIONS.find((s) => s.id === section)

  if (!meta) {
    return (
      <Screen back title={t('acct.profileTitle')} maxWidth={760}>
        <View style={styles.missing}>
          <AppText variant="body" color={iOS.secondaryLabel} center>{t('acct.sectionMissing')}</AppText>
          <Button variant="tinted" onPress={() => goBack('/(patient)/profile')} className="mt-4">{t('acct.backToProfile')}</Button>
        </View>
      </Screen>
    )
  }

  const Body = BODY[meta.id]
  return (
    <Screen back title={t(meta.titleKey)} maxWidth={760}>
      <Body />
    </Screen>
  )
}

const styles = StyleSheet.create({
  missing: { paddingVertical: 48, alignItems: 'center' },
})
