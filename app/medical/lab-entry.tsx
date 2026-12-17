/**
 * Enter Results (founder, 17 Dec 2026): lab results typed in by hand, the second
 * choice beside "Upload PDF or Photo" on Lab Results. "Through manually entering we
 * give trends, through files we only save them." The first saved result starts a
 * report with no file; the screen then becomes that report, where more results can
 * be added. The person's own record, or (caregiver, ?patientId) the one they help with.
 */
import React from 'react'
import { useRouter } from 'expo-router'
import { Screen, AppText, iOS } from '../../components/ui'
import { ManualResultForm } from '../../components/records/ManualResultForm'
import { useTargetPatient } from '../../hooks/useTargetPatient'
import { t } from '../../lib/i18n'

export default function LabEntryScreen() {
  const router = useRouter()
  const { patient } = useTargetPatient()

  return (
    <Screen back title={t('rec.enterCta')} maxWidth={760}>
      <AppText variant="subhead" color={iOS.secondaryLabel} style={{ marginBottom: 12, marginHorizontal: 4 }}>{t('rec.enterHint')}</AppText>
      {patient ? (
        <ManualResultForm
          report={null}
          patientId={patient.id}
          usedCodes={[]}
          onSaved={(reportId) => router.replace({ pathname: '/medical/lab/[id]', params: { id: reportId, add: '1' } } as any)}
        />
      ) : null}
    </Screen>
  )
}
