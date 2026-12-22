/**
 * Profile → Caregivers & Sharing: the care team, whether the person monitors
 * on their own or also shares with someone who cares for them. Caregivers
 * join only with an invitation code (CareTeamCard), never by email. The sharing CONSENT itself lives in Privacy & Settings
 * (ConsentCard) — linked from here, not duplicated.
 */
import React from 'react'
import { View, StyleSheet } from 'react-native'
import { router, type Href } from 'expo-router'
import { ListSection, Row } from '../../ui'
import { CareTeamCard } from '../../patient'
import { ChoiceList } from '../ChoiceList'
import { useAuthStore } from '../../../stores/authStore'
import { savePatient } from '../../../lib/account/save'
import { sharingChoices, type SharingIntent } from '../../../lib/account/options'
import { t } from '../../../lib/i18n'


export function CaregiversSection() {
  const { patient } = useAuthStore()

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
})

export default CaregiversSection
