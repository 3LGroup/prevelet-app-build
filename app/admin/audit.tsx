import React, { useEffect, useState } from 'react'
import { AdminPage } from '../../components/admin/AdminShell'
import { useAdminFilters } from '../../components/admin/AdminContext'
import { Chip, ChipRow, LoadFailed, Loading, Pager, StaleNotice, TableCard, TestTag, type Column } from '../../components/admin/ui'
import { useAdminQuery } from '../../hooks/useAdminQuery'
import { fetchAudit, type AuditGroup, type AuditRow } from '../../lib/admin/api'
import { fmtWhen } from '../../lib/admin/format'
import { auditAction, auditEntity } from '../../lib/admin/labels'
import { t } from '../../lib/i18n'

const PAGE = 25
const GROUPS: Exclude<AuditGroup, 'activity'>[] = ['all', 'admin', 'care', 'consent', 'data']

const COLUMNS: Column<AuditRow>[] = [
  { key: 'action', label: t('adm.colAction'), flex: 2, render: (r) => auditAction(r.action) },
  { key: 'entity', label: t('adm.colEntity'), render: (r) => (r.entity ? auditEntity(r.entity) : '–') },
  { key: 'actor', label: t('adm.colActor'), render: (r) => r.actor_ref ?? '–' },
  { key: 'person', label: t('adm.colPerson'), render: (r) => r.person_ref ?? '–' },
  { key: 'when', label: t('adm.colWhen'), flex: 1.4, render: (r) => fmtWhen(r.created_at) },
  { key: 'test', label: t('adm.testTag'), flex: 0.6, onlyIf: (r) => r.is_test, render: (r) => (r.is_test ? <TestTag /> : '–') },
]

/** Who did what, and when. Masked references only; an entry's details never reach this page. */
export default function AdminAudit() {
  const { includeTest } = useAdminFilters()
  const [group, setGroup] = useState<AuditGroup>('all')
  const [offset, setOffset] = useState(0)
  useEffect(() => setOffset(0), [group, includeTest])

  const { data, loading, failed, updatedAt, refresh } = useAdminQuery(
    () => fetchAudit({ group, includeTest, limit: PAGE, offset }),
    `${group}|${includeTest}|${offset}`,
  )

  return (
    <AdminPage title={t('adm.auditTitle')} subtitle={t('adm.auditBody')} updatedAt={updatedAt} loading={loading} onRefresh={refresh}>
      <ChipRow label={t('adm.filterLabel')}>
        {GROUPS.map((g) => <Chip key={g} label={t(`adm.auditGroup_${g}`)} selected={group === g} onPress={() => setGroup(g)} />)}
      </ChipRow>
      {failed && data ? <StaleNotice updatedAt={updatedAt} onRetry={refresh} /> : null}
      {!data ? (failed ? <LoadFailed onRetry={refresh} /> : <Loading />) : (
        <>
          <TableCard columns={COLUMNS} rows={data.rows} rowKey={(r) => r.ref} empty={t('adm.noAudit')} />
          <Pager offset={offset} limit={PAGE} total={data.total} onChange={setOffset} />
        </>
      )}
    </AdminPage>
  )
}
