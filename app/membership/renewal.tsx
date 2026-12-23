/**
 * Set Up Your Renewal (founder's handoff, 24 Nov 2026), from Profile › My Subscription › Renewal &
 * Billing. Annual or Monthly, then Set Up Now or Later, both equally easy (her rule). It saves the
 * choice only: payment goes through Apple In-App Purchase / Google Play Billing, which isn't built.
 * Prices come from the server (membership_offer); one that isn't decided reads "To be finalized".
 */
import React, { useEffect, useState } from 'react'
import { View, StyleSheet, Pressable } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router, useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { ScreenGround } from '../../components/ui/Aura'
import { Button, AppText } from '../../components/ui'
import { iOS } from '../../components/ui/ios'
import { BRAND, dyn, BRAND_EXT, FONT } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { IS_RTL } from '../../lib/locale'
import { goBack } from '../../lib/nav'
import { fetchMembership, fetchOffer, setRenewal } from '../../lib/membership'
import { formatPrice, type MembershipOffer } from '../../lib/membershipOffer'

type Plan = 'annual' | 'monthly'

export default function RenewalSetup() {
  const { from } = useLocalSearchParams<{ from?: string }>()
  const fromProfile = from === 'profile'
  const [plan, setPlan] = useState<Plan>('annual')
  const [busy, setBusy] = useState<'now' | 'later' | null>(null)
  const [saved, setSaved] = useState(false)
  const [offer, setOffer] = useState<MembershipOffer | null>(null)

  useEffect(() => {
    fetchMembership().then((m) => { if (m?.renewal_plan) setPlan(m.renewal_plan) })
    fetchOffer().then(setOffer).catch(() => {})
  }, [])

  const leave = () => (fromProfile ? goBack('/account/subscription' as never) : router.replace('/(patient)'))

  const choose = async (status: 'chosen' | 'later') => {
    setBusy(status === 'chosen' ? 'now' : 'later')
    await setRenewal(status, status === 'chosen' ? plan : undefined)
    setBusy(null)
    if (status === 'chosen') { setSaved(true); return }
    leave()
  }

  const priceOf = (value: Plan): string => {
    const amount = value === 'annual' ? offer?.yearly : offer?.monthly
    if (!offer || !amount) return t('mem.priceToBeFinalized')
    const price = formatPrice(amount, offer.currency, IS_RTL)
    return offer.is_test ? t('mem.priceTest', { price }) : price
  }

  const Option = ({ value, title, desc }: { value: Plan; title: string; desc: string }) => {
    const on = plan === value
    return (
      <Pressable
        onPress={() => setPlan(value)}
        accessibilityRole="radio"
        accessibilityState={{ selected: on }}
        accessibilityLabel={`${title}. ${desc} ${t('mem.renewalPrice')}: ${priceOf(value)}`}
        style={[styles.option, on && styles.optionOn]}
      >
        <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? theme.brand.tintText : iOS.secondaryLabel} />
        <View style={{ flex: 1, gap: 2 }}>
          <AppText weight="600" style={styles.optionTitle}>{title}</AppText>
          <AppText style={styles.optionDesc}>{desc}</AppText>
          <AppText style={styles.optionDesc}>{`${t('mem.renewalPrice')}: ${priceOf(value)}`}</AppText>
        </View>
      </Pressable>
    )
  }

  return (
    <ScreenGround variant="home">
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <AppText style={styles.title} accessibilityRole="header">{t('mem.renewalTitle')}</AppText>
          <AppText style={styles.body}>{t('mem.renewalBody')}</AppText>

          <AppText weight="600" style={styles.section}>{t('mem.chooseRenewal')}</AppText>
          <View style={{ alignSelf: 'stretch', gap: 12 }} accessibilityRole="radiogroup">
            <Option value="annual" title={t('mem.annualRenewal')} desc={t('mem.annualDesc')} />
            <Option value="monthly" title={t('mem.monthlyRenewal')} desc={t('mem.monthlyDesc')} />
          </View>
          {saved ? <AppText style={styles.saved} accessibilityLiveRegion="polite">{t('mem.renewalSaved')}</AppText> : null}
        </View>

        <View style={styles.actions}>
          {saved ? (
            <Button onPress={leave} fullWidth>{t('mem.continue')}</Button>
          ) : (
            <>
              <Button onPress={() => choose('chosen')} loading={busy === 'now'} disabled={!!busy} fullWidth>{t('mem.setUpNow')}</Button>
              <Button onPress={() => choose('later')} loading={busy === 'later'} disabled={!!busy} variant="gray" fullWidth>{t('mem.later')}</Button>
            </>
          )}
        </View>
      </SafeAreaView>
    </ScreenGround>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1, paddingHorizontal: 24, backgroundColor: 'transparent' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: {
    fontFamily: FONT.BRAND.semibold, fontWeight: '600', fontSize: 28, lineHeight: 36, letterSpacing: IS_RTL ? 0 : -0.5,
    color: dyn(BRAND.midnight, BRAND_EXT.onMidnight), textAlign: 'center',
  },
  body: { fontSize: 17, lineHeight: 24, color: iOS.secondaryLabel, textAlign: 'center', marginTop: 10, maxWidth: 340 },
  section: { alignSelf: 'stretch', fontSize: 16, color: iOS.label, marginTop: 28, marginBottom: 10 },
  option: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 16, borderRadius: 14,
    backgroundColor: iOS.card, borderWidth: 1.5, borderColor: 'transparent', minHeight: 56,
  },
  optionOn: { borderColor: theme.brand.tintText },
  optionTitle: { fontSize: 17, color: iOS.label },
  optionDesc: { fontSize: 16, color: iOS.secondaryLabel },
  saved: { fontSize: 16, lineHeight: 22, color: iOS.secondaryLabel, textAlign: 'center', marginTop: 16, maxWidth: 340 },
  actions: { gap: 8, paddingBottom: 12 },
})
