/**
 * The end of the free-year flow (founder's sketch, 23 Dec 2026), from what the server saved:
 * renewal chosen → "You're covered until {date}", with the renewal, the first reminder and Add
 * family; Not now → "No problem, your free year has started", with the days left.
 */
import React, { useEffect, useState } from 'react'
import { View, StyleSheet, ActivityIndicator } from 'react-native'
import { router, type Href } from 'expo-router'
import { Button, AppText } from '../../components/ui'
import { iOS } from '../../components/ui/ios'
import { theme } from '../../lib/theme'
import { t, tCount, fmtDate } from '../../lib/i18n'
import { IS_RTL } from '../../lib/locale'
import { fetchMembership, fetchOffer, type Membership } from '../../lib/membership'
import { daysLeft, firstReminder, formatPrice, yearLeft, type MembershipOffer } from '../../lib/membershipOffer'
import { MembershipScreen, CardRow, cardStyle } from '../../components/membership/MembershipScreen'

const home = () => router.replace('/(patient)' as Href)
/** Home first, so Back from the caregivers screen lands there and not in this flow. */
const addFamily = () => { home(); setTimeout(() => router.push('/account/caregivers' as Href), 0) }

export default function Covered() {
  const [m, setM] = useState<Membership | null>(null)
  const [offer, setOffer] = useState<MembershipOffer | null>(null)

  useEffect(() => {
    let alive = true
    Promise.all([fetchMembership().catch(() => null), fetchOffer().catch(() => null)]).then(([mem, o]) => {
      if (!alive) return
      if (!mem) { home(); return }
      setOffer(o); setM(mem)
    })
    return () => { alive = false }
  }, [])

  if (!m) {
    return <MembershipScreen title={t('mem.freeYear')}><ActivityIndicator style={{ marginTop: 24 }} color={iOS.secondaryLabel} /></MembershipScreen>
  }

  const day = (iso: string) => fmtDate(iso, { day: 'numeric', month: 'long', year: 'numeric' })
  const until = day(m.expires_at)

  if (m.renewal_status === 'chosen') {
    const monthly = m.renewal_plan === 'monthly'
    const amount = monthly ? offer?.monthly : offer?.yearly
    const price = amount && offer ? formatPrice(amount, offer.currency, IS_RTL) : null
    return (
      <MembershipScreen
        title={t('mem.coveredTitle', { date: until })}
        body={t('mem.paidNothing')}
        actions={
          <>
            <Button onPress={addFamily} fullWidth>{t('mem.addFamily')}</Button>
            <Button onPress={home} variant="gray" fullWidth>{t('mem.doLater')}</Button>
          </>
        }
      >
        <View style={[cardStyle, styles.rows]}>
          <CardRow label={t('mem.renewal')} value={t(monthly ? 'mem.monthlyRenewal' : 'mem.annualRenewal')} />
          <CardRow label={t('mem.renewalPrice')} value={!price ? t('mem.priceToBeFinalized') : offer?.is_test ? t('mem.priceTest', { price }) : price} />
          <CardRow label={t('mem.firstReminder')} value={day(firstReminder(m.expires_at))} last />
        </View>
        <AppText style={styles.small}>{t('mem.confirmLater')}</AppText>
        <AppText weight="600" style={styles.ask}>{t('mem.whoToAlert')}</AppText>
        <AppText style={styles.askBody}>{t('mem.whoToAlertBody')}</AppText>
      </MembershipScreen>
    )
  }

  const left = daysLeft(m.started_at, m.expires_at)
  return (
    <MembershipScreen
      title={t('mem.startedTitle')}
      body={t('mem.startedBody', { date: until })}
      actions={
        <>
          <Button onPress={home} fullWidth>{t('mem.goToMyHealth')}</Button>
          <Button onPress={() => router.replace('/membership/free-year' as Href)} variant="gray" fullWidth>{t('mem.setUpRenewal')}</Button>
        </>
      }
    >
      <View style={cardStyle} accessible accessibilityLabel={`${t('mem.freeYear')}: ${tCount('mem.daysLeft', left)}`}>
        <View style={styles.barHead}>
          <AppText weight="600" style={styles.barTitle}>{t('mem.freeYear')}</AppText>
          <AppText style={styles.barLeft}>{tCount('mem.daysLeft', left)}</AppText>
        </View>
        <View style={styles.track}><View style={[styles.fill, { width: `${Math.round(yearLeft(m.started_at, m.expires_at) * 100)}%` }]} /></View>
      </View>
      <AppText style={styles.small}>{t('mem.renewalOff')}</AppText>
    </MembershipScreen>
  )
}

const styles = StyleSheet.create({
  rows: { paddingVertical: 4 },
  small: { fontSize: 16, lineHeight: 22, color: iOS.secondaryLabel, textAlign: 'center', marginTop: 16, maxWidth: 340 },
  ask: { fontSize: 20, lineHeight: 28, color: iOS.label, textAlign: 'center', marginTop: 28 },
  askBody: { fontSize: 17, lineHeight: 24, color: iOS.secondaryLabel, textAlign: 'center', marginTop: 4, maxWidth: 340 },
  barHead: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12 },
  barTitle: { fontSize: 17, color: iOS.label },
  barLeft: { fontSize: 16, color: iOS.secondaryLabel },
  track: { height: 8, borderRadius: 4, marginTop: 12, backgroundColor: iOS.fill, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: theme.brand.tintText },
})
