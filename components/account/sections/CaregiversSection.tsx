/**
 * Profile → Caregivers & Sharing: the care team, whether the person monitors
 * on their own or also shares with someone who cares for them, and how to
 * connect someone. The sharing CONSENT itself lives in Privacy & Settings
 * (ConsentCard) — linked from here, not duplicated.
 */
import React from 'react'
import { View, StyleSheet } from 'react-native'
import { router, type Href } from 'expo-router'
import { ListSection, Row, Card, AppText, iOS } from '../../ui'
import { CareTeamCard } from '../../patient'
import { ChoiceList } from '../ChoiceList'
import { useAuthStore } from '../../../stores/authStore'
import { savePatient } from '../../../lib/account/save'
import { sharingChoices, type SharingIntent } from '../../../lib/account/options'
import { t } from '../../../lib/i18n'


export function CaregiversSection() {
  const { profile, patient } = useAuthStore()

  return (
    <View>
      <CareTeamCard />

      <ChoiceList<SharingIntent>
        header={t('acct.sharing')}
        options={sharingChoices()}
        value={patient?.sharing_intent ?? null}
        onChange={(v) => { if (v !== patient?.sharing_intent) savePatient({ sharing_intent: v }) }}
        icons={{ personal: 'person-outline', with_caregiver: 'people-outline' }}
        style={styles.gap}
      />

      <Card style={styles.gapCard}>
        <AppText variant="headline">{t('acct.connectSomeone')}</AppText>
        <AppText variant="callout" color={iOS.secondaryLabel} style={styles.mt6}>{t('acct.connectSomeoneBody')}</AppText>
        {profile?.email ? (
          <AppText variant="body" weight="600" selectable style={styles.mt8} accessibilityLabel={t('acct.yourEmailA11y', { email: profile.email })}>
            {profile.email}
          </AppText>
        ) : null}
      </Card>

      <ListSection style={styles.gap}>
        <Row
          label={t('acct.sharingPermissions')}
          subtitle={t('acct.sharingPermissionsSub')}
          icon="lock-closed-outline"
          onPress={() => router.push('/account/privacy' as Href)}
        />
      </ListSection>
    </View>
  )
}

const styles = StyleSheet.create({
  gap: { marginTop: 28 },
  gapCard: { marginTop: 28 },
  mt6: { marginTop: 6 },
  mt8: { marginTop: 8 },
})

export default CaregiversSection
