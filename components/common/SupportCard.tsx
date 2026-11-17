import React, { useState } from 'react'
import { View, Pressable, Platform, Alert, Share, ActivityIndicator, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import Constants from 'expo-constants'
import * as Application from 'expo-application'
import { Card, Headline, Body, Footnote, iOS } from '../ui'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/authStore'
import { sendDiagnostics } from '../../lib/diagnostics'
import { checkForUpdate } from '../../lib/updates'
import { toFhirBundle } from '../../lib/fhir'
import { logAudit } from '../../lib/audit'
import { ForwardChevron } from '../../components/ui'
import { t } from '../../lib/i18n'

/**
 * Export one patient's record as a FHIR bundle (web download / share sheet).
 * Named from the PATIENT's own profile, so a caregiver's export is labelled
 * with the patient, not with the caregiver. Returns false on failure.
 */
export async function exportHealthRecord(pid: string): Promise<boolean> {
  try {
    const [{ data: pat }, { data: readings }, { data: glucose }] = await Promise.all([
      supabase.from('patients').select('*').eq('id', pid).single(),
      supabase.from('bracelet_readings').select('*').eq('patient_id', pid).eq('quality', 'reliable').order('timestamp', { ascending: false }).limit(50),
      supabase.from('glucose_readings').select('*').eq('patient_id', pid).order('measured_at', { ascending: false }).limit(50),
    ])
    if (!pat) return false
    const { data: owner } = await supabase.from('profiles').select('*').eq('id', (pat as any).profile_id).maybeSingle()
    const json = JSON.stringify(toFhirBundle(owner as any, pat as any, readings || [], glucose || []), null, 2)
    logAudit('data.export_fhir', { entity: 'patient', entityId: pid })
    if (Platform.OS === 'web') {
      const blob = new Blob([json], { type: 'application/fhir+json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a'); a.href = url; a.download = `prevelet-fhir-${pid.slice(0, 8)}.json`; a.click()
      URL.revokeObjectURL(url)
    } else {
      await Share.share({ message: json, title: t('common.fhirExportTitle') })
    }
    return true
  } catch {
    return false
  }
}

/**
 * Maintenance & interoperability actions: export FHIR record, send diagnostics
 * for remote troubleshooting, and check for OTA updates.
 */
export function SupportCard({ patientId, className }: { patientId?: string; className?: string }) {
  const { user, profile, patient } = useAuthStore()
  const [busy, setBusy] = useState<string | null>(null)
  const notify = (m: string) => { if (Platform.OS === 'web') window.alert(m); else Alert.alert('Prevelet', m) }

  const exportFhir = async () => {
    const pid = patientId || patient?.id
    if (!pid) return notify(t('common.noRecordToExport'))
    setBusy('fhir')
    const ok = await exportHealthRecord(pid)
    setBusy(null)
    if (!ok) notify(t('common.exportFailed'))
  }

  const diagnostics = async () => {
    if (!user) return
    setBusy('diag')
    const ok = await sendDiagnostics(user.id)
    setBusy(null)
    notify(ok ? t('common.diagnosticsSent') : t('common.diagnosticsFailed'))
  }

  const updates = async () => {
    setBusy('upd')
    const res = await checkForUpdate(true)
    setBusy(null)
    notify(res.message)
  }

  const Row = ({ id, icon, label, onPress }: { id: string; icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) => (
    <Pressable
      onPress={onPress}
      disabled={!!busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.row}
    >
      <Ionicons name={icon} size={20} color={iOS.secondaryLabel} style={styles.rowIcon} />
      <Body style={styles.rowLabel}>{label}</Body>
      {busy === id ? <ActivityIndicator size="small" color={iOS.label} /> : <ForwardChevron size={18} color={iOS.quaternary} />}
    </Pressable>
  )

  return (
    <Card className={className}>
      <View style={styles.header}>
        <Ionicons name="construct-outline" size={18} color={iOS.label} />
        <Headline style={styles.headerTitle}>{t('common.dataSupport')}</Headline>
      </View>
      {/* Only someone with a record of their own (a patient) can export from
          here; a caregiver exports from each patient's screen. */}
      {patientId || patient?.id ? (
        <Row id="fhir" icon="download-outline" label={t('export_health_record')} onPress={exportFhir} />
      ) : null}
      <Row id="diag" icon="bug-outline" label={t('send_diagnostics')} onPress={diagnostics} />
      <Row id="upd" icon="cloud-download-outline" label={t('check_for_updates')} onPress={updates} />
      <Footnote color={iOS.secondaryLabel} center style={styles.version}>
        {t('common.appVersion', { version: `${Application.nativeApplicationVersion ?? Constants?.expoConfig?.version ?? '1.0.0'}${Application.nativeBuildVersion ? ` (${Application.nativeBuildVersion})` : ''}` })}
      </Footnote>
    </Card>
  )
}

export default SupportCard

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  headerTitle: { marginStart: 8 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingVertical: 11, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  rowPressed: { backgroundColor: iOS.fillSecondary },
  rowIcon: { width: 26 },
  rowLabel: { flex: 1, marginStart: 2 },
  version: { marginTop: 14 },
})
