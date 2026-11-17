import React, { useState } from 'react'
import { View, Pressable } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Card, iOS, Headline, Footnote, SecondaryText, Callout } from '../ui'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/authStore'
import type { AccessMethod } from '../../types/database'
import { useT } from '../../lib/i18n'
import { tintAlpha } from '../../constants/design'

// The two ways a patient connects: a glucose monitor and the Prevelet
// bracelet. (The cellular watches and Apple Watch were taken out of this
// picker; their ingest paths still exist server-side.)
// title / desc are translation keys, resolved at render.
const OPTIONS: { value: AccessMethod; icon: any; title: string; desc: string }[] = [
  { value: 'cgm', icon: 'water-outline', title: 'patient.deviceCgmTitle', desc: 'patient.deviceCgmDesc' },
  { value: 'vitala_device', icon: 'fitness-outline', title: 'patient.deviceBraceletTitle', desc: 'patient.deviceBraceletDesc' },
]

/** Layer 05 — ways to access Prevelet. Patient/caregiver selects the method. */
export function DeviceAccessCard({ className }: { className?: string }) {
  const tr = useT()
  const { patient, fetchPatient } = useAuthStore()
  const [saving, setSaving] = useState<AccessMethod | null>(null)
  const current = patient?.access_method ?? null

  const choose = async (value: AccessMethod) => {
    if (!patient || saving) return
    setSaving(value)
    await supabase.from('patients').update({ access_method: value }).eq('id', patient.id)
    await fetchPatient()
    setSaving(null)
  }

  return (
    <Card className={className}>
      <Headline style={{ marginBottom: 2 }}>{tr('how_you_connect')}</Headline>
      <Callout color={iOS.secondaryLabel} style={{ marginBottom: 12 }}>{tr('patient.deviceAccessSubtitle')}</Callout>
      <View style={{ gap: 8 }}>
        {OPTIONS.map((o) => {
          const active = current === o.value
          return (
            <Pressable
              key={o.value}
              onPress={() => choose(o.value)}
              disabled={!!saving}
              accessibilityLabel={tr(o.title)}
              accessibilityState={{ selected: active }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                padding: 12,
                borderRadius: 14,
                backgroundColor: active ? tintAlpha(0.10) : iOS.fillSecondary,
              }}
            >
              <Ionicons name={o.icon} size={20} color={active ? iOS.tint : iOS.secondaryLabel} style={{ marginEnd: 12 }} />
              <View className="flex-1">
                <SecondaryText weight="600" color={iOS.label}>{tr(o.title)}</SecondaryText>
                <Footnote color={iOS.secondaryLabel} style={{ marginTop: 1 }}>{tr(o.desc)}</Footnote>
              </View>
              {active && <Ionicons name="checkmark-circle" size={20} color={iOS.tint} />}
            </Pressable>
          )
        })}
      </View>
    </Card>
  )
}

export default DeviceAccessCard
