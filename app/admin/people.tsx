import React, { useEffect, useState } from 'react'
import { View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { AdminPage } from '../../components/admin/AdminShell'
import { useAdminFilters } from '../../components/admin/AdminContext'
import {
  Chip, ChipRow, LoadFailed, Loading, Pager, PlainButton, StaleNotice, StatusTag, TableCard, TestTag, Toolbar, type Column,
} from '../../components/admin/ui'
import { AppText } from '../../components/ui/Text'
import { SPACE } from '../../constants/design'
import { useAdminQuery } from '../../hooks/useAdminQuery'
import { fetchPeople, logExport, type PeopleFilter, type PersonRow } from '../../lib/admin/api'
import { downloadCsv, toCsv } from '../../lib/admin/csv'
import { fmtJoined, fmtWhen } from '../../lib/admin/format'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'

const PAGE = 25
const EXPORT_LIMIT = 500
const PILLS: PeopleFilter[] = ['all', 'individuals', 'caregivers']
const FILTERS: PeopleFilter[] = ['all', 'individuals', 'caregivers', 'no_role', 'no_setup', 'no_consent', 'no_reading', 'no_caregiver', 'inactive']

const filterLabel = (f: PeopleFilter) => t(`adm.f${f.charAt(0).toUpperCase()}${f.slice(1)}`)
const roleLabel = (r: PersonRow) => (r.role === 'caregiver' && r.patient_ref ? t('adm.roleBoth') : r.role === 'patient' ? t('adm.roleIndividual') : r.role === 'caregiver' ? t('adm.roleCaregiver') : t('adm.roleNone'))
const links = (r: PersonRow) => (r.role === 'caregiver' ? t('adm.linksPeople', { count: r.people_cared_for }) : r.role === 'patient' ? t('adm.linksCaregivers', { count: r.caregivers }) : '–')

const ACCOUNT: Column<PersonRow> = {
    key: 'ref', label: t('adm.colAccount'), flex: 1.6,
    render: (r) => (
      <View style={{ gap: 2 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACE[2] }}>
          <AppText variant="subhead" weight="600" style={{ flexShrink: 1 }}>{r.email ?? r.ref}</AppText>
          {r.is_test ? <TestTag /> : null}
        </View>
        <AppText variant="subhead" color={theme.text.secondaryStrong}>{r.ref}</AppText>
      </View>
    ),
}
const JOINED: Column<PersonRow> = { key: 'joined', label: t('adm.colJoined'), render: (r) => fmtJoined(r.joined) }
const SIGN_IN: Column<PersonRow> = { key: 'sign', label: t('adm.colLastSignIn'), render: (r) => fmtJoined(r.last_sign_in) }
const READING: Column<PersonRow> = { key: 'reading', label: t('adm.colLastReading'), render: (r) => (r.patient_ref ? fmtWhen(r.last_reliable) : '–') }
const LINKS: Column<PersonRow> = { key: 'links', label: t('adm.colLinks'), render: links }
const STATUS: Column<PersonRow> = {
  key: 'status', label: t('adm.colStatus'),
  render: (r) => (r.patient_ref
    ? <StatusTag level={r.active ? 'normal' : 'elevated'} label={r.active ? t('adm.activeTag') : t('adm.inactiveTag')} />
    : '–'),
}
const ROLE: Column<PersonRow> = { key: 'role', label: t('adm.colRole'), render: roleLabel }

/** The same list, with the columns that fit who it lists. */
const columnsFor = (filter: PeopleFilter): Column<PersonRow>[] => {
  if (filter === 'caregivers') return [ACCOUNT, LINKS, SIGN_IN, JOINED]
  if (filter === 'all' || filter === 'no_role') return [ACCOUNT, ROLE, SIGN_IN, READING, JOINED]
  return [ACCOUNT, STATUS, READING, LINKS, JOINED]
}
const titleFor = (filter: PeopleFilter) => (filter === 'caregivers' ? t('adm.navCaregivers') : filter === 'individuals' ? t('adm.navIndividuals') : t('adm.navAccounts'))
const bodyFor = (filter: PeopleFilter) => (filter === 'caregivers' ? t('adm.caregiversBody') : filter === 'individuals' ? t('adm.individualsBody') : t('adm.accountsBody'))

export default function AdminPeople() {
  const params = useLocalSearchParams<{ filter?: string }>()
  const { includeTest } = useAdminFilters()
  const [filter, setFilter] = useState<PeopleFilter>('all')
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)
  const [exporting, setExporting] = useState(false)

  // Opened from a KPI or an activation step.
  useEffect(() => {
    setFilter(params.filter && FILTERS.includes(params.filter as PeopleFilter) ? params.filter as PeopleFilter : 'all')
    setOffset(0)
  }, [params.filter])
  useEffect(() => setOffset(0), [includeTest])

  const { data, loading, failed, updatedAt, refresh } = useAdminQuery(
    () => fetchPeople({ search, filter, includeTest, limit: PAGE, offset }),
    `${search}|${filter}|${includeTest}|${offset}`,
  )

  const runExport = async () => {
    setExporting(true)
    try {
      const all = await fetchPeople({ search, filter, includeTest, limit: EXPORT_LIMIT, offset: 0 })
      const headers = [t('adm.colReference'), t('adm.colAccount'), t('adm.colRole'), t('adm.colJoined'), t('adm.colLastSignIn'), t('adm.colLastReading'), t('adm.colLinks'), t('adm.colStatus'), t('adm.testTag')]
      const rows = all.rows.map((r) => [
        r.ref, r.email, roleLabel(r), r.joined, r.last_sign_in, r.last_reliable, links(r),
        r.patient_ref ? (r.active ? t('adm.activeTag') : t('adm.inactiveTag')) : '', r.is_test ? t('adm.testTag') : '',
      ])
      await downloadCsv(`prevelet-people-${filter}.csv`, toCsv(headers, rows))
      logExport(`people:${filter}`, rows.length).catch(() => {})
    } finally {
      setExporting(false)
    }
  }

  return (
    <AdminPage title={titleFor(filter)} subtitle={bodyFor(filter)} updatedAt={updatedAt} loading={loading} onRefresh={refresh}>
      <Toolbar
        value={draft}
        onChange={setDraft}
        onSubmit={() => { setSearch(draft.trim()); setOffset(0) }}
        placeholder={t('adm.searchPlaceholder')}
        count={data ? t('adm.resultCount', { count: data.total }) : undefined}
        extra={<PlainButton label={t('adm.export')} icon="download-outline" disabled={exporting || !data?.total} onPress={runExport} />}
      />
      <ChipRow label={t('adm.filterLabel')}>
        {PILLS.map((f) => <Chip key={f} label={filterLabel(f)} selected={filter === f} onPress={() => { setFilter(f); setOffset(0); router.setParams({ filter: f }) }} />)}
        {PILLS.includes(filter) ? null : <Chip label={filterLabel(filter)} selected onPress={() => { setFilter('all'); setOffset(0); router.setParams({ filter: 'all' }) }} />}
      </ChipRow>

      {failed && data ? <StaleNotice updatedAt={updatedAt} onRetry={refresh} /> : null}
      {!data ? (failed ? <LoadFailed onRetry={refresh} /> : <Loading />) : (
        <>
          <TableCard columns={columnsFor(filter)} rows={data.rows} rowKey={(r) => r.ref} empty={t('adm.noPeople')} />
          <Pager offset={offset} limit={PAGE} total={data.total} onChange={setOffset} />
        </>
      )}
    </AdminPage>
  )
}
