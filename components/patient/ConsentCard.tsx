import React, { useEffect, useState, useCallback } from 'react'
import { View, Switch, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Card, iOS, Headline, Body, Footnote, Callout } from '../ui'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/authStore'
import { logAudit } from '../../lib/audit'
import { useT } from '../../lib/i18n'
import { theme } from '../../lib/theme'

const CONSENTS: { key: string; label: string; desc: string }[] = [
  { key: 'data_collection', label: 'data_collection', desc: 'data_collection_desc' },
  { key: 'caregiver_sharing', label: 'caregiver_sharing', desc: 'caregiver_sharing_desc' },
  { key: 'research', label: 'research', desc: 'research_desc' },
]

/**
 * Consent management — explicit, revocable consent records (consents table),
 * audit-logged on every change.
 */
export function ConsentCard({ className }: { className?: string }) {
  const tr = useT()
  const { user } = useAuthStore()
  const [state, setState] = useState<Record<string, boolean>>({})

  const load = useCallback(async () => {
    if (!user) return
    const { data } = await supabase.from('consents').select('consent_type, granted').eq('profile_id', user.id)
    const map: Record<string, boolean> = {}
    ;(data || []).forEach((r: any) => { map[r.consent_type] = r.granted })
    setState(map)
  }, [user])

  useEffect(() => { load() }, [load])

  const toggle = async (key: string, value: boolean) => {
    if (!user) return
    setState((s) => ({ ...s, [key]: value }))
    const { error } = await supabase.from('consents').upsert(
      { profile_id: user.id, consent_type: key, granted: value, updated_at: new Date().toISOString() },
      { onConflict: 'profile_id,consent_type' }
    )
    // A consent the server didn't record must not look granted (or revoked).
    if (error) { setState((s) => ({ ...s, [key]: !value })); return }
    logAudit('consent.update', { entity: 'consent', meta: { consent_type: key, granted: value } })
  }

  return (
    <Card className={className}>
      <View className="flex-row items-center mb-3">
        <Ionicons name="shield-checkmark-outline" size={18} color={iOS.label} />
        <Headline style={{ marginStart: 8 }}>{tr('patient.consentTitle')}</Headline>
      </View>
      {CONSENTS.map((c, i) => (
        <View
          key={c.key}
          className="flex-row items-center"
          style={{ paddingVertical: 11, borderBottomWidth: i < CONSENTS.length - 1 ? StyleSheet.hairlineWidth : 0, borderBottomColor: iOS.separator }}
        >
          <View className="flex-1 pe-3">
            <Body weight="600">{tr(c.label)}</Body>
            <Callout color={iOS.secondaryLabel}>{tr(c.desc)}</Callout>
          </View>
          <Switch
            accessibilityLabel={tr(c.label)}
            value={!!state[c.key]}
            onValueChange={(v) => toggle(c.key, v)}
            trackColor={{ false: iOS.fill, true: iOS.tint }}
            thumbColor={theme.surface.solid}
          />
        </View>
      ))}
    </Card>
  )
}

export default ConsentCard
