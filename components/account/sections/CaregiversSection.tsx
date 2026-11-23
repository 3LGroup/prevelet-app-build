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
import { t, tCount } from '../../../lib/i18n'

const HELP_WAITS = ['3', '5', '10', '15'] as const
type HelpWait = typeof HELP_WAITS[number]

export function CaregiversSection() {
  const { profile, patient } = useAuthStore()

  return (
    <View>
      <CareTeamCard />

      {/* Help requests go to one caregiver at a time; the person chooses the wait
          (founder's caregiver handoff, 23 Nov 2026: 5 minutes by default). */}
      <ChoiceList<HelpWait>
        header={t('acct.helpWait')}
        footer={t('acct.helpWaitFooter')}
        options={HELP_WAITS.map((m) => ({ value: m, label: tCount('acct.helpWaitMin', Number(m)) }))}
        value={String(patient?.help_step_minutes ?? 5) as HelpWait}
        onChange={(v) => { if (Number(v) !== patient?.help_step_minutes) savePatient({ help_step_minutes: Number(v) }) }}
        style={styles.gap}
      />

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
