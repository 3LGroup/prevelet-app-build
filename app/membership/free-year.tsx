/**
 * Your first year is free (founder's "free year onboarding flow" sketch, 23 Dec 2026). Shown once,
 * after the bracelet that started the year. Two equal ways on: Start my free year saves the yearly
 * renewal choice, Not now saves "later". The year runs either way and nothing is charged.
 *
 * Her sketch goes on to Apple's own payment sheet, which can't exist until the subscription is set
 * up in the App Store and Google Play. Until then this screen says plainly that the payment is
 * confirmed later, and a price marked as a test on the server says so here.
 */
import React, { useEffect, useState } from 'react'
import { View, StyleSheet, ActivityIndicator, Pressable } from 'react-native'
import { router, type Href } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Button, AppText } from '../../components/ui'
import { iOS } from '../../components/ui/ios'
import { theme } from '../../lib/theme'
import { t, fmtDate } from '../../lib/i18n'
import { IS_RTL } from '../../lib/locale'
import { openTerms, openPrivacy } from '../../lib/legal'
import { fetchMembership, fetchOffer, setRenewal, type Membership } from '../../lib/membership'
import { formatPrice, type MembershipOffer } from '../../lib/membershipOffer'
import { MembershipScreen, CardRow, cardStyle } from '../../components/membership/MembershipScreen'

const INCLUDED = ['mem.incAlerts', 'mem.incReport', 'mem.incHistory']

export default function FreeYear() {
  const [m, setM] = useState<Membership | null>(null)
  const [offer, setOffer] = useState<MembershipOffer | null>(null)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState<'start' | 'later' | null>(null)

  useEffect(() => {
    let alive = true
    Promise.all([fetchMembership().catch(() => null), fetchOffer().catch(() => null)]).then(([mem, o]) => {
      if (!alive) return
      // Nothing to show without a membership: never hold anyone here.
      if (!mem) { router.replace('/(patient)' as Href); return }
      setM(mem); setOffer(o); setReady(true)
    })
    return () => { alive = false }
  }, [])

  const choose = async (start: boolean) => {
    setBusy(start ? 'start' : 'later')
    // The next screen shows what the server saved, so a failed save is never shown as done.
    await setRenewal(start ? 'chosen' : 'later', start ? 'annual' : undefined).catch(() => false)
    router.replace('/membership/covered' as Href)
  }

  if (!ready || !m) {
    return <MembershipScreen title={t('mem.freeYearTitle')}><ActivityIndicator style={{ marginTop: 24 }} color={iOS.secondaryLabel} /></MembershipScreen>
  }

  const zero = formatPrice(0, offer?.currency ?? 'SAR', IS_RTL)
  return (
    <MembershipScreen
      title={t('mem.freeYearTitle')}
      body={t('mem.freeYearBody')}
      actions={
        <>
          <Button onPress={() => choose(true)} loading={busy === 'start'} disabled={!!busy} fullWidth>{t('mem.startFreeYear')}</Button>
          <Button onPress={() => choose(false)} loading={busy === 'later'} disabled={!!busy} variant="gray" fullWidth>{t('mem.notNow')}</Button>
          <View style={styles.links}>
            <Pressable onPress={openTerms} hitSlop={10} accessibilityRole="link" style={styles.link}><AppText style={styles.linkText}>{t('mem.terms')}</AppText></Pressable>
            <Pressable onPress={openPrivacy} hitSlop={10} accessibilityRole="link" style={styles.link}><AppText style={styles.linkText}>{t('mem.privacy')}</AppText></Pressable>
          </View>
        </>
      }
    >
      <View style={cardStyle}>
        <AppText weight="600" style={styles.plan}>{t('mem.carePlan')}</AppText>
        <AppText weight="600" style={styles.price}>
          {offer?.yearly ? t('mem.perYear', { price: formatPrice(offer.yearly, offer.currency, IS_RTL) }) : t('mem.priceToBeFinalized')}
        </AppText>
        {offer?.yearly && offer.is_test ? <AppText weight="500" style={styles.test}>{t('mem.testPrice')}</AppText> : null}
        <AppText style={styles.after}>
          {t('mem.afterFreeYear', { date: fmtDate(m.expires_at, { day: 'numeric', month: 'long', year: 'numeric' }) })}
        </AppText>
        <View style={styles.today}><CardRow label={t('mem.dueToday')} value={zero} last /></View>
      </View>

      <View style={styles.included}>
        {INCLUDED.map((k) => (
          <View key={k} style={styles.inc}>
            <Ionicons name="checkmark-circle" size={22} color={theme.brand.tintText} />
            <AppText style={styles.incText}>{t(k)}</AppText>
          </View>
        ))}
      </View>
      <AppText style={styles.small}>{t('mem.nothingCharged')}</AppText>
    </MembershipScreen>
  )
}

const styles = StyleSheet.create({
  plan: { fontSize: 17, color: iOS.label },
  price: { fontSize: 24, lineHeight: 32, color: iOS.label, marginTop: 4 },
  test: { fontSize: 16, color: iOS.secondaryLabel, marginTop: 2 },
  after: { fontSize: 16, lineHeight: 22, color: iOS.secondaryLabel, marginTop: 6 },
  today: { marginTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  included: { alignSelf: 'stretch', gap: 12, marginTop: 20 },
  inc: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  incText: { fontSize: 17, lineHeight: 24, color: iOS.label, flex: 1 },
  small: { fontSize: 16, lineHeight: 22, color: iOS.secondaryLabel, textAlign: 'center', marginTop: 20 },
  links: { flexDirection: 'row', justifyContent: 'center', gap: 24 },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { fontSize: 16, color: iOS.link },
})
