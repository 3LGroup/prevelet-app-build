import React, { useEffect, useState } from 'react'
import { router, useLocalSearchParams } from 'expo-router'
import { AdminPage } from '../../components/admin/AdminShell'
import { useAdminFilters } from '../../components/admin/AdminContext'
import {
  Chip, ChipRow, LoadFailed, Loading, Pager, PlainButton, StaleNotice, StatStrip, StatusTag, TableCard, TestTag, Toolbar, type Column,
} from '../../components/admin/ui'
import { useAdminQuery } from '../../hooks/useAdminQuery'
import { fetchAlerts, fetchConsole, type AlertKind, type AlertRow } from '../../lib/admin/api'
import { fmtWhen } from '../../lib/admin/format'
import { alertKind, alertSeverity, alertStatus } from '../../lib/admin/labels'
import { t } from '../../lib/i18n'

const PAGE = 25
const KINDS: AlertKind[] = ['all', 'help', 'fall', 'routine']

const COLUMNS: Column<AlertRow>[] = [
  { key: 'severity', label: t('adm.colSeverity'), render: (r) => { const s = alertSeverity(r.severity); return <StatusTag level={s.level} label={s.label} /> } },
  { key: 'person', label: t('adm.colPerson'), render: (r) => r.person_ref },
  { key: 'type', label: t('adm.colType'), flex: 1.4, render: (r) => alertKind(r.kind) },
  { key: 'status', label: t('adm.colStatus'), render: (r) => alertStatus(r) },
  { key: 'raised', label: t('adm.colRaised'), flex: 1.4, render: (r) => fmtWhen(r.created_at) },
  { key: 'test', label: t('adm.testTag'), flex: 0.6, onlyIf: (r) => r.is_test, render: (r) => (r.is_test ? <TestTag /> : '–') },
]

/** Every alert: its kind, how serious, whether it was answered. The reason never reaches this page. */
export default function AdminAlerts() {
  const params = useLocalSearchParams<{ kind?: string }>()
  const { includeTest } = useAdminFilters()
  const [kind, setKind] = useState<AlertKind>('all')
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)

  useEffect(() => {
    setKind(KINDS.includes(params.kind as AlertKind) ? params.kind as AlertKind : 'all')
    setOffset(0)
  }, [params.kind])
  useEffect(() => setOffset(0), [includeTest])

  const summary = useAdminQuery(() => fetchConsole(includeTest), `${includeTest}`, 60_000)
  const list = useAdminQuery(
    () => fetchAlerts({ kind, search, includeTest, limit: PAGE, offset }),
    `${kind}|${search}|${includeTest}|${offset}`,
  )
  const refresh = () => { summary.refresh(); list.refresh() }
  const a = summary.data?.alerts

  return (
    <AdminPage title={t('adm.alertsTitle')} subtitle={t('adm.alertsBody')} updatedAt={list.updatedAt} loading={list.loading} onRefresh={refresh}>
      {a ? (
        <StatStrip items={[
          { label: t('adm.statOpen'), value: a.open },
          { label: t('adm.statAcknowledged'), value: a.acknowledged },
          { label: t('adm.statHighOpen'), value: a.high_open },
        ]} />
      ) : null}
      <Toolbar
        value={draft}
        onChange={setDraft}
        onSubmit={() => { setSearch(draft.trim()); setOffset(0) }}
        placeholder={t('adm.searchRefPlaceholder')}
        count={list.data ? t('adm.resultCount', { count: list.data.total }) : undefined}
        extra={<PlainButton label={t('adm.helpFallResponse')} onPress={() => router.navigate('/admin/safety' as never)} />}
      />
      <ChipRow label={t('adm.filterLabel')}>
        {KINDS.map((k) => <Chip key={k} label={k === 'all' ? t('adm.kAll') : alertKind(k)} selected={kind === k} onPress={() => { setKind(k); setOffset(0); router.setParams({ kind: k }) }} />)}
      </ChipRow>
      {list.failed && list.data ? <StaleNotice updatedAt={list.updatedAt} onRetry={refresh} /> : null}
      {!list.data ? (list.failed ? <LoadFailed onRetry={refresh} /> : <Loading />) : (
        <TableCard columns={COLUMNS} rows={list.data.rows} rowKey={(r) => r.ref} empty={t('adm.noAlerts')} />
      )}
      {list.data ? <Pager offset={offset} limit={PAGE} total={list.data.total} onChange={setOffset} /> : null}
    </AdminPage>
  )
}
