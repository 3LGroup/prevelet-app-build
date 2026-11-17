import { V1_SCOPE } from '../../lib/v1Scope'
import React, { useEffect, useState } from 'react'
import { View, Modal, Pressable, Vibration, Platform, Linking, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { Button } from '../ui/button'
import { iOS, radius } from '../ui/ios'
import { Title2, Title3, Footnote, Caption, AppText, Body } from '../ui/Text'
import { supabase } from '../../lib/supabase'
import { respondToAlert, callEmergency } from '../../lib/alert-delivery'
import { alertText } from '../../lib/clinical-display'
import { playAlertSound } from '../../lib/alert-sound'
import { formatRelativeTime } from '../../lib/utils'
import { FlashingOverlay } from '../common/FlashingOverlay'
import { useSettingsStore } from '../../stores/settingsStore'
import type { Alert, BraceletReading, Patient, Profile } from '../../types/database'
import { ForwardArrow } from '../../components/ui'
import { tintAlpha } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'

/** Display label for a stored severity (the stored value itself never changes). */
const PRIORITY_KEYS: Record<string, string> = {
  high: 'cgc.priorityHigh',
  medium: 'cgc.priorityMedium',
  low: 'cgc.priorityLow',
}

interface AlertWithDetails extends Alert {
  patient?: Patient & { profiles?: Profile }
  vitals?: BraceletReading | null
}

interface AlertPopupProps {
  alert: AlertWithDetails | null
  visible: boolean
  onClose: () => void
  onAcknowledge: (alertId: string) => Promise<boolean>
  userId: string
}

export function AlertPopup({
  alert,
  visible,
  onClose,
  onAcknowledge,
  userId,
}: AlertPopupProps) {
  const [loading, setLoading] = useState(false)
  const [vitals, setVitals] = useState<BraceletReading | null>(null)
  const [patientName, setPatientName] = useState<string>(t('cgc.patientFallback'))
  const visualAlerts = useSettingsStore((s) => s.visualAlerts)

  // Fetch patient details and vitals when alert is shown
  useEffect(() => {
    if (visible && alert) {
      fetchAlertDetails()

      // Play sound and vibrate
      // Sound follows the caregiver's setting, except for an emergency.
      const emergency = alert.level === 'emergency' || /fall|sos/i.test(alert.reason || '')
      if (emergency || useSettingsStore.getState().notifSound) playAlertSound(alert.severity)
      if (Platform.OS !== 'web') {
        if (alert.severity === 'high') {
          Vibration.vibrate([0, 500, 200, 500, 200, 500])
        } else {
          Vibration.vibrate([0, 300, 100, 300])
        }
      }
    }
  }, [visible, alert])

  const fetchAlertDetails = async () => {
    if (!alert) return

    try {
      // Fetch patient with profile. `patients` has two FKs to `profiles`
      // (profile_id, caregiver_override_by), so the embed must pin the FK —
      // a bare `profiles(*)` is ambiguous and fails the query (PGRST201).
      const { data: patient } = await supabase
        .from('patients')
        .select('*, profiles!patients_profile_id_fkey (*)')
        .eq('id', alert.patient_id)
        .single()

      if (patient?.profiles) {
        setPatientName((patient.profiles as Profile).name || t('cgc.patientFallback'))
      }

      // Fetch latest vitals
      const { data: reading } = await supabase
        .from('bracelet_readings')
        .select('*')
        .eq('patient_id', alert.patient_id)
        .eq('quality', 'reliable')
        .order('timestamp', { ascending: false })
        .limit(1)
        .maybeSingle()

      setVitals(reading)
    } catch (error) {
      console.error('Failed to fetch alert details:', error)
    }
  }

  const handleAcknowledge = async () => {
    if (!alert) return

    setLoading(true)
    const success = await onAcknowledge(alert.id)
    setLoading(false)

    if (success) {
      onClose()
    }
  }

  // SOS / escalated fall answers. The first "I'm responding" wins for every
  // caregiver (atomic on the server); "Unable to respond" leaves it open for
  // the others. (Urgent alerts normally open in UrgentAlertHost instead.)
  const respond = async (kind: 'responding' | 'unable') => {
    if (!alert) return
    setLoading(true)
    const res = await respondToAlert(alert.id, kind)
    setLoading(false)
    if (res) onClose()
  }

  const handleViewPatient = async () => {
    if (!alert) return

    // Acknowledge first
    setLoading(true)
    await onAcknowledge(alert.id)
    setLoading(false)

    onClose()
    router.push(`/patient/${alert.patient_id}`)
  }

  if (!alert) return null
  const isEmergency = alert.level === 'emergency' || /^(sos|fall)/i.test(alert.reason || '') || alert.state === 'escalated'
  const hasLocation = alert.latitude != null && alert.longitude != null

  const isHigh = alert.severity === 'high'
  const isMedium = alert.severity === 'medium'
  const accent = isHigh ? iOS.red : isMedium ? iOS.amber : iOS.tint
  const accentSoft = isHigh ? theme.status.roseWash : isMedium ? theme.status.amberWash : tintAlpha(0.1)

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <FlashingOverlay active={visible && visualAlerts} color={isHigh ? iOS.red : iOS.amber} />
      <View style={styles.scrim}>
        <View style={styles.sheet}>
          {/* Header — functional colour as a leading accent bar and icon only,
              never a full-bleed fill (design system: Alerts). */}
          <View style={[styles.header, { borderStartColor: accent }]}>
            <Ionicons
              name={isHigh ? 'alert-circle' : isMedium ? 'warning' : 'information-circle'}
              size={26}
              color={accent}
              style={{ marginEnd: 12 }}
            />
            <View style={{ flex: 1 }}>
              <AppText variant="headline" weight="700" color={iOS.label}>
                {isHigh ? t('cgc.urgentAlert') : isMedium ? t('cgc.warning') : t('cgc.notification')}
              </AppText>
              <Footnote color={iOS.secondaryLabel}>{formatRelativeTime(alert.created_at)}</Footnote>
            </View>
            <Pressable onPress={onClose} hitSlop={8} style={styles.closeBtn}
                accessibilityRole="button" accessibilityLabel={t('cgc.dismissAlert')}>
              <Ionicons name="close" size={22} color={iOS.secondaryLabel} />
            </Pressable>
          </View>

          {/* Content */}
          <View style={styles.body}>
            {/* Patient Name + severity pill */}
            <View style={{ marginBottom: 16 }}>
              <Title2 color={iOS.label}>{patientName}</Title2>
              <View style={[styles.severityPill, { backgroundColor: accentSoft, marginTop: 6 }]}>
                <AppText variant="caption1" weight="700" color={accent}>{PRIORITY_KEYS[alert.severity] ? t(PRIORITY_KEYS[alert.severity]) : t('cgc.priorityLevel', { level: alert.severity.toUpperCase() })}</AppText>
              </View>
            </View>

            {/* Alert Reason */}
            <View style={[styles.reasonBox, { backgroundColor: accentSoft }]}>
              <AppText variant="body" weight="600" color={isHigh || isMedium ? accent : iOS.label}>
                {alertText(alert.reason)}
              </AppText>
            </View>

            {/* Current Vitals */}
            {vitals && (
              <View style={{ marginTop: 16 }}>
                <Footnote weight="600" color={iOS.secondaryLabel} style={{ marginBottom: 10 }}>
                  {t('cgc.currentVitals')}
                </Footnote>
                <View style={styles.vitalsGrid}>
                  <View style={styles.vitalCell}>
                    <View style={styles.vitalLabelRow}>
                      <Ionicons name="heart" size={16} color={iOS.red} />
                      <Caption color={iOS.secondaryLabel} style={{ marginStart: 6 }}>{t('cgc.heartRate')}</Caption>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
                      <Title3 color={iOS.label}>{vitals.heart_rate ?? '--'}</Title3>
                      <Caption color={iOS.secondaryLabel} style={{ marginStart: 4 }}>bpm</Caption>
                    </View>
                  </View>

                  <View style={styles.vitalCell}>
                    <View style={styles.vitalLabelRow}>
                      <Ionicons name="thermometer" size={16} color={iOS.amber} />
                      <Caption color={iOS.secondaryLabel} style={{ marginStart: 6 }}>{t('cgc.temperature')}</Caption>
                    </View>
                    <Title3 color={iOS.label}>{vitals.body_temperature ?? '--'}°C</Title3>
                  </View>

                  <View style={styles.vitalCell}>
                    <View style={styles.vitalLabelRow}>
                      <Ionicons name="walk" size={16} color={iOS.secondaryLabel} />
                      <Caption color={iOS.secondaryLabel} style={{ marginStart: 6 }}>{t('cgc.activity')}</Caption>
                    </View>
                    <AppText variant="callout" weight="600" color={iOS.label} style={{ textTransform: 'capitalize' }}>
                      {vitals.activity ?? '--'}
                    </AppText>
                  </View>

                  <View style={styles.vitalCell}>
                    <View style={styles.vitalLabelRow}>
                      <Ionicons name="location" size={16} color={iOS.green} />
                      <Caption color={iOS.secondaryLabel} style={{ marginStart: 6 }}>{t('cgc.location')}</Caption>
                    </View>
                    <AppText variant="callout" weight="600" color={iOS.label} style={{ textTransform: 'capitalize' }}>
                      {vitals.location ?? '--'}
                    </AppText>
                  </View>
                </View>

                <Caption color={iOS.secondaryLabel} center style={{ marginTop: 8 }}>
                  {t('cgc.lastUpdated', { time: formatRelativeTime(vitals.timestamp) })}
                </Caption>
              </View>
            )}

            {/* Emergency answers (SOS, unanswered fall) */}
            {isEmergency ? (
              <View style={[styles.actionsRow, { gap: 10 }]}>
                <Body weight="600">{t('cgc.needsAssistanceNow', { patient: patientName })}</Body>
                <Button variant="filled" tint={iOS.red} size="critical" fullWidth loading={loading} onPress={() => respond('responding')}
                  icon="figure.run">{t('cgc.imResponding')}</Button>
                <Button variant="gray" size="lg" fullWidth disabled={loading} onPress={() => respond('unable')}>
                  {t('cgc.unableToRespond')}
                </Button>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  {V1_SCOPE.emergency997 ? (
                    <View style={{ flex: 1 }}>
                      <Button variant="gray" fullWidth icon="phone.fill" iconColor={iOS.red}
                        onPress={() => { callEmergency().catch(() => {}) }}>{t('cgc.callAmbulance')}</Button>
                    </View>
                  ) : null}
                  <View style={{ flex: 1 }}>
                    <Button variant="gray" fullWidth icon="location.fill" disabled={!hasLocation}
                      onPress={() => hasLocation && Linking.openURL(Platform.OS === 'ios'
                        ? `http://maps.apple.com/?ll=${alert.latitude},${alert.longitude}`
                        : `https://maps.google.com/?q=${alert.latitude},${alert.longitude}`).catch(() => {})}>
                      {hasLocation ? t('cgc.viewLocation') : t('cgc.locationUnavailableShort')}
                    </Button>
                  </View>
                </View>
              </View>
            ) : null}

            {/* Actions */}
            <View style={[styles.actionsRow, isEmergency && { marginTop: 12 }]}>
              {isEmergency ? null : <Button
                onPress={handleAcknowledge}
                variant={isHigh ? 'destructive' : isMedium ? 'secondary' : 'default'}
                size="lg"
                fullWidth
                loading={loading}
              >
                <View style={styles.btnInline}>
                  <Ionicons name="checkmark-circle" size={20} color={isMedium ? iOS.label : theme.text.onTint} />
                  <AppText variant="body" weight="600" color={isMedium ? iOS.label : theme.text.onTint} style={{ marginStart: 8 }}>
                    {t('cgc.acknowledge')}
                  </AppText>
                </View>
              </Button>}

              {isEmergency ? null : <View style={{ height: 12 }} />}

              <Button onPress={handleViewPatient} variant="outline" size="lg" fullWidth disabled={loading}>
                <View style={styles.btnInline}>
                  <AppText variant="body" weight="600" color={iOS.link} style={{ marginEnd: 6 }}>{t('cgc.viewPatient')}</AppText>
                  <ForwardArrow size={18} color={iOS.tint} />
                </View>
              </Button>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16, backgroundColor: theme.surface.scrim },
  sheet: { backgroundColor: iOS.sheet, borderRadius: radius.sheet, width: '100%', maxWidth: 420, overflow: 'hidden' },
  header: { paddingHorizontal: 20, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', borderStartWidth: 4 },
  closeBtn: { padding: 4 },
  body: { padding: 20 },
  severityPill: { alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  reasonBox: { padding: 16, borderRadius: radius.card, marginBottom: 4 },
  vitalsGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  vitalCell: { width: '50%', paddingVertical: 8, paddingEnd: 8 },
  vitalLabelRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  actionsRow: { marginTop: 20 },
  btnInline: { flexDirection: 'row', alignItems: 'center' },
})

export default AlertPopup
