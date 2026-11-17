import React, { useEffect, useState } from 'react'
import { useLocalSearchParams } from 'expo-router'
import { AdminPage } from '../../components/admin/AdminShell'
import { useAdminFilters } from '../../components/admin/AdminContext'
import { TrendChart } from '../../components/admin/TrendChart'
import {
  Chip, ChipRow, Columns, DataTable, FilterBar, KpiCard, LoadFailed, Loading, Pager, Panel, PlainButton, SectionTitle, StaleNotice, StatusTag, TestTag, useAdminLayout, type Column,
} from '../../components/admin/ui'
import { SPACE } from '../../constants/design'
import { useAdminQuery } from '../../hooks/useAdminQuery'
import { fetchOverview, fetchSafety, logExport, type SafetyFilter, type SafetyKind, type SafetyRow } from '../../lib/admin/api'
import { downloadCsv, toCsv } from '../../lib/admin/csv'
import { fmtDuration, fmtWhen } from '../../lib/admin/format'
import { share } from '../../lib/admin/kpi'
import { safetyKind, safetyOutcome } from '../../lib/admin/labels'
import { t } from '../../lib/i18n'

const PAGE = 25
const EXPORT_LIMIT = 500
const KINDS: { value: SafetyKind; label: string }[] = [
  { value: 'all', label: 'adm.kAll' }, { value: 'help', label: 'adm.kHelp' }, { value: 'fall', label: 'adm.kFall' },
]
const OUTCOMES: { value: SafetyFilter; label: string }[] = [
  { value: 'all', label: 'adm.sAll' }, { value: 'answered', label: 'adm.sAnswered' },
  { value: 'unanswered', label: 'adm.sUnanswered' }, { value: 'no_ack', label: 'adm.sNo_ack' },
]

const outcome = safetyOutcome
const kindLabel = safetyKind

const COLUMNS: Column<SafetyRow>[] = [
  { key: 'event', label: t('adm.colEvent'), render: kindLabel },
  { key: 'when', label: t('adm.colWhen'), flex: 1.4, render: (r) => fmtWhen(r.created_at) },
  { key: 'person', label: t('adm.colPerson'), render: (r) => r.person_ref },
  { key: 'reached', label: t('adm.colReached'), flex: 1.4, render: (r) => (r.notified_at ? fmtWhen(r.notified_at) : '–') },
  { key: 'response', label: t('adm.colResponse'), render: (r) => (r.response_seconds !== null ? fmtDuration(r.response_seconds) : '–') },
  {
    key: 'outcome', label: t('adm.colOutcome'), flex: 1.4,
    render: (r) => { const o = outcome(r); return <StatusTag level={o.level} label={o.label} /> },
  },
  { key: 'test', label: t('adm.testTag'), flex: 0.6, onlyIf: (r) => r.is_test, render: (r) => (r.is_test ? <TestTag /> : '–') },
]

export default function AdminSafety() {
  const params = useLocalSearchParams<{ kind?: string; filter?: string }>()
  const { range, includeTest } = useAdminFilters()
  const { kpiColumns, content } = useAdminLayout()
  const [kind, setKind] = useState<SafetyKind>('all')
  const [filter, setFilter] = useState<SafetyFilter>('all')
  const [offset, setOffset] = useState(0)
  const [exporting, setExporting] = useState(false)

  // Opened from an Overview tile or a "Needs attention" row.
  useEffect(() => {
    setKind(params.kind === 'help' || params.kind === 'fall' ? params.kind : 'all')
    setFilter(params.filter === 'unanswered' || params.filter === 'no_ack' ? params.filter : 'all')
    setOffset(0)
  }, [params.kind, params.filter])
  useEffect(() => setOffset(0), [range.from, range.to, includeTest])

  const rangeKey = `${range.from}|${range.to}|${includeTest}`
  const overview = useAdminQuery(() => fetchOverview(range, includeTest), rangeKey, 60_000)
  const events = useAdminQuery(
    () => fetchSafety({ range, kind, filter, includeTest, limit: PAGE, offset }),
    `${rangeKey}|${kind}|${filter}|${offset}`,
  )
  const refresh = () => { overview.refresh(); events.refresh() }

  const runExport = async () => {
    setExporting(true)
    try {
      const all = await fetchSafety({ range, kind, filter, includeTest, limit: EXPORT_LIMIT, offset: 0 })
      const headers = [t('adm.colReference'), t('adm.colEvent'), t('adm.colWhen'), t('adm.colPerson'), t('adm.colReached'), t('adm.colResponse'), t('adm.colOutcome'), t('adm.testTag')]
      const rows = all.rows.map((r) => [
        r.ref, kindLabel(r), r.created_at, r.person_ref, r.notified_at, r.response_seconds, outcome(r).label, r.is_test ? t('adm.testTag') : '',
      ])
      await downloadCsv(`prevelet-safety-${range.from}-to-${range.to}.csv`, toCsv(headers, rows))
      logExport(`safety:${kind}:${filter}`, rows.length).catch(() => {})
    } finally {
      setExporting(false)
    }
  }

  const data = overview.data
  const c = data?.current
  const p = data?.previous
  const days = data?.range.days

  return (
    <AdminPage title={t('adm.helpFallResponse')} updatedAt={overview.updatedAt} loading={overview.loading || events.loading} onRefresh={refresh}>
      <FilterBar extra={<PlainButton label={t('adm.export')} icon="download-outline" disabled={exporting || !events.data?.total} onPress={runExport} />} />

      {overview.failed && data ? <StaleNotice updatedAt={overview.updatedAt} onRetry={refresh} /> : null}
      {!data ? (overview.failed ? <LoadFailed onRetry={refresh} /> : <Loading />) : null}

      {c && p ? (
        <>
          <Columns columns={kpiColumns}>
            <KpiCard label={t('adm.kpiHelp')} value={c.help_requests} current={c.help_requests} previous={p.help_requests} days={days} />
            <KpiCard
              label={t('adm.kpiHelpAnswered')}
              value={c.help_requests > 0 ? `${share(c.help_answered, c.help_requests)}%` : t('adm.notAvailable')}
              sub={c.help_requests > 0 ? t('adm.stepOf', { count: c.help_answered, total: c.help_requests }) : null}
            />
            <KpiCard label={t('adm.kpiHelpTime')} value={fmtDuration(c.help_median_seconds)} sub={t('adm.median')} />
            <KpiCard label={t('adm.kpiFalls')} value={c.falls_raised} current={c.falls_raised} previous={p.falls_raised} days={days} />
            <KpiCard label={t('adm.kpiFallsCleared')} value={c.falls_cleared} />
            <KpiCard label={t('adm.kpiFallsEscalated')} value={c.falls_escalated} sub={c.falls_escalated > 0 ? t('adm.stepOf', { count: c.falls_answered, total: c.falls_escalated }) : null} />
            <KpiCard label={t('adm.kpiFallsNoAck')} value={c.falls_no_ack} />
            <KpiCard label={t('adm.kpiFallsTime')} value={fmtDuration(c.falls_median_seconds)} sub={t('adm.median')} />
          </Columns>
          <Columns columns={content >= 860 ? 2 : 1}>
            <Panel><TrendChart title={t('adm.chartHelp')} data={data.series.map((d) => ({ day: d.day, value: d.help }))} /></Panel>
            <Panel><TrendChart title={t('adm.chartFalls')} data={data.series.map((d) => ({ day: d.day, value: d.falls }))} /></Panel>
          </Columns>
        </>
      ) : null}

      <Panel style={{ gap: SPACE[3] }}>
        <SectionTitle>{t('adm.events')}</SectionTitle>
        <ChipRow label={t('adm.colEvent')}>
          {KINDS.map((o) => <Chip key={o.value} label={t(o.label)} selected={kind === o.value} onPress={() => { setKind(o.value); setOffset(0) }} />)}
        </ChipRow>
        <ChipRow label={t('adm.colOutcome')}>
          {OUTCOMES.map((o) => <Chip key={o.value} label={t(o.label)} selected={filter === o.value} onPress={() => { setFilter(o.value); setOffset(0) }} />)}
        </ChipRow>
        {!events.data ? (events.failed ? <LoadFailed onRetry={events.refresh} /> : <Loading />) : (
          <>
            <DataTable columns={COLUMNS} rows={events.data.rows} rowKey={(r) => r.ref} empty={t('adm.noEvents')} />
            <Pager offset={offset} limit={PAGE} total={events.data.total} onChange={setOffset} />
          </>
        )}
      </Panel>
    </AdminPage>
  )
}
