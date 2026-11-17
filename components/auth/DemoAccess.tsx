/**
 * "Try a demo account" — the seeded accounts, folded away under one quiet row
 * so they don't compete with the real form, one tap to open.
 *
 * salma and yousef demonstrate the clinical layer: both carry an identical
 * 125 bpm; the engine, not the data, makes the difference (heart-failure
 * ceiling for salma, nothing for yousef). Seeded by
 * scripts/seed-clinical-demo.ts.
 */
import React, { useState } from 'react'
import { View, Pressable, LayoutAnimation, Platform, UIManager, StyleSheet } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Button, AppText } from '../ui'
import { iOS } from '../ui/ios'
import { requestDemoAdmin } from '../../lib/admin/demoEntry'
import { t } from '../../lib/i18n'

if (Platform.OS === 'android') UIManager.setLayoutAnimationEnabledExperimental?.(true)

export type DemoKind = 'patient' | 'caregiver' | 'salma' | 'yousef'

export const DEMO_EMAIL: Record<DemoKind, string> = {
  patient: 'demo.patient@aimura.app',
  caregiver: 'demo.caregiver@aimura.app',
  salma: 'demo.salma@aimura.app',
  yousef: 'demo.yousef@aimura.app',
}
export const DEMO_PASSWORD = 'aimurademo'

const OPTIONS: { kind: DemoKind; label: string; a11y?: string }[] = [
  { kind: 'patient', label: t('auth.demoPatient') },
  { kind: 'caregiver', label: t('auth.demoCaregiver') },
  { kind: 'salma', label: t('auth.demoSalma'), a11y: t('auth.demoSalmaA11y') },
  { kind: 'yousef', label: t('auth.demoYousef'), a11y: t('auth.demoYousefA11y') },
]

export function DemoAccess({ onPick, loading, disabled }: {
  onPick: (k: DemoKind) => void
  loading: DemoKind | null
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const openAdmin = () => {
    requestDemoAdmin()
    router.replace('/admin' as never)
  }
  const toggle = () => {
    // Scale, not opacity: the demo buttons are Liquid Glass, which won't draw
    // if it appears while fading in.
    LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'scaleY'))
    setOpen((o) => !o)
  }
  return (
    <View style={styles.wrap}>
      <Pressable onPress={toggle} hitSlop={6} style={styles.row}
        accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <AppText style={styles.rowText}>{t('auth.tryDemo')}</AppText>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={15} color={iOS.secondaryLabel} />
      </Pressable>
      {open && (
        <View style={styles.grid}>
          {OPTIONS.map((o) => (
            <View key={o.kind} style={styles.cell}>
              <Button variant="tinted" size="sm" fullWidth onPress={() => onPick(o.kind)}
                loading={loading === o.kind} disabled={!!loading || disabled}
                accessibilityLabel={o.a11y ?? t('auth.demoA11y', { label: o.label })}>
                {o.label}
              </Button>
            </View>
          ))}
          {/* Shows demo and test accounts only: the database limits this login (admin_scope). */}
          <View style={styles.cell}>
            <Button variant="tinted" size="sm" fullWidth onPress={openAdmin} disabled={!!loading || disabled}
              accessibilityLabel={t('auth.demoA11y', { label: t('auth.demoAdmin') })}>
              {t('auth.demoAdmin')}
            </Button>
          </View>
          <AppText style={styles.note}>{t('auth.demoNote')}</AppText>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { marginTop: 18, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  rowText: { fontSize: 16, color: iOS.secondaryLabel },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10, width: '100%' },
  cell: { flexBasis: '47%', flexGrow: 1 },
  note: { fontSize: 16, color: iOS.secondaryLabel, textAlign: 'center', width: '100%', marginTop: 2 },
})
