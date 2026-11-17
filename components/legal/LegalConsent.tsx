/**
 * The Terms and Privacy box (founder's in-app consent copy, 17 Nov 2026): one
 * required box whose sentence links to the two documents, and one optional
 * marketing box, unticked by default. The documents open as their own pages
 * (lib/legal.ts), never as long text on this screen.
 */
import React from 'react'
import { View, Pressable, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Card, iOS, Body, AppText } from '../ui'
import { Text } from '../ui/Text'
import { TOUCH } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { openTerms, openPrivacy } from '../../lib/legal'

function Box({ checked, onToggle, label }: { checked: boolean; onToggle: () => void; label: string }) {
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      aria-checked={checked}
      accessibilityLabel={label}
      hitSlop={8}
      style={styles.boxHit}
    >
      <View style={[styles.box, checked ? { backgroundColor: iOS.tint, borderColor: iOS.tint } : { borderColor: iOS.secondaryLabel }]}>
        {checked && <Ionicons name="checkmark" size={18} color={theme.text.onTint} />}
      </View>
    </Pressable>
  )
}

function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Text
      onPress={onPress}
      accessibilityRole="link"
      accessibilityHint={t('acct.legalOpensPage')}
      style={styles.link}
    >
      {label}
    </Text>
  )
}

export function LegalConsent({ agreed, onAgreed, marketing, onMarketing }: {
  agreed: boolean
  onAgreed: (v: boolean) => void
  marketing: boolean
  onMarketing: (v: boolean) => void
}) {
  const sentence = t('acct.legalAgreeBefore') + t('acct.legalTerms') + t('acct.legalAgreeMiddle') + t('acct.legalPrivacy') + t('acct.legalAgreeAfter')
  return (
    <Card>
      <View style={styles.row}>
        <Box checked={agreed} onToggle={() => onAgreed(!agreed)} label={sentence} />
        <View style={styles.textCol}>
          <AppText variant="footnote" weight="600" color={iOS.secondaryLabel}>{t('acct.legalRequired')}</AppText>
          <Body onPress={() => onAgreed(!agreed)} style={styles.sentence}>
            {t('acct.legalAgreeBefore')}
            <Link label={t('acct.legalTerms')} onPress={openTerms} />
            {t('acct.legalAgreeMiddle')}
            <Link label={t('acct.legalPrivacy')} onPress={openPrivacy} />
            {t('acct.legalAgreeAfter')}
          </Body>
        </View>
      </View>

      <View style={[styles.row, styles.divider]}>
        <Box checked={marketing} onToggle={() => onMarketing(!marketing)} label={t('acct.legalMarketing')} />
        <View style={styles.textCol}>
          <AppText variant="footnote" weight="600" color={iOS.secondaryLabel}>{t('acct.legalOptional')}</AppText>
          <Body onPress={() => onMarketing(!marketing)} style={styles.sentence}>{t('acct.legalMarketing')}</Body>
        </View>
      </View>
    </Card>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  divider: { marginTop: 14, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  boxHit: { minWidth: TOUCH.min, minHeight: TOUCH.min, alignItems: 'center', justifyContent: 'center', marginStart: -8 },
  box: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  textCol: { flex: 1, paddingTop: 2 },
  sentence: { marginTop: 2 },
  link: { color: iOS.link, fontWeight: '600', textDecorationLine: 'underline' },
})

export default LegalConsent
