/**
 * 03 · Lab Results (File 04 §07) — the list of saved reports, newest first,
 * "Upload PDF or photo" and "Enter Results" (founder, 17 Dec 2026: results entered
 * by hand make trends, uploaded files are only saved). An identical file is
 * recognised ("This report is already saved.") and opened instead of being stored
 * twice. No push notifications for routine lab results.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { View, Pressable, RefreshControl, StyleSheet, ActivityIndicator } from 'react-native'
import { useRouter, useFocusEffect, useLocalSearchParams } from 'expo-router'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Ionicons } from '@expo/vector-icons'
import { Screen, Button, SectionLabel, AppText, ForwardChevron, iOS, iOSRadius as radius } from '../../components/ui'
import { Notice } from '../../components/records/Notice'
import { useTargetPatient } from '../../hooks/useTargetPatient'
import { supabase } from '../../lib/supabase'
import { chooseSource, pickDocument, pickPhoto } from '../../lib/records/files'
import { uploadLabReport } from '../../lib/records/labs'
import { clearUpload, markUpload, takeInterruptedUpload } from '../../lib/records/uploadTrail'
import { LAB_INTERPRETATION_ENABLED, computeFlag } from '../../lib/records/labTemplate'
import { fmtDay } from '../../lib/records/appLang'
import { recordsErrorText } from '../../lib/records/messages'
import type { LabReport } from '../../types/database'
import { t, tCount } from '../../lib/i18n'
import { TOUCH } from '../../constants/design'

type Row = LabReport & { lab_results: { value_num: number | null; ref_low: number | null; ref_high: number | null; readable: boolean }[] }

function statusLine(r: Row): { text: string; icon: keyof typeof Ionicons.glyphMap } {
  const results = r.lab_results ?? []
  if (r.extraction_status === 'pending') return { text: t('rec.statusReading'), icon: 'hourglass-outline' }
  if (r.extraction_status === 'unreadable' || r.extraction_status === 'partial' || results.some((x) => !x.readable)) {
    return { text: t('rec.statusPartial'), icon: 'help-circle-outline' }
  }
  if (results.length === 0) return { text: t('rec.originalReport'), icon: 'document-text-outline' }
  if (!LAB_INTERPRETATION_ENABLED) return { text: tCount('rec.statusResults', results.length), icon: 'document-text-outline' }
  const flags = results.map((x) => computeFlag(x.value_num, x.ref_low, x.ref_high, x.readable))
  const out = flags.filter((f) => f === 'low' || f === 'high').length
  if (out > 0) return { text: tCount('rec.statusOutside', out), icon: 'alert-circle-outline' }
  if (flags.every((f) => f === 'normal')) return { text: t('rec.statusAllWithin'), icon: 'checkmark-circle-outline' }
  return { text: tCount('rec.statusResults', results.length), icon: 'document-text-outline' }
}

export default function LabsScreen() {
  const router = useRouter()
  // The person's own record, or (caregiver, ?patientId) the one they help with.
  const { patient } = useTargetPatient()
  const { patientId: forPatient } = useLocalSearchParams<{ patientId?: string }>()
  const patientParam = forPatient ? { patientId: String(forPatient) } : {}
  const [reports, setReports] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const busy = useRef(false)

  const load = useCallback(async () => {
    if (!patient) return
    const { data, error: e } = await supabase.from('lab_reports')
      .select('*, lab_results(value_num, ref_low, ref_high, readable)')
      .eq('patient_id', patient.id).order('created_at', { ascending: false }).limit(200)
    setLoadError(!!e)
    if (!e) {
      const rows = ((data as Row[]) ?? []).sort((a, b) =>
        (b.report_date ?? b.created_at.slice(0, 10)).localeCompare(a.report_date ?? a.created_at.slice(0, 10))
        || b.created_at.localeCompare(a.created_at))
      setReports(rows)
    }
    setLoading(false)
  }, [patient])

  useFocusEffect(useCallback(() => { load() }, [load]))

  // The app was closed in the middle of an upload: say so, with the step it stopped in.
  const patientId = patient?.id
  useEffect(() => {
    if (!patientId) return
    takeInterruptedUpload(AsyncStorage, patientId).then((step) => {
      if (step == null) return
      console.warn('[labs] the last upload was cut off at step', step)
      setError(`${t('rec.errUpload')} (${step})`)
    })
  }, [patientId])

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false) }

  const upload = async () => {
    if (!patient || busy.current) return
    setError(null)
    busy.current = true
    try {
      const source = await chooseSource({
        title: t('rec.uploadTitle'), camera: t('rec.takePhoto'), library: t('rec.choosePhoto'),
        files: t('rec.chooseFile'), cancel: t('rec.cancel'),
      })
      if (!source) return
      await markUpload(AsyncStorage, patient.id, 'picking')
      // A picker that closes without answering must not leave the button dead.
      busy.current = false
      const file = source === 'files' ? await pickDocument() : await pickPhoto(source)
      if (!file || busy.current) return
      busy.current = true
      setUploading(true)
      const { reportId, duplicate } = await uploadLabReport(patient.id, file, (step) => markUpload(AsyncStorage, patient.id, step))
      router.push({ pathname: '/medical/lab/[id]', params: { id: reportId, extract: '1', ...(duplicate ? { notice: 'duplicate' } : {}) } } as any)
    } catch (e) {
      setError(recordsErrorText(e))
    } finally {
      await clearUpload(AsyncStorage)
      setUploading(false)
      busy.current = false
    }
  }

  return (
    <Screen
      back
      title={t('rec.labsTitle')}
      subtitle={t('rec.rowLabsSub')}
      maxWidth={760}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={iOS.label} />}
    >
      <Button variant="filled" size="lg" icon="plus" fullWidth onPress={upload} loading={uploading}>{t('rec.uploadCta')}</Button>
      <AppText variant="subhead" color={iOS.secondaryLabel} style={styles.hint}>{t('rec.uploadHint')}</AppText>
      <View style={{ marginTop: 16 }}>
        <Button
          variant="gray" size="lg" icon="pencil" fullWidth
          onPress={() => router.push({ pathname: '/medical/lab-entry', params: patientParam } as any)}
        >{t('rec.enterCta')}</Button>
      </View>
      <AppText variant="subhead" color={iOS.secondaryLabel} style={styles.hint}>{t('rec.enterHint')}</AppText>
      {error ? <Notice tone="warning" body={error} style={{ marginTop: 12 }} /> : null}

      <View style={{ marginTop: 24 }}>
        <SectionLabel>{t('rec.savedReports')}</SectionLabel>
        {loadError ? <Notice tone="warning" body={t('rec.loadFailed')} style={{ marginBottom: 12 }} /> : null}
        {loading ? <ActivityIndicator color={iOS.secondaryLabel} style={{ marginTop: 16 }} /> : null}
        {!loading && !loadError && reports.length === 0 ? (
          <AppText variant="body" color={iOS.secondaryLabel} style={styles.empty}>{t('rec.labsEmpty')}</AppText>
        ) : null}
        {reports.length > 0 ? (
          <View style={styles.list}>
            {reports.map((r, i) => {
              const s = statusLine(r)
              const day = r.report_date ?? r.created_at.slice(0, 10)
              const title = r.lab_name || r.file_name || t('rec.labReport')
              return (
                <Pressable
                  key={r.id}
                  onPress={() => router.push({ pathname: '/medical/lab/[id]', params: { id: r.id } } as any)}
                  accessibilityRole="button"
                  accessibilityLabel={`${fmtDay(day)}. ${title}. ${s.text}`}
                  style={[styles.row, i > 0 ? styles.rowSep : null]}
                >
                  <View style={{ flex: 1 }}>
                    <AppText variant="subhead" color={iOS.secondaryLabel}>{fmtDay(day)}</AppText>
                    <AppText variant="body" weight="600" color={iOS.label} numberOfLines={1}>{title}</AppText>
                    <View style={styles.status}>
                      <Ionicons name={s.icon} size={16} color={iOS.secondaryLabel} />
                      <View style={{ width: 6 }} />
                      <AppText variant="callout" color={iOS.secondaryLabel} style={{ flex: 1 }}>{s.text}</AppText>
                    </View>
                  </View>
                  <View style={{ width: 8 }} />
                  <ForwardChevron size={18} color={iOS.quaternary} />
                </Pressable>
              )
            })}
          </View>
        ) : null}
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  hint: { marginTop: 8, marginHorizontal: 4 },
  empty: { marginHorizontal: 16 },
  list: { backgroundColor: iOS.card, borderRadius: radius.card, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, minHeight: TOUCH.min },
  rowSep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  status: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
})
