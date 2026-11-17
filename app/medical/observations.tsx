/**
 * 02 · Health Observations (File 04 §06).
 *
 * "What would you like to record?" + an optional photograph → Save. Author
 * and time are saved automatically; the list is chronological (newest first)
 * and nothing is interpreted — no AI reads notes or photos. Photos go to the
 * private medical-records bucket at <patient_id>/observations/<uuid>.<ext>.
 *
 * Below: the condition-specific quick logs from the former Health tab.
 */
import React, { useCallback, useEffect, useState } from 'react'
import { View, Image, Pressable, RefreshControl, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Screen, Card, Button, Input, SectionLabel, AppText, iOS, iOSRadius as radius } from '../../components/ui'
import { Notice } from '../../components/records/Notice'
import { ConditionLogs } from '../../components/records/ConditionLogs'
import { useTargetPatient } from '../../hooks/useTargetPatient'
import { supabase } from '../../lib/supabase'
import { currentActor } from '../../lib/actor'
import {
  chooseSource, pickPhoto, prepare, uploadOriginal, discardUpload, signedUrls, openStored, RecordsError, type PickedFile,
} from '../../lib/records/files'
import { recordsErrorText } from '../../lib/records/messages'
import type { HealthObservation } from '../../types/database'
import { t, fmtDateTime } from '../../lib/i18n'

export default function ObservationsScreen() {
  // The person's own record, or (caregiver, ?patientId) the one they help with.
  const { patient, viewer } = useTargetPatient()
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState<PickedFile | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [items, setItems] = useState<HealthObservation[]>([])
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [loadError, setLoadError] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  const load = useCallback(async () => {
    if (!patient) return
    const { data, error: e } = await supabase.from('health_logs').select('*')
      .eq('patient_id', patient.id).eq('log_type', 'observation')
      .order('created_at', { ascending: false }).limit(100)
    setLoadError(!!e)
    if (e) return
    const rows = (data as HealthObservation[]) ?? []
    setItems(rows)
    setUrls(await signedUrls(rows.map((r) => r.photo_url ?? '').filter(Boolean)))
  }, [patient])

  useEffect(() => { load() }, [load])

  const onRefresh = async () => {
    setRefreshing(true)
    await load()
    setRefreshKey((k) => k + 1)
    setRefreshing(false)
  }

  const addPhoto = async () => {
    setError(null)
    try {
      const source = await chooseSource({
        title: t('rec.addPhotoTitle'), camera: t('rec.takePhoto'), library: t('rec.choosePhoto'), cancel: t('rec.cancel'),
      })
      if (!source || source === 'files') return
      const p = await pickPhoto(source)
      if (p) { setPhoto(p); setSaved(false) }
    } catch (e) {
      setError(recordsErrorText(e))
    }
  }

  const save = async () => {
    if (!patient) return
    setError(null); setSaved(false)
    const text = note.trim()
    if (!text && !photo) { setError(t('rec.obsEmpty')); return }
    setSaving(true)
    let path: string | null = null
    try {
      if (photo) {
        const { bytes } = await prepare(photo)
        path = await uploadOriginal(patient.id, 'observations', bytes, photo.mimeType, photo.name)
      }
      const actor = currentActor()
      const { error: e } = await supabase.from('health_logs').insert({
        patient_id: patient.id,
        log_type: 'observation',
        note: text || null,
        photo_url: path,
        created_by: actor.id,
        author_name: actor.name,
        author_role: actor.role,
      })
      if (e) {
        if (path) await discardUpload(path)
        throw new RecordsError('save')
      }
      setNote(''); setPhoto(null); setSaved(true)
      await load()
    } catch (e) {
      setError(recordsErrorText(e))
    } finally {
      setSaving(false)
    }
  }

  const author = (o: HealthObservation) => {
    if (!o.author_name) return null
    return o.author_role === 'caregiver' ? t('rec.byCaregiver', { name: o.author_name }) : t('rec.byName', { name: o.author_name })
  }

  return (
    <Screen
      back
      title={t('rec.obsTitle')}
      subtitle={t('rec.rowObservationsSub')}
      maxWidth={760}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={iOS.label} />}
    >
      <Card>
        <Input
          label={t('rec.obsPrompt')}
          placeholder={t('rec.obsPlaceholder')}
          value={note}
          onChangeText={(v) => { setNote(v); setSaved(false) }}
          multiline
          maxLength={2000}
          textAlignVertical="top"
          inputClassName="min-h-24"
        />
        <View style={{ height: 12 }} />
        {photo ? (
          <View style={styles.preview}>
            <Image source={{ uri: photo.uri }} style={styles.previewImg} accessibilityIgnoresInvertColors />
            <View style={{ width: 12 }} />
            <AppText variant="callout" color={iOS.label} style={{ flex: 1 }}>{t('rec.photoAdded')}</AppText>
            <Button variant="plain" size="sm" onPress={() => setPhoto(null)} accessibilityLabel={t('rec.removePhotoA11y')}>
              {t('rec.remove')}
            </Button>
          </View>
        ) : (
          <Button variant="gray" icon="plus" onPress={addPhoto} fullWidth>{t('rec.addPhoto')}</Button>
        )}
        {error ? <Notice tone="warning" body={error} style={{ marginTop: 12 }} /> : null}
        {saved ? <Notice tone="success" body={t('rec.obsSaved')} style={{ marginTop: 12 }} /> : null}
        <View style={{ marginTop: 12 }}>
          <Button onPress={save} loading={saving} disabled={!patient} fullWidth>{t('rec.saveObservation')}</Button>
        </View>
      </Card>

      <View style={{ marginTop: 28 }}>
        <SectionLabel>{t('rec.obsHistory')}</SectionLabel>
        {loadError ? <Notice tone="warning" body={t('rec.loadFailed')} style={{ marginBottom: 12 }} /> : null}
        {items.length === 0 && !loadError ? (
          <AppText variant="body" color={iOS.secondaryLabel} style={styles.empty}>{t('rec.obsEmptyList')}</AppText>
        ) : null}
        {items.map((o) => {
          const url = o.photo_url ? urls[o.photo_url] : undefined
          const by = author(o)
          return (
            <View key={o.id} style={styles.item}>
              <AppText variant="subhead" color={iOS.secondaryLabel}>
                {[fmtDateTime(o.created_at, { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' }), by].filter(Boolean).join(' · ')}
              </AppText>
              {o.note ? <AppText variant="body" color={iOS.label} style={{ marginTop: 4 }}>{o.note}</AppText> : null}
              {o.photo_url ? (
                <Pressable
                  onPress={() => o.photo_url && openStored(o.photo_url)}
                  accessibilityRole="imagebutton"
                  accessibilityLabel={t('rec.photoOpenA11y')}
                  style={styles.thumbWrap}
                >
                  {url ? (
                    <Image source={{ uri: url }} style={styles.thumb} accessibilityIgnoresInvertColors />
                  ) : (
                    <View style={[styles.thumb, styles.thumbEmpty]}>
                      <Ionicons name="image-outline" size={24} color={iOS.secondaryLabel} />
                    </View>
                  )}
                </Pressable>
              ) : null}
            </View>
          )
        })}
      </View>

      {/* The quick logs speak to the patient ("your health profile"). */}
      {patient && viewer === 'patient' ? (
        <View style={{ marginTop: 28 }}>
          <ConditionLogs patient={patient} refreshKey={refreshKey} />
        </View>
      ) : null}
    </Screen>
  )
}

const styles = StyleSheet.create({
  preview: { flexDirection: 'row', alignItems: 'center', minHeight: 64 },
  previewImg: { width: 64, height: 64, borderRadius: radius.row, backgroundColor: iOS.fill },
  empty: { marginHorizontal: 16 },
  item: { backgroundColor: iOS.card, borderRadius: radius.card, padding: 16, marginBottom: 10 },
  thumbWrap: { marginTop: 10, alignSelf: 'flex-start' },
  thumb: { width: 96, height: 96, borderRadius: radius.row, backgroundColor: iOS.fill },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
})
