/**
 * Profile › My Subscription (founder's handoff, 24 Nov 2026; her 25 Nov note: "Inside my
 * subscription you didn't add the below list"). Her layout: the Current Plan card (name, Active,
 * Start Date, Expiration Date, Renewal), then Your Plan, Renewal & Billing, Payment Method and
 * Caregiver Slots. Renewal & Billing opens Set Up Your Renewal; payment itself goes through the
 * App Store once prices exist.
 */
import React, { useCallback, useState } from 'react'
import { View } from 'react-native'
import { router, useFocusEffect, type Href } from 'expo-router'
import { ListSection, Row, Button } from '../../ui'
import { fetchMembership, isActive, type Membership } from '../../../lib/membership'
import { t, fmtDate } from '../../../lib/i18n'

export function SubscriptionSection() {
  const [m, setM] = useState<Membership | null | undefined>(undefined)
  useFocusEffect(useCallback(() => { fetchMembership().then(setM) }, []))

  if (m === undefined) return null
  const day = (iso: string) => fmtDate(iso, { day: 'numeric', month: 'short', year: 'numeric' })

  if (!m) {
    return (
      <View style={{ gap: 16 }}>
        <ListSection footer={t('mem.firstYearIncluded')}>
          <Row label={t('mem.membership')} value={t('mem.none')} accessory="none" />
        </ListSection>
        <Button onPress={() => router.push('/membership/activate' as Href)} fullWidth>{t('mem.activateMembership')}</Button>
      </View>
    )
  }

  const active = isActive(m)
  const renewal = m.renewal_status === 'chosen' && m.renewal_plan
    ? t(m.renewal_plan === 'annual' ? 'mem.annualRenewal' : 'mem.monthlyRenewal')
    : m.renewal_status === 'later' ? t('mem.renewalLater') : t('mem.renewalNotSet')

  return (
    <View style={{ gap: 16 }}>
      <ListSection header={t('mem.currentPlan')}>
        <Row label={t('mem.name')} value={active ? t('mem.active') : t('mem.expired')} accessory="none" />
        <Row label={t('mem.startDate')} value={day(m.started_at)} accessory="none" />
        <Row label={t('mem.expirationDate')} value={day(m.expires_at)} accessory="none" />
        <Row label={t('mem.renewal')} value={renewal} accessory="none" />
      </ListSection>

      <ListSection>
        <Row label={t('mem.yourPlan')} value={t('mem.name')} icon="ribbon-outline" accessory="none" />
        <Row label={t('mem.renewalBilling')} value={renewal} icon="refresh-outline"
          onPress={() => router.push('/membership/renewal?from=profile' as Href)} />
        <Row label={t('mem.paymentMethod')} value={t('mem.paymentViaStore')} icon="card-outline" accessory="none" />
        <Row label={t('mem.caregiverSlots')} value={t('mem.slotsIncluded', { n: m.caregiver_slots })} icon="people-outline"
          onPress={() => router.push('/account/caregivers' as Href)} />
      </ListSection>

      {!active ? (
        <Button onPress={() => router.push('/membership/activate' as Href)} fullWidth>{t('mem.activateMembership')}</Button>
      ) : null}
    </View>
  )
}

export default SubscriptionSection
