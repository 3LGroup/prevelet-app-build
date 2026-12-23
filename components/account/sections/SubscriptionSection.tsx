/**
 * Profile › My Subscription (founder's handoff, 24 Nov 2026; her 25 Nov note: "Inside my
 * subscription you didn't add the below list"). Her layout: the Current Plan card (name, Active,
 * Start Date, Expiration Date, Renewal), then Your Plan, Renewal & Billing, Payment Method and
 * Caregiver Slots. Renewal & Billing opens Set Up Your Renewal; payment itself goes through the
 * App Store once it is built. With no active membership, the free year starts from the bracelet:
 * the one already paired, or one connected from here (23 Dec 2026).
 */
import React, { useCallback, useState } from 'react'
import { View } from 'react-native'
import { router, useFocusEffect, type Href } from 'expo-router'
import { ListSection, Row, Button } from '../../ui'
import { claimBraceletYear, fetchMembership, isActive, type Membership } from '../../../lib/membership'
import { useSettingsStore } from '../../../stores/settingsStore'
import { t, fmtDate } from '../../../lib/i18n'

export function SubscriptionSection() {
  const [m, setM] = useState<Membership | null | undefined>(undefined)
  useFocusEffect(useCallback(() => { fetchMembership().then(setM) }, []))

  const pairedBand = useSettingsStore((s) => s.pairedBand)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  const start = async () => {
    setBusy(true); setNote(null)
    const r = await claimBraceletYear()
    setBusy(false)
    if (r === 'offer') { router.push('/membership/free-year' as Href); return }
    if (r === 'active') { setM(await fetchMembership()); return }
    setNote(t(r === 'used' ? 'mem.braceletUsed' : 'mem.yearNotStarted'))
  }
  const connect = () => router.push('/bracelet/connect' as Href)
  const startButtons = (
    <View style={{ gap: 8 }}>
      {pairedBand ? <Button onPress={start} loading={busy} disabled={busy} fullWidth>{t('mem.startFreeYear')}</Button> : null}
      <Button onPress={connect} variant={pairedBand ? 'gray' : 'filled'} fullWidth>{t('mem.connectBracelet')}</Button>
    </View>
  )

  if (m === undefined) return null
  const day = (iso: string) => fmtDate(iso, { day: 'numeric', month: 'short', year: 'numeric' })

  if (!m) {
    return (
      <View style={{ gap: 16 }}>
        <ListSection footer={note ?? t('mem.connectToStart')}>
          <Row label={t('mem.membership')} value={t('mem.none')} accessory="none" />
        </ListSection>
        {startButtons}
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
        <>
          <ListSection footer={note ?? t('mem.connectToStart')}>
            <Row label={t('mem.freeYear')} value={t('mem.expired')} accessory="none" />
          </ListSection>
          {startButtons}
        </>
      ) : null}
    </View>
  )
}

export default SubscriptionSection
