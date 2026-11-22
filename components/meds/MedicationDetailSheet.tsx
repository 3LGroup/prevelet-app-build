/**
 * One medication course: its details, an edit form (a dose or schedule
 * change writes medication_changes and keeps the earlier values with their
 * effective dates), the dose history, "Stop medication" (a reason is
 * required) and "Entered by mistake" (hidden everywhere, kept in the DB).
 * Past courses are read-only — history is never deleted.
 */
import React, { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { AppText, Body, Button, Footnote, FullScreenDialog, Headline, Input, iOS } from '../ui'
import { t, fmtClock, fmtDate } from '../../lib/i18n'
import { courseBucket, doseHistory, draftFrom, encodeStopReason, STOP_REASONS, type DoseHistoryEntry, type MedicationDraft, type StopReasonCode } from '../../lib/meds/courses'
import { courseDates, durationLabel, instructionLabel, medTitle, scheduleLabel, stopReasonLabel } from '../../lib/meds/format'
import { medFmt } from '../../lib/meds/fmt'
import { fetchChanges, markEnteredInError, stopMedication, updateMedication } from '../../lib/meds/api'
import type { Medication, MedicationChange } from '../../types/database'
import { MedicationForm } from './MedicationForm'
import { ChoiceChips, MedDialog } from './ui'

const CHANGE_KEY: Record<MedicationChange['change_type'], string> = {
  created: 'med.histCreated',
  dose_changed: 'med.histDoseChanged',
  schedule_changed: 'med.histScheduleChanged',
  edited: 'med.histEdited',
  stopped: 'med.histStopped',
  completed: 'med.histCompleted',
  entered_in_error: 'med.histEnteredInError',
}

/** "1 Sep 2026 · Started · 100 mcg · 6:00 AM" */
export function DoseHistoryList({ entries }: { entries: DoseHistoryEntry[] }) {
  if (!entries.length) return <Footnote color={iOS.secondaryLabel}>{t('med.doseHistoryEmpty')}</Footnote>
  return (
    <View>
      {entries.map((e, i) => {
        const parts = [
          e.dosage !== undefined ? (e.dosage || t('med.notGiven')) : null,
          e.times ? (e.times.length ? e.times.map(fmtClock).join(', ') : t('med.asNeeded')) : null,
          e.type === 'stopped' ? stopReasonLabel(e.reason, medFmt) : null,
          e.reason === 'ramadan_mode' ? t('med.ramadanApplied') : null,
        ].filter(Boolean)
        return (
          <View key={`${e.at}-${i}`} style={[styles.histRow, i > 0 ? styles.sep : null]}>
            <Footnote color={iOS.secondaryLabel}>
              {fmtDate(e.at, { day: 'numeric', month: 'short', year: 'numeric' })}{e.actorName ? ` · ${t('med.byName', { name: e.actorName })}` : ''}
            </Footnote>
            <Body weight="600">{t(CHANGE_KEY[e.type])}</Body>
            {parts.length ? <Body color={iOS.secondaryLabel}>{parts.join(' · ')}</Body> : null}
          </View>
        )
      })}
    </View>
  )
}

export interface MedicationDetailSheetProps {
  med: Medication | null
  onClose: () => void
  /** After a successful save / stop / entered-in-error. */
  onChanged: (message: string) => void
  /** Read only: a caregiver who isn't the Care Admin (File 02). */
  readOnly?: boolean
}

export function MedicationDetailSheet({ med, onClose, onChanged, readOnly = false }: MedicationDetailSheetProps) {
  const [draft, setDraft] = useState<MedicationDraft | null>(null)
  const [editing, setEditing] = useState(false)
  const [changes, setChanges] = useState<MedicationChange[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [stopOpen, setStopOpen] = useState(false)
  const [stopCode, setStopCode] = useState<StopReasonCode>('finished_course')
  const [stopNote, setStopNote] = useState('')
  const [mistakeOpen, setMistakeOpen] = useState(false)

  useEffect(() => {
    if (!med) return
    setDraft(draftFrom(med)); setEditing(false); setError(''); setStopOpen(false); setMistakeOpen(false)
    setStopCode('finished_course'); setStopNote('')
    let alive = true
    fetchChanges(med.patient_id, med.id)
      .then((c) => { if (alive) setChanges(c) })
      .catch((e) => console.warn('[meds] history not loaded:', e?.message))
    return () => { alive = false }
  }, [med])

  if (!med || !draft) return null
  const bucket = courseBucket(med)
  const isPast = bucket === 'past'
  const instr = instructionLabel(med.instructions, medFmt)

  const save = async () => {
    if (!draft.name.trim()) { setError(t('med.nameRequired')); return }
    if (draft.duration_type !== 'as_needed' && !draft.times.length) { setError(t('med.timesRequired')); return }
    setSaving(true); setError('')
    try {
      const { changed } = await updateMedication(med, draft)
      setSaving(false)
      if (changed) onChanged(t('med.scheduleUpdated'))
      else setEditing(false)
    } catch (e) {
      console.warn('[meds] edit failed:', (e as Error)?.message)
      setSaving(false); setError(t('med.saveFailed'))
    }
  }

  const stop = async () => {
    if (stopCode === 'other' && !stopNote.trim()) { setError(t('med.stopNoteRequired')); return }
    setSaving(true); setError('')
    try {
      await stopMedication(med, encodeStopReason(stopCode, stopNote))
      setSaving(false); setStopOpen(false)
      onChanged(t('med.scheduleUpdated'))
    } catch (e) {
      console.warn('[meds] stop failed:', (e as Error)?.message)
      setSaving(false); setError(t('med.saveFailed'))
    }
  }

  const mistake = async () => {
    setSaving(true); setError('')
    try {
      await markEnteredInError(med)
      setSaving(false); setMistakeOpen(false)
      onChanged(t('med.removedMistake'))
    } catch (e) {
      console.warn('[meds] entered-in-error failed:', (e as Error)?.message)
      setSaving(false); setError(t('med.saveFailed'))
    }
  }

  return (
    <FullScreenDialog open={!!med} onClose={onClose} title={med.name}>
      <View style={styles.body}>
        {!editing ? (
          <>
            <Headline>{medTitle(med)}</Headline>
            <Body color={iOS.secondaryLabel} style={{ marginTop: 4 }}>{scheduleLabel(med, medFmt)}</Body>
            <Body color={iOS.secondaryLabel}>{durationLabel(med, medFmt)}{' · '}{courseDates(med, medFmt)}</Body>
            {instr ? <Body color={iOS.secondaryLabel}>{instr}</Body> : null}
            {med.is_critical ? (
              <View style={styles.inline}>
                <Ionicons name="alert-circle-outline" size={18} color={iOS.secondaryLabel} />
                <View style={{ width: 6 }} />
                <Footnote color={iOS.secondaryLabel}>{t('med.criticalLabel')}</Footnote>
              </View>
            ) : null}
            {isPast ? (
              <View style={styles.pastBox}>
                <Body weight="600">{med.status === 'stopped' ? t('med.statusStopped') : t('med.statusCompleted')}</Body>
                {med.stop_reason ? <Body color={iOS.secondaryLabel}>{stopReasonLabel(med.stop_reason, medFmt)}</Body> : null}
              </View>
            ) : readOnly ? null : (
              <Button variant="gray" icon="pencil" onPress={() => { setDraft(draftFrom(med)); setEditing(true) }} className="mt-4 self-start">
                {t('med.edit')}
              </Button>
            )}
          </>
        ) : (
          <>
            <MedicationForm draft={draft} onChange={setDraft} showName />
            <Footnote color={iOS.secondaryLabel} style={{ marginTop: 12 }}>{t('med.editHistoryNote')}</Footnote>
            {error ? <Body style={{ marginTop: 8 }}>{error}</Body> : null}
            <View style={styles.actions}>
              <Button variant="gray" onPress={() => { setEditing(false); setError('') }} className="flex-grow">{t('med.cancel')}</Button>
              <Button onPress={save} loading={saving} className="flex-grow">{t('med.saveChanges')}</Button>
            </View>
          </>
        )}

        <View style={styles.section}>
          <AppText variant="footnote" color={iOS.secondaryLabel} style={styles.sectionLabel}>{t('med.doseHistory').toUpperCase()}</AppText>
          <DoseHistoryList entries={doseHistory(changes)} />
        </View>

        {!isPast && !editing && !readOnly ? (
          <View style={[styles.section, { gap: 8 }]}>
            <Button variant="gray" onPress={() => { setError(''); setStopOpen(true) }} fullWidth>{t('med.stopMedication')}</Button>
            <Button variant="plain" onPress={() => { setError(''); setMistakeOpen(true) }} fullWidth>{t('med.enteredByMistake')}</Button>
          </View>
        ) : null}
      </View>

      <MedDialog
        open={stopOpen}
        onClose={() => setStopOpen(false)}
        title={t('med.stopTitle')}
        body={t('med.stopBody', { name: med.name })}
        actions={[
          { label: t('med.cancel'), variant: 'gray', onPress: () => setStopOpen(false) },
          { label: t('med.stopConfirm'), onPress: stop, loading: saving },
        ]}
      >
        <ChoiceChips<StopReasonCode>
          accessibilityLabel={t('med.stopReasonLabel')}
          value={stopCode}
          onChange={setStopCode}
          options={STOP_REASONS.map((c) => ({ value: c, label: stopReasonLabel(c, medFmt) ?? c }))}
        />
        {stopCode === 'other' ? (
          <Input label={t('med.stopNote')} value={stopNote} onChangeText={setStopNote} className="mt-3" placeholder={t('med.stopNotePlaceholder')} />
        ) : null}
        {error ? <Footnote style={{ marginTop: 8 }}>{error}</Footnote> : null}
      </MedDialog>

      <MedDialog
        open={mistakeOpen}
        onClose={() => setMistakeOpen(false)}
        title={t('med.mistakeTitle')}
        body={t('med.mistakeBody', { name: med.name })}
        actions={[
          { label: t('med.cancel'), variant: 'gray', onPress: () => setMistakeOpen(false) },
          { label: t('med.mistakeConfirm'), variant: 'filled', onPress: mistake, loading: saving },
        ]}
      >
        {error ? <Footnote>{error}</Footnote> : null}
      </MedDialog>
    </FullScreenDialog>
  )
}

const styles = StyleSheet.create({
  body: { padding: 16, paddingBottom: 48 },
  inline: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  pastBox: { marginTop: 12, padding: 12, borderRadius: 14, backgroundColor: iOS.fillSecondary },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 },
  section: { marginTop: 28 },
  sectionLabel: { letterSpacing: 0.5, marginBottom: 8 },
  histRow: { paddingVertical: 10 },
  sep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
})

export default MedicationDetailSheet
