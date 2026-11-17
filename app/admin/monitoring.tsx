import React, { useState } from 'react'
import { AdminPage } from '../../components/admin/AdminShell'
import { useAdminFilters } from '../../components/admin/AdminContext'
import { TrendChart } from '../../components/admin/TrendChart'
import {
  BarList, Columns, DataTable, FilterBar, LoadFailed, Loading, Pager, Panel, SectionHeader, SectionTitle, StaleNotice, Stat, StatRow, StatStrip, StatusTag, TableCard, TestTag, Toolbar, useAdminLayout, type Column,
} from '../../components/admin/ui'
import { useAdminQuery } from '../../hooks/useAdminQuery'
import { fetchDevices, fetchMonitoring, fetchOverview, type DeviceRow, type Monitoring } from '../../lib/admin/api'
import { fmtJoined, fmtWhen } from '../../lib/admin/format'
import { t } from '../../lib/i18n'

const providerLabel = (p: string | null) => (p === 'mt4' ? t('adm.providerMt4') : p === 'wonlex' ? t('adm.providerWonlex') : t('adm.providerUnknown'))

const DEVICE_COLUMNS: Column<Monitoring['devices'][number]>[] = [
  { key: 'type', label: t('adm.colDevice'), flex: 1.4, render: (d) => providerLabel(d.provider) },
  { key: 'total', label: t('adm.colAssigned'), render: (d) => d.total },
  { key: 'active', label: t('adm.colDeviceActive'), render: (d) => d.active },
  { key: 'seen', label: t('adm.colSeenDay'), render: (d) => d.seen_day },
  { key: 'last', label: t('adm.colLastSeen'), flex: 1.4, render: (d) => fmtWhen(d.last_seen) },
]

const SILENT_COLUMNS: Column<Monitoring['silent'][number]>[] = [
  { key: 'person', label: t('adm.colPerson'), render: (s) => s.person_ref },
  { key: 'type', label: t('adm.colDevice'), render: (s) => providerLabel(s.provider) },
  { key: 'seen', label: t('adm.colLastSeen'), flex: 1.4, render: (s) => fmtWhen(s.last_seen) },
  { key: 'reading', label: t('adm.colLastReading'), flex: 1.4, render: (s) => fmtWhen(s.last_reliable) },
  { key: 'test', label: t('adm.testTag'), flex: 0.6, onlyIf: (s) => s.is_test, render: (s) => (s.is_test ? <TestTag /> : '–') },
]

const LIST_COLUMNS: Column<DeviceRow>[] = [
  { key: 'type', label: t('adm.colDevice'), flex: 1.2, render: (d) => providerLabel(d.provider) },
  { key: 'serial', label: t('adm.colSerial'), render: (d) => (d.serial_tail ? `•••• ${d.serial_tail}` : '–') },
  { key: 'person', label: t('adm.colPerson'), render: (d) => d.person_ref },
  { key: 'status', label: t('adm.colStatus'), render: (d) => <StatusTag level={d.active ? 'normal' : 'elevated'} label={d.active ? t('adm.statActive') : t('adm.statInactive')} /> },
  { key: 'seen', label: t('adm.colLastSeen'), flex: 1.3, render: (d) => fmtWhen(d.last_seen) },
  { key: 'registered', label: t('adm.colRegistered'), render: (d) => fmtJoined(d.registered) },
  { key: 'test', label: t('adm.testTag'), flex: 0.6, onlyIf: (d) => d.is_test, render: (d) => (d.is_test ? <TestTag /> : '–') },
]

const DEVICE_PAGE = 25

export default function AdminMonitoring() {
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)
  const { range, includeTest } = useAdminFilters()
  const { content } = useAdminLayout()
  const live = useAdminQuery(() => fetchMonitoring(includeTest), `${includeTest}`, 60_000)
  const overview = useAdminQuery(() => fetchOverview(range, includeTest), `${range.from}|${range.to}|${includeTest}`, 60_000)
  const list = useAdminQuery(() => fetchDevices({ search, includeTest, limit: DEVICE_PAGE, offset }), `${search}|${includeTest}|${offset}`)
  const refresh = () => { live.refresh(); overview.refresh(); list.refresh() }

  const m = live.data
  const c = overview.data?.current
  const total = m ? m.freshness.day + m.freshness.week + m.freshness.older + m.freshness.never : 0

  return (
    <AdminPage title={t('adm.monitoringTitle')} subtitle={t('adm.devicesBody')} updatedAt={live.updatedAt} loading={live.loading || overview.loading} onRefresh={refresh}>
      {list.data ? (
        <StatStrip items={[
          { label: t('adm.statTotalDevices'), value: list.data.stats.total },
          { label: t('adm.statActive'), value: list.data.stats.active },
          { label: t('adm.statInactive'), value: list.data.stats.inactive },
        ]} />
      ) : null}
      <Toolbar
        value={draft}
        onChange={setDraft}
        onSubmit={() => { setSearch(draft.trim()); setOffset(0) }}
        placeholder={t('adm.searchRefPlaceholder')}
        count={list.data ? t('adm.resultCount', { count: list.data.total }) : undefined}
      />
      {!list.data ? (list.failed ? <LoadFailed onRetry={list.refresh} /> : <Loading />) : (
        <>
          <TableCard columns={LIST_COLUMNS} rows={list.data.rows} rowKey={(d) => d.ref} empty={t('adm.noDevices')} />
          <Pager offset={offset} limit={DEVICE_PAGE} total={list.data.total} onChange={setOffset} />
        </>
      )}
      <SectionHeader title={t('adm.readingsSection')} />
      <FilterBar />
      {live.failed && m ? <StaleNotice updatedAt={live.updatedAt} onRetry={refresh} /> : null}
      {!m ? (live.failed ? <LoadFailed onRetry={refresh} /> : <Loading />) : (
        <>
          <Columns columns={content >= 860 ? 2 : 1}>
            <Panel>
              <SectionTitle>{t('adm.freshness')}</SectionTitle>
              <BarList
                items={[
                  { key: 'day', label: t('adm.freshDay'), count: m.freshness.day, total },
                  { key: 'week', label: t('adm.freshWeek'), count: m.freshness.week, total },
                  { key: 'older', label: t('adm.freshOlder'), count: m.freshness.older, total },
                  { key: 'never', label: t('adm.freshNever'), count: m.freshness.never, total },
                ]}
              />
            </Panel>
            <Panel>
              {overview.data ? (
                <TrendChart title={t('adm.chartReadings')} data={overview.data.series.map((d) => ({ day: d.day, value: d.reliable }))} />
              ) : overview.failed ? <LoadFailed onRetry={overview.refresh} /> : <Loading />}
            </Panel>
          </Columns>

          {c ? (
            <Panel>
              <SectionTitle>{t('adm.quality')}</SectionTitle>
              <StatRow>
                <Stat label={t('adm.qReliable')} value={c.readings_reliable} />
                <Stat label={t('adm.qUnverified')} value={c.readings_unverified} />
                <Stat label={t('adm.qArtifact')} value={c.readings_artifact} />
              </StatRow>
            </Panel>
          ) : null}

          <Panel>
            <SectionTitle>{t('adm.devices')}</SectionTitle>
            <DataTable columns={DEVICE_COLUMNS} rows={m.devices} rowKey={(d) => d.provider} empty={t('adm.noDevices')} />
          </Panel>

          <Panel>
            <SectionTitle>{t('adm.silent')}</SectionTitle>
            <DataTable
              columns={SILENT_COLUMNS}
              rows={m.silent}
              rowKey={(s) => `${s.person_ref}-${s.provider}-${s.last_seen}`}
              empty={t('adm.noSilent')}
            />
          </Panel>
        </>
      )}
    </AdminPage>
  )
}
