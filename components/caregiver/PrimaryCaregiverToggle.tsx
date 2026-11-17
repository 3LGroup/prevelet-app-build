import React, { useEffect, useState, useCallback } from 'react'
import { View, Pressable, ActivityIndicator, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/authStore'
import { iOS } from '../ui/ios'
import { Footnote, AppText } from '../ui/Text'
import { t } from '../../lib/i18n'

/**
 * Lets a caregiver mark themselves the PRIMARY caregiver for a patient.
 * Primary caregivers are notified first in the alert-routing order (then all
 * other linked caregivers). Backed by the set_primary_caregiver() RPC.
 */
export function PrimaryCaregiverToggle({ patientId }: { patientId: string }) {
  const { user } = useAuthStore()
  const [isPrimary, setIsPrimary] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!user) return
    const { data } = await supabase
      .from('caregiver_patients')
      .select('is_primary')
      .eq('caregiver_id', user.id)
      .eq('patient_id', patientId)
      .maybeSingle()
    setIsPrimary(!!data?.is_primary)
  }, [user, patientId])

  useEffect(() => { load() }, [load])

  const makePrimary = async () => {
    if (isPrimary || busy) return
    setBusy(true)
    try {
      const { error } = await supabase.rpc('set_primary_caregiver', { p_patient_id: patientId })
      if (!error) setIsPrimary(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.row}>
      <Ionicons name={isPrimary ? 'star' : 'star-outline'} size={13} color={isPrimary ? iOS.amber : iOS.secondaryLabel} />
      {isPrimary ? (
        <Footnote color={iOS.secondaryLabel} style={{ marginStart: 8 }}>{t('cgc.youArePrimary')}</Footnote>
      ) : (
        <>
          <Footnote color={iOS.secondaryLabel} style={{ marginStart: 8 }}>{t('cgc.notPrimary')}</Footnote>
          <Pressable onPress={makePrimary} disabled={busy} style={styles.link} hitSlop={6}>
            {busy ? <ActivityIndicator size="small" color={iOS.tint} /> : (
              <AppText variant="footnote" weight="600" color={iOS.link}>{t('cgc.makeMePrimary')}</AppText>
            )}
          </Pressable>
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 32, marginBottom: 8 },
  link: { marginStart: 8 },
})

export default PrimaryCaregiverToggle
