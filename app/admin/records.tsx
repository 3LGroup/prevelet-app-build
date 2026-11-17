import React from 'react'
import { AdminPage } from '../../components/admin/AdminShell'
import { useAdminFilters } from '../../components/admin/AdminContext'
import { FilterBar, LoadFailed, Loading, SectionHeader, StaleNotice, StatStrip, TableCard, type Column } from '../../components/admin/ui'
import { useAdminQuery } from '../../hooks/useAdminQuery'
import { fetchRecords, type RecordsRow } from '../../lib/admin/api'
import { t } from '../../lib/i18n'

const COLUMNS: Column<RecordsRow>[] = [
  { key: 'type', label: t('adm.colRecord'), flex: 2, render: (r) => t(`adm.rec_${r.key}`) },
  { key: 'entries', label: t('adm.colEntries'), render: (r) => r.entries },
  { key: 'people', label: t('adm.colPeople'), render: (r) => r.people },
]

/** How much people are recording. Totals only: this page never opens a record. */
export default function AdminRecords() {
  const { range, includeTest } = useAdminFilters()
  const { data, loading, failed, updatedAt, refresh } = useAdminQuery(
    () => fetchRecords(range, includeTest),
    `${range.from}|${range.to}|${includeTest}`,
  )
  const count = (key: string) => data?.rows.find((r) => r.key === key)?.entries ?? 0

  return (
    <AdminPage title={t('adm.recordsTitle')} subtitle={t('adm.recordsBody')} updatedAt={updatedAt} loading={loading} onRefresh={refresh}>
      {data ? (
        <StatStrip items={[
          { label: t('adm.statTotalEntries'), value: data.rows.reduce((sum, r) => sum + r.entries, 0) },
          { label: t('adm.rec_observations'), value: count('observations') },
          { label: t('adm.rec_labs'), value: count('labs') },
        ]} />
      ) : null}
      <FilterBar />
      {failed && data ? <StaleNotice updatedAt={updatedAt} onRetry={refresh} /> : null}
      <SectionHeader title={t('adm.recordsHeading')} />
      {!data ? (failed ? <LoadFailed onRetry={refresh} /> : <Loading />) : (
        <TableCard columns={COLUMNS} rows={data.rows} rowKey={(r) => r.key} empty={t('adm.noData')} />
      )}
    </AdminPage>
  )
}
