/**
 * Add / edit a reminder — one form per kind (File 04 §11, File 01 §06):
 *
 *  Appointment  title or specialty (free text + quick chips), then EITHER the
 *               booked date + time (reminded the day before) OR "Not booked
 *               yet" with one day to be reminded to book. Location/provider
 *               and notes optional.
 *  Lab test     a test from the File 06 library (or a custom one), the
 *               interval confirmed (6 / 12 / custom months — the person
 *               chooses when the library lists "6 or 12"), optionally the last
 *               test date to place the first due date. Source shown honestly:
 *               "Based on reviewed guidance" only for a library test at a
 *               library interval.
 *  Personal     what to remember, date + time, repeat Never/Daily/Weekly/Monthly.
 *
 * The form only builds a draft; the screen saves it and reports failures.
 */
import React, { useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { Card, Input, Button, Segmented, MenuPicker, ListSection, AppText } from '../ui'
import type { Reminder, ReminderKind, ReminderRepeat } from '../../types/database'
import type { ReminderDraft } from '../../lib/reminders/api'
import { t } from '../../lib/i18n'
import { addDays, addMonths, startOfDay } from '../../lib/dates'
import { LAB_CATALOG, labTest, isGuidanceInterval } from '../../lib/reminders/labCatalog'
import { SPECIALTIES, QUICK_SPECIALTY_COUNT, specialty, specialtyKey } from '../../lib/reminders/specialties'
import { PickerSheet } from '../ui/PickerSheet'
import { REMINDER_RULES, atHour, initialLabDue, appointmentAt } from '../../lib/reminders/rules'
import { intervalLabel, monthsLabel, repeatLabel, fullDate, fullWhen, libraryIntervalText } from '../../lib/reminders/format'
import { DateTimeField } from './DateTimeField'
import { FieldLabel, Hint, InlineError, Chip, OptionRow, IconButton, Separator, KIND_ICON } from './Parts'
import { IntervalInfo } from './IntervalInfo'

const REPEATS: ReminderRepeat[] = ['never', 'daily', 'weekly', 'monthly']
/** Custom intervals offered (the table allows 1–60). */
const CUSTOM_MONTHS = [...Array.from({ length: 24 }, (_, i) => i + 1), 36, 48, 60]
const OTHER = 'other'

type Source = Reminder['source']
const actorSource = (role: 'patient' | 'caregiver'): Source => (role === 'caregiver' ? 'caregiver' : 'user')

export interface ReminderFormProps {
  kind: ReminderKind
  /** Editing: the reminder as saved. */
  initial?: Reminder | null
  /** A library test to preselect (a "Suggested for you" → Remind me). */
  presetTest?: string | null
  actorRole: 'patient' | 'caregiver'
  submitLabel: string
  /** Save the draft; resolve false when it failed (the screen tells the person). */
  onSubmit: (draft: ReminderDraft) => Promise<boolean>
}

export function ReminderForm(props: ReminderFormProps) {
  if (props.kind === 'appointment') return <AppointmentForm {...props} />
  if (props.kind === 'lab') return <LabForm {...props} />
  return <PersonalForm {...props} />
}

// ── Type chooser ────────────────────────────────────────────────────────────

const KINDS: ReminderKind[] = ['appointment', 'lab', 'personal']
const KIND_FORM_KEY: Record<ReminderKind, { title: string; desc: string }> = {
  appointment: { title: 'rem.type.appointment', desc: 'rem.type.appointmentDesc' },
  lab: { title: 'rem.type.lab', desc: 'rem.type.labDesc' },
  personal: { title: 'rem.type.personal', desc: 'rem.type.personalDesc' },
}

export function TypeChooser({ onChoose }: { onChoose: (k: ReminderKind) => void }) {
  return (
    <ListSection header={t('rem.chooseType')}>
      {KINDS.map((k) => (
        <OptionRow
          key={k}
          icon={KIND_ICON[k]}
          label={t(KIND_FORM_KEY[k].title)}
          subtitle={t(KIND_FORM_KEY[k].desc)}
          onPress={() => onChoose(k)}
          accessory="chevron"
          role="button"
        />
      ))}
    </ListSection>
  )
}

/** "Lab test · Change" — the chosen type, with a way back to the chooser. */
export function ChosenType({ kind, onChange }: { kind: ReminderKind; onChange?: () => void }) {
  return (
    <View style={styles.chosen}>
      <AppText variant="headline" style={{ flex: 1 }}>{t(KIND_FORM_KEY[kind].title)}</AppText>
      {onChange ? <Button variant="plain" onPress={onChange} accessibilityLabel={t('rem.changeTypeA11y')}>{t('rem.changeType')}</Button> : null}
    </View>
  )
}

// ── Shared ──────────────────────────────────────────────────────────────────

function Footer({ error, busy, label, onPress }: { error: string | null; busy: boolean; label: string; onPress: () => void }) {
  return (
    <View style={{ marginTop: 20 }}>
      <InlineError message={error} />
      <Button onPress={onPress} loading={busy} size="lg" fullWidth>{label}</Button>
    </View>
  )
}

function useFieldToggle() {
  const [open, setOpen] = useState<string | null>(null)
  return { open, toggle: (id: string) => setOpen((o) => (o === id ? null : id)) }
}

function nextHour(now: Date = new Date()): Date {
  const d = new Date(now)
  d.setMinutes(0, 0, 0)
  d.setHours(d.getHours() + 1)
  return d
}

// ── Appointment ─────────────────────────────────────────────────────────────

function AppointmentForm({ initial, actorRole, submitLabel, onSubmit }: ReminderFormProps) {
  const initSpec = specialty(initial?.specialty)
  const initAppt = initial ? appointmentAt(initial) : null
  const [booked, setBooked] = useState(initial ? !!initAppt : true)
  const [text, setText] = useState(initSpec ? t(specialtyKey(initSpec.code)) : initial?.title ?? '')
  const [spec, setSpec] = useState<string | null>(initSpec?.code ?? null)
  const [specList, setSpecList] = useState(false)
  const [when, setWhen] = useState<Date>(() => initAppt ?? atHour(addDays(new Date(), 1), 10))
  const [bookOn, setBookOn] = useState<Date>(() =>
    initial && !initAppt && initial.due_at ? new Date(initial.due_at) : atHour(addMonths(new Date(), 1), REMINDER_RULES.promptHour))
  const [location, setLocation] = useState(initial?.location ?? '')
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { open, toggle } = useFieldToggle()

  const pickSpec = (code: string) => {
    if (spec === code) { setSpec(null); return }
    setSpec(code)
    setText(t(specialtyKey(code)))
  }
  const onText = (v: string) => {
    setText(v)
    if (spec && v !== t(specialtyKey(spec))) setSpec(null)
  }

  const submit = async () => {
    const s = specialty(spec)
    const title = s ? s.name : text.trim()
    if (!title) { setError(t('rem.err.titleAppointment')); return }
    const now = new Date()
    const check = !initial || touched
    if (check && booked && when.getTime() <= now.getTime()) { setError(t('rem.err.future')); return }
    if (check && !booked && startOfDay(bookOn).getTime() <= startOfDay(now).getTime()) { setError(t('rem.err.fromTomorrow')); return }
    setError(null)
    setBusy(true)
    const due = booked ? when : atHour(bookOn, REMINDER_RULES.promptHour)
    await onSubmit({
      kind: 'appointment',
      title,
      specialty: s?.code ?? null,
      location: location.trim() || null,
      notes: notes.trim() || null,
      test_code: null,
      interval_months: null,
      repeat: 'never',
      due_at: due.toISOString(),
      booked,
      appointment_at: booked ? when.toISOString() : null,
      source: initial?.source ?? actorSource(actorRole),
    })
    setBusy(false)
  }

  return (
    <View>
      <Segmented
        options={[t('rem.appt.modeBooked'), t('rem.appt.modeNotBooked')]}
        selectedIndex={booked ? 0 : 1}
        onChange={(i) => { setBooked(i === 0); setTouched(true) }}
        style={{ marginBottom: 16 }}
      />

      <Card style={styles.card}>
        <Input
          label={t('rem.appt.titleLabel')}
          placeholder={t('rem.appt.titlePlaceholder')}
          value={text}
          onChangeText={onText}
          returnKeyType="done"
        />
        <FieldLabel style={{ marginTop: 16 }}>{t('rem.appt.specialtyHint')}</FieldLabel>
        <View style={styles.chips}>
          {SPECIALTIES.slice(0, QUICK_SPECIALTY_COUNT).map((s) => (
            <Chip key={s.code} label={t(specialtyKey(s.code))} selected={spec === s.code} onPress={() => pickSpec(s.code)} />
          ))}
          {/* A specialty chosen from the full list shows as a chip too. */}
          {spec && !SPECIALTIES.slice(0, QUICK_SPECIALTY_COUNT).some((s) => s.code === spec) ? (
            <Chip label={t(specialtyKey(spec))} selected onPress={() => setSpecList(true)} />
          ) : null}
          <Chip label={t('rem.spec.more')} selected={false} onPress={() => setSpecList(true)} />
        </View>
        <PickerSheet
          visible={specList}
          title={t('rem.spec.listTitle')}
          items={SPECIALTIES.map((s) => ({ key: s.code, label: t(specialtyKey(s.code)) }))
            .sort((a, b) => a.label.localeCompare(b.label))}
          onClose={() => setSpecList(false)}
          onPick={(item) => { pickSpec(item.key); setSpecList(false) }}
        />
      </Card>

      <Card style={styles.card}>
        {booked ? (
          <>
            <DateTimeField label={t('rem.field.date')} mode="date" value={when}
              onChange={(d) => { setWhen(d); setTouched(true) }} open={open === 'date'} onToggle={() => toggle('date')} />
            <Separator />
            <DateTimeField label={t('rem.field.time')} mode="time" value={when}
              onChange={(d) => { setWhen(d); setTouched(true) }} open={open === 'time'} onToggle={() => toggle('time')} />
            <Hint icon="notifications-outline" style={{ marginTop: 8 }}>{t('rem.appt.bookedHint')}</Hint>
          </>
        ) : (
          <>
            <DateTimeField label={t('rem.appt.bookOnLabel')} mode="date" value={bookOn}
              onChange={(d) => { setBookOn(d); setTouched(true) }} open={open === 'bookOn'} onToggle={() => toggle('bookOn')} />
            <Hint icon="notifications-outline" style={{ marginTop: 8 }}>{t('rem.appt.bookHint')}</Hint>
          </>
        )}
      </Card>

      <Card style={styles.card}>
        <Input label={t('rem.field.location')} value={location} onChangeText={setLocation} returnKeyType="done" />
        <View style={{ height: 12 }} />
        <Input label={t('rem.field.notes')} value={notes} onChangeText={setNotes} multiline numberOfLines={3} />
      </Card>

      <Footer error={error} busy={busy} label={submitLabel} onPress={submit} />
    </View>
  )
}

// ── Lab test ────────────────────────────────────────────────────────────────

function LabForm({ initial, presetTest, actorRole, submitLabel, onSubmit }: ReminderFormProps) {
  const isEdit = !!initial
  const initAppt = initial ? appointmentAt(initial) : null
  const startCode = initial
    ? (labTest(initial.test_code) ? initial.test_code! : OTHER)
    : (labTest(presetTest) ? presetTest! : null)
  const [code, setCode] = useState<string | null>(startCode)
  const [customName, setCustomName] = useState(initial && !labTest(initial.test_code) ? initial.title : '')
  const test = code && code !== OTHER ? labTest(code) : undefined
  const options = test ? [...test.intervals] : [6, 12]
  const [months, setMonths] = useState<number>(initial?.interval_months ?? test?.defaultInterval ?? 12)
  const [custom, setCustom] = useState<boolean>(!options.includes(initial?.interval_months ?? test?.defaultInterval ?? 12))
  const [knowsLast, setKnowsLast] = useState(false)
  const [lastTest, setLastTest] = useState<Date>(() => atHour(addMonths(new Date(), -6), REMINDER_RULES.promptHour))
  const [due, setDue] = useState<Date>(() => (initial?.due_at ? new Date(initial.due_at) : atHour(new Date(), REMINDER_RULES.promptHour)))
  const [info, setInfo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { open, toggle } = useFieldToggle()

  const chooseTest = (c: string) => {
    setCode(c)
    setError(null)
    const tt = labTest(c)
    const def = tt?.defaultInterval ?? 12
    setMonths(def)
    setCustom(false)
  }

  const guidance = isGuidanceInterval(test?.code, months)
  const newDue = initialLabDue(knowsLast ? lastTest : null, months)

  const submit = async () => {
    if (!code) { setError(t('rem.err.chooseTest')); return }
    if (code === OTHER && !customName.trim()) { setError(t('rem.err.testName')); return }
    if (!isEdit && knowsLast && lastTest.getTime() > Date.now()) { setError(t('rem.err.lastTestFuture')); return }
    setError(null)
    setBusy(true)
    const sameSchedule = !!initial && initial.test_code === (test?.code ?? null) && initial.interval_months === months
    const source: Source = guidance ? 'guidance'
      : sameSchedule && initial!.source !== 'guidance' ? initial!.source
      : actorSource(actorRole)
    const dueAt = !isEdit ? newDue : initAppt ? new Date(initial!.due_at ?? due) : atHour(due, REMINDER_RULES.promptHour)
    await onSubmit({
      kind: 'lab',
      title: test ? test.name : customName.trim(),
      specialty: null,
      location: initial?.location ?? null,
      notes: initial?.notes ?? null,
      test_code: test?.code ?? null,
      interval_months: months,
      repeat: 'never',
      due_at: dueAt.toISOString(),
      booked: initial?.booked ?? false,
      appointment_at: initial?.appointment_at ?? null,
      source,
    })
    setBusy(false)
  }

  const segIndex = custom ? options.length : Math.max(0, options.indexOf(months))

  return (
    <View>
      <ListSection header={t('rem.labForm.chooseTest')} style={styles.card}>
        {LAB_CATALOG.map((tt) => (
          <OptionRow
            key={tt.code}
            label={t(tt.nameKey)}
            subtitle={libraryIntervalText(tt)}
            selected={code === tt.code}
            onPress={() => chooseTest(tt.code)}
            trailing={
              <IconButton
                icon="information-circle-outline"
                label={t('rem.labForm.whyA11y', { test: t(tt.nameKey) })}
                onPress={() => setInfo(tt.code)}
              />
            }
          />
        ))}
        <OptionRow label={t('rem.labForm.other')} selected={code === OTHER} onPress={() => chooseTest(OTHER)} />
      </ListSection>

      {code === OTHER ? (
        <Card style={styles.card}>
          <Input label={t('rem.labForm.otherName')} placeholder={t('rem.labForm.otherPlaceholder')}
            value={customName} onChangeText={setCustomName} returnKeyType="done" />
        </Card>
      ) : null}

      {code ? (
        <Card style={styles.card}>
          <FieldLabel>{t('rem.labForm.interval')}</FieldLabel>
          <Segmented
            options={[...options.map(monthsLabel), t('rem.labForm.custom')]}
            selectedIndex={segIndex}
            onChange={(i) => {
              if (i >= options.length) { setCustom(true) } else { setCustom(false); setMonths(options[i]) }
            }}
          />
          {custom ? (
            <MenuPicker
              style={{ marginTop: 12 }}
              label={t('rem.labForm.customLabel')}
              options={CUSTOM_MONTHS.map((m) => ({ label: intervalLabel(m), value: String(m) }))}
              value={String(months)}
              onChange={(v) => setMonths(Number(v))}
            />
          ) : null}
          <Hint
            icon={guidance ? 'shield-checkmark-outline' : 'person-outline'}
            style={{ marginTop: 14 }}
          >
            {guidance ? t('rem.source.guidance') : t('rem.source.own')}
          </Hint>
          {test ? (
            <View style={{ alignItems: 'flex-start', marginTop: 4 }}>
              <Button variant="plain" onPress={() => setInfo(test.code)}>{t('rem.labForm.why')}</Button>
            </View>
          ) : null}
        </Card>
      ) : null}

      {code && !isEdit ? (
        <Card style={styles.card}>
          <FieldLabel>{t('rem.labForm.lastTest')}</FieldLabel>
          <Segmented
            options={[t('rem.labForm.lastUnknown'), t('rem.labForm.lastKnown')]}
            selectedIndex={knowsLast ? 1 : 0}
            onChange={(i) => setKnowsLast(i === 1)}
          />
          {knowsLast ? (
            <View style={{ marginTop: 8 }}>
              <DateTimeField label={t('rem.labForm.lastTestDate')} mode="date" value={lastTest} onChange={setLastTest}
                open={open === 'last'} onToggle={() => toggle('last')}
                years={[new Date().getFullYear() - 10, new Date().getFullYear()]} />
            </View>
          ) : null}
          <View style={{ height: 8 }} />
          <Separator />
          <AppText variant="body" weight="600" style={{ marginTop: 8 }}>{t('rem.labForm.nextDue', { date: fullDate(newDue) })}</AppText>
          <Hint icon="notifications-outline" style={{ marginTop: 8 }}>{t('rem.labForm.remindHint')}</Hint>
        </Card>
      ) : null}

      {code && isEdit && !initAppt ? (
        <Card style={styles.card}>
          <DateTimeField label={t('rem.labForm.dueDate')} mode="date" value={due} onChange={setDue}
            open={open === 'due'} onToggle={() => toggle('due')} />
          <Hint icon="notifications-outline" style={{ marginTop: 8 }}>{t('rem.labForm.remindHint')}</Hint>
        </Card>
      ) : null}

      {code && isEdit && initAppt ? (
        <Card style={styles.card}>
          <Hint icon="calendar-outline">{t('rem.labForm.bookedNote', { when: fullWhen(initAppt) })}</Hint>
        </Card>
      ) : null}

      <Hint style={{ marginTop: 4 }}>{t('rem.labForm.guidanceFoot')}</Hint>

      <Footer error={error} busy={busy} label={submitLabel} onPress={submit} />

      <IntervalInfo code={info} open={!!info} onClose={() => setInfo(null)} />
    </View>
  )
}

// ── Personal ────────────────────────────────────────────────────────────────

function PersonalForm({ initial, actorRole, submitLabel, onSubmit }: ReminderFormProps) {
  const [what, setWhat] = useState(initial?.title ?? '')
  const [when, setWhen] = useState<Date>(() => (initial?.due_at ? new Date(initial.due_at) : nextHour()))
  const [repeat, setRepeat] = useState<ReminderRepeat>(initial?.repeat ?? 'never')
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { open, toggle } = useFieldToggle()

  const submit = async () => {
    const title = what.trim()
    if (!title) { setError(t('rem.err.titlePersonal')); return }
    if ((!initial || touched) && when.getTime() <= Date.now()) { setError(t('rem.err.future')); return }
    setError(null)
    setBusy(true)
    await onSubmit({
      kind: 'personal',
      title,
      specialty: null,
      location: null,
      notes: null,
      test_code: null,
      interval_months: null,
      repeat,
      due_at: when.toISOString(),
      booked: false,
      appointment_at: null,
      source: initial?.source ?? actorSource(actorRole),
    })
    setBusy(false)
  }

  return (
    <View>
      <Card style={styles.card}>
        <Input label={t('rem.personal.what')} placeholder={t('rem.personal.placeholder')}
          value={what} onChangeText={setWhat} returnKeyType="done" />
      </Card>

      <Card style={styles.card}>
        <DateTimeField label={t('rem.field.date')} mode="date" value={when}
          onChange={(d) => { setWhen(d); setTouched(true) }} open={open === 'date'} onToggle={() => toggle('date')} />
        <Separator />
        <DateTimeField label={t('rem.field.time')} mode="time" value={when}
          onChange={(d) => { setWhen(d); setTouched(true) }} open={open === 'time'} onToggle={() => toggle('time')} />
      </Card>

      <Card style={styles.card}>
        <FieldLabel>{t('rem.personal.repeat')}</FieldLabel>
        <Segmented
          options={REPEATS.map(repeatLabel)}
          selectedIndex={REPEATS.indexOf(repeat)}
          onChange={(i) => setRepeat(REPEATS[i])}
        />
      </Card>

      <Hint icon="notifications-outline">{t('rem.personal.hint')}</Hint>

      <Footer error={error} busy={busy} label={submitLabel} onPress={submit} />
    </View>
  )
}

// ── Booking ("I've booked it") ──────────────────────────────────────────────

/**
 * The booked state asks ONLY the appointment date and time — never the test
 * name again. Saving switches the reminder to a single day-before push and
 * stops the booking prompts for this cycle.
 */
export function BookingForm({
  initial, allowPast, onSubmit,
}: {
  initial: Date
  /** A lab test may be recorded after the fact (then it asks for results). */
  allowPast: boolean
  onSubmit: (at: Date) => Promise<boolean>
}) {
  const [when, setWhen] = useState<Date>(initial)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { open, toggle } = useFieldToggle()

  const submit = async () => {
    if (!allowPast && when.getTime() <= Date.now()) { setError(t('rem.err.future')); return }
    setError(null)
    setBusy(true)
    await onSubmit(when)
    setBusy(false)
  }

  return (
    <View>
      <Card style={styles.card}>
        <DateTimeField label={t('rem.book.date')} mode="date" value={when} onChange={setWhen}
          open={open === 'date'} onToggle={() => toggle('date')}
          years={[new Date().getFullYear() - 1, new Date().getFullYear() + 3]} />
        <Separator />
        <DateTimeField label={t('rem.book.time')} mode="time" value={when} onChange={setWhen}
          open={open === 'time'} onToggle={() => toggle('time')} />
      </Card>
      <Hint icon="notifications-outline">{t('rem.book.hint')}</Hint>
      <Footer error={error} busy={busy} label={t('rem.save')} onPress={submit} />
    </View>
  )
}

const styles = StyleSheet.create({
  card: { marginBottom: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chosen: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, minHeight: 44 },
})
