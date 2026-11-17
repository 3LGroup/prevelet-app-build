import React, { useState } from 'react'
import { AdminPage } from '../../components/admin/AdminShell'
import { useAdminFilters } from '../../components/admin/AdminContext'
import { LoadFailed, Loading, Pager, Panel, SectionHeader, StaleNotice, StatStrip, StatusTag, TableCard, TestTag, type Column } from '../../components/admin/ui'
import { useAdminQuery } from '../../hooks/useAdminQuery'
import { fetchConsentLedger, fetchConsents, type ConsentLedger, type ConsentsSummary } from '../../lib/admin/api'
import { fmtJoined, fmtWhen } from '../../lib/admin/format'
import { consentType, policyType, privacyStatus, privacyType } from '../../lib/admin/labels'
import { t } from '../../lib/i18n'

const PAGE = 25

const LEDGER_COLUMNS: Column<ConsentLedger['rows'][number]>[] = [
  { key: 'account', label: t('adm.colAccount'), flex: 1.6, render: (r) => r.account ?? r.ref },
  { key: 'consent', label: t('adm.colConsent'), flex: 1.6, render: (r) => consentType(r.key) },
  { key: 'status', label: t('adm.colStatus'), render: (r) => <StatusTag level={r.granted ? 'normal' : 'elevated'} label={r.granted ? t('adm.colGranted') : t('adm.colDeclined')} /> },
  { key: 'version', label: t('adm.colVersion'), flex: 0.7, render: (r) => r.version ?? '–' },
  { key: 'updated', label: t('adm.colUpdated'), flex: 1.2, render: (r) => fmtWhen(r.updated_at) },
  { key: 'test', label: t('adm.testTag'), flex: 0.6, onlyIf: (r) => r.is_test, render: (r) => (r.is_test ? <TestTag /> : '–') },
]

const REQUEST_COLUMNS: Column<ConsentLedger['requests'][number]>[] = [
  { key: 'account', label: t('adm.colAccount'), flex: 1.6, render: (r) => r.account ?? r.ref },
  { key: 'type', label: t('adm.colType'), render: (r) => privacyType(r.type) },
  { key: 'status', label: t('adm.colStatus'), render: (r) => privacyStatus(r.status) },
  { key: 'created', label: t('adm.colRaised'), flex: 1.2, render: (r) => fmtWhen(r.created_at) },
]

const POLICY_COLUMNS: Column<ConsentsSummary['policies'][number]>[] = [
  { key: 'doc', label: t('adm.colPolicy'), flex: 2, render: (r) => policyType(r.key) },
  { key: 'version', label: t('adm.colVersion'), render: (r) => r.version },
  { key: 'published', label: t('adm.colPublished'), flex: 1.4, render: (r) => fmtJoined(r.published_at) },
]

export default function AdminConsents() {
  const { includeTest } = useAdminFilters()
  const [offset, setOffset] = useState(0)
  const summary = useAdminQuery(() => fetchConsents(includeTest), `${includeTest}`)
  const ledger = useAdminQuery(() => fetchConsentLedger({ includeTest, limit: PAGE, offset }), `${includeTest}|${offset}`)
  const refresh = () => { summary.refresh(); ledger.refresh() }
  const s = summary.data
  const records = s ? s.types.reduce((sum, x) => sum + x.granted + x.declined, 0) : 0
  const requests = s ? s.privacy.open + s.privacy.completed : 0

  return (
    <AdminPage title={t('adm.consentsTitle')} subtitle={t('adm.consentsBody')} updatedAt={summary.updatedAt} loading={summary.loading || ledger.loading} onRefresh={refresh}>
      {summary.failed && s ? <StaleNotice updatedAt={summary.updatedAt} onRetry={refresh} /> : null}
      {!s ? (summary.failed ? <LoadFailed onRetry={refresh} /> : <Loading />) : (
        <>
          <StatStrip items={[
            { label: t('adm.statConsentRecords'), value: records },
            { label: t('adm.kpiNoConsent'), value: s.no_data_consent },
            { label: t('adm.statPrivacyRequests'), value: requests },
            { label: t('adm.pOverdue'), value: s.privacy.overdue },
          ]} />
          <Panel><StatusTag level="elevated" label={t('adm.consentsNotEnforced')} /></Panel>
        </>
      )}

      <SectionHeader title={t('adm.consentLedger')} />
      {!ledger.data ? (ledger.failed ? <LoadFailed onRetry={ledger.refresh} /> : <Loading />) : (
        <>
          <TableCard columns={LEDGER_COLUMNS} rows={ledger.data.rows} rowKey={(r) => r.ref} empty={t('adm.noData')} />
          <Pager offset={offset} limit={PAGE} total={ledger.data.total} onChange={setOffset} />
        </>
      )}

      <SectionHeader title={t('adm.statPrivacyRequests')} />
      {ledger.data ? <TableCard columns={REQUEST_COLUMNS} rows={ledger.data.requests} rowKey={(r) => r.ref} empty={t('adm.noData')} /> : null}

      <SectionHeader title={t('adm.currentPolicies')} />
      {s ? <TableCard columns={POLICY_COLUMNS} rows={s.policies} rowKey={(r) => r.key} empty={t('adm.noData')} /> : null}
    </AdminPage>
  )
}
