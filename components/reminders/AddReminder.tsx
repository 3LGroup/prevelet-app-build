/**
 * Add Reminder: choose the type (Appointment / Lab test / Personal reminder),
 * then its form. "Schedule reminder" saves it, schedules this phone's pushes
 * and returns to the list.
 */
import React, { useMemo, useState } from 'react'
import type { ReminderKind } from '../../types/database'
import { t } from '../../lib/i18n'
import { goBack } from '../../lib/nav'
import { useAuthStore } from '../../stores/authStore'
import { useActiveRole } from '../../lib/role'
import { createReminder } from '../../lib/reminders/api'
import { labTest } from '../../lib/reminders/labCatalog'
import { markSuggestionHandled } from '../../lib/reminders/storage'
import { PushedScreen } from './PushedScreen'
import { ReminderForm, TypeChooser, ChosenType } from './ReminderForm'
import { Hint } from './Parts'
import { showError } from './alerts'
import { REMINDERS_TAB } from './routes'

const KINDS: ReminderKind[] = ['appointment', 'lab', 'personal']
const asKind = (k: string | undefined): ReminderKind | null => (KINDS.includes(k as ReminderKind) ? (k as ReminderKind) : null)

export function AddReminder({ kind: kindParam, test, patientId: patientParam }: {
  kind?: string
  test?: string
  patientId?: string
}) {
  const ownPatientId = useAuthStore((s) => s.patient?.id ?? null)
  const actorRole = useActiveRole() === 'caregiver' ? 'caregiver' : 'patient'
  const patientId = patientParam || ownPatientId
  const [kind, setKind] = useState<ReminderKind | null>(() => asKind(kindParam) ?? (labTest(test) ? 'lab' : null))

  const options = useMemo(() => ({ title: t('rem.newTitle') }), [])

  return (
    <PushedScreen options={options}>
      {!patientId ? (
        <Hint>{t('rem.noPatient')}</Hint>
      ) : !kind ? (
        <TypeChooser onChoose={setKind} />
      ) : (
        <>
          <ChosenType kind={kind} onChange={() => setKind(null)} />
          <ReminderForm
            key={kind}
            kind={kind}
            presetTest={test ?? null}
            actorRole={actorRole}
            submitLabel={t('rem.schedule')}
            onSubmit={async (draft) => {
              const res = await createReminder(patientId, draft)
              if (!res.ok) { showError('rem.err.save'); return false }
              // A library test that now has a reminder is never suggested
              // again — even if this reminder is later deleted.
              if (draft.test_code) await markSuggestionHandled(patientId, draft.test_code)
              goBack(REMINDERS_TAB)
              return true
            }}
          />
        </>
      )}
    </PushedScreen>
  )
}
