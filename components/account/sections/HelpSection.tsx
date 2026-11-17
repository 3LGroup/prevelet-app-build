/**
 * Profile → Contact Help: common questions, the support email (shown as
 * selectable text, and a mailto button), and "How are we doing?" feedback.
 */
import React from 'react'
import { View, Linking, StyleSheet } from 'react-native'
import { Card, AppText, Button, iOS } from '../../ui'
import { FeedbackCard } from '../../common'
import { notify } from '../../../lib/account/notify'
import { t } from '../../../lib/i18n'

export const SUPPORT_EMAIL = 'support@prevelet.com'

// The existing help questions (lib/strings/patientMore.ts).
const FAQ = [1, 2, 3, 4].map((n) => ({ q: `patient.helpQ${n}`, a: `patient.helpA${n}` }))

export function HelpSection() {
  const emailSupport = () => {
    const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(t('acct.supportSubject'))}`
    Linking.openURL(url).catch(() => notify(t('acct.contactSupport'), t('acct.supportEmailUs', { email: SUPPORT_EMAIL })))
  }

  return (
    <View>
      <AppText variant="footnote" color={iOS.secondaryLabel} style={styles.header}>
        {t('acct.faq').toUpperCase()}
      </AppText>
      <Card>
        {FAQ.map((f, i) => (
          <View key={f.q} style={[styles.qa, i > 0 ? styles.sep : null]}>
            <AppText variant="headline" accessibilityRole="header">{t(f.q)}</AppText>
            <AppText variant="body" color={iOS.secondaryLabel} style={styles.mt4}>{t(f.a)}</AppText>
          </View>
        ))}
      </Card>

      <Card style={styles.gap}>
        <AppText variant="headline">{t('acct.contactSupport')}</AppText>
        <AppText variant="callout" color={iOS.secondaryLabel} style={styles.mt6}>{t('acct.contactSupportBody')}</AppText>
        <AppText variant="body" weight="600" selectable style={styles.mt8}>{SUPPORT_EMAIL}</AppText>
        <View style={styles.mt12}>
          <Button variant="tinted" icon="envelope" onPress={emailSupport} fullWidth>{t('acct.emailSupport')}</Button>
        </View>
      </Card>

      <View style={styles.gap}>
        <FeedbackCard />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  header: { marginStart: 16, marginBottom: 7, letterSpacing: 0.5 },
  qa: { paddingVertical: 12 },
  sep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  gap: { marginTop: 28 },
  mt4: { marginTop: 4 },
  mt6: { marginTop: 6 },
  mt8: { marginTop: 8 },
  mt12: { marginTop: 12 },
})

export default HelpSection
