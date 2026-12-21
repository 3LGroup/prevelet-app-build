/**
 * The Home medication card (File 04 §04) — also the caregiver's view of the
 * same patient record (functional parity, actor recorded per action).
 *
 *  −30 min  the dose appears ("6:00 AM · Upcoming")
 *  due      Taken / Skipped / Remind me later
 *  +30 min  still unconfirmed → "!" + "Awaiting confirmation" (never "missed")
 *  Taken    records at once, at the time of the tap (founder, 18 Nov 2026: no
 *           double check). A different intake time is corrected in Today's
 *           history. One idempotent medication_logs row; a repeat shows
 *           "This medication has already been recorded."
 *  after    the dose leaves the card; "Medication recorded successfully"
 *  nothing active → "All caught up!" + the next dose; the chevron opens
 *           today's history (available even while doses are active)
 *
 * PRN medications sit in a collapsed "As Needed (n)" section: + Log dose,
 * no reminders, no pending badge, no penalty.
 */
import { V1_SCOPE } from '../../lib/v1Scope'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useRouter } from 'expo-router'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { AppText, Body, Button, Card, Footnote, Headline, Title3, iOS } from '../ui'
import { STATUS, TOUCH } from '../../constants/design'
import { t } from '../../lib/i18n'
import { localDateKey } from '../../lib/dates'
import { recordActivity } from '../../lib/actor'
import { reassessPatient } from '../../lib/clinical-data'
import { useAuthStore } from '../../stores/authStore'
import {
  activeDoses, actualTime, allScheduledTaken, cardDoses, doseState, isCurrent, isPrn, logsOnDay, nextDose,
  type ScheduledDose,
} from '../../lib/meds/doses'
import { actorLine, doseStatusLine, instructionLabel, medTitle, nextDoseLine } from '../../lib/meds/format'
import { medFmt } from '../../lib/meds/fmt'
import {
  fetchPreDoseQuestions, raiseCriticalSkipAlert, recordDose, type DoseWriteResult,
} from '../../lib/meds/api'
import type { Medication, MedicationLog, MedicationQuestion } from '../../types/database'
import { PreDoseQuestionsModal } from '../patient/PreDoseQuestionsModal'
import { MedicationWarnings } from './MedicationWarnings'
import { TodayHistory } from './TodayHistory'
import { HomeSectionTitle } from '../home/HomeSectionTitle'
import { useMedicationData, useNow, type MedicationData } from './useMedicationData'
import { CheckRow, ChoiceChips, Disclosure, IntakeTimePicker, LinkText, MedDialog, afterModal, useToast } from './ui'

export interface HomeMedicationCardProps {
  patientId: string
  /** The patient's preferred name — the caregiver question and the encouragement use it. */
  patientPreferredName?: string | null
  viewer: 'patient' | 'caregiver'
  /** After any write by this card. */
  onChanged?: () => void
  /**
   * Medication data loaded or changed (load, realtime, writes). The
   * patient's Home uses it for the optional dose-due visual alert.
   */
  onData?: (meds: Medication[], logs: MedicationLog[], timeZone?: string) => void
  /** Show the "Manage" link (default true; off on My Medications itself). */
  showManage?: boolean
  /** Show knowledge banners on the card (default true). */
  showKnowledge?: boolean
  /** Use a parent's already-loaded data instead of loading again. */
  data?: MedicationData
  /** Override where "Manage" / "Add medication" go (default /medications, /medications?add=1). */
  onManage?: () => void
  onAdd?: () => void
  /** May add medicines here (false for a caregiver who isn't the Care Admin). Default true. */
  canEdit?: boolean
  /**
   * Individual Home (founder's handoff, 15 Nov 2026): an 18 pt section heading
   * that opens and closes the card. It opens by itself while a dose is pending;
   * once the person opens or closes it, their choice stands.
   */
  collapsible?: boolean
}

type Action =
  | { type: 'confirm'; dose: ScheduledDose }
  | { type: 'skip'; dose: ScheduledDose }
  | { type: 'prn'; med: Medication }
  | { type: 'duplicate'; med: Medication; existing: MedicationLog | null; additional: (() => Promise<void>) | null }

const ENCOURAGED_KEY = (patientId: string) => `prevelet.med.encouraged.${patientId}`

export function HomeMedicationCard({
  patientId, patientPreferredName, viewer, onChanged, onData, showManage = true, showKnowledge = true, data: external, onManage, onAdd, canEdit = true,
  collapsible = false,
}: HomeMedicationCardProps) {
  const router = useRouter()
  const viewerId = useAuthStore((s) => s.profile?.id ?? null)
  const own = useMedicationData(patientId, { enabled: !external })
  const data = external ?? own
  const now = useNow()
  const toast = useToast()

  const meds = data.meds
  const logs = data.logs
  // Doses run on the PATIENT's clock (T04): a caregiver abroad confirms the same dose.
  const tz = data.timeZone
  const current = useMemo(() => meds.filter((m) => isCurrent(m, now, tz)), [meds, now, tz])
  // Across midnight: a late-yesterday dose awaiting confirmation stays on the card.
  const doses = useMemo(() => cardDoses(meds, logs, now, tz), [meds, logs, now, tz])
  const active = useMemo(() => activeDoses(doses, now), [doses, now])
  const [userOpen, setUserOpen] = useState<boolean | null>(null)
  // Open by default when a dose is due, or when there are no medicines yet (so Add Medication shows).
  const open = !collapsible || (userOpen ?? (active.length > 0 || !meds.length))
  const next = useMemo(() => nextDose(meds, logs, now, tz), [meds, logs, now, tz])
  const prnMeds = useMemo(() => current.filter((m) => isPrn(m)), [current])
  const hasScheduledMeds = current.some((m) => !isPrn(m))

  const [action, setAction] = useState<Action | null>(null)
  const [saving, setSaving] = useState(false)
  const [dialogError, setDialogError] = useState('')
  const [earlier, setEarlier] = useState(false)
  const [intakeAt, setIntakeAt] = useState(() => new Date())
  const [questions, setQuestions] = useState<{ dose: ScheduledDose; qs: MedicationQuestion[] } | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [prnOpen, setPrnOpen] = useState(false)
  const [encourage, setEncourage] = useState(false)

  // Hand the data to Home (dose notifications) whenever it changes.
  const onDataRef = useRef(onData)
  onDataRef.current = onData
  useEffect(() => {
    if (!data.loading && !data.failed) onDataRef.current?.(meds, logs, data.timeZone)
  }, [meds, logs, data.loading, data.failed, data.timeZone])

  // Earned encouragement: once per day, confirmed actions only, the patient's own view.
  const allTaken = useMemo(() => allScheduledTaken(meds, logs, now, tz), [meds, logs, now, tz])
  const checkedDay = useRef<string | null>(null)
  useEffect(() => {
    if (viewer !== 'patient' || !allTaken || encourage) return
    const today = localDateKey(now)
    if (checkedDay.current === today) return
    checkedDay.current = today
    AsyncStorage.getItem(ENCOURAGED_KEY(patientId)).then((seen) => {
      if (seen === today) return
      setEncourage(true)
      AsyncStorage.setItem(ENCOURAGED_KEY(patientId), today).catch(() => {})
    }).catch(() => {})
  }, [viewer, allTaken, patientId, now, encourage])

  const close = () => { setAction(null); setDialogError(''); setSaving(false) }

  const manage = onManage ?? (() => router.push(viewer === 'caregiver' ? `/medications?patientId=${patientId}` as any : '/medications'))
  const add = onAdd ?? (() => router.push(viewer === 'caregiver' ? `/medications?add=1&patientId=${patientId}` as any : '/medications?add=1'))

  /** Shared handling of a write's result. */
  const handle = useCallback(async (res: DoseWriteResult, ctx: {
    med: Medication; doseKey: string | null; scheduled: Date; status: 'taken' | 'skipped'; additional: () => Promise<void>
  }) => {
    if (res.kind === 'saved' || res.kind === 'queued') {
      data.addLocalLog(res.log)
      close()
      if (ctx.status === 'taken') {
        toast.show(res.kind === 'queued' ? t('med.savedOffline') : t('med.recorded'), res.kind === 'queued' ? 'info' : 'success')
        recordActivity(patientId, 'medication_confirmed', {
          medication_id: ctx.med.id, dose_key: ctx.doseKey, scheduled_time: ctx.scheduled.toISOString(), is_prn: !ctx.doseKey,
        })
      } else {
        toast.show(res.kind === 'queued' ? t('med.savedOffline') : t('med.skipRecorded'), 'info')
        recordActivity(patientId, 'medication_skipped', { medication_id: ctx.med.id, dose_key: ctx.doseKey, scheduled_time: ctx.scheduled.toISOString() })
        if (ctx.med.is_critical) raiseCriticalSkipAlert(patientId, ctx.med).catch(() => {})
      }
      // §9.5 recalculation trigger: medication taken / skipped.
      if (res.kind === 'saved') reassessPatient(patientId).catch(() => {})
      onChanged?.()
      return
    }
    if (res.kind === 'duplicate') {
      // Someone (or this device, earlier) already answered this dose: never count it twice.
      data.refresh()
      const canAdd = ctx.status === 'taken' && res.existing?.status === 'taken'
      setSaving(false)
      setDialogError('')
      setAction({ type: 'duplicate', med: ctx.med, existing: res.existing, additional: canAdd ? ctx.additional : null })
      return
    }
    setSaving(false)
    setDialogError(t('med.saveFailed'))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, patientId, onChanged])

  // A second tap while a write is in flight is ignored (the unique index would catch it anyway).
  const inFlight = useRef(false)
  const writeDose = useCallback(async (dose: ScheduledDose, status: 'taken' | 'skipped', takenAt: Date | null, additional = false) => {
    if (inFlight.current) return
    inFlight.current = true
    setSaving(true)
    const res = await recordDose({ patientId, medication: dose.medication, scheduled: dose.scheduled, doseKey: dose.key, status, takenAt, additional })
      .finally(() => { inFlight.current = false })
    await handle(res, {
      med: dose.medication, doseKey: dose.key, scheduled: dose.scheduled, status,
      additional: () => writeDose(dose, status, takenAt, true),
    })
  }, [patientId, handle])

  const writePrn = useCallback(async (med: Medication, takenAt: Date, additional = false) => {
    if (inFlight.current) return
    inFlight.current = true
    setSaving(true)
    const res = await recordDose({ patientId, medication: med, scheduled: takenAt, doseKey: null, status: 'taken', takenAt, isPrn: true, additional })
      .finally(() => { inFlight.current = false })
    await handle(res, { med, doseKey: null, scheduled: takenAt, status: 'taken', additional: () => writePrn(med, takenAt, true) })
  }, [patientId, handle])

  // Taken: pre-dose questions (if a caregiver set any), then recorded at once, now.
  const openConfirm = (dose: ScheduledDose) => {
    setDialogError('')
    writeDose(dose, 'taken', new Date())
  }
  const onTaken = async (dose: ScheduledDose) => {
    const qs = await fetchPreDoseQuestions(dose.medication.id)
    if (qs.length) setQuestions({ dose, qs })
    else openConfirm(dose)
  }

  const openPrn = (med: Medication) => {
    setEarlier(false)
    setIntakeAt(new Date())
    setDialogError('')
    setAction({ type: 'prn', med })
  }
  const savePrn = (med: Medication) => {
    // An as-needed dose is recorded as it is: no four-hour warning (V1 backend spec 3.1).
    writePrn(med, earlier ? intakeAt : new Date())
  }

  // ─── Render ───────────────────────────────────────────────────────────────

  const manageLink = showManage ? <LinkText label={t('med.manage')} accessibilityLabel={t('med.manageA11y')} onPress={manage} /> : null
  const header = collapsible ? (
    <View style={{ marginBottom: open ? 4 : 0 }}>
      <HomeSectionTitle open={open} onToggle={() => setUserOpen(!open)} trailing={manageLink}>{t('med.cardTitle')}</HomeSectionTitle>
    </View>
  ) : (
    <View style={styles.header}>
      <Headline accessibilityRole="header" style={{ flex: 1 }}>{t('med.cardTitle')}</Headline>
      {manageLink}
    </View>
  )

  if (data.loading && !meds.length) {
    return <Card>{header}<Footnote color={iOS.secondaryLabel}>{t('med.loading')}</Footnote></Card>
  }
  if (data.failed && !meds.length) {
    return (
      <Card>
        {header}
        <Body color={iOS.secondaryLabel}>{t('med.loadFailed')}</Body>
        <LinkText label={t('med.retry')} onPress={() => data.refresh()} />
      </Card>
    )
  }
  if (!meds.length) {
    return (
      <Card>
        {header}
        {open ? (
          <View style={styles.empty}>
            <Ionicons name="medical-outline" size={28} color={iOS.tertiaryLabel} />
            <Body style={{ marginTop: 8, textAlign: 'center' }}>{t('med.empty')}</Body>
            {canEdit ? <Button onPress={add} className="mt-4">{t('med.addMedication')}</Button> : null}
          </View>
        ) : null}
      </Card>
    )
  }

  const prnToday = logsOnDay(logs, now, tz).filter((l) => l.is_prn && l.status === 'taken')

  return (
    <Card>
      {header}
      {open ? (<>
      {showKnowledge ? (
        <View style={{ marginBottom: 12 }}>
          {V1_SCOPE.medicationInteractions ? <MedicationWarnings warnings={data.warnings} meds={meds} onChange={data.setWarnings} /> : null}
        </View>
      ) : null}

      {/* Active doses */}
      {active.map((dose, i) => {
        const state = doseState(dose, now)
        const instr = instructionLabel(dose.medication.instructions, medFmt)
        return (
          <View key={dose.key} style={[styles.dose, i > 0 ? styles.doseSep : null]}>
            <View style={styles.doseHead}>
              <View style={{ flex: 1 }}>
                <AppText variant="body" weight="600">{medTitle(dose.medication)}</AppText>
                <Footnote color={iOS.secondaryLabel}>{doseStatusLine(dose, state, medFmt)}</Footnote>
                {instr ? <Footnote color={iOS.secondaryLabel}>{instr}</Footnote> : null}
              </View>
              {state === 'pending' ? (
                <View accessible accessibilityLabel={t('med.statePending')} style={styles.bang}>
                  <Ionicons name="alert-circle" size={24} color={STATUS.elevated} />
                </View>
              ) : null}
            </View>
            <View style={styles.actions}>
              <Button onPress={() => onTaken(dose)} accessibilityLabel={t('med.takenA11y', { name: dose.medication.name })}>
                {t('med.taken')}
              </Button>
              <Button variant="gray" onPress={() => { setDialogError(''); setAction({ type: 'skip', dose }) }}
                accessibilityLabel={t('med.skippedA11y', { name: dose.medication.name })}>
                {t('med.skipped')}
              </Button>
            </View>
          </View>
        )
      })}

      {/* Nothing active */}
      {active.length === 0 ? (
        <View style={{ paddingVertical: 4 }}>
          {hasScheduledMeds ? <Title3>{t('med.allCaughtUp')}</Title3> : null}
          <Body color={iOS.secondaryLabel} style={hasScheduledMeds ? { marginTop: 2 } : undefined}>
            {hasScheduledMeds ? nextDoseLine(next, now, medFmt) : t('med.nothingToday')}
          </Body>
          {encourage && allTaken ? (
            <View style={styles.encourage}>
              <Ionicons name="sparkles-outline" size={18} color={iOS.tint} />
              <View style={{ width: 8 }} />
              <Body style={{ flex: 1 }}>
                {patientPreferredName ? t('med.encouragement', { name: patientPreferredName }) : t('med.encouragementNoName')}
              </Body>
            </View>
          ) : null}
        </View>
      ) : null}

      {toast.node}

      {/* Today's history */}
      <View style={styles.section}>
        <Disclosure label={t('med.todayHistory')} expanded={historyOpen} onToggle={() => setHistoryOpen((v) => !v)} />
        {historyOpen ? (
          <TodayHistory meds={meds} logs={logs} now={now} timeZone={tz} onCorrected={(log) => { data.replaceLog(log); onChanged?.() }} />
        ) : null}
      </View>

      {/* As needed */}
      {prnMeds.length ? (
        <View style={styles.section}>
          <Disclosure
            label={t('med.asNeededSection', { n: prnMeds.length })}
            expanded={prnOpen}
            onToggle={() => setPrnOpen((v) => !v)}
          />
          {prnOpen ? prnMeds.map((m) => {
            const last = prnToday.filter((l) => l.medication_id === m.id).sort((a, b) => (actualTime(b)?.getTime() ?? 0) - (actualTime(a)?.getTime() ?? 0))[0]
            const by = actorLine(last, viewerId, medFmt)
            return (
              <View key={m.id} style={styles.prnRow}>
                <View style={{ flex: 1 }}>
                  <AppText variant="body" weight="600">{medTitle(m)}</AppText>
                  {last ? (
                    <Footnote color={iOS.secondaryLabel}>
                      {[t('med.lastLogged', { time: medFmt.time(actualTime(last)!) }), by].filter(Boolean).join(' · ')}
                    </Footnote>
                  ) : null}
                </View>
                <Button variant="tinted" size="sm" icon="plus" onPress={() => openPrn(m)} accessibilityLabel={t('med.logDoseA11y', { name: m.name })}>
                  {t('med.logDose')}
                </Button>
              </View>
            )
          }) : null}
        </View>
      ) : null}

      </>) : (
        // Closed: one line still says what's next.
        <Footnote color={iOS.secondaryLabel}>{hasScheduledMeds ? nextDoseLine(next, now, medFmt) : t('med.nothingToday')}</Footnote>
      )}

      {/* Dialogs */}
      <PreDoseQuestionsModal
        visible={!!questions}
        medicationName={questions?.dose.medication.name ?? ''}
        patientId={patientId}
        questions={questions?.qs ?? []}
        onProceed={() => { const d = questions!.dose; setQuestions(null); afterModal(() => openConfirm(d)) }}
        onCancel={() => setQuestions(null)}
      />
      <ActionDialog
        action={action}
        viewer={viewer}
        viewerId={viewerId}
        patientName={patientPreferredName ?? null}
        saving={saving}
        error={dialogError}
        earlier={earlier}
        setEarlier={setEarlier}
        intakeAt={intakeAt}
        setIntakeAt={setIntakeAt}
        onClose={close}
        onConfirm={(dose) => writeDose(dose, 'taken', earlier ? intakeAt : new Date())}
        onSkip={(dose) => writeDose(dose, 'skipped', null)}
        onSavePrn={savePrn}
        onAdditional={async (fn) => { await fn() }}
      />
    </Card>
  )
}

/** One dialog, its content switching by action (no modal chaining). */
function ActionDialog(p: {
  action: Action | null
  viewer: 'patient' | 'caregiver'
  viewerId: string | null
  patientName: string | null
  saving: boolean
  error: string
  earlier: boolean
  setEarlier: (v: boolean) => void
  intakeAt: Date
  setIntakeAt: (d: Date) => void
  onClose: () => void
  onConfirm: (dose: ScheduledDose) => void
  onSkip: (dose: ScheduledDose) => void
  onSavePrn: (med: Medication) => void
  onAdditional: (fn: () => Promise<void>) => void
}) {
  const a = p.action
  const cancel = { label: t('med.cancel'), variant: 'gray' as const, onPress: p.onClose }
  const errorNode = p.error ? <Footnote color={iOS.label} style={{ marginTop: 10 }}>{p.error}</Footnote> : null

  if (a?.type === 'confirm') {
    const title = p.viewer === 'caregiver'
      ? (p.patientName ? t('med.confirmQuestionCaregiver', { name: p.patientName }) : t('med.confirmQuestionCaregiverNoName'))
      : t('med.confirmQuestion')
    return (
      <MedDialog
        open
        onClose={p.onClose}
        title={title}
        body={`${medTitle(a.dose.medication)} · ${t('med.scheduledAt', { time: medFmt.time(a.dose.scheduled) })}`}
        actions={[cancel, { label: t('med.yesConfirm'), onPress: () => p.onConfirm(a.dose), loading: p.saving }]}
      >
        <CheckRow
          label={p.viewer === 'caregiver' ? t('med.takenEarlierCaregiver') : t('med.tookEarlier')}
          checked={p.earlier}
          onChange={p.setEarlier}
        />
        {p.earlier ? <IntakeTimePicker label={t('med.actualTime')} value={p.intakeAt} onChange={p.setIntakeAt} /> : null}
        {errorNode}
      </MedDialog>
    )
  }
  if (a?.type === 'skip') {
    return (
      <MedDialog
        open
        onClose={p.onClose}
        title={t('med.skipTitle')}
        body={t('med.skipBody', { med: medTitle(a.dose.medication), time: medFmt.time(a.dose.scheduled) })}
        actions={[cancel, { label: t('med.skipConfirm'), variant: 'filled', onPress: () => p.onSkip(a.dose), loading: p.saving }]}
      >
        {a.dose.medication.is_critical ? <Body color={iOS.secondaryLabel}>{t('med.skipCriticalNote')}</Body> : null}
        {errorNode}
      </MedDialog>
    )
  }
  if (a?.type === 'prn') {
    return (
      <MedDialog
        open
        onClose={p.onClose}
        title={t('med.logDoseTitle')}
        body={medTitle(a.med)}
        actions={[cancel, { label: t('med.save'), onPress: () => p.onSavePrn(a.med), loading: p.saving }]}
      >
        <ChoiceChips
          accessibilityLabel={t('med.whenTaken')}
          value={p.earlier ? 'earlier' : 'now'}
          onChange={(v) => p.setEarlier(v === 'earlier')}
          options={[{ value: 'now', label: t('med.justNow') }, { value: 'earlier', label: t('med.earlier') }]}
        />
        {p.earlier ? <View style={{ marginTop: 12 }}><IntakeTimePicker label={t('med.actualTime')} value={p.intakeAt} onChange={p.setIntakeAt} /></View> : null}
        {errorNode}
      </MedDialog>
    )
  }
  if (a?.type === 'duplicate') {
    const ex = a.existing
    const med = medTitle(a.med)
    const at = ex ? actualTime(ex) : null
    const time = at ? medFmt.time(at) : ''
    let body: string
    if (!ex || !at) body = t('med.dupBodyUnknown', { med })
    else if (ex.status === 'skipped') body = t('med.dupSkippedBody', { med, time })
    else if (ex.actor_id && ex.actor_id === p.viewerId) body = t('med.dupBodyYou', { med, time })
    else if (ex.actor_name) body = t('med.dupBody', { med, name: ex.actor_name, time })
    else body = t('med.dupBodyNoActor', { med, time })
    const additional = a.additional
    return (
      <MedDialog
        open
        onClose={p.onClose}
        title={t('med.dupTitle')}
        body={body}
        actions={additional
          ? [cancel, { label: t('med.yesAdditional'), onPress: () => p.onAdditional(additional), loading: p.saving }]
          : [{ label: t('med.ok'), onPress: p.onClose }]}
      >
        {errorNode}
      </MedDialog>
    )
  }
  return null
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH.min, marginBottom: 4 },
  dose: { paddingVertical: 12 },
  doseSep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  doseHead: { flexDirection: 'row', alignItems: 'flex-start' },
  bang: { minWidth: TOUCH.min, minHeight: TOUCH.min, alignItems: 'center', justifyContent: 'center', marginTop: -8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  section: { marginTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  prnRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, minHeight: TOUCH.min, gap: 8 },
  encourage: { flexDirection: 'row', alignItems: 'center', marginTop: 10, padding: 10, borderRadius: 14, backgroundColor: iOS.fillSecondary },
  empty: { alignItems: 'center', paddingVertical: 16 },
})

export default HomeMedicationCard
