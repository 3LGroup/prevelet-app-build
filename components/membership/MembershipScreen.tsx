/** The frame the membership screens share: the content scrolls (large text), the buttons stay put. */
import React from 'react'
import { ScrollView, View, StyleSheet } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { ScreenGround } from '../ui/Aura'
import { AppText } from '../ui'
import { iOS } from '../ui/ios'
import { BRAND, dyn, BRAND_EXT, FONT } from '../../constants/design'
import { IS_RTL } from '../../lib/locale'

export function MembershipScreen({ title, body, children, actions }: {
  title: string
  body?: string
  children?: React.ReactNode
  actions?: React.ReactNode
}) {
  return (
    <ScreenGround variant="home">
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <AppText style={styles.title} accessibilityRole="header">{title}</AppText>
          {body ? <AppText style={styles.body}>{body}</AppText> : null}
          {children}
        </ScrollView>
        {actions ? <View style={styles.actions}>{actions}</View> : null}
      </SafeAreaView>
    </ScreenGround>
  )
}

/** One "label … value" line of a card, read as one item. */
export function CardRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.row, !last && styles.rowLine]} accessible accessibilityLabel={`${label}: ${value}`}>
      <AppText style={styles.rowLabel}>{label}</AppText>
      <AppText weight="600" style={styles.rowValue}>{value}</AppText>
    </View>
  )
}

export const cardStyle = {
  alignSelf: 'stretch' as const, marginTop: 24, borderRadius: 12, padding: 16, backgroundColor: iOS.card,
}

const styles = StyleSheet.create({
  safe: { flex: 1, paddingHorizontal: 24, backgroundColor: 'transparent' },
  content: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 24 },
  title: {
    fontFamily: FONT.BRAND.semibold, fontWeight: '600', fontSize: 28, lineHeight: 36, letterSpacing: IS_RTL ? 0 : -0.5,
    color: dyn(BRAND.midnight, BRAND_EXT.onMidnight), textAlign: 'center',
  },
  body: { fontSize: 17, lineHeight: 24, color: iOS.secondaryLabel, textAlign: 'center', marginTop: 10, maxWidth: 340 },
  actions: { gap: 6, paddingTop: 8, paddingBottom: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', justifyContent: 'space-between', minHeight: 44, columnGap: 12 },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: iOS.separator },
  rowLabel: { fontSize: 16, color: iOS.secondaryLabel },
  rowValue: { fontSize: 16, color: iOS.label, flexShrink: 1 },
})
