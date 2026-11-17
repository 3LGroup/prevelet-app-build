import React from 'react'
import { Pressable, View } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { AdminPage } from '../../components/admin/AdminShell'
import { useAdminFilters } from '../../components/admin/AdminContext'
import { ADMIN_BRAND } from '../../components/admin/AdminBrand'
import { TrendChart } from '../../components/admin/TrendChart'
import {
  BarList, Columns, FilterBar, KpiCard, LoadFailed, Loading, Panel, PlainButton, SectionHeader, SectionTitle, StaleNotice, StatStrip, StatusTag, TwoColumns, useAdminLayout,
} from '../../components/admin/ui'
import { AppText } from '../../components/ui/Text'
import { iOS } from '../../components/ui/ios'
import { SPACE, TOUCH } from '../../constants/design'
import { insuranceLabel } from '../../constants/insurance'
import { useAdminQuery } from '../../hooks/useAdminQuery'
import { fetchAlerts, fetchAudit, fetchConsole, fetchOverview, fetchPeople, logExport, type ActionKey, type Overview } from '../../lib/admin/api'
import { downloadCsv, toCsv } from '../../lib/admin/csv'
import { fmtJoined, fmtWhen } from '../../lib/admin/format'
import { share } from '../../lib/admin/kpi'
import { alertKind, alertSeverity, alertStatus, auditAction } from '../../lib/admin/labels'
import { theme } from '../../lib/theme'
import { t, tCount } from '../../lib/i18n'

const open = (pathname: string, params?: Record<string, string>) => router.navigate({ pathname, params } as never)

const ACTION_FILTER: Partial<Record<ActionKey, Record<string, string>>> = {
  falls_no_ack: { kind: 'fall', filter: 'no_ack' },
  help_unanswered: { kind: 'help', filter: 'unanswered' },
}

async function exportOverview(o: Overview) {
  const headers = [t('adm.day'), t('adm.chartActive'), t('adm.chartNew'), t('adm.kpiCheckins'), t('adm.kpiHelp'), t('adm.kpiFalls'), t('adm.kpiRoutine'), t('adm.kpiReliable')]
  const rows = o.series.map((d) => [d.day, d.active_people, d.new_accounts, d.checkins, d.help, d.falls, d.routine, d.reliable])
  await downloadCsv(`prevelet-overview-${o.range.from}-to-${o.range.to}.csv`, toCsv(headers, rows))
  logExport('overview', rows.length).catch(() => {})
}

function Actions({ data }: { data: Overview }) {
  if (data.actions.length === 0) {
    return (
      <Panel style={{ gap: SPACE[1] }}>
        <StatusTag level="normal" label={t('adm.allClear')} />
        <AppText variant="subhead" color={theme.text.secondaryStrong}>{t('adm.allClearBody')}</AppText>
      </Panel>
    )
  }
  return (
    <Panel style={{ gap: SPACE[1] }}>
      <SectionTitle>{t('adm.attention')}</SectionTitle>
      {data.actions.map((a) => (
        <Pressable
          key={a.key}
          onPress={() => open(`/admin/${a.section}`, ACTION_FILTER[a.key])}
          accessibilityRole="link"
          style={{ minHeight: TOUCH.min, flexDirection: 'row', alignItems: 'center', gap: SPACE[3], justifyContent: 'space-between' }}
        >
          <View style={{ flexShrink: 1 }}>
            <StatusTag level={a.level} label={`${t(`adm.act${a.key.charAt(0).toUpperCase()}${a.key.slice(1)}`)}: ${a.count}`} />
          </View>
          <AppText variant="subhead" color={theme.text.secondaryStrong}>{a.level === 'high' ? t('adm.levelHigh') : t('adm.levelElevated')}</AppText>
        </Pressable>
      ))}
    </Panel>
  )
}

const RECENT = 6

function ListRow({ first, children }: { first: boolean; children: React.ReactNode }) {
  return (
    <View style={{ minHeight: TOUCH.min, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACE[3], paddingVertical: SPACE[2], paddingHorizontal: SPACE[4], borderTopWidth: first ? 0 : 1, borderTopColor: iOS.separator as string }}>
      {children}
    </View>
  )
}

const Faint = ({ children }: { children: React.ReactNode }) => <AppText variant="subhead" color={theme.text.secondaryStrong}>{children}</AppText>

/** Timings, kinds and masked references, like every list here. Never a reason or a name. */
function RecentAlerts() {
  const { includeTest } = useAdminFilters()
  const q = useAdminQuery(() => fetchAlerts({ kind: 'all', includeTest, limit: RECENT, offset: 0 }), `${includeTest}`)
  return (
    <>
      <SectionHeader title={t('adm.recentAlerts')} action={t('adm.viewAll')} onAction={() => open('/admin/alerts')} />
      <Panel style={{ padding: 0, overflow: 'hidden' }}>
        {!q.data ? (q.failed ? <LoadFailed onRetry={q.refresh} /> : <Loading />) : q.data.rows.length === 0 ? (
          <View style={{ padding: SPACE[4] }}><Faint>{t('adm.noAlerts')}</Faint></View>
        ) : q.data.rows.map((r, i) => {
          const s = alertSeverity(r.severity)
          return (
            <ListRow key={r.ref} first={i === 0}>
              <StatusTag level={s.level} label={s.label} />
              <AppText style={{ flex: 1, minWidth: 120 }}>{alertKind(r.kind)}</AppText>
              <Faint>{alertStatus(r)}</Faint>
              <Faint>{fmtWhen(r.created_at)}</Faint>
            </ListRow>
          )
        })}
      </Panel>
    </>
  )
}

function RecentActivity() {
  const { includeTest } = useAdminFilters()
  const q = useAdminQuery(() => fetchAudit({ group: 'activity', includeTest, limit: RECENT, offset: 0 }), `${includeTest}`)
  return (
    <>
      <SectionHeader title={t('adm.recentActivity')} action={t('adm.viewAll')} onAction={() => open('/admin/audit')} />
      <Panel style={{ padding: 0, overflow: 'hidden' }}>
        {!q.data ? (q.failed ? <LoadFailed onRetry={q.refresh} /> : <Loading />) : q.data.rows.length === 0 ? (
          <View style={{ padding: SPACE[4] }}><Faint>{t('adm.noAudit')}</Faint></View>
        ) : q.data.rows.map((r, i) => (
          <ListRow key={r.ref} first={i === 0}>
            <AppText style={{ flex: 1, minWidth: 140 }}>{auditAction(r.action)}</AppText>
            <Faint>{r.actor_ref ?? '–'}</Faint>
            <Faint>{fmtWhen(r.created_at)}</Faint>
          </ListRow>
        ))}
      </Panel>
    </>
  )
}

function NewestAccounts() {
  const { includeTest } = useAdminFilters()
  const q = useAdminQuery(() => fetchPeople({ filter: 'all', includeTest, limit: RECENT, offset: 0 }), `${includeTest}`)
  return (
    <>
      <SectionHeader title={t('adm.newestAccounts')} action={t('adm.viewAll')} onAction={() => open('/admin/people', { filter: 'all' })} />
      <Panel style={{ padding: 0, overflow: 'hidden' }}>
        {!q.data ? (q.failed ? <LoadFailed onRetry={q.refresh} /> : <Loading />) : q.data.rows.length === 0 ? (
          <View style={{ padding: SPACE[4] }}><Faint>{t('adm.noPeople')}</Faint></View>
        ) : q.data.rows.map((r, i) => (
          <ListRow key={r.ref} first={i === 0}>
            <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.brand.ink }}>
              <AppText variant="subhead" weight="600" color={theme.brand.onInk} center>{(r.email ?? r.ref).charAt(0).toUpperCase()}</AppText>
            </View>
            <View style={{ flex: 1, minWidth: 110 }}>
              <AppText weight="500" numberOfLines={1}>{r.email ?? r.ref}</AppText>
              <Faint>{fmtJoined(r.joined)}</Faint>
            </View>
            <Faint>{r.role === 'caregiver' && r.patient_ref ? t('adm.roleBoth') : r.role === 'patient' ? t('adm.roleIndividual') : r.role === 'caregiver' ? t('adm.roleCaregiver') : t('adm.roleNone')}</Faint>
          </ListRow>
        ))}
      </Panel>
    </>
  )
}

export default function AdminOverview() {
  const { range, includeTest } = useAdminFilters()
  const { kpiColumns, content } = useAdminLayout()
  const strip = useAdminQuery(() => fetchConsole(includeTest), `${includeTest}`, 60_000)
  const { data, loading, failed, updatedAt, refresh } = useAdminQuery(
    () => fetchOverview(range, includeTest),
    `${range.from}|${range.to}|${includeTest}`,
    60_000,
  )

  const c = data?.current
  const p = data?.previous
  const days = data?.range.days

  return (
    <AdminPage title={t('adm.navOverview')} subtitle={t('adm.overviewBody', { brand: ADMIN_BRAND })} updatedAt={updatedAt} loading={loading} onRefresh={() => { refresh(); strip.refresh() }}>
      {data && strip.data ? (
        <StatStrip items={[
          { label: t('adm.statIndividuals'), value: data.totals.individuals },
          { label: t('adm.statCaregivers'), value: data.totals.caregivers },
          { label: t('adm.statOpenAlerts'), value: strip.data.alerts.open },
          { label: t('adm.statTotalUsers'), value: data.totals.accounts },
          { label: t('adm.statConsentRecords'), value: strip.data.consent_records },
          { label: t('adm.statPrivacyRequests'), value: strip.data.privacy_requests },
        ]} />
      ) : null}

      {failed && data ? <StaleNotice updatedAt={updatedAt} onRetry={refresh} /> : null}
      {!data ? (failed ? <LoadFailed onRetry={refresh} /> : <Loading />) : null}

      <TwoColumns
        main={<><RecentAlerts /><RecentActivity /></>}
        side={(
          <>
            <SectionHeader title={t('adm.insurance')} />
            <Panel>
              {!data ? <Loading /> : data.insurance.length === 0 ? (
                <AppText color={theme.text.secondaryStrong}>{t('adm.noData')}</AppText>
              ) : (
                <BarList
                  items={data.insurance.map((row) => ({
                    key: row.name,
                    label: row.name === 'unknown' ? t('adm.insuranceUnknown') : insuranceLabel(row.name),
                    count: row.count,
                    total: data.totals.individuals,
                  }))}
                />
              )}
            </Panel>
            <NewestAccounts />
          </>
        )}
      />

      <SectionHeader title={t('adm.thisPeriod')} />
      <FilterBar extra={data ? <PlainButton label={t('adm.export')} icon="download-outline" onPress={() => exportOverview(data)} /> : null} />

      {data && c && p ? (
        <>
          <Actions data={data} />

          <Columns columns={kpiColumns}>
            <KpiCard
              label={t('adm.kpiActive')} value={c.active_people} current={c.active_people} previous={p.active_people} days={days}
              sub={t('adm.kpiActiveSub', { total: data.totals.individuals })}
              onPress={() => open('/admin/people', { filter: 'individuals' })}
            />
            <KpiCard
              label={t('adm.kpiNewAccounts')} value={c.new_accounts} current={c.new_accounts} previous={p.new_accounts} days={days}
              sub={t('adm.kpiNewAccountsSub', { individuals: c.new_individuals, caregivers: c.new_caregivers })}
              onPress={() => open('/admin/people', { filter: 'all' })}
            />
            <KpiCard label={t('adm.kpiCheckins')} value={c.checkins} current={c.checkins} previous={p.checkins} days={days} />
            <KpiCard
              label={t('adm.kpiDoses')} value={c.doses_confirmed} current={c.doses_confirmed} previous={p.doses_confirmed} days={days}
              sub={c.doses_timed > 0 ? t('adm.kpiDosesSub', { percent: share(c.doses_on_time, c.doses_timed) ?? 0 }) : null}
            />
            <KpiCard
              label={t('adm.kpiHelp')} value={c.help_requests} current={c.help_requests} previous={p.help_requests} days={days}
              sub={c.help_requests > 0 ? t('adm.kpiHelpSub', { percent: share(c.help_answered, c.help_requests) ?? 0 }) : null}
              onPress={() => open('/admin/safety', { kind: 'help' })}
            />
            <KpiCard
              label={t('adm.kpiFalls')} value={c.falls_raised} current={c.falls_raised} previous={p.falls_raised} days={days}
              sub={c.falls_raised > 0 ? t('adm.kpiFallsSub', { escalated: c.falls_escalated }) : null}
              onPress={() => open('/admin/safety', { kind: 'fall' })}
            />
            <KpiCard
              label={t('adm.kpiReliable')} value={c.readings_reliable} current={c.readings_reliable} previous={p.readings_reliable} days={days}
              sub={c.readings_total > 0 ? t('adm.kpiReliableSub', { percent: share(c.readings_reliable, c.readings_total) ?? 0 }) : null}
              onPress={() => open('/admin/monitoring')}
            />
            <KpiCard
              label={t('adm.kpiNotices')} value={c.notices_sent} current={c.notices_sent} previous={p.notices_sent} days={days}
              sub={c.notices_total > 0 ? t('adm.kpiNoticesSub', { failed: c.notices_failed, skipped: c.notices_skipped }) : null}
              onPress={() => open('/admin/system')}
            />
          </Columns>

          <AppText variant="subhead" color={theme.text.secondaryStrong}>
            {t('adm.totals', { accounts: data.totals.accounts, individuals: data.totals.individuals, caregivers: data.totals.caregivers, noRole: data.totals.no_role })}
            {data.totals.test_hidden > 0 ? ` ${tCount('adm.testHidden', data.totals.test_hidden)}` : ''}
            {` ${t('adm.timesInRiyadh')}`}
          </AppText>

          <Columns columns={content >= 860 ? 2 : 1}>
            <Panel><TrendChart title={t('adm.chartActive')} kind="line" data={data.series.map((d) => ({ day: d.day, value: d.active_people }))} /></Panel>
            <Panel><TrendChart title={t('adm.chartNew')} data={data.series.map((d) => ({ day: d.day, value: d.new_accounts }))} /></Panel>
          </Columns>

          <Columns columns={content >= 860 ? 2 : 1}>
            <Panel>
              <SectionTitle>{t('adm.activation')}</SectionTitle>
              <AppText variant="subhead" color={theme.text.secondaryStrong} style={{ marginBottom: SPACE[2] }}>{t('adm.activationBody')}</AppText>
              <BarList
                items={([
                  ['setup', 'adm.stepSetup', data.activation.setup, 'no_setup'],
                  ['consent', 'adm.stepConsent', data.activation.consent, 'no_consent'],
                  ['reading', 'adm.stepReading', data.activation.reading, 'no_reading'],
                  ['caregiver', 'adm.stepCaregiver', data.activation.caregiver, 'no_caregiver'],
                  ['active', 'adm.stepActive', data.activation.active, 'inactive'],
                ] as const).map(([key, label, count, filter]) => ({
                  key,
                  label: t(label),
                  count,
                  total: data.activation.individuals,
                  caption: t('adm.stepOf', { count, total: data.activation.individuals }),
                  onPress: () => open('/admin/people', { filter }),
                }))}
              />
            </Panel>
            <Panel style={{ flexDirection: 'row', gap: SPACE[3] }}>
              <Ionicons name="information-circle-outline" size={22} color={theme.text.secondaryStrong} />
              <View style={{ flex: 1 }}>
                <AppText variant="headline">{t('adm.noRevenueTitle')}</AppText>
                <AppText variant="subhead" color={theme.text.secondaryStrong}>{t('adm.noRevenue')}</AppText>
              </View>
            </Panel>
          </Columns>

          <Panel style={{ gap: SPACE[2] }}>
            <SectionTitle>{t('adm.howCounted')}</SectionTitle>
            {['adm.defActive', 'adm.defDoses', 'adm.defHelp', 'adm.defFalls', 'adm.defReliable', 'adm.defNotices', 'adm.defTest', 'adm.defBoth', 'adm.defCompare'].map((key) => (
              <AppText key={key} variant="subhead" color={theme.text.secondaryStrong}>{t(key)}</AppText>
            ))}
          </Panel>
        </>
      ) : null}
    </AdminPage>
  )
}
