/**
 * A labelled form field for onboarding: label, the control, an optional
 * plain-language help line, and an inline error (announced politely).
 */
import React from 'react'
import { View, StyleSheet } from 'react-native'
import { AppText, iOS } from '../../ui'
import { theme } from '../../../lib/theme'

export function Field({
  label, help, error, optional, children,
}: {
  label: string
  help?: string
  error?: string | null
  optional?: string
  children: React.ReactNode
}) {
  return (
    <View style={styles.field}>
      <AppText variant="subhead" weight="600" color={iOS.secondaryLabel} style={styles.label}>
        {label}{optional ? `  ·  ${optional}` : ''}
      </AppText>
      {children}
      {error ? (
        <View accessibilityLiveRegion="polite">
          <AppText variant="callout" color={theme.status.redText} style={styles.below}>{error}</AppText>
        </View>
      ) : null}
      {help ? <AppText variant="callout" color={iOS.secondaryLabel} style={styles.below}>{help}</AppText> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  field: { marginBottom: 24 },
  label: { marginStart: 4, marginBottom: 8 },
  below: { marginTop: 6, marginStart: 4 },
})

export default Field
