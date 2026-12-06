/**
 * Membership Activated! (founder's handoff, 24 Nov 2026). Her table, with the real dates from the
 * server (365 days from the first redemption), the 2 included caregiver slots and "No payment is
 * required today." Continue → Home. Renewal setup is not shown yet: renewals go through Apple /
 * Google billing and no price exists yet (her rule: no pricing placeholders).
 */
import React, { useEffect, useState } from 'react'
import { View, StyleSheet, ActivityIndicator } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { LinearGradient } from 'expo-linear-gradient'
import { ScreenGround } from '../../components/ui/Aura'
import { Button, AppText } from '../../components/ui'
import { iOS } from '../../components/ui/ios'
import { BRAND, GRADIENT, dyn, BRAND_EXT, FONT } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t, fmtDate } from '../../lib/i18n'
import { IS_RTL } from '../../lib/locale'
import { fetchMembership, type Membership } from '../../lib/membership'

export default function MembershipActivated() {
  const [m, setM] = useState<Membership | null | undefined>(undefined)
  useEffect(() => { fetchMembership().then(setM) }, [])

  const day = (iso: string) => fmtDate(iso, { day: 'numeric', month: 'short', year: 'numeric' })
  const rows: [string, string][] = m ? [
    [t('mem.membership'), t('mem.name')],
    [t('mem.status'), t('mem.active')],
    [t('mem.startDate'), day(m.started_at)],
    [t('mem.expirationDate'), day(m.expires_at)],
    [t('mem.caregiverSlots'), t('mem.slotsIncluded', { n: m.caregiver_slots })],
  ] : []

  return (
    <ScreenGround variant="home">
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <LinearGradient colors={GRADIENT.identity as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.core}>
            <Ionicons name="checkmark" size={48} color={theme.text.onTint} />
          </LinearGradient>
          <AppText style={styles.title} accessibilityRole="header">{t('mem.activatedTitle')}</AppText>
          <AppText style={styles.body}>{t('mem.activatedBody')}</AppText>

          {m === undefined ? <ActivityIndicator style={{ marginTop: 24 }} color={iOS.secondaryLabel} /> : m ? (
            <View style={styles.table}>
              {rows.map(([label, value], i) => (
                <View key={label} style={[styles.row, i < rows.length - 1 && styles.rowLine]}
                  accessible accessibilityLabel={`${label}: ${value}`}>
                  <AppText style={styles.label}>{label}</AppText>
                  <AppText weight="600" style={styles.value}>{value}</AppText>
                </View>
              ))}
            </View>
          ) : null}
          <AppText style={styles.hint}>{t('mem.noPaymentToday')}</AppText>
        </View>
        <View style={styles.actions}>
          {/* Renewal setup is the last step before Home (founder, 25 Nov 2026). */}
          <Button onPress={() => router.replace((m?.renewal_status && m.renewal_status !== 'not_set' ? '/(patient)' : '/membership/renewal') as never)} fullWidth>{t('mem.continue')}</Button>
        </View>
      </SafeAreaView>
    </ScreenGround>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1, paddingHorizontal: 24, backgroundColor: 'transparent' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  core: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  title: {
    fontFamily: FONT.BRAND.semibold, fontWeight: '600', fontSize: 28, lineHeight: 36, letterSpacing: IS_RTL ? 0 : -0.5,
    color: dyn(BRAND.midnight, BRAND_EXT.onMidnight), textAlign: 'center',
  },
  body: { fontSize: 17, lineHeight: 24, color: iOS.secondaryLabel, textAlign: 'center', marginTop: 8 },
  table: {
    alignSelf: 'stretch', marginTop: 24, borderRadius: 12, paddingHorizontal: 16,
    backgroundColor: iOS.card,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, gap: 12 },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: iOS.separator },
  label: { fontSize: 16, color: iOS.secondaryLabel },
  value: { fontSize: 16, color: iOS.label, flexShrink: 1 },
  hint: { fontSize: 16, lineHeight: 22, color: iOS.secondaryLabel, textAlign: 'center', marginTop: 16 },
  actions: { gap: 6, paddingBottom: 12 },
})
