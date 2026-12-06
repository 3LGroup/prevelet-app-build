/**
 * Add medication (File 04 §03): search (predictive, local) or scan the
 * package → fill the details → "Confirm medication details" → the person
 * explicitly taps "Confirm & save". Nothing is saved before that. A scan
 * only FILLS candidate fields; manual entry is always available.
 */
import React, { useMemo, useState } from 'react'
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Body, Button, Footnote, FullScreenDialog, Headline, Input, ListSection, Row, iOS } from '../ui'
import { TOUCH } from '../../constants/design'
import { t, fmtClock, fmtDate } from '../../lib/i18n'
import { parseDateKey } from '../../lib/dates'
import { extractMedicationFromImage, pickImage, requestImagePermissions } from '../../lib/prescription-extractor'
import { looksIncomplete, substancesFor, suggestMedications, type Suggestion } from '../../lib/meds/knowledge'
import { courseLengthDays, normaliseTimes, type MedicationDraft } from '../../lib/meds/courses'
import { instructionLabel } from '../../lib/meds/format'
import { medFmt } from '../../lib/meds/fmt'
import { createMedication } from '../../lib/meds/api'
import type { Medication, MedicationInstructions } from '../../types/database'
import { MedicationForm, emptyDraft } from './MedicationForm'
import { PickerSheet, type PickerItem } from '../ui/PickerSheet'
import { MEDICINE_NAMES } from '../../lib/meds/catalog'

// The long list (founder, 25 Nov 2026), A to Z, once.
const MEDICINE_ITEMS: PickerItem[] = [...MEDICINE_NAMES]
  .sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }))
  .map((name) => ({ key: name, label: name }))

export interface AddMedicationSheetProps {
  open: boolean
  /** Not needed when onCollect is given (onboarding: saved at the end). */
  patientId?: string
  onClose: () => void
  /** After "Confirm & save" succeeded. */
  onSaved?: (med: Medication) => void
  /** Onboarding: hand the checked draft back instead of saving it now. */
  onCollect?: (draft: MedicationDraft, source: 'manual' | 'search' | 'scan') => void
}

/** A review line: the schedule in 12-hour times, or "As needed". */
export function draftSchedule(d: MedicationDraft): string {
  if (d.duration_type === 'as_needed') return t('med.asNeeded')
  return d.times.length ? normaliseTimes(d.times).map(fmtClock).join(', ') : t('med.noTimes')
}

export function draftDuration(d: MedicationDraft): string {
  if (d.duration_type === 'as_needed') return t('med.asNeeded')
  if (d.duration_type === 'temporary' && d.end_date) {
    return t('med.temporaryUntil', {
      date: fmtDate(parseDateKey(d.end_date), { day: 'numeric', month: 'short', year: 'numeric' }),
      days: courseLengthDays(d.start_date, d.end_date),
    })
  }
  return t('med.durationOngoing')
}

export function AddMedicationSheet({ open, patientId, onClose, onSaved, onCollect }: AddMedicationSheetProps) {
  const [step, setStep] = useState<'entry' | 'review'>('entry')
  const [draft, setDraft] = useState<MedicationDraft>(emptyDraft)
  const [source, setSource] = useState<'manual' | 'search' | 'scan'>('manual')
  const [picked, setPicked] = useState<string | null>(null)
  const [errors, setErrors] = useState<Partial<Record<'name' | 'times', string>>>({})
  const [scanning, setScanning] = useState(false)
  const [scanNote, setScanNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [listOpen, setListOpen] = useState(false)

  const suggestions: Suggestion[] = useMemo(
    () => (picked === draft.name ? [] : suggestMedications(draft.name)),
    [draft.name, picked],
  )
  const uncertain = draft.name.trim().length > 0 && looksIncomplete(draft.name)
  const recognised = substancesFor(draft.name).length > 0

  const reset = () => {
    setStep('entry'); setDraft(emptyDraft()); setSource('manual'); setPicked(null); setErrors({})
    setScanNote(''); setSaving(false); setSaveError('')
  }
  const close = () => { reset(); onClose() }

  const scan = async () => {
    setScanNote('')
    const allowed = await requestImagePermissions()
    if (!allowed) { setScanNote(t('med.scanPermission')); return }
    setScanning(true)
    try {
      const image = await pickImage(Platform.OS !== 'web')
      if (!image) return
      const result = await extractMedicationFromImage(image)
      const m = result.success ? result.medications[0] : null
      if (!m) { setScanNote(t('med.scanUnavailable')); return }
      // Candidate fields only — the person reviews and confirms every one.
      setDraft((d) => ({
        ...d,
        name: m.name || d.name,
        dosage: m.dosage || d.dosage,
        times: m.frequency === 'as_needed' ? [] : (m.times.length ? normaliseTimes(m.times) : d.times),
        duration_type: m.frequency === 'as_needed' ? 'as_needed' : d.duration_type,
      }))
      setPicked(m.name)
      setSource('scan')
      setScanNote(t('med.scanFilled'))
    } catch {
      setScanNote(t('med.scanUnavailable'))
    } finally {
      setScanning(false)
    }
  }

  const toReview = () => {
    const e: typeof errors = {}
    if (!draft.name.trim()) e.name = t('med.nameRequired')
    if (draft.duration_type !== 'as_needed' && !draft.times.length) e.times = t('med.timesRequired')
    setErrors(e)
    if (Object.keys(e).length) return
    setStep('review')
  }

  const save = async () => {
    if (onCollect) { onCollect(draft, source); reset(); return }
    if (!patientId) return
    setSaving(true)
    setSaveError('')
    try {
      const med = await createMedication(patientId, draft, source)
      reset()
      onSaved?.(med)
    } catch (err) {
      console.warn('[meds] add failed:', (err as Error)?.message)
      setSaveError(t('med.saveFailed'))
      setSaving(false)
    }
  }

  return (
    <FullScreenDialog open={open} onClose={close} title={step === 'entry' ? t('med.addMedication') : t('med.confirmDetails')}>
      <View style={styles.body}>
        {step === 'entry' ? (
          <>
            <Input
              label={t('med.searchLabel')}
              placeholder={t('med.searchPlaceholder')}
              leftIcon="search"
              value={draft.name}
              onChangeText={(v) => { setDraft((d) => ({ ...d, name: v })); if (source === 'search') setSource('manual'); setPicked(null); setErrors((x) => ({ ...x, name: undefined })) }}
              error={errors.name}
              autoCapitalize="words"
              autoCorrect={false}
              accessibilityLabel={t('med.searchLabel')}
            />
            {suggestions.length ? (
              <View style={styles.suggestions} accessibilityRole="list">
                {suggestions.map((s, i) => (
                  <Pressable
                    key={s.name}
                    onPress={() => { setDraft((d) => ({ ...d, name: s.name })); setPicked(s.name); setSource('search') }}
                    accessibilityRole="button"
                    accessibilityLabel={s.generic ? `${s.name}, ${s.generic}` : s.name}
                    style={[styles.suggestion, i > 0 ? styles.sugSep : null]}
                  >
                    <Ionicons name="medical-outline" size={18} color={iOS.secondaryLabel} />
                    <View style={{ width: 10 }} />
                    <Body style={{ flex: 1 }}>{s.name}{s.generic ? <Body color={iOS.secondaryLabel}>{`  ·  ${s.generic}`}</Body> : null}</Body>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <Button variant="plain" size="sm" icon="list.bullet" onPress={() => setListOpen(true)} className="self-start mt-2">
              {t('med.chooseFromList')}
            </Button>
            <PickerSheet
              visible={listOpen}
              title={t('med.listTitle')}
              items={MEDICINE_ITEMS}
              searchPlaceholder={t('med.searchLabel')}
              onClose={() => setListOpen(false)}
              onPick={(item) => {
                setDraft((d) => ({ ...d, name: item.label })); setPicked(item.label); setSource('search')
                setErrors((x) => ({ ...x, name: undefined })); setListOpen(false)
              }}
            />
            <Footnote color={iOS.secondaryLabel} style={{ marginTop: 6 }}>{t('med.manualHelp')}</Footnote>
            {uncertain ? (
              <View style={styles.note} accessibilityLiveRegion="polite">
                <Ionicons name="information-circle-outline" size={20} color={iOS.secondaryLabel} />
                <View style={{ width: 8 }} />
                <Body style={{ flex: 1 }}>{t('med.confirmInfo')}</Body>
              </View>
            ) : null}

            <View style={{ marginTop: 16 }}>
              {scanning ? (
                <View style={styles.scanning}>
                  <ActivityIndicator color={iOS.label} />
                  <View style={{ width: 10 }} />
                  <Body>{t('med.scanReading')}</Body>
                </View>
              ) : (
                <Button variant="glass" icon="camera" onPress={scan} fullWidth accessibilityHint={t('med.scanHint')}>
                  {t('med.scanPackage')}
                </Button>
              )}
              {scanNote ? <Body color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{scanNote}</Body> : null}
            </View>

            <View style={styles.divider} />
            <MedicationForm draft={draft} onChange={setDraft} errors={errors} />
            <Button onPress={toReview} size="lg" fullWidth className="mt-6">{t('med.continue')}</Button>
          </>
        ) : (
          <>
            <Headline accessibilityRole="header">{t('med.confirmDetails')}</Headline>
            <Footnote color={iOS.secondaryLabel} style={{ marginTop: 4, marginBottom: 12 }}>{t('med.confirmDetailsHelp')}</Footnote>
            <ListSection>
              <Row label={t('med.reviewName')} subtitle={draft.name.trim()} />
              <Row label={t('med.doseLabel')} subtitle={draft.dosage.trim() || t('med.notGiven')} />
              <Row label={t('med.reviewSchedule')} subtitle={draftSchedule(draft)} />
              <Row label={t('med.startDate')} subtitle={fmtDate(parseDateKey(draft.start_date), { day: 'numeric', month: 'long', year: 'numeric' })} />
              <Row label={t('med.durationLabel')} subtitle={draftDuration(draft)} />
              <Row label={t('med.instructionsLabel')} subtitle={instructionLabel(draft.instructions as MedicationInstructions, medFmt) ?? t('med.instrChipNone')} />
              {draft.is_critical ? <Row label={t('med.criticalLabel')} subtitle={t('med.yes')} /> : null}
            </ListSection>
            {!recognised ? <Footnote color={iOS.secondaryLabel} style={{ marginTop: 10 }}>{t('med.confirmInfo')}</Footnote> : null}
            {saveError ? <Body style={{ marginTop: 12 }}>{saveError}</Body> : null}
            <View style={styles.reviewActions}>
              <Button variant="gray" onPress={() => setStep('entry')} className="flex-grow">{t('med.edit')}</Button>
              <Button onPress={save} loading={saving} className="flex-grow">{t('med.confirmSave')}</Button>
            </View>
          </>
        )}
      </View>
    </FullScreenDialog>
  )
}

const styles = StyleSheet.create({
  body: { padding: 16, paddingBottom: 48 },
  suggestions: { marginTop: 8, borderRadius: 14, backgroundColor: iOS.cardRaised, overflow: 'hidden' },
  suggestion: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH.min, paddingHorizontal: 12, paddingVertical: 8 },
  sugSep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  note: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 10, padding: 10, borderRadius: 14, backgroundColor: iOS.fillSecondary },
  scanning: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH.min, justifyContent: 'center' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: iOS.separator, marginVertical: 20 },
  reviewActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 20 },
})

export default AddMedicationSheet
