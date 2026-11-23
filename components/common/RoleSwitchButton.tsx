/**
 * The Switch button (founder's caregiver handoff, 23 Nov 2026, section 6): one
 * account, two roles, Individual and Caregiver. A two-arrow icon in a soft
 * rounded lavender button: alone at the top-right of caregiver Home, and just
 * before HELP on the Individual's Home.
 *
 *   - Both roles active: one tap switches, nothing in between.
 *   - An Individual with no caregiver side: the first tap opens the existing
 *     Add Person step (they enter the code the person shared). Once a code is
 *     accepted the caregiver side is added and they switch.
 *   - A caregiver with no Individual side: the first tap starts My Health,
 *     which AuthGuard sends to the standard Individual onboarding.
 */
import React, { useState } from 'react'
import { Pressable, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { AddPatientDialog } from '../caregiver/AddPatientDialog'
import { useAuthStore } from '../../stores/authStore'
import { becomeCaregiver, startMyHealth, switchToCaregiving } from '../../lib/my-health'
import { notify } from '../../lib/account/notify'
import { supabase } from '../../lib/supabase'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { TOUCH } from '../../constants/design'

export function RoleSwitchButton({ side }: { side: 'individual' | 'caregiver' }) {
  const isCaregiver = useAuthStore((s) => s.profile?.role === 'caregiver')
  const [connecting, setConnecting] = useState(false)
  const [busy, setBusy] = useState(false)

  const addCaregiverSide = async () => {
    const res = await becomeCaregiver()
    if (!res.ok) notify(t('acct.roleCareForSomeone'), t('acct.switchFailed'))
  }

  const onPress = async () => {
    if (busy) return
    setBusy(true)
    try {
      if (side === 'caregiver') {
        // To My Health: straight there, or the Individual onboarding the first time.
        const res = await startMyHealth()
        if (!res.ok) notify(t('acct.startMyHealth'), t('acct.switchFailed'))
        return
      }
      if (isCaregiver) { switchToCaregiving(); return }
      // Linked already, but the app closed before the caregiver side was added: finish that.
      const { data } = await supabase.rpc('get_caregiver_patients')
      if ((data as unknown[] | null)?.length) {
        await addCaregiverSide()
        switchToCaregiving()
        return
      }
      setConnecting(true)
    } finally {
      setBusy(false)
    }
  }

  const label = side === 'caregiver' ? t('sw.toMyHealthA11y') : isCaregiver ? t('sw.toCaregivingA11y') : t('sw.startCaringA11y')
  return (
    <>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4} style={styles.button}>
        <Ionicons name="swap-horizontal" size={22} color={theme.brand.tintText} />
      </Pressable>
      {side === 'individual' ? (
        <AddPatientDialog
          open={connecting}
          onClose={() => setConnecting(false)}
          onConnected={addCaregiverSide}
          onPatientAdded={switchToCaregiving}
        />
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  button: {
    width: TOUCH.min, height: TOUCH.min, borderRadius: TOUCH.min / 2,
    alignItems: 'center', justifyContent: 'center', backgroundColor: theme.button.tinted.fill,
  },
})
