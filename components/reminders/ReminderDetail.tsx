/**
 * One reminder (File 04 §11): what it is, when, where its schedule came from
 * ("Created by you" / "Added by Sara" / "Based on reviewed guidance"), and
 * what can be done with it — I've booked it, Upload your results, Mark as
 * done, Remind me later, notifications on/off, Edit, Delete.
 *
 * Three modes on one screen: view, edit (the same form as Add) and book
 * ("I've booked it": the appointment date and time ONLY — never the test name
 * again). The patient and their caregivers manage it alike (shared RLS).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { View, Switch, ActivityIndicator, Platform, StyleSheet } from 'react-native'
import { Card, Button, ListSection, Row, AppText, BarButton, iOS } from '../ui'
import type { Reminder } from '../../types/database'
import { t } from '../../lib/i18n'
import { theme } from '../../lib/theme'
import { goBack } from '../../lib/nav'
import { useAuthStore } from '../../stores/authStore'
import { useActiveRole } from '../../lib/role'
import { useCanEditCare } from '../../hooks/useCanEditCare'
import { useSettingsStore } from '../../stores/settingsStore'
import { LAYOUT } from '../../constants/design'
import { addDays } from '../../lib/dates'
import {
  fetchReminder, updateReminder, bookReminder, deleteReminder, setReminderEnabled, refreshReminderNotifications, recordAttendance,
} from '../../lib/reminders/api'
import {
  phaseOf, appointmentAt, canSnooze, snoozeUntil, atHour, REMINDER_RULES, type ReminderPhase,
} from '../../lib/reminders/rules'
import {
  displayTitle, kindLabel, statusLabel, sourceLabel, authorLabel, fullWhen, fullDate, intervalLabel, repeatLabel, whenLabel,
} from '../../lib/reminders/format'
import { labTest } from '../../lib/reminders/labCatalog'
import { loadSnoozes, activeSnooze, setSnooze } from '../../lib/reminders/storage'
import { PushedScreen } from './PushedScreen'
import { ReminderForm, BookingForm } from './ReminderForm'
import { IntervalInfo } from './IntervalInfo'
import { Hint, InlineError } from './Parts'
import { confirmAction, showError } from './alerts'
import { markReminderDone } from './complete'
import { REMINDERS_TAB, openLabResults } from './routes'

type Mode = 'view' | 'edit' | 'book'

/** Where the booking form starts: the booked time, else the due day (if ahead) at 9:00, else tomorrow. */
function bookingStart(r: Reminder, now: Date): Date {
  const appt = appointmentAt(r)
  if (appt) return appt
  const due = r.due_at ? new Date(r.due_at) : null
  if (due && due.getTime() > now.getTime()) return atHour(due, REMINDER_RULES.promptHour)
  return atHour(addDays(now, 1), REMINDER_RULES.promptHour)
}

export function ReminderDetail({ id }: { id: string | undefined }) {
  const myId = useAuthStore((s) => s.profile?.id ?? null)
  const actorRole = useActiveRole() === 'caregiver' ? 'caregiver' : 'patient'
  const notifPush = useSettingsStore((s) => s.notifPush)
  const [r, setR] = useState<Reminder | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading')
  const [mode, setMode] = useState<Mode>('view')
  const [snoozed, setSnoozed] = useState<Date | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  // Changing or deleting: the person, or the Care Admin and caregivers they allow
  // (founder, 24 Nov 2026). Done, attendance and snooze stay open to everyone.
  const canEdit = useCanEditCare(r?.patient_id ?? null, actorRole) === true
  const [info, setInfo] = useState(false)

  const load = useCallback(async () => {
    if (!id) { setState('missing'); return }
    const res = await fetchReminder(id)
    if (!res.ok) { setState('error'); return }
    if (!res.data) { setState('missing'); return }
    setR(res.data)
    setSnoozed(activeSnooze(await loadSnoozes(), res.data))
    setState('ready')
  }, [id])

  useEffect(() => { void load() }, [load])

  const now = new Date()
  const phase: ReminderPhase | null = r ? phaseOf(r, now) : null
  const active = r?.status === 'active'

  // ── The navigation bar: identity-stable options (see components/ui/Screen) ──
  const modeRef = useRef(setMode)
  modeRef.current = setMode
  const title = mode === 'edit' ? t('rem.editTitle') : mode === 'book' ? t('rem.bookTitle') : r ? kindLabel(r.kind) : t('rem.title')
  const headerRight = useMemo(() => {
    if (mode !== 'view') {
      return <BarButton label={t('rem.cancel')} onPress={() => modeRef.current('view')} accessibilityLabel={t('rem.cancel')} />
    }
    if (active && canEdit) {
      return <BarButton label={t('rem.edit')} onPress={() => modeRef.current('edit')} accessibilityLabel={t('rem.editA11y')} />
    }
    return null
  }, [mode, active, canEdit])
  const options = useMemo(
    () => ({ title, headerRight: headerRight ? () => headerRight : undefined }),
    [title, headerRight],
  )

  if (state !== 'ready' || !r || !phase) {
    return (
      <PushedScreen options={options}>
        {state === 'loading' ? (
          <ActivityIndicator style={{ marginTop: 32 }} color={iOS.secondaryLabel} accessibilityLabel={t('rem.loading')} />
        ) : (
          <Card style={{ marginTop: 8 }}>
            <InlineError message={t(state === 'missing' ? 'rem.err.notFound' : 'rem.err.loadOne')} />
            <Button variant="tinted" onPress={() => { if (state === 'error') { setState('loading'); void load() } else goBack(REMINDERS_TAB) }} fullWidth>
              {state === 'error' ? t('rem.retry') : t('rem.backToList')}
            </Button>
          </Card>
        )}
      </PushedScreen>
    )
  }

  // ── Edit / book ───────────────────────────────────────────────────────────

  if (mode === 'edit') {
    return (
      <PushedScreen options={options}>
        <ReminderForm
          kind={r.kind}
          initial={r}
          actorRole={actorRole}
          submitLabel={t('rem.saveChanges')}
          onSubmit={async (draft) => {
            const res = await updateReminder(r, draft)
            if (!res.ok) { showError('rem.err.save'); return false }
            setR(res.data)
            setSnoozed(activeSnooze(await loadSnoozes(), res.data))
            setMode('view')
            return true
          }}
        />
      </PushedScreen>
    )
  }

  if (mode === 'book') {
    return (
      <PushedScreen options={options}>
        <BookingForm
          initial={bookingStart(r, now)}
          allowPast={r.kind === 'lab'}
          onSubmit={async (at) => {
            const res = await bookReminder(r, at)
            if (!res.ok) { showError('rem.err.save'); return false }
            setR(res.data)
            setSnoozed(null)
            setMode('view')
            return true
          }}
        />
      </PushedScreen>
    )
  }

  // ── View ──────────────────────────────────────────────────────────────────

  const appt = appointmentAt(r)
  const due = r.due_at ? new Date(r.due_at) : null
  const test = r.kind === 'lab' ? labTest(r.test_code) : undefined
  const source = sourceLabel(r)

  const facts: { label: string; value: string }[] = []
  if (r.kind === 'appointment') {
    if (appt) facts.push({ label: t('rem.detail.when'), value: fullWhen(appt) })
    else if (due) facts.push({ label: t('rem.detail.bookOn'), value: fullDate(due) })
  } else if (r.kind === 'lab') {
    if (appt) facts.push({ label: t('rem.detail.appointment'), value: fullWhen(appt) })
    if (due) facts.push({ label: t('rem.detail.due'), value: fullDate(due) })
    if (r.interval_months) facts.push({ label: t('rem.detail.interval'), value: intervalLabel(r.interval_months) })
  } else {
    if (due) facts.push({ label: t('rem.detail.when'), value: fullWhen(due) })
    facts.push({ label: t('rem.detail.repeat'), value: repeatLabel(r.repeat) })
  }
  if (r.location) facts.push({ label: t('rem.detail.location'), value: r.location })
  if (r.notes) facts.push({ label: t('rem.detail.notes'), value: r.notes })
  if (r.completed_at) facts.push({ label: t('rem.detail.completed'), value: fullDate(new Date(r.completed_at)) })
  if (r.attendance) facts.push({ label: t('rem.detail.attendance'), value: t(`rem.attend.${r.attendance}`) })

  const after = (ok: boolean) => { if (ok) goBack(REMINDERS_TAB) }
  const done = () => markReminderDone(r, after)

  const snooze = async (choice: 'hour' | 'day' | 'week') => {
    const until = snoozeUntil(choice)
    setBusy(`snooze-${choice}`)
    await setSnooze(r, until)
    await refreshReminderNotifications(r.patient_id)
    setSnoozed(until)
    setBusy(null)
  }

  const toggleEnabled = async (enabled: boolean) => {
    setBusy('enabled')
    const res = await setReminderEnabled(r, enabled)
    setBusy(null)
    if (!res.ok) { showError('rem.err.update'); return }
    setR(res.data)
  }

  const remove = () => confirmAction({
    title: t('rem.deleteConfirmTitle'),
    message: t('rem.deleteConfirm'),
    confirmLabel: t('rem.deleteShort'),
    destructive: true,
    onConfirm: async () => {
      setBusy('delete')
      const res = await deleteReminder(r)
      setBusy(null)
      if (!res.ok) { showError('rem.err.delete'); return }
      goBack(REMINDERS_TAB)
    },
  })

  // Snooze is about this phone's notifications; browsers don't schedule them.
  // Appointment notices are server pushes (V1 #7–#9), so they don't snooze here.
  const showSnooze = active && r.enabled && canSnooze(phase) && Platform.OS !== 'web' && r.kind !== 'appointment'

  // V1 push #9: after a booked appointment, ask once whether it was attended.
  const askAttendance = r.kind === 'appointment' && !!appt && appt.getTime() < Date.now() && !r.attendance && r.status === 'active'
  const answer = async (a: 'attended' | 'missed' | 'rescheduled') => {
    setBusy(`attend-${a}`)
    const res = await recordAttendance(r.id, a)
    setBusy(null)
    if (!res.ok) { showError('rem.err.save'); return }
    setR({ ...r, attendance: res.data })
    if (res.data === 'rescheduled') setMode('book')
  }

  return (
    <PushedScreen options={options}>
      <View style={styles.hero}>
        <AppText variant="title2" accessibilityRole="header">{displayTitle(r)}</AppText>
        <AppText variant="callout" color={iOS.secondaryLabel} style={{ marginTop: 2 }}>{statusLabel(phase)}</AppText>
      </View>

      <ListSection>
        {facts.map((f) => (
          <View key={f.label} style={styles.fact} accessible accessibilityLabel={`${f.label}: ${f.value}`}>
            <AppText variant="callout" color={iOS.secondaryLabel}>{f.label}</AppText>
            <AppText variant="body">{f.value}</AppText>
          </View>
        ))}
        <View style={styles.fact}>
          {source ? <AppText variant="body">{source}</AppText> : null}
          <AppText variant={source ? 'callout' : 'body'} color={source ? iOS.secondaryLabel : iOS.label}>{authorLabel(r, myId)}</AppText>
        </View>
        {test ? (
          <Row label={t('rem.labForm.why')} icon="information-circle" onPress={() => setInfo(true)} />
        ) : null}
      </ListSection>

      {askAttendance ? (
        <Card style={styles.section}>
          <AppText variant="body" weight="600" style={{ marginBottom: 12 }}>
            {actorRole === 'caregiver' ? t('rem.attend.questionCg') : t('rem.attend.question')}
          </AppText>
          <View style={styles.actions}>
            <Button onPress={() => { void answer('attended') }} loading={busy === 'attend-attended'} fullWidth>{t('notif.action.attended')}</Button>
            <Button variant="gray" onPress={() => { void answer('missed') }} loading={busy === 'attend-missed'} fullWidth>{t('notif.action.missed')}</Button>
            <Button variant="plain" onPress={() => { void answer('rescheduled') }} loading={busy === 'attend-rescheduled'} fullWidth>{t('notif.action.rescheduled')}</Button>
          </View>
          <Hint style={{ marginTop: 8 }}>{t('rem.attend.rescheduleHint')}</Hint>
        </Card>
      ) : null}

      {active ? <Actions phase={phase} onBook={() => setMode('book')} onDone={done} /> : null}

      {showSnooze ? (
        <View style={styles.section}>
          <ListSection header={t('rem.snooze')}>
            {phase === 'personal'
              ? <Row label={t('rem.snoozeHour')} icon="time" onPress={() => { void snooze('hour') }} accessory="none" />
              : null}
            {phase !== 'personal'
              ? <Row label={t('rem.snoozeDay')} icon="time" onPress={() => { void snooze('day') }} accessory="none" />
              : null}
            {phase !== 'personal'
              ? <Row label={t('rem.snoozeWeek')} icon="calendar" onPress={() => { void snooze('week') }} accessory="none" />
              : null}
          </ListSection>
          {snoozed ? (
            <Hint icon="time-outline" style={styles.foot}>{t('rem.snoozedUntil', { when: whenLabel(snoozed, now) })}</Hint>
          ) : null}
        </View>
      ) : null}

      {active ? (
        <View style={styles.section}>
          <ListSection>
            <View style={styles.switchRow}>
              <AppText variant="body" style={{ flex: 1 }}>{t('rem.notifications')}</AppText>
              <Switch
                value={r.enabled}
                onValueChange={(v) => { void toggleEnabled(v) }}
                disabled={busy === 'enabled'}
                trackColor={{ false: iOS.fill, true: iOS.tint }}
                thumbColor={theme.surface.solid}
                accessibilityLabel={t('rem.notifications')}
              />
            </View>
          </ListSection>
          <Hint style={styles.foot}>{notifPush ? t('rem.notificationsHint') : t('rem.notifPushOff')}</Hint>
        </View>
      ) : null}

      {canEdit ? (
        <View style={styles.section}>
          <Button variant="delete" onPress={remove} loading={busy === 'delete'} fullWidth>{t('rem.delete')}</Button>
        </View>
      ) : null}

      <IntervalInfo code={test?.code ?? null} open={info} onClose={() => setInfo(false)} />
    </PushedScreen>
  )
}

/** The next step this reminder calls for. */
function Actions({ phase, onBook, onDone }: { phase: ReminderPhase; onBook: () => void; onDone: () => void }) {
  switch (phase) {
    case 'lab_due':
    case 'booking_prompt':
      return (
        <View style={styles.actions}>
          <Button onPress={onBook} icon="checkmark" fullWidth>{t('rem.booked')}</Button>
          <Button variant="plain" onPress={onDone} fullWidth>{t('rem.markDone')}</Button>
        </View>
      )
    case 'lab_booked':
      return (
        <View style={styles.actions}>
          <Button variant="tinted" onPress={onBook} fullWidth>{t('rem.changeAppointment')}</Button>
          <Button variant="plain" onPress={onDone} fullWidth>{t('rem.markDone')}</Button>
        </View>
      )
    case 'lab_results':
      return (
        <Card style={styles.section}>
          <Hint icon="document-text-outline" style={{ marginBottom: 14 }}>{t('rem.detail.resultsPrompt')}</Hint>
          <Button onPress={openLabResults} icon="square.and.arrow.up" fullWidth>{t('rem.uploadResults')}</Button>
          <View style={{ height: 8 }} />
          <Button variant="plain" onPress={onDone} fullWidth>{t('rem.markDone')}</Button>
        </Card>
      )
    case 'personal':
    case 'appointment_past':
      return (
        <View style={styles.actions}>
          <Button onPress={onDone} icon="checkmark" fullWidth>{t('rem.markDone')}</Button>
        </View>
      )
    default:
      return null
  }
}

const styles = StyleSheet.create({
  hero: { paddingTop: 4, paddingBottom: 16, paddingHorizontal: 4 },
  fact: { paddingHorizontal: LAYOUT.margin, paddingVertical: 12 },
  section: { marginTop: 24 },
  foot: { marginTop: 8, marginHorizontal: LAYOUT.margin },
  actions: { marginTop: 24, gap: 8 },
  switchRow: {
    minHeight: LAYOUT.rowHeight + 8, flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: LAYOUT.margin, paddingVertical: 8,
  },
})
