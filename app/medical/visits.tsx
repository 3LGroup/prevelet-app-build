/**
 * 04 · Hospital & Emergency Visits (File 04 §06).
 *
 * Emergency Visit: date, time, reason, what happened (optional), an optional
 * PDF / image. Hospital Admission: admission date and discharge date ONLY —
 * logged after discharge — and the length of stay is computed. An attachment
 * that is already stored (same SHA-256, from a visit or a lab report) is
 * reused rather than uploaded again; no "pick a previous file" UI.
 */
import { createPatientEvent, recalculatePatientTier } from '../../lib/event-manager'
import React, { useCallback, useEffect, useState } from 'react'
import { View, RefreshControl, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Screen, Card, Button, Input, Segmented, SectionLabel, AppText, iOS, iOSRadius as radius } from '../../components/ui'
import { Notice } from '../../components/records/Notice'
import { DateField, TimeField } from '../../components/records/WhenFields'
import { useTargetPatient } from '../../hooks/useTargetPatient'
import { supabase } from '../../lib/supabase'
import { currentActor } from '../../lib/actor'
import {
  chooseSource, pickDocument, pickPhoto, prepare, uploadOriginal, discardUpload, openStored, RecordsError, type PickedFile,
} from '../../lib/records/files'
import { recordsErrorText } from '../../lib/records/messages'
import { validateAdmission, isFutureTime, nightsBetween, dayKey } from '../../lib/records/summaries'
import { fmtDay } from '../../lib/records/appLang'
import type { Encounter } from '../../types/database'
import { t, tCount, fmtDateTime } from '../../lib/i18n'

/** An identical file already stored for this patient, if any. */
async function existingAttachment(patientId: string, hash: string): Promise<string | null> {
  const enc = await supabase.from('encounters').select('attachment_path')
    .eq('patient_id', patientId).eq('attachment_hash', hash).not('attachment_path', 'is', null).limit(1).maybeSingle()
  const p1 = (enc.data as { attachment_path: string | null } | null)?.attachment_path
  if (p1) return p1
  const lab = await supabase.from('lab_reports').select('file_path')
    .eq('patient_id', patientId).eq('file_hash', hash).not('file_path', 'is', null).limit(1).maybeSingle()
  return (lab.data as { file_path: string | null } | null)?.file_path ?? null
}

function encounterSortKey(e: Encounter): string {
  return e.kind === 'emergency' ? (e.visit_at ?? e.created_at) : `${e.admitted_on ?? e.created_at.slice(0, 10)}T00:00:00`
}

/** Recorded encounters feed the monitoring tier like onboarding's recent events
 *  (risk-engine boosters), only while still inside their window. Best effort. */
function feedRiskEngine(patientId: string, type: 'ed_visit' | 'hospital_admission', occurredAt: Date, by: string | null) {
  createPatientEvent(patientId, type, { notes: 'Recorded in Medical Records', createdBy: by ?? undefined, occurredAt })
    .then((ev) => (ev ? recalculatePatientTier(patientId) : null))
    .catch(() => {})
}

export default function VisitsScreen() {
  // The person's own record, or (caregiver, ?patientId) the one they help with.
  const { patient } = useTargetPatient()
  const [kind, setKind] = useState(0)
  const [items, setItems] = useState<Encounter[]>([])
  const [loadError, setLoadError] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  // Emergency visit
  const [visitAt, setVisitAt] = useState<Date>(() => new Date())
  const [reason, setReason] = useState('')
  const [what, setWhat] = useState('')
  const [file, setFile] = useState<PickedFile | null>(null)
  // Hospital admission
  const [admitted, setAdmitted] = useState<Date>(() => new Date())
  const [discharged, setDischarged] = useState<Date>(() => new Date())

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!patient) return
    const { data, error: e } = await supabase.from('encounters').select('*').eq('patient_id', patient.id).limit(200)
    setLoadError(!!e)
    if (!e) setItems(((data as Encounter[]) ?? []).sort((a, b) => encounterSortKey(b).localeCompare(encounterSortKey(a))))
  }, [patient])

  useEffect(() => { load() }, [load])
  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false) }

  const switchKind = (i: number) => { setKind(i); setError(null); setSaved(null) }

  const attach = async () => {
    setError(null)
    try {
      const source = await chooseSource({
        title: t('rec.attachTitle'), camera: t('rec.takePhoto'), library: t('rec.choosePhoto'), files: t('rec.chooseFile'), cancel: t('rec.cancel'),
      })
      if (!source) return
      const f = source === 'files' ? await pickDocument() : await pickPhoto(source)
      if (f) setFile(f)
    } catch (e) {
      setError(recordsErrorText(e))
    }
  }

  const saveEmergency = async () => {
    if (!patient) return
    setError(null); setSaved(null)
    if (!reason.trim()) { setError(t('rec.errReason')); return }
    if (isFutureTime(visitAt)) { setError(t('rec.timeInFuture')); return }
    setSaving(true)
    let uploaded: string | null = null
    try {
      let path: string | null = null, hash: string | null = null
      if (file) {
        const prepared = await prepare(file)
        hash = prepared.hash
        path = await existingAttachment(patient.id, hash)
        if (!path) { path = await uploadOriginal(patient.id, 'visits', prepared.bytes, file.mimeType, file.name); uploaded = path }
      }
      const actor = currentActor()
      const { error: e } = await supabase.from('encounters').insert({
        patient_id: patient.id,
        kind: 'emergency',
        visit_at: visitAt.toISOString(),
        reason: reason.trim(),
        description: what.trim() || null,
        attachment_path: path,
        attachment_name: file?.name ?? null,
        attachment_hash: hash,
        created_by: actor.id,
        author_name: actor.name,
      })
      if (e) throw new RecordsError('save')
      uploaded = null
      // A recent ED visit raises monitoring for what's left of its window.
      feedRiskEngine(patient.id, 'ed_visit', visitAt, actor.id)
      setReason(''); setWhat(''); setFile(null); setVisitAt(new Date())
      setSaved(t('rec.visitSaved'))
      await load()
    } catch (e) {
      if (uploaded) await discardUpload(uploaded)
      setError(recordsErrorText(e))
    } finally {
      setSaving(false)
    }
  }

  const saveAdmission = async () => {
    if (!patient) return
    setError(null); setSaved(null)
    const v = validateAdmission(admitted, discharged)
    if (v === 'future') { setError(t('rec.errFutureDate')); return }
    if (v === 'dischargeBeforeAdmission') { setError(t('rec.errDischargeOrder')); return }
    setSaving(true)
    try {
      const actor = currentActor()
      const { error: e } = await supabase.from('encounters').insert({
        patient_id: patient.id,
        kind: 'admission',
        admitted_on: dayKey(admitted),
        discharged_on: dayKey(discharged),
        created_by: actor.id,
        author_name: actor.name,
      })
      if (e) throw new RecordsError('save')
      // A recent admission raises monitoring, counted from discharge.
      feedRiskEngine(patient.id, 'hospital_admission', discharged, actor.id)
      setAdmitted(new Date()); setDischarged(new Date())
      setSaved(t('rec.admissionSaved'))
      await load()
    } catch (e) {
      setError(recordsErrorText(e))
    } finally {
      setSaving(false)
    }
  }

  const stayText = (e: Encounter) => {
    if (!e.admitted_on || !e.discharged_on) return null
    const n = nightsBetween(e.admitted_on, e.discharged_on)
    return n === 0 ? t('rec.sameDay') : tCount('rec.nights', n)
  }

  return (
    <Screen
      back
      title={t('rec.visitsTitle')}
      subtitle={t('rec.rowVisitsSub')}
      maxWidth={760}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={iOS.label} />}
    >
      <Segmented options={[t('rec.emergencyVisit'), t('rec.hospitalAdmission')]} selectedIndex={kind} onChange={switchKind} />
      <View style={{ height: 12 }} />

      {kind === 0 ? (
        <Card>
          <AppText variant="headline" color={iOS.label} style={{ marginBottom: 4 }}>{t('rec.emergencyVisit')}</AppText>
          <DateField label={t('rec.date')} value={visitAt} onChange={setVisitAt} />
          <View style={styles.sep} />
          <TimeField label={t('rec.time')} value={visitAt} onChange={setVisitAt} />
          <View style={{ height: 12 }} />
          <Input label={t('rec.reason')} value={reason} onChangeText={setReason} maxLength={200} placeholder={t('rec.reasonPlaceholder')} />
          <View style={{ height: 12 }} />
          <Input label={t('rec.whatHappened')} value={what} onChangeText={setWhat} multiline maxLength={2000}
            textAlignVertical="top" inputClassName="min-h-24" />
          <View style={{ height: 12 }} />
          {file ? (
            <View style={styles.fileRow}>
              <Ionicons name={file.mimeType === 'application/pdf' ? 'document-text-outline' : 'image-outline'} size={22} color={iOS.secondaryLabel} />
              <View style={{ width: 10 }} />
              <AppText variant="callout" color={iOS.label} style={{ flex: 1 }} numberOfLines={1}>{file.name}</AppText>
              <Button variant="plain" size="sm" onPress={() => setFile(null)} accessibilityLabel={t('rec.removeAttachmentA11y')}>{t('rec.remove')}</Button>
            </View>
          ) : (
            <Button variant="gray" icon="plus" fullWidth onPress={attach}>{t('rec.attach')}</Button>
          )}
          {error ? <Notice tone="warning" body={error} style={{ marginTop: 12 }} /> : null}
          {saved ? <Notice tone="success" body={saved} style={{ marginTop: 12 }} /> : null}
          <View style={{ marginTop: 12 }}>
            <Button onPress={saveEmergency} loading={saving} disabled={!patient} fullWidth>{t('rec.saveVisit')}</Button>
          </View>
        </Card>
      ) : (
        <Card>
          <AppText variant="headline" color={iOS.label} style={{ marginBottom: 4 }}>{t('rec.hospitalAdmission')}</AppText>
          <DateField label={t('rec.admissionDate')} value={admitted} onChange={setAdmitted} />
          <View style={styles.sep} />
          <DateField label={t('rec.dischargeDate')} value={discharged} onChange={setDischarged} />
          <AppText variant="subhead" color={iOS.secondaryLabel} style={{ marginTop: 10 }}>{t('rec.admissionTip')}</AppText>
          {error ? <Notice tone="warning" body={error} style={{ marginTop: 12 }} /> : null}
          {saved ? <Notice tone="success" body={saved} style={{ marginTop: 12 }} /> : null}
          <View style={{ marginTop: 12 }}>
            <Button onPress={saveAdmission} loading={saving} disabled={!patient} fullWidth>{t('rec.saveAdmission')}</Button>
          </View>
        </Card>
      )}

      <View style={{ marginTop: 28 }}>
        <SectionLabel>{t('rec.visitHistory')}</SectionLabel>
        {loadError ? <Notice tone="warning" body={t('rec.loadFailed')} style={{ marginBottom: 12 }} /> : null}
        {items.length === 0 && !loadError ? (
          <AppText variant="body" color={iOS.secondaryLabel} style={{ marginHorizontal: 16 }}>{t('rec.visitsEmpty')}</AppText>
        ) : null}
        {items.map((e) => (
          <View key={e.id} style={styles.item}>
            <View style={styles.itemHead}>
              <Ionicons name={e.kind === 'emergency' ? 'medkit-outline' : 'bed-outline'} size={20} color={iOS.secondaryLabel} />
              <View style={{ width: 8 }} />
              <AppText variant="body" weight="600" color={iOS.label} style={{ flex: 1 }}>
                {e.kind === 'emergency' ? t('rec.emergencyVisit') : t('rec.hospitalAdmission')}
              </AppText>
            </View>
            {e.kind === 'emergency' ? (
              <>
                <AppText variant="callout" color={iOS.label} style={{ marginTop: 4 }}>
                  {e.visit_at ? fmtDateTime(e.visit_at, { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''}
                </AppText>
                {e.reason ? <AppText variant="body" color={iOS.label} style={{ marginTop: 2 }}>{e.reason}</AppText> : null}
                {e.description ? <AppText variant="callout" color={iOS.secondaryLabel} style={{ marginTop: 2 }}>{e.description}</AppText> : null}
                {e.attachment_path ? (
                  <View style={{ alignSelf: 'flex-start', marginTop: 4 }}>
                    <Button variant="plain" size="sm" icon="arrow.right" onPress={() => { void openStored(e.attachment_path!).then((ok) => { if (!ok) setError(t('rec.errOpen')) }) }}>
                      {t('rec.viewAttachment')}
                    </Button>
                  </View>
                ) : null}
              </>
            ) : (
              <>
                <AppText variant="callout" color={iOS.label} style={{ marginTop: 4 }}>
                  {e.admitted_on && e.discharged_on ? t('rec.stayDates', { from: fmtDay(e.admitted_on), to: fmtDay(e.discharged_on) }) : ''}
                </AppText>
                {stayText(e) ? <AppText variant="callout" color={iOS.secondaryLabel} style={{ marginTop: 2 }}>{stayText(e)}</AppText> : null}
              </>
            )}
            {e.author_name ? (
              <AppText variant="subhead" color={iOS.secondaryLabel} style={{ marginTop: 6 }}>{t('rec.recordedBy', { name: e.author_name })}</AppText>
            ) : null}
          </View>
        ))}
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: iOS.separator },
  fileRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  item: { backgroundColor: iOS.card, borderRadius: radius.card, padding: 16, marginBottom: 10 },
  itemHead: { flexDirection: 'row', alignItems: 'center' },
})
