import React from 'react'
import { AdminPage } from '../../components/admin/AdminShell'
import { useAdminFilters } from '../../components/admin/AdminContext'
import {
  Chip, ChipRow, Columns, DataTable, LoadFailed, Loading, Panel, SectionHeader, SectionTitle, StaleNotice, Stat, StatRow, StatStrip, StatusTag, TableCard, useAdminLayout, type Column,
} from '../../components/admin/ui'
import { SPACE } from '../../constants/design'
import { useAdminQuery } from '../../hooks/useAdminQuery'
import { fetchConsole, fetchSystem, type SystemHealth } from '../../lib/admin/api'
import { fmtWhen } from '../../lib/admin/format'
import { THEME, THEMES, applyTheme, theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { AppText } from '../../components/ui/Text'

type Job = SystemHealth['jobs'][number]

const jobName = (j: Job) => {
  const key = `adm.job${j.name.charAt(0).toUpperCase()}${j.name.slice(1).replace(/-/g, '_')}`
  const label = t(key)
  return label === key ? j.name : label
}

const JOB_COLUMNS: Column<Job>[] = [
  { key: 'job', label: t('adm.colJob'), flex: 1.6, render: jobName },
  { key: 'runs', label: t('adm.colRuns'), render: (j) => j.runs },
  { key: 'failed', label: t('adm.colFailed'), render: (j) => j.failed },
  { key: 'last', label: t('adm.colLastRun'), flex: 1.4, render: (j) => fmtWhen(j.last_end) },
  {
    key: 'state', label: t('adm.colState'),
    render: (j) => (!j.active
      ? <StatusTag level="elevated" label={t('adm.jobOff')} />
      : j.failed > 0
        ? <StatusTag level="high" label={t('adm.jobFailing')} />
        : <StatusTag level="normal" label={t('adm.jobHealthy')} />),
  },
]

export default function AdminSystem() {
  const { content } = useAdminLayout()
  const { includeTest } = useAdminFilters()
  const { data, loading, failed, updatedAt, refresh } = useAdminQuery(fetchSystem, 'system', 60_000)
  const extra = useAdminQuery(() => fetchConsole(includeTest), `${includeTest}`)

  return (
    <AdminPage title={t('adm.navSystemHealth')} subtitle={t('adm.systemBody')} updatedAt={updatedAt} loading={loading} onRefresh={refresh}>
      {failed && data ? <StaleNotice updatedAt={updatedAt} onRetry={refresh} /> : null}
      {!data ? (failed ? <LoadFailed onRetry={refresh} /> : <Loading />) : (
        <>
          {extra.data ? (
            <>
              <SectionHeader title={t('adm.diagnostics')} />
              <StatStrip items={[
                { label: t('adm.statReports'), value: extra.data.diagnostics.reports },
                { label: t('adm.statWithLogs'), value: extra.data.diagnostics.with_logs },
                { label: t('adm.statAppVersions'), value: extra.data.diagnostics.app_versions },
              ]} />
              <SectionHeader title={t('adm.feedback')} />
              <StatStrip items={[
                { label: t('adm.fbCount'), value: extra.data.feedback.count },
                { label: t('adm.fbAverage'), value: extra.data.feedback.average ?? t('adm.notAvailable') },
                { label: t('adm.statWithMessage'), value: extra.data.feedback.with_message },
              ]} />
            </>
          ) : null}
          <SectionHeader title={t('adm.jobs')} />
          <TableCard columns={JOB_COLUMNS} rows={data.jobs} rowKey={(j) => j.name} empty={t('adm.notAvailable')} />
          <Columns columns={content >= 860 ? 2 : 1}>
            <Panel>
              <SectionTitle>{t('adm.notices')}</SectionTitle>
              <StatRow>
                <Stat label={t('adm.nSent')} value={data.notices.sent} />
                <Stat label={t('adm.nSkipped')} value={data.notices.skipped} />
                <Stat label={t('adm.nFailed')} value={data.notices.failed} />
                <Stat label={t('adm.nPending')} value={data.notices.pending} />
                <Stat label={t('adm.nStuck')} value={data.notices.stuck} />
              </StatRow>
            </Panel>
            <Panel>
              <SectionTitle>{t('adm.calls')}</SectionTitle>
              <StatRow>
                <Stat label={t('adm.callsTotal')} value={data.calls.total} />
                <Stat label={t('adm.callsTimedOut')} value={data.calls.timed_out} />
                <Stat label={t('adm.callsErrors')} value={data.calls.errors} />
              </StatRow>
            </Panel>
            <Panel>
              <SectionTitle>{t('adm.privacy')}</SectionTitle>
              <StatRow>
                <Stat label={t('adm.pOpen')} value={data.privacy.open} />
                <Stat label={t('adm.pOverdue')} value={data.privacy.overdue} />
                <Stat label={t('adm.pCompleted')} value={data.privacy.completed} />
              </StatRow>
            </Panel>
          </Columns>
        </>
      )}
      <Panel style={{ gap: SPACE[2] }}>
        <SectionTitle>{t('adm.appearance')}</SectionTitle>
        <AppText variant="subhead" color={theme.text.secondaryStrong}>{t('adm.appearanceBody')}</AppText>
        <ChipRow label={t('adm.appearance')}>
          {THEMES.map((item) => (
            <Chip key={item.id} label={t(`adm.theme${item.id === 'classic' ? 'Classic' : 'Prevelet'}`)} selected={THEME === item.id} onPress={() => { applyTheme(item.id) }} />
          ))}
        </ChipRow>
      </Panel>
    </AdminPage>
  )
}
