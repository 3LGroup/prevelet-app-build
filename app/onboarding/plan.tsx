/**
 * Choose Your Plan (Nov 2026 item 11). Shown once at the end of onboarding, and only when
 * active plans exist (lib/plans.ts). A paid plan has no pay button until billing exists; an
 * included plan activates with no payment for someone the server lists as eligible.
 */
import React, { useEffect, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Body, Button, Card, Headline, Subhead, Title2, iOS } from '../../components/ui'
import { activateIncluded, fetchPlans, isEligibleForIncluded } from '../../lib/plans'
import { planPrice, type SubscriptionPlan } from '../../lib/plans-core'
import { LANG } from '../../lib/locale'
import { t } from '../../lib/i18n'
import { useActiveRole } from '../../lib/role'
import { useAuthStore } from '../../stores/authStore'

export default function PlanScreen() {
  const role = useActiveRole()
  const userId = useAuthStore((s) => s.user?.id)
  const [plans, setPlans] = useState<SubscriptionPlan[] | null>(null)
  const [eligible, setEligible] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const next = role === 'patient' ? '/bracelet/connect?onboarding=1' : '/(caregiver)'
  const goOn = () => router.replace(next as never)

  useEffect(() => {
    let live = true
    fetchPlans().then(async (found) => {
      if (!live) return
      if (!found.length) { goOn(); return }
      const can = userId ? await isEligibleForIncluded(userId) : false
      if (live) { setEligible(can); setPlans(found) }
    }).catch(() => { if (live) goOn() })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const activate = async (plan: SubscriptionPlan) => {
    setBusy(plan.id)
    setMessage(null)
    const res = await activateIncluded(plan.id)
    setBusy(null)
    if (res.ok) goOn()
    else setMessage(t(res.notEligible ? 'plan.notEligible' : 'plan.failed'))
  }

  if (!plans) {
    return <View style={styles.loading}><ActivityIndicator color={iOS.link} /></View>
  }

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.container}>
          <Title2 accessibilityRole="header">{t('plan.title')}</Title2>
          <Body color={iOS.secondaryLabel}>{t('plan.subtitle')}</Body>

          {plans.map((plan) => {
            const price = planPrice(plan)
            const features = LANG === 'ar' ? plan.features_ar : plan.features_en
            return (
              <Card key={plan.id}>
                <View style={styles.card}>
                  <Headline>{LANG === 'ar' ? plan.name_ar : plan.name_en}</Headline>
                  {price ? <Body>{t(price.key, price.params)}</Body> : null}
                  {features.map((feature) => (
                    <View key={feature} style={styles.feature}>
                      <Ionicons name="checkmark-circle-outline" size={20} color={iOS.link} />
                      <Body style={styles.featureText}>{feature}</Body>
                    </View>
                  ))}
                  {plan.included_eligible && eligible ? (
                    <>
                      <Subhead color={iOS.secondaryLabel}>{t('plan.included')}</Subhead>
                      <Button fullWidth onPress={() => activate(plan)} loading={busy === plan.id} disabled={!!busy}>{t('plan.activate')}</Button>
                    </>
                  ) : (
                    <Subhead color={iOS.secondaryLabel}>{t('plan.notAvailable')}</Subhead>
                  )}
                </View>
              </Card>
            )
          })}

          {message ? <Body accessibilityLiveRegion="polite">{message}</Body> : null}
          <Button variant="plain" fullWidth onPress={goOn} disabled={!!busy}>{t('plan.later')}</Button>
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: iOS.groupedBg },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: iOS.groupedBg },
  scroll: { flexGrow: 1, paddingHorizontal: 16, paddingVertical: 24 },
  container: { width: '100%', maxWidth: 480, alignSelf: 'center', gap: 16 },
  card: { gap: 8 },
  feature: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  featureText: { flex: 1 },
})
