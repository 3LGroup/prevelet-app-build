import React, { useState } from 'react'
import { View, ScrollView, Pressable, Alert, Platform, Modal, Switch, SafeAreaView, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Button } from '../ui/button'
import { ListSection, Row } from '../ui/List'
import { iOS, radius } from '../ui/ios'
import { AppText, Body, Caption, Footnote, Headline, Subhead, TextInput, Title3 } from '../ui/Text'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/authStore'
import { formatFrequency } from '../../lib/utils'
import { MedicationQuestionsEditor } from './MedicationQuestionsEditor'
import { tintAlpha } from '../../constants/design'
import { theme } from '../../lib/theme'
import type { Medication, MedicationFrequency } from '../../types/database'
import { t as tr, fmtClock, fmtDate } from '../../lib/i18n'
import { currentActor, recordActivity } from '../../lib/actor'

interface MedicationManagerProps {
  patientId: string
  medications: Medication[]
  onUpdate: () => void
}

const frequencyOptions = [
  { label: tr('cgc.freqOnceDaily'), value: 'once_daily' },
  { label: tr('cgc.freqTwiceDaily'), value: 'twice_daily' },
  { label: tr('cgc.freqThreeTimesDaily'), value: 'three_times_daily' },
  { label: tr('cgc.freqAsNeeded'), value: 'as_needed' },
]

/** Display label for a stored frequency (the stored value itself never changes). */
const FREQUENCY_KEYS: Record<string, string> = {
  once_daily: 'cgc.freqOnceDaily',
  twice_daily: 'cgc.freqTwiceDaily',
  three_times_daily: 'cgc.freqThreeTimesDaily',
  as_needed: 'cgc.freqAsNeeded',
}
const frequencyLabel = (frequency: string | null): string => {
  const key = FREQUENCY_KEYS[frequency || 'as_needed']
  return key ? tr(key) : formatFrequency(frequency)
}

const drugClassOptions = [
  { label: tr('cgc.notSpecified'), value: '' },
  { label: tr('cgc.drugAntihypertensive'), value: 'antihypertensive' },
  { label: tr('cgc.drugAceInhibitor'), value: 'ace_inhibitor' },
  { label: tr('cgc.drugDiuretic'), value: 'diuretic' },
  { label: tr('cgc.drugAnticoagulant'), value: 'anticoagulant' },
  { label: tr('cgc.drugMetformin'), value: 'metformin' },
  { label: tr('cgc.drugInsulin'), value: 'insulin' },
  { label: tr('cgc.drugNsaid'), value: 'nsaid' },
  { label: tr('cgc.drugBenzodiazepine'), value: 'benzodiazepine' },
  { label: tr('cgc.drugSsri'), value: 'ssri' },
  { label: tr('cgc.drugAntipsychotic'), value: 'antipsychotic' },
  { label: tr('cgc.drugOpioid'), value: 'opioid' },
  { label: tr('cgc.drugAnticonvulsant'), value: 'anticonvulsant' },
  { label: tr('cgc.other'), value: 'other' },
]

const TIME_PRESETS = [
  { label: tr('cgc.timeMorning'), sub: tr('cgc.time0800'), value: '08:00', icon: 'sunny-outline' as const },
  { label: tr('cgc.timeNoon'), sub: tr('cgc.time1200'), value: '12:00', icon: 'partly-sunny-outline' as const },
  { label: tr('cgc.timeAfternoon'), sub: tr('cgc.time1500'), value: '15:00', icon: 'cafe-outline' as const },
  { label: tr('cgc.timeEvening'), sub: tr('cgc.time1800'), value: '18:00', icon: 'restaurant-outline' as const },
  { label: tr('cgc.timeNight'), sub: tr('cgc.time2100'), value: '21:00', icon: 'moon-outline' as const },
  { label: tr('cgc.timeBedtime'), sub: tr('cgc.time2200'), value: '22:00', icon: 'bed-outline' as const },
]

interface MedicationFormData {
  name: string
  dosage: string
  frequency: MedicationFrequency | ''
  drug_class: string
  times: string
  is_critical: boolean
  notes: string
}

const initialFormData: MedicationFormData = {
  name: '',
  dosage: '',
  frequency: '',
  drug_class: '',
  times: '',
  is_critical: false,
  notes: '',
}

/** Grouped-list "choose one" sheet, presented from a Row (mirrors iOS Settings pickers). */
function PickerSheet({
  visible, title, options, value, onSelect, onClose,
}: { visible: boolean; title: string; options: { label: string; value: string }[]; value: string; onSelect: (v: string) => void; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.pickerScrim} onPress={onClose}>
        <Pressable style={styles.pickerSheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.pickerHandle} />
          <Title3 color={iOS.label} center style={{ marginBottom: 12 }}>{title}</Title3>
          <ScrollView style={{ maxHeight: 360 }}>
            <ListSection>
              {options.map((o) => (
                <Row
                  key={o.value || 'none'}
                  label={o.label}
                  onPress={() => { onSelect(o.value); onClose() }}
                  accessory={o.value === value ? <Ionicons name="checkmark" size={20} color={iOS.tint} /> : 'none'}
                />
              ))}
            </ListSection>
          </ScrollView>
          <View style={{ height: 12 }} />
          <Button variant="secondary" onPress={onClose} fullWidth>{tr('cgc.cancel')}</Button>
        </Pressable>
      </Pressable>
    </Modal>
  )
}

export function MedicationManager({ patientId, medications, onUpdate }: MedicationManagerProps) {
  const { user } = useAuthStore()
  const [showAddDialog, setShowAddDialog] = useState(false)
  const [editingMed, setEditingMed] = useState<Medication | null>(null)
  const [formData, setFormData] = useState<MedicationFormData>(initialFormData)
  const [loading, setLoading] = useState(false)
  const [errors, setErrors] = useState<Partial<MedicationFormData>>({})
  const [pickerOpen, setPickerOpen] = useState<'frequency' | 'drug_class' | null>(null)

  const resetForm = () => {
    setFormData(initialFormData)
    setErrors({})
    setEditingMed(null)
  }

  const openAddDialog = () => {
    resetForm()
    setShowAddDialog(true)
  }

  const openEditDialog = (med: Medication) => {
    setEditingMed(med)
    setFormData({
      name: med.name,
      dosage: med.dosage || '',
      frequency: med.frequency || '',
      drug_class: med.drug_class || '',
      times: med.times?.join(', ') || '',
      is_critical: med.is_critical,
      notes: med.notes || '',
    })
    setShowAddDialog(true)
  }

  const closeDialog = () => {
    setShowAddDialog(false)
    resetForm()
  }

  const validate = () => {
    const newErrors: Partial<MedicationFormData> = {}
    if (!formData.name.trim()) newErrors.name = tr('cgc.nameRequired')
    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSave = async () => {
    if (!validate()) return

    setLoading(true)
    try {
      const timesArray = formData.times
        ? formData.times.split(',').map((t) => t.trim()).filter(Boolean)
        : []

      const medicationData = {
        patient_id: patientId,
        name: formData.name.trim(),
        dosage: formData.dosage.trim() || null,
        frequency: formData.frequency || null,
        drug_class: formData.drug_class || null,
        times: timesArray,
        is_critical: formData.is_critical,
        notes: formData.notes.trim() || null,
        created_by: user?.id || null,
      }

      const actor = currentActor()
      if (editingMed) {
        // Update existing — the earlier dose/schedule stays in the history.
        const { created_by: _keepAuthor, ...patch } = medicationData
        const { error } = await supabase
          .from('medications')
          .update(patch)
          .eq('id', editingMed.id)

        if (error) throw error
        const before = { dosage: editingMed.dosage, frequency: editingMed.frequency, times: editingMed.times }
        const after = { dosage: patch.dosage, frequency: patch.frequency, times: patch.times }
        const doseChanged = before.dosage !== after.dosage
        const scheduleChanged = before.frequency !== after.frequency || (before.times || []).join() !== (after.times || []).join()
        await supabase.from('medication_changes').insert({
          medication_id: editingMed.id, patient_id: patientId,
          change_type: doseChanged ? 'dose_changed' : scheduleChanged ? 'schedule_changed' : 'edited',
          previous: before, current: after, actor_id: actor.id, actor_name: actor.name,
        })
      } else {
        // Create new
        const { data: created, error } = await supabase
          .from('medications')
          .insert({
            ...medicationData,
            duration_type: medicationData.frequency === 'as_needed' ? 'as_needed' : 'ongoing',
            start_date: new Date().toISOString().slice(0, 10),
            status: 'active',
            source: 'caregiver',
          })
          .select('id')
          .single()

        if (error) throw error
        if (created) {
          await supabase.from('medication_changes').insert({
            medication_id: created.id, patient_id: patientId, change_type: 'created',
            current: { dosage: medicationData.dosage, frequency: medicationData.frequency, times: medicationData.times },
            actor_id: actor.id, actor_name: actor.name,
          })
        }
      }
      recordActivity(patientId, 'medication_schedule_updated', {})

      closeDialog()
      onUpdate()
    } catch (error) {
      console.error('Failed to save medication:', error)
      const message = tr('cgc.saveMedFailed')
      if (Platform.OS === 'web') {
        window.alert(message)
      } else {
        Alert.alert(tr('cgc.error'), message)
      }
    } finally {
      setLoading(false)
    }
  }

  // History is never silently deleted (File 04 §03): "removing" a medication
  // stops the course — it moves to past medications with its dose history.
  const handleDelete = (med: Medication) => {
    const doDelete = async () => {
      const actor = currentActor()
      const now = new Date().toISOString()
      const { error } = await supabase.from('medications').update({
        status: 'stopped', stopped_at: now, stop_reason: 'Stopped by caregiver', stopped_by: actor.id,
      }).eq('id', med.id)
      if (!error) {
        await supabase.from('medication_changes').insert({
          medication_id: med.id, patient_id: patientId, change_type: 'stopped',
          reason: 'Stopped by caregiver', actor_id: actor.id, actor_name: actor.name,
        })
        recordActivity(patientId, 'medication_schedule_updated', {})
      }
      if (error) {
        console.error('Failed to delete medication:', error)
        const message = tr('cgc.deleteMedFailed')
        if (Platform.OS === 'web') {
          window.alert(message)
        } else {
          Alert.alert(tr('cgc.error'), message)
        }
        return
      }
      onUpdate()
    }

    if (Platform.OS === 'web') {
      if (window.confirm(tr('cgc.stopMedConfirm', { name: med.name }))) {
        doDelete()
      }
    } else {
      Alert.alert(
        tr('cgc.stopMedTitle'),
        tr('cgc.stopMedConfirm', { name: med.name }),
        [
          { text: tr('cgc.cancel'), style: 'cancel' },
          { text: tr('cgc.stopMed'), style: 'destructive', onPress: doDelete },
        ]
      )
    }
  }

  // Active courses here; stopped/completed ones are listed below as history.
  const current = medications.filter((m) => !m.status || m.status === 'active')
  const past = medications.filter((m) => m.status === 'stopped' || m.status === 'completed')

  const selectedTimes = formData.times ? formData.times.split(',').map((t) => t.trim()).filter(Boolean) : []
  const toggleTime = (time: string) => {
    const next = selectedTimes.includes(time) ? selectedTimes.filter((t) => t !== time) : [...selectedTimes, time].sort()
    setFormData({ ...formData, times: next.join(', ') })
  }

  return (
    <View>
      {/* Header */}
      <View style={styles.listHeader}>
        <Headline color={iOS.label}>{tr('cgc.medications')}</Headline>
        <Button size="sm" icon="plus" onPress={openAddDialog}>{tr('cgc.add')}</Button>
      </View>

      {/* List */}
      {current.length === 0 ? (
        <View style={styles.emptyState}>
          <Ionicons name="medical-outline" size={40} color={iOS.secondaryLabel} />
          <Footnote color={iOS.secondaryLabel} center style={{ marginTop: 12 }}>
            {tr('cgc.noMedications')}
          </Footnote>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {current.map((med) => (
            <Pressable key={med.id} onPress={() => openEditDialog(med)} style={styles.medCard}>
              <View style={styles.medCardHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                  <Body weight="600" color={iOS.label}>{med.name}</Body>
                  {med.is_critical && (
                    <View style={styles.criticalPill}>
                      <Caption weight="700" color={theme.status.redText}>{tr('cgc.critical')}</Caption>
                    </View>
                  )}
                </View>
                <Pressable onPress={() => handleDelete(med)} hitSlop={10} style={styles.trashBtn}
                    accessibilityRole="button" accessibilityLabel={tr('cgc.stopNamed', { name: med.name })}>
                  <Ionicons name="stop-circle-outline" size={20} color={iOS.red} />
                </Pressable>
              </View>
              <Footnote color={iOS.secondaryLabel}>
                {med.dosage} • {frequencyLabel(med.frequency)}
              </Footnote>
              {med.times && med.times.length > 0 ? (
                <Caption color={iOS.secondaryLabel} style={{ marginTop: 2 }}>
                  {tr('cgc.medTimes', { times: med.times.map(fmtClock).join(', ') })}
                </Caption>
              ) : null}
              {med.notes ? (
                <Caption color={iOS.secondaryLabel} style={{ marginTop: 2 }}>{med.notes}</Caption>
              ) : null}
            </Pressable>
          ))}
        </View>
      )}

      {/* Past medications — stopped or completed courses stay in the record. */}
      {past.length > 0 ? (
        <View style={{ marginTop: 20, gap: 6 }}>
          <Footnote weight="600" color={iOS.secondaryLabel}>{tr('cgc.pastMedications')}</Footnote>
          {past.map((med) => (
            <View key={med.id} style={[styles.medCard, { opacity: 0.85 }]}>
              <Body color={iOS.label}>{med.name}{med.dosage ? ` · ${med.dosage}` : ''}</Body>
              <Caption color={iOS.secondaryLabel}>
                {tr('cgc.pastMedLine', {
                  from: med.start_date ? fmtDate(med.start_date, { day: 'numeric', month: 'short', year: 'numeric' }) : '—',
                  to: med.stopped_at || med.end_date ? fmtDate((med.stopped_at || med.end_date)!, { day: 'numeric', month: 'short', year: 'numeric' }) : '—',
                })}{med.stop_reason ? ` · ${med.stop_reason}` : ''}
              </Caption>
            </View>
          ))}
        </View>
      ) : null}

      {/* Add/Edit Sheet */}
      <Modal visible={showAddDialog} animationType="slide" onRequestClose={closeDialog}>
        <SafeAreaView style={styles.fullScreen}>
          <View style={styles.navBar}>
            <Pressable onPress={closeDialog} hitSlop={10} style={styles.navBtn}
                accessibilityRole="button" accessibilityLabel={tr('cgc.close')}>
              <Ionicons name="close" size={24} color={iOS.label} />
            </Pressable>
            <Headline color={iOS.label}>{editingMed ? tr('cgc.editMedication') : tr('cgc.addMedication')}</Headline>
            <View style={styles.navBtn} />
          </View>

          <ScrollView contentContainerStyle={styles.formScroll}>
            <ListSection header={tr('cgc.details')}>
              <Row
                label={tr('cgc.name')}
                accessory={
                  <TextInput
                    value={formData.name}
                    onChangeText={(text) => setFormData({ ...formData, name: text })}
                    placeholder={tr('cgc.required')}
                    placeholderTextColor={iOS.tertiaryLabel}
                    style={styles.inlineInput}
                    textAlign="right"
                  />
                }
              />
              <Row
                label={tr('cgc.dosage')}
                accessory={
                  <TextInput
                    value={formData.dosage}
                    onChangeText={(text) => setFormData({ ...formData, dosage: text })}
                    placeholder={tr('cgc.dosagePlaceholder')}
                    placeholderTextColor={iOS.tertiaryLabel}
                    style={styles.inlineInput}
                    textAlign="right"
                  />
                }
              />
              <Row
                label={tr('cgc.frequency')}
                value={formData.frequency ? frequencyLabel(formData.frequency) : tr('cgc.notSet')}
                onPress={() => setPickerOpen('frequency')}
              />
              <Row
                label={tr('cgc.medType')}
                subtitle={tr('cgc.forSafetyChecks')}
                value={drugClassOptions.find((o) => o.value === formData.drug_class)?.label || tr('cgc.notSpecified')}
                onPress={() => setPickerOpen('drug_class')}
              />
            </ListSection>
            {errors.name ? <Footnote color={theme.status.redText} style={{ marginStart: 16, marginTop: -8, marginBottom: 12 }}>{errors.name}</Footnote> : null}

            <Subhead weight="600" color={iOS.label} style={styles.sectionLabel}>{tr('cgc.times')}</Subhead>
            <View style={styles.chipsWrap}>
              {TIME_PRESETS.map((p) => {
                const selected = selectedTimes.includes(p.value)
                return (
                  <Pressable
                    key={p.value}
                    onPress={() => toggleTime(p.value)}
                    style={[styles.chip, selected ? styles.chipSelected : null]}
                  >
                    <Ionicons name={p.icon} size={16} color={selected ? iOS.tint : iOS.secondaryLabel} />
                    <View style={{ marginStart: 6 }}>
                      <AppText variant="footnote" weight="600" color={selected ? iOS.link : iOS.label}>{p.label}</AppText>
                      <Caption color={iOS.secondaryLabel}>{p.sub}</Caption>
                    </View>
                    {selected && <Ionicons name="checkmark-circle" size={16} color={iOS.tint} style={{ marginStart: 6 }} />}
                  </Pressable>
                )
              })}
            </View>
            <Caption color={iOS.secondaryLabel} style={{ marginTop: 8, marginBottom: 4 }}>
              {tr('cgc.timesHint')}
            </Caption>

            <Subhead weight="600" color={iOS.label} style={styles.sectionLabel}>{tr('cgc.notes')}</Subhead>
            <TextInput
              value={formData.notes}
              onChangeText={(text) => setFormData({ ...formData, notes: text })}
              placeholder={tr('cgc.additionalInstructions')}
              placeholderTextColor={iOS.tertiaryLabel}
              multiline
              numberOfLines={3}
              style={styles.textarea}
              textAlignVertical="top"
            />

            {/* Pre-dose questions — configurable per medication (existing meds only) */}
            {editingMed ? (
              <View style={{ marginTop: 20 }}>
                <MedicationQuestionsEditor medicationId={editingMed.id} patientId={patientId} />
              </View>
            ) : (
              <Footnote color={iOS.secondaryLabel} style={{ marginTop: 16 }}>
                {tr('cgc.saveMedFirst')}
              </Footnote>
            )}

            <ListSection header={tr('cgc.priority')} style={{ marginTop: 20 }}>
              <Row
                label={tr('cgc.criticalMedication')}
                subtitle={tr('cgc.markHighPriority')}
                icon="alert-circle"
                iconColor={formData.is_critical ? iOS.red : iOS.quaternary}
                accessory={
                  <Switch
                    accessibilityLabel={tr('cgc.criticalMedication')}
                    value={formData.is_critical}
                    onValueChange={(v) => setFormData({ ...formData, is_critical: v })}
                    trackColor={{ false: iOS.fill, true: iOS.tint }}
                    thumbColor={theme.surface.solid}
                  />
                }
              />
            </ListSection>

            <View style={{ marginTop: 24 }}>
              <Button onPress={handleSave} loading={loading} size="lg" fullWidth>
                {editingMed ? tr('cgc.saveChanges') : tr('cgc.addMedication')}
              </Button>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <PickerSheet
        visible={pickerOpen === 'frequency'}
        title={tr('cgc.frequency')}
        options={frequencyOptions}
        value={formData.frequency}
        onSelect={(v) => setFormData({ ...formData, frequency: v as MedicationFrequency })}
        onClose={() => setPickerOpen(null)}
      />
      <PickerSheet
        visible={pickerOpen === 'drug_class'}
        title={tr('cgc.medicationType')}
        options={drugClassOptions}
        value={formData.drug_class}
        onSelect={(v) => setFormData({ ...formData, drug_class: v })}
        onClose={() => setPickerOpen(null)}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  listHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  emptyState: { paddingVertical: 32, alignItems: 'center' },
  medCard: { backgroundColor: iOS.card, borderRadius: radius.card, padding: 14 },
  medCardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  criticalPill: { backgroundColor: theme.status.roseWash, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2, marginStart: 8 },
  trashBtn: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  fullScreen: { flex: 1, backgroundColor: iOS.groupedBg },
  navBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, height: 48, backgroundColor: iOS.card, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: iOS.separator },
  navBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  formScroll: { padding: 16, paddingBottom: 40 },
  inlineInput: { flex: 1, fontSize: 17, color: iOS.label, paddingVertical: 0 },
  sectionLabel: { marginTop: 20, marginBottom: 8, marginStart: 2 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.card, borderWidth: 1.5, borderColor: iOS.separator, backgroundColor: iOS.card, paddingHorizontal: 12, paddingVertical: 10, minHeight: 44 },
  chipSelected: { borderColor: iOS.tint, backgroundColor: tintAlpha(0.08) },
  textarea: { backgroundColor: iOS.card, borderRadius: radius.card, padding: 14, fontSize: 17, color: iOS.label, minHeight: 90 },
  pickerScrim: { flex: 1, backgroundColor: theme.surface.scrim, justifyContent: 'flex-end' },
  pickerSheet: { backgroundColor: iOS.groupedBg, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, padding: 16, paddingBottom: 32 },
  pickerHandle: { width: 36, height: 5, borderRadius: 3, backgroundColor: iOS.quaternary, alignSelf: 'center', marginBottom: 12 },
})

export default MedicationManager
