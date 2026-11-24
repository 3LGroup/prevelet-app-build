/**
 * My Medications (File 04 §03–§05). Pushed over the tabs from Home with the
 * native navigation bar: title + "+" (Add medication).
 *
 *   knowledge banners → Ramadan Mode (in season) → Today (the Home card) →
 *   Current medications → Past medications (never deleted)
 *
 * `?add=1` opens the add flow on arrival. `?patientId=` lets a caregiver
 * manage the person they care for (same record, actor recorded per action).
 */
import { V1_SCOPE } from '../lib/v1Scope'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RefreshControl, Switch, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { BarButton, Body, Button, Card, Footnote, Screen, SectionLabel, iOS } from '../components/ui'
import {
  AddMedicationSheet, CourseSection, HomeMedicationCard, MedicationDetailSheet, MedicationWarnings, RamadanModeCard,
  useMedicationData, useNow, useToast,
} from '../components/meds'
import { useAuthStore } from '../stores/authStore'
import { useCanEditCare } from '../hooks/useCanEditCare'
import { useActiveRole } from '../lib/role'
import { supabase } from '../lib/supabase'
import { displayName } from '../lib/actor'
import { t } from '../lib/i18n'
import { courseBucket } from '../lib/meds/courses'
import { completeExpiredCourses } from '../lib/meds/api'
import type { Medication } from '../types/database'

export default function MedicationsScreen() {
  const params = useLocalSearchParams<{ add?: string; patientId?: string }>()
  const { patient, profile } = useAuthStore()
  const activeRoleNow = useActiveRole()
  const viewer: 'patient' | 'caregiver' = activeRoleNow === 'caregiver' ? 'caregiver' : 'patient'
  const patientId = (viewer === 'caregiver' ? params.patientId : patient?.id) ?? null
  const data = useMedicationData(patientId)
  // Adding, changing and stopping: the person, or their Care Admin (File 02, 22 Nov 2026).
  const canEdit = useCanEditCare(patientId, viewer) === true
  const now = useNow()
  const toast = useToast()
  const [adding, setAdding] = useState(params.add === '1')
  const [detail, setDetail] = useState<Medication | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [previewRamadan, setPreviewRamadan] = useState(false)
  const [patientName, setPatientName] = useState<string | null>(viewer === 'patient' ? displayName(profile as any) : null)

  // A caregiver sees the person's preferred name in the confirmation question.
  useEffect(() => {
    if (viewer !== 'caregiver' || !patientId) return
    supabase.rpc('get_caregiver_patient', { p_patient_id: patientId }).then(({ data: rows, error }) => {
      if (error) { console.warn('[meds] patient name unavailable:', error.message); return }
      const row = (rows as { profile_name?: string; preferred_name?: string }[] | null)?.[0]
      setPatientName(displayName({ preferred_name: row?.preferred_name, name: row?.profile_name }))
    })
  }, [viewer, patientId])

  // Temporary courses past their end date are completed (lazily, once).
  const completedOnce = useRef(false)
  useEffect(() => {
    if (data.loading || completedOnce.current || !data.meds.length || !canEdit) return
    completedOnce.current = true
    completeExpiredCourses(data.meds).then((changed) => { if (changed) data.refresh() })
  }, [data.loading, data.meds, data])

  const current = useMemo(() => data.meds.filter((m) => courseBucket(m, now) === 'current'), [data.meds, now])
  const past = useMemo(
    () => data.meds.filter((m) => courseBucket(m, now) === 'past')
      .sort((a, b) => (b.stopped_at ?? b.end_date ?? '').localeCompare(a.stopped_at ?? a.end_date ?? '')),
    [data.meds, now],
  )

  const openAdd = useCallback(() => setAdding(true), [])
  const headerRight = useMemo(
    () => (canEdit ? <BarButton symbol="plus" fallbackIcon="add" onPress={openAdd} accessibilityLabel={t('med.addMedication')} /> : undefined),
    [openAdd, canEdit],
  )

  /** After any course change: reload, recompute warnings, confirm. */
  const afterChange = useCallback(async (message: string) => {
    toast.show(message, 'success')
    await data.refresh()
  }, [data, toast])

  const onRefresh = async () => { setRefreshing(true); await data.refresh(); setRefreshing(false) }

  if (!patientId) {
    return (
      <Screen back title={t('med.myMedications')}>
        <Body color={iOS.secondaryLabel}>{t('med.loadFailed')}</Body>
      </Screen>
    )
  }

  return (
    <Screen
      back
      title={viewer === 'caregiver' ? t('cgd.secMeds') : t('med.myMedications')}
      headerRight={headerRight}
      maxWidth={820}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={iOS.label} />}
    >
      <View style={{ gap: 12 }}>
        {V1_SCOPE.medicationInteractions ? <MedicationWarnings warnings={data.warnings} meds={data.meds} onChange={data.setWarnings} /> : null}
        {viewer === 'caregiver' && !canEdit ? <Footnote color={iOS.secondaryLabel}>{t('cgd.adminOnlyEdits')}</Footnote> : null}
        {canEdit ? <RamadanModeCard
          patientId={patientId}
          meds={data.meds}
          viewer={viewer}
          patientName={patientName}
          force={__DEV__ && previewRamadan}
          onApplied={afterChange}
        /> : null}
        {toast.node}
        {/* A clear way to add (founder, 24 Nov 2026: "the add button should be visible in a
            better way"), besides the + in the bar. The person, or their Care Admin. */}
        {canEdit ? (
          <Button icon="plus" onPress={openAdd} fullWidth accessibilityLabel={t('med.addMedication')}>{t('med.addMedication')}</Button>
        ) : null}
      </View>

      <SectionLabel className="mt-4">{t('med.today')}</SectionLabel>
      <HomeMedicationCard
        patientId={patientId}
        patientPreferredName={patientName}
        viewer={viewer}
        data={data}
        showManage={false}
        showKnowledge={false}
        onAdd={openAdd}
        canEdit={canEdit}
      />

      <CourseSection title={t('med.currentMeds')} meds={current} now={now} onPress={setDetail} />
      <CourseSection title={t('med.pastMeds')} meds={past} now={now} onPress={setDetail} footer={t('med.pastFooter')} />

      {!data.loading && data.meds.length > 0 && !current.length ? (
        <Card style={{ marginTop: 24 }}>
          <Body>{t('med.noCurrent')}</Body>
          {canEdit ? <Button onPress={openAdd} className="mt-3 self-start">{t('med.addMedication')}</Button> : null}
        </Card>
      ) : null}

      {__DEV__ ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 32, minHeight: 44 }}>
          <Footnote color={iOS.secondaryLabel} style={{ flex: 1 }}>{t('med.devRamadanPreview')}</Footnote>
          <Switch value={previewRamadan} onValueChange={setPreviewRamadan} accessibilityLabel={t('med.devRamadanPreview')} />
        </View>
      ) : null}

      <AddMedicationSheet
        open={adding && canEdit}
        patientId={patientId}
        onClose={() => setAdding(false)}
        onSaved={async () => {
          setAdding(false)
          toast.show(t('med.scheduleUpdated'), 'success')
          // Reload — this also recomputes interaction warnings and tips for the new active list.
          await data.refresh()
        }}
      />
      <MedicationDetailSheet
        med={detail}
        readOnly={!canEdit}
        onClose={() => setDetail(null)}
        onChanged={(message) => { setDetail(null); afterChange(message) }}
      />
    </Screen>
  )
}
