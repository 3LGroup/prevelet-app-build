/**
 * Today's history (the chevron on the Home card): every scheduled dose of
 * the day with its scheduled time, actual time, state (label + icon, never
 * colour alone) and actor when it wasn't the patient — plus today's PRN and
 * additional doses. Unconfirmed doses never silently disappear.
 *
 * Saved entries are locked: "Correct" (or a long press) opens a correction
 * that needs a reason and leaves an immutable audit row.
 */
import React, { useMemo, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { AppText, Footnote, Input, iOS } from '../ui'
import { TOUCH } from '../../constants/design'
import { t } from '../../lib/i18n'
import { useAuthStore } from '../../stores/authStore'
import { dayHistory, type HistoryEntry } from '../../lib/meds/doses'
import { actorLine, historyStateLabel, historyTimes, medTitle } from '../../lib/meds/format'
import { medFmt } from '../../lib/meds/fmt'
import { correctLog } from '../../lib/meds/api'
import type { Medication, MedicationLog } from '../../types/database'
import { ChoiceChips, IntakeTimePicker, MedDialog, STATE_GLYPH } from './ui'

export function HistoryRow({ entry, viewerId, onCorrect }: { entry: HistoryEntry; viewerId: string | null; onCorrect?: (e: HistoryEntry) => void }) {
  const glyph = entry.kind === 'scheduled' ? STATE_GLYPH[entry.state] : STATE_GLYPH.prn
  const stateLabel = historyStateLabel(entry.kind, entry.state, medFmt)
  const times = entry.kind === 'scheduled'
    ? historyTimes(entry.scheduled, entry.actual, entry.state, medFmt)
    : entry.actual ? t('med.takenAt', { time: medFmt.time(entry.actual) }) : ''
  const actor = actorLine(entry.log, viewerId, medFmt)
  const correctable = !!entry.log && !entry.log.id.startsWith('local:') && !!onCorrect
  const label = [medTitle(entry.medication), stateLabel, times, actor, entry.log?.corrected ? t('med.corrected') : null].filter(Boolean).join('. ')
  return (
    <Pressable
      onLongPress={correctable ? () => onCorrect!(entry) : undefined}
      accessible
      accessibilityLabel={label}
      accessibilityActions={correctable ? [{ name: 'activate', label: t('med.correct') }] : undefined}
      onAccessibilityAction={correctable ? () => onCorrect!(entry) : undefined}
      style={styles.row}
    >
      <Ionicons name={glyph.icon} size={22} color={glyph.color} style={{ marginTop: 1 }} />
      <View style={{ width: 10 }} />
      <View style={{ flex: 1 }}>
        <AppText variant="body" weight="600">{medTitle(entry.medication)}</AppText>
        {times ? <Footnote color={iOS.secondaryLabel}>{times}</Footnote> : null}
        <Footnote color={iOS.label}>
          {[stateLabel, actor, entry.log?.corrected ? t('med.corrected') : null].filter(Boolean).join(' · ')}
        </Footnote>
      </View>
      {correctable ? (
        <Pressable onPress={() => onCorrect!(entry)} accessibilityRole="button" accessibilityLabel={t('med.correctA11y', { name: entry.medication.name })}
          hitSlop={4} style={styles.correct}>
          <AppText variant="subhead" weight="600" color={iOS.link}>{t('med.correct')}</AppText>
        </Pressable>
      ) : null}
    </Pressable>
  )
}

export function TodayHistory({ meds, logs, now, timeZone, onCorrected }: {
  meds: Medication[]
  logs: MedicationLog[]
  now: Date
  /** The patient's zone — "today" is the patient's today. */
  timeZone?: string
  onCorrected: (log: MedicationLog) => void
}) {
  const viewerId = useAuthStore((s) => s.profile?.id ?? null)
  const entries = useMemo(() => dayHistory(meds, logs, now, now, timeZone), [meds, logs, now, timeZone])
  const [editing, setEditing] = useState<HistoryEntry | null>(null)

  if (!entries.length) return <Footnote color={iOS.secondaryLabel} style={{ paddingVertical: 8 }}>{t('med.historyEmpty')}</Footnote>
  return (
    <View>
      {entries.map((e, i) => (
        <View key={e.key}>
          {i > 0 ? <View style={styles.sep} /> : null}
          <HistoryRow entry={e} viewerId={viewerId} onCorrect={setEditing} />
        </View>
      ))}
      <CorrectionDialog entry={editing} onClose={() => setEditing(null)} onSaved={(log) => { setEditing(null); onCorrected(log) }} />
    </View>
  )
}

/** Correct a saved dose: new state + time, a required reason, and an audit row. */
export function CorrectionDialog({ entry, onClose, onSaved }: {
  entry: HistoryEntry | null
  onClose: () => void
  onSaved: (log: MedicationLog) => void
}) {
  const log = entry?.log
  const [status, setStatus] = useState<'taken' | 'skipped'>('taken')
  const [takenAt, setTakenAt] = useState<Date>(new Date())
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [seenId, setSeenId] = useState<string | null>(null)
  // Reset the form each time a different record opens.
  if (log && log.id !== seenId) {
    setSeenId(log.id)
    setStatus(log.status === 'skipped' ? 'skipped' : 'taken')
    setTakenAt(log.taken_at ? new Date(log.taken_at) : entry?.scheduled ?? new Date())
    setReason('')
    setError('')
  }
  const save = async () => {
    if (!log) return
    if (!reason.trim()) { setError(t('med.correctionReasonRequired')); return }
    setSaving(true)
    const res = await correctLog(log, { status, takenAt: status === 'taken' ? takenAt : null }, reason)
    setSaving(false)
    if (res.ok) onSaved(res.log)
    else setError(t('med.saveFailed'))
  }
  const isPrn = !!log?.is_prn
  return (
    <MedDialog
      open={!!entry && !!log}
      onClose={onClose}
      title={t('med.correctionTitle')}
      body={entry ? t('med.correctionBody', { name: medTitle(entry.medication) }) : undefined}
      actions={[
        { label: t('med.cancel'), variant: 'gray', onPress: onClose },
        { label: t('med.saveCorrection'), onPress: save, loading: saving, disabled: !reason.trim() },
      ]}
    >
      {!isPrn ? (
        <ChoiceChips
          accessibilityLabel={t('med.correctionStatus')}
          value={status}
          onChange={setStatus}
          options={[{ value: 'taken', label: t('med.taken') }, { value: 'skipped', label: t('med.skipped') }]}
        />
      ) : null}
      {status === 'taken' ? (
        <View style={{ marginTop: 12 }}>
          <IntakeTimePicker label={t('med.actualTime')} value={takenAt} onChange={setTakenAt} />
        </View>
      ) : null}
      <Input
        label={t('med.correctionReason')}
        placeholder={t('med.correctionReasonPlaceholder')}
        value={reason}
        onChangeText={(v) => { setReason(v); if (error) setError('') }}
        error={error || undefined}
        helperText={t('med.correctionKept')}
        className="mt-4"
      />
    </MedDialog>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 10, minHeight: TOUCH.min },
  correct: { minHeight: TOUCH.min, minWidth: TOUCH.min, justifyContent: 'center', alignItems: 'flex-end' },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: iOS.separator, marginStart: 32 },
})

export default TodayHistory
