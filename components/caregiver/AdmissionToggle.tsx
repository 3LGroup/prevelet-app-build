import React, { useState } from 'react'
import { View, Pressable, Alert, Platform, Modal, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Button } from '../ui/button'
import { ListSection, Row } from '../ui/List'
import { iOS, radius } from '../ui/ios'
import { AppText, Footnote, TextInput, Title2 } from '../ui/Text'
import { supabase } from '../../lib/supabase'
import { startPostDischarge } from '../../lib/clinical-data'
import { TOUCH, tintAlpha } from '../../constants/design'
import { theme } from '../../lib/theme'
import type { Patient, PatientState } from '../../types/database'
import { t } from '../../lib/i18n'
import { AndroidKeyboard } from '../ui/AndroidSafe'

interface AdmissionToggleProps {
  patient: Patient
  patientName: string
  onUpdate?: () => void
}

const ADMISSION_REASONS = [
  { label: t('cgc.reasonFall'), value: 'fall' },
  { label: t('cgc.reasonInfection'), value: 'infection' },
  { label: t('cgc.reasonSurgery'), value: 'surgery' },
  { label: t('cgc.reasonCardiac'), value: 'cardiac' },
  { label: t('cgc.reasonRespiratory'), value: 'respiratory' },
  { label: t('cgc.other'), value: 'other' },
]

/** Was the admission a surgical one? (drives wound-check prompts post-discharge.) */
function isSurgical(patient: Patient): boolean {
  try {
    const parsed = patient.admission_reason ? JSON.parse(patient.admission_reason) : null
    return parsed?.reason === 'surgery'
  } catch {
    return false
  }
}

export function AdmissionToggle({ patient, patientName, onUpdate }: AdmissionToggleProps) {
  const [showModal, setShowModal] = useState(false)
  const [reason, setReason] = useState('')
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(false)

  const isAdmitted = patient.state === 'admitted'

  const handleToggle = async () => {
    if (isAdmitted) {
      // Discharge - no modal needed
      const confirmMessage = t('cgc.dischargeConfirm', { name: patientName })

      if (Platform.OS === 'web') {
        if (!window.confirm(confirmMessage)) return
      } else {
        return new Promise<void>((resolve) => {
          Alert.alert(
            t('cgc.confirmDischarge'),
            confirmMessage,
            [
              { text: t('cgc.cancel'), style: 'cancel', onPress: () => resolve() },
              {
                text: t('cgc.discharge'),
                onPress: async () => {
                  await handleDischarge()
                  resolve()
                },
              },
            ]
          )
        })
      }

      await handleDischarge()
    } else {
      // Admit - show modal
      setShowModal(true)
    }
  }

  const handleDischarge = async () => {
    setLoading(true)
    try {
      const { error } = await supabase
        .from('patients')
        .update({
          state: 'active' as PatientState,
          admission_reason: null,
          admitted_at: null,
        })
        .eq('id', patient.id)

      if (error) {
        console.error('Failed to discharge patient:', error)
        return
      }

      // Discharge immediately activates the 30-day post-discharge monitoring window.
      await startPostDischarge(patient.id, isSurgical(patient)).catch((e) =>
        console.warn('Failed to start post-discharge window:', e))

      onUpdate?.()
    } catch (error) {
      console.error('Failed to discharge:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleAdmit = async () => {
    if (!reason) {
      const message = t('cgc.selectAdmissionReason')
      if (Platform.OS === 'web') {
        window.alert(message)
      } else {
        Alert.alert(t('cgc.required'), message)
      }
      return
    }

    setLoading(true)
    try {
      const admissionData = {
        reason,
        notes: notes.trim() || null,
      }

      const { error } = await supabase
        .from('patients')
        .update({
          state: 'admitted' as PatientState,
          admission_reason: JSON.stringify(admissionData),
          admitted_at: new Date().toISOString(),
        })
        .eq('id', patient.id)

      if (error) {
        console.error('Failed to admit patient:', error)
        return
      }

      setShowModal(false)
      setReason('')
      setNotes('')
      onUpdate?.()
    } catch (error) {
      console.error('Failed to admit:', error)
    } finally {
      setLoading(false)
    }
  }

  const closeModal = () => {
    setShowModal(false)
    setReason('')
    setNotes('')
  }

  return (
    <>
      {/* Toggle Button */}
      <Pressable
        onPress={handleToggle}
        disabled={loading}
        accessible
        accessibilityRole="switch"
        accessibilityLabel={isAdmitted ? t('cgc.admissionModeIsOn') : t('cgc.admissionModeIsOff')}
        accessibilityHint={isAdmitted
          ? t('cgc.admissionHintOn')
          : t('cgc.admissionHintOff')}
        accessibilityState={{ checked: isAdmitted, disabled: loading }}
        style={[
          styles.statusPill,
          // 56px: critical action, not the 44px baseline (Phase 8 a11y minimums)
          { minHeight: TOUCH.critical, backgroundColor: isAdmitted ? tintAlpha(0.14) : theme.status.sageWash },
        ]}
      >
        <View style={[styles.statusDot, { backgroundColor: isAdmitted ? iOS.amber : iOS.green }]} />
        <Footnote weight="600" color={isAdmitted ? iOS.link : theme.status.greenText}>
          {isAdmitted ? t('cgc.admissionModeOn') : t('cgc.active')}
        </Footnote>
        <Ionicons
          name={isAdmitted ? 'toggle' : 'toggle-outline'}
          size={22}
          color={isAdmitted ? iOS.amber : iOS.green}
          style={{ marginStart: 4 }}
        />
      </Pressable>

      {/* Admission Modal */}
      <Modal visible={showModal} transparent animationType="fade" onRequestClose={closeModal}>
        <AndroidKeyboard>
        <View style={styles.scrim}>
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Title2 color={iOS.label}>{t('cgc.markAdmitted')}</Title2>
            </View>

            <View style={styles.sheetBody}>
              <ListSection header={t('cgc.admissionReasonRequired')}>
                {ADMISSION_REASONS.map((r) => (
                  <Row
                    key={r.value}
                    label={r.label}
                    onPress={() => setReason(r.value)}
                    accessory={reason === r.value ? <Ionicons name="checkmark-circle" size={20} color={iOS.tint} /> : 'none'}
                  />
                ))}
              </ListSection>

              <AppText variant="subhead" weight="600" color={iOS.label} style={{ marginTop: 20, marginBottom: 8 }}>
                {t('cgc.additionalNotes')}
              </AppText>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder={t('cgc.admissionNotesPlaceholder')}
                multiline
                numberOfLines={4}
                style={styles.textarea}
                placeholderTextColor={iOS.tertiaryLabel}
                textAlignVertical="top"
              />

              {/* Info Box */}
              <View style={styles.infoBox}>
                <Footnote weight="600" color={iOS.link} style={{ marginBottom: 8 }}>{t('cgc.whenAdmitted')}</Footnote>
                <View style={{ gap: 6 }}>
                  <View style={styles.infoRow}>
                    <Ionicons name="pause-circle" size={16} color={iOS.amber} />
                    <Footnote color={iOS.secondaryLabel} style={{ marginStart: 8 }}>{t('cgc.routineTasksPaused')}</Footnote>
                  </View>
                  <View style={styles.infoRow}>
                    <Ionicons name="notifications-off" size={16} color={iOS.amber} />
                    <Footnote color={iOS.secondaryLabel} style={{ marginStart: 8 }}>{t('cgc.monitoringAlertsSuspended')}</Footnote>
                  </View>
                  <View style={styles.infoRow}>
                    <Ionicons name="alarm-outline" size={16} color={iOS.amber} />
                    <Footnote color={iOS.secondaryLabel} style={{ marginStart: 8 }}>{t('cgc.checkinRemindersStop')}</Footnote>
                  </View>
                </View>
              </View>
            </View>

            {/* Footer */}
            <View style={styles.sheetFooter}>
              <Button variant="secondary" onPress={closeModal} disabled={loading} fullWidth>
                {t('cgc.cancel')}
              </Button>
              <View style={{ width: 12 }} />
              <Button onPress={handleAdmit} loading={loading} disabled={loading || !reason} fullWidth>
                {t('cgc.confirmAdmission')}
              </Button>
            </View>
          </View>
        </View>
        </AndroidKeyboard>
      </Modal>
    </>
  )
}

const styles = StyleSheet.create({
  statusPill: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, height: 32, borderRadius: radius.pill, gap: 6 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16, backgroundColor: theme.surface.scrim },
  sheet: { backgroundColor: iOS.sheet, borderRadius: radius.sheet, width: '100%', maxWidth: 420, maxHeight: '85%', overflow: 'hidden' },
  sheetHeader: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 4 },
  sheetBody: { paddingHorizontal: 20, paddingBottom: 16 },
  textarea: { backgroundColor: iOS.fill, borderRadius: radius.card, padding: 14, fontSize: 17, color: iOS.label, minHeight: 100 },
  infoBox: { marginTop: 16, padding: 14, borderRadius: radius.card, backgroundColor: theme.status.amberWash },
  infoRow: { flexDirection: 'row', alignItems: 'center' },
  sheetFooter: { flexDirection: 'row', paddingHorizontal: 20, paddingVertical: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
})

export default AdmissionToggle
