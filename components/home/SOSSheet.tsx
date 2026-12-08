/**
 * Manual help request — Backend V1 Revision, V1 push #12–14 (File 05's SOS).
 *
 * A red Help control at the top of Home opens this sheet, linked caregiver or
 * not. The rules it keeps:
 *  - Call 997 is always one tap away, before, during and after any caregiver
 *    alert — nobody waits for a caregiver to reach emergency services.
 *  - With caregivers: "Alert My Caregivers" is an ASSISTANCE request — one
 *    caregiver at a time, the next every 10 minutes, by the server (even if
 *    this phone then goes offline), with location when permitted. It stops as
 *    soon as anyone acknowledges.
 *  - Without caregivers: never pretend to notify anyone.
 *  - A push or a call attempt is never described as confirmed dispatch.
 */
import { V1_SCOPE } from '../../lib/v1Scope'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { View, Modal, Pressable, ScrollView, Platform, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Button, AppText, Title2, Body, Footnote, Headline, iOS } from '../ui'
import { supabase } from '../../lib/supabase'
import { broadcastAlert } from '../../lib/realtime-alerts'
import { requestAlertDelivery, callEmergency } from '../../lib/alert-delivery'
import { getCurrentCoords } from '../../services/location'
import { currentActor } from '../../lib/actor'
import { SYSTEM, TOUCH } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { SheetSafeArea } from '../ui/AndroidSafe'

type Caregiver = { caregiver_id: string; name: string | null }
type Phase = 'choose' | 'sending' | 'sent' | 'cancelled' | 'failed'

export function callAmbulance() {
  callEmergency().catch(() => {})
}

export function SOSSheet({ visible, onClose, patientId }: { visible: boolean; onClose: () => void; patientId: string }) {
  const [caregivers, setCaregivers] = useState<Caregiver[] | null>(null)
  const [phase, setPhase] = useState<Phase>('choose')
  const [alertId, setAlertId] = useState<string | null>(null)
  const [located, setLocated] = useState<boolean | null>(null)
  const [response, setResponse] = useState<{ kind: 'responding' | 'unable'; by: string | null } | null>(null)
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null)

  // Who would be alerted — loaded every time the sheet opens.
  useEffect(() => {
    if (!visible) return
    setCaregivers(null)
    supabase.rpc('get_patient_caregivers').then(({ data }) => setCaregivers((data as Caregiver[]) || []))
  }, [visible])

  // Reset when closed after a finished flow.
  useEffect(() => {
    if (visible) return
    if (phase === 'cancelled' || phase === 'failed') { setPhase('choose'); setAlertId(null); setResponse(null) }
  }, [visible, phase])

  const nameOf = useCallback((id: string | null | undefined) =>
    (caregivers || []).find((c) => c.caregiver_id === id)?.name?.split(' ')[0] ?? null, [caregivers])

  const applyRow = useCallback((row: any) => {
    if (!row) return
    if (row.responder_id) {
      setResponse({ kind: 'responding', by: row.responder_id })
    } else if (row.response === 'responding' || row.response === 'unable') {
      setResponse({ kind: row.response, by: row.acknowledged_by ?? null })
    } else if (row.acknowledged) {
      setResponse({ kind: 'responding', by: row.acknowledged_by ?? null })
    }
  }, [])

  // Caregiver answers arrive in realtime; a slow poll covers a dropped socket.
  useEffect(() => {
    if (!alertId) return
    const ch = supabase.channel(`sos:${alertId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'alerts', filter: `id=eq.${alertId}` },
        (p) => applyRow(p.new))
      .subscribe()
    channelRef.current = ch
    const poll = setInterval(async () => {
      const { data } = await supabase.from('alerts').select('*').eq('id', alertId).maybeSingle()
      applyRow(data)
    }, 10_000)
    return () => { supabase.removeChannel(ch); clearInterval(poll) }
  }, [alertId, applyRow])

  const alertCaregivers = async () => {
    if (phase === 'sending' || !patientId) return
    setPhase('sending')
    const coords = await getCurrentCoords().catch(() => null)
    setLocated(!!coords)
    const who = currentActor().name
    const { data, error } = await supabase.from('alerts').insert({
      patient_id: patientId,
      severity: 'high',
      level: 'high',
      recipient: 'caregiver',
      category: 'assistance',
      source: 'sos_app',
      push: true,
      reason: `sos | ${who ? `${who} pressed` : 'Patient pressed'} the Emergency SOS button`,
      acknowledged: false,
      state: 'open',
      latitude: coords?.latitude ?? null,
      longitude: coords?.longitude ?? null,
      location_accuracy: coords?.accuracy ?? null,
    }).select('id').single()
    // Supabase reports a failed insert as `error` — never say help was asked
    // for when the alert wasn't saved.
    if (error || !data) { setPhase('failed'); return }
    // The push goes out from the server, so it reaches every caregiver even if
    // this phone drops offline now.
    requestAlertDelivery()
    await broadcastAlert({ id: data.id, patient_id: patientId, severity: 'high', category: 'assistance', reason: 'sos' }).catch(() => {})
    setAlertId(data.id)
    setPhase('sent')
  }

  const cancel = async () => {
    if (alertId) {
      await supabase.from('alerts').update({ state: 'resolved', note: 'Cancelled by the wearer: "I\'m okay now"' }).eq('id', alertId)
      await broadcastAlert({ patient_id: patientId, severity: 'low', reason: 'SOS cancelled — the wearer is okay' }).catch(() => {})
    }
    setPhase('cancelled')
  }

  const hasCaregivers = (caregivers?.length ?? 0) > 0

  // Not in V1 (lib/v1Scope.ts): no 997 button; Help reaches the caregivers.
  const CallButton = !V1_SCOPE.emergency997 ? null : (
    <Button variant="gray" tint={SYSTEM.red} icon="phone.fill" iconColor={SYSTEM.red}
      size="lg" fullWidth onPress={callAmbulance} accessibilityLabel={t('ind.callAmbulanceA11y')}>
      {t('ind.callAmbulance')}
    </Button>
  )

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose} transparent={Platform.OS === 'web'}>
      <SheetSafeArea color={iOS.sheet}>
      <View style={styles.wrap}>
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <View style={styles.head}>
            <Title2>{t('ind.sosTitle')}</Title2>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('ind.close')}
              style={styles.closeBtn}>
              <Ionicons name="close-circle" size={30} color={iOS.tertiaryLabel} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: 24 }}>
            {phase === 'choose' || phase === 'sending' || phase === 'failed' ? (
              <>
                <Body color={iOS.secondaryLabel}>{t('ind.sosIntro')}</Body>
                {caregivers === null ? null : hasCaregivers ? (
                  <View style={{ gap: 8 }}>
                    <Button variant="filled" tint={theme.button.help.fill} icon="exclamationmark.circle.fill" size="lg" fullWidth
                      loading={phase === 'sending'} onPress={alertCaregivers} accessibilityLabel={t('ind.sosAlertCaregivers')}>
                      {t('ind.sosAlertCaregivers')}
                    </Button>
                    <Body color={iOS.secondaryLabel}>{t('ind.sosAlertCaregiversHint', { n: caregivers.length })}</Body>
                  </View>
                ) : (
                  <Body weight="600">{t('ind.sosNoCaregivers')}</Body>
                )}
                {phase === 'failed' ? <Body color={theme.status.redText} weight="600">{t('ind.sosFailed')}</Body> : null}
                {CallButton}
                {hasCaregivers ? <Footnote color={iOS.secondaryLabel}>{t('ind.sosNotDispatch')}</Footnote> : null}
              </>
            ) : phase === 'sent' ? (
              <>
                <View style={styles.statusRow} accessibilityLiveRegion="polite">
                  <Ionicons name="alert-circle" size={26} color={SYSTEM.red} />
                  <Headline style={{ flex: 1 }}>{t('ind.sosRequested')}</Headline>
                </View>
                {response ? (
                  <Body weight="600">
                    {response.kind === 'responding'
                      ? t('ind.sosResponding', { name: nameOf(response.by) ?? t('ind.caregiverFallback') })
                      : t('ind.sosUnable', { name: nameOf(response.by) ?? t('ind.caregiverFallback') })}
                  </Body>
                ) : (
                  <View style={{ gap: 4 }}>
                    <Body weight="600">{t('ind.sosWaiting')}</Body>
                    <Body color={iOS.secondaryLabel}>{t('ind.sosWaitingHint')}</Body>
                  </View>
                )}
                <Footnote color={iOS.secondaryLabel}>
                  {located ? t('ind.sosLocationShared') : t('ind.sosLocationUnavailable')}
                </Footnote>
                {CallButton}
                <Button variant="plain" fullWidth onPress={cancel}>{t('ind.sosImOkay')}</Button>
                <Footnote color={iOS.secondaryLabel}>{t('ind.sosNotDispatch')}</Footnote>
              </>
            ) : (
              <>
                <View style={styles.statusRow}>
                  <Ionicons name="checkmark-circle" size={26} color={theme.status.greenText} />
                  <Body weight="600" style={{ flex: 1 }}>{t('ind.sosCancelled')}</Body>
                </View>
                <Button fullWidth onPress={onClose}>{t('ind.close')}</Button>
              </>
            )}
          </ScrollView>
        </View>
      </View>
      </SheetSafeArea>
    </Modal>
  )
}

/**
 * The Help control beside the Home greeting. Her measurements (15 Nov 2026): a
 * visible 80 x 36 pill, tappable at 44 or more (hitSlop). A deep, clear red (theme
 * button.help, white text 5.6:1) instead of the alarm-bright red, which read as
 * harsh for older people and failed AA with white text (3.5:1).
 */
export function SOSButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={t('ind.sosA11y')}
      hitSlop={HELP_SLOP} style={styles.sosPill}>
      <Ionicons name="alert-circle" size={18} color={theme.button.help.title} />
      <AppText weight="600" style={styles.sosText}>{t('ind.sos')}</AppText>
    </Pressable>
  )
}

const HELP_HEIGHT = 36
/** Grows the 36-high pill's tap area to at least TOUCH.min (44). */
const HELP_SLOP = { top: (TOUCH.min - HELP_HEIGHT) / 2, bottom: (TOUCH.min - HELP_HEIGHT) / 2, left: 6, right: 6 }

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: Platform.OS === 'web' ? theme.surface.scrim : undefined },
  sheet: {
    flex: Platform.OS === 'web' ? undefined : 1, maxHeight: Platform.OS === 'web' ? '85%' : undefined,
    backgroundColor: iOS.sheet, borderTopLeftRadius: 38, borderTopRightRadius: 38, paddingHorizontal: 20,
  },
  grabber: { width: 36, height: 5, borderRadius: 3, backgroundColor: theme.text.tertiary, alignSelf: 'center', marginTop: 8 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 16 },
  closeBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sosPill: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    minWidth: 80, height: HELP_HEIGHT, paddingHorizontal: 14,
    borderRadius: 999, backgroundColor: theme.button.help.fill,
  },
  sosText: { color: theme.button.help.title, fontSize: 16 },
})
