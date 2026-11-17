/**
 * The calm 997 safety line. Check-ins are self-reflection, not a triage: a
 * severe symptom needs a call now, not a saved answer. Neutral styling (no
 * alarm colour) — the words and the call button carry it.
 */
import { V1_SCOPE } from '../../lib/v1Scope'
import React from 'react'
import { Animated, Linking, StyleSheet, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Body, Button, iOS, iOSRadius as radius } from '../ui'
import { SAFETY } from '../../constants/safety'
import { t } from '../../lib/i18n'
import { useRise } from './motion'

/** Not in V1 (lib/v1Scope.ts): no 997 line after a check-in answer. */
export function SafetyNotice() {
  return V1_SCOPE.emergency997 ? <SafetyNoticeLine /> : null
}

function SafetyNoticeLine() {
  const rise = useRise()
  const number = SAFETY.EMERGENCY_NUMBER
  return (
    <Animated.View style={[styles.box, rise]}>
      <View style={styles.row}>
        <Ionicons name="medkit-outline" size={22} color={iOS.label} accessibilityElementsHidden importantForAccessibility="no" />
        <View style={styles.gap} />
        <Body color={iOS.label} style={styles.text}>{t('ci.safety')}</Body>
      </View>
      <Button
        variant="gray"
        icon="phone.fill"
        fullWidth
        onPress={() => { Linking.openURL(`tel:${number}`).catch(() => {}) }}
      >
        {t('ci.callNumber', { number })}
      </Button>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  box: { marginTop: 20, padding: 16, gap: 14, borderRadius: radius.row, backgroundColor: iOS.fillSecondary },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  gap: { width: 12 },
  text: { flex: 1 },
})
