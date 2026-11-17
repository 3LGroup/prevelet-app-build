/**
 * The admin portal's calls. Each function checks the caller against
 * platform_admins on the server (migration 20261101040000): nothing here is a
 * security boundary, and none of it returns a name, health value or location.
 */
import { supabase } from '../supabase'
import { ADMIN_TZ, type DateRange } from './kpi'

export interface PeriodKpis {
  new_accounts: number; new_individuals: number; new_caregivers: number
  active_people: number; checkins: number
  doses_confirmed: number; doses_timed: number; doses_on_time: number
  readings_total: number; readings_reliable: number; readings_unverified: number; readings_artifact: number
  help_requests: number; help_answered: number; help_median_seconds: number | null
  falls_raised: number; falls_cleared: number; falls_escalated: number; falls_answered: number
  falls_no_ack: number; falls_median_seconds: number | null
  routine_alerts: number
  notices_sent: number; notices_skipped: number; notices_failed: number; notices_total: number
}

export interface SeriesDay {
  day: string; active_people: number; new_accounts: number; checkins: number
  help: number; falls: number; routine: number; readings: number; reliable: number
}

export type ActionKey = 'falls_no_ack' | 'help_unanswered' | 'jobs_failed' | 'privacy_overdue'
  | 'privacy_open' | 'notices_stuck' | 'notices_failed' | 'monitoring_gaps'

export interface ActionItem {
  key: ActionKey
  level: 'high' | 'elevated'
  section: 'safety' | 'system' | 'monitoring'
  count: number
}

export interface Overview {
  generated_at: string
  range: { from: string; to: string; days: number; tz: string; include_test: boolean }
  current: PeriodKpis
  previous: PeriodKpis
  actions: ActionItem[]
  totals: { accounts: number; individuals: number; caregivers: number; no_role: number; test_hidden: number }
  activation: { individuals: number; setup: number; consent: number; reading: number; caregiver: number; active: number }
  insurance: { name: string; count: number }[]
  series: SeriesDay[]
}

export type PeopleFilter = 'all' | 'individuals' | 'caregivers' | 'no_role' | 'no_setup' | 'no_consent' | 'no_reading' | 'no_caregiver' | 'inactive'

export interface PersonRow {
  ref: string; patient_ref: string | null; role: 'patient' | 'caregiver' | null
  email: string | null; is_test: boolean; joined: string; last_sign_in: string | null
  setup_done: boolean; consented: boolean; has_device: boolean; last_reliable: string | null
  caregivers: number; people_cared_for: number; active: boolean
}

export type SafetyKind = 'all' | 'help' | 'fall'
export type SafetyFilter = 'all' | 'answered' | 'unanswered' | 'no_ack'

export interface SafetyRow {
  ref: string; person_ref: string; kind: 'help' | 'fall'; state: string | null
  wearer_response: string | null; is_test: boolean; created_at: string
  notified_at: string | null; responded_at: string | null; response_seconds: number | null
  no_ack: boolean; help_step: number | null
}

export interface Page<T> { total: number; rows: T[] }

export interface Monitoring {
  generated_at: string
  freshness: { day: number; week: number; older: number; never: number }
  devices: { provider: string; total: number; active: number; seen_day: number; last_seen: string | null }[]
  silent: { person_ref: string; provider: string | null; last_seen: string | null; last_reliable: string | null; is_test: boolean }[]
}

export interface SystemHealth {
  generated_at: string
  jobs: { name: string; schedule: string; active: boolean; runs: number; failed: number; last_end: string | null }[]
  calls: { total: number; timed_out: number; errors: number }
  notices: { sent: number; skipped: number; failed: number; pending: number; stuck: number }
  privacy: { open: number; overdue: number; completed: number; oldest_open: string | null }
  feedback: { count: number; rated: number; average: number | null }
}

export interface RecordsRow { key: string; entries: number; people: number }
export interface RecordsSummary { generated_at: string; rows: RecordsRow[] }

export interface ConsentsSummary {
  generated_at: string
  accounts: number
  no_data_consent: number
  types: { key: string; granted: number; declined: number; last_change: string | null }[]
  policies: { key: string; version: string; published_at: string | null }[]
  privacy: { open: number; overdue: number; completed: number }
}

export type AuditGroup = 'all' | 'activity' | 'admin' | 'care' | 'consent' | 'data'

export interface ConsoleSummary {
  generated_at: string
  alerts: { open: number; acknowledged: number; high_open: number }
  consent_records: number
  privacy_requests: number
  diagnostics: { reports: number; with_logs: number; app_versions: number }
  feedback: { count: number; average: number | null; with_message: number }
}

export type AlertKind = 'all' | 'help' | 'fall' | 'routine'

export interface AlertRow {
  ref: string; person_ref: string; kind: 'help' | 'fall' | 'routine'; severity: string | null; state: string | null
  level: string | null; acknowledged: boolean; is_test: boolean; created_at: string
}

export interface DeviceRow {
  ref: string; provider: string | null; serial_tail: string | null; person_ref: string; active: boolean
  last_seen: string | null; registered: string | null; is_test: boolean
}
export interface DevicePage extends Page<DeviceRow> { stats: { total: number; active: number; inactive: number } }

export interface ConsentLedger {
  total: number
  rows: { ref: string; account: string | null; key: string; granted: boolean; version: string | null; updated_at: string | null; is_test: boolean }[]
  requests: { ref: string; account: string | null; type: string; status: string; created_at: string; is_test: boolean }[]
}

export interface AuditRow {
  ref: string; action: string; entity: string | null; actor_ref: string | null; person_ref: string | null; is_test: boolean; created_at: string
}

async function call<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw new Error(error.message)
  return data as T
}

export const isPlatformAdmin = () => call<boolean>('is_platform_admin')

/** The server limits this admin to demo and test accounts whatever the screen asks for. */
export const isDemoViewer = () => call<boolean>('admin_is_demo_viewer')

export const fetchOverview = (range: DateRange, includeTest: boolean) =>
  call<Overview>('admin_overview', { p_from: range.from, p_to: range.to, p_include_test: includeTest, p_tz: ADMIN_TZ })

export const fetchPeople = (o: { search?: string; filter: PeopleFilter; includeTest: boolean; limit: number; offset: number }) =>
  call<Page<PersonRow>>('admin_people', {
    p_search: o.search || null, p_filter: o.filter, p_include_test: o.includeTest, p_limit: o.limit, p_offset: o.offset,
  })

export const fetchSafety = (o: { range: DateRange; kind: SafetyKind; filter: SafetyFilter; includeTest: boolean; limit: number; offset: number }) =>
  call<Page<SafetyRow>>('admin_safety_events', {
    p_from: o.range.from, p_to: o.range.to, p_kind: o.kind, p_filter: o.filter,
    p_include_test: o.includeTest, p_limit: o.limit, p_offset: o.offset, p_tz: ADMIN_TZ,
  })

export const fetchMonitoring = (includeTest: boolean) => call<Monitoring>('admin_monitoring', { p_include_test: includeTest })

export const fetchRecords = (range: DateRange, includeTest: boolean) =>
  call<RecordsSummary>('admin_records', { p_from: range.from, p_to: range.to, p_include_test: includeTest, p_tz: ADMIN_TZ })

export const fetchConsents = (includeTest: boolean) => call<ConsentsSummary>('admin_consents', { p_include_test: includeTest })

export const fetchAudit = (o: { group: AuditGroup; includeTest: boolean; limit: number; offset: number }) =>
  call<Page<AuditRow>>('admin_audit', { p_group: o.group, p_include_test: o.includeTest, p_limit: o.limit, p_offset: o.offset })

export const fetchConsole = (includeTest: boolean) => call<ConsoleSummary>('admin_console', { p_include_test: includeTest })

export const fetchAlerts = (o: { kind: AlertKind; search?: string; includeTest: boolean; limit: number; offset: number }) =>
  call<Page<AlertRow>>('admin_alerts', { p_kind: o.kind, p_search: o.search || null, p_include_test: o.includeTest, p_limit: o.limit, p_offset: o.offset })

export const fetchDevices = (o: { search?: string; includeTest: boolean; limit: number; offset: number }) =>
  call<DevicePage>('admin_devices', { p_search: o.search || null, p_include_test: o.includeTest, p_limit: o.limit, p_offset: o.offset })

export const fetchConsentLedger = (o: { includeTest: boolean; limit: number; offset: number }) =>
  call<ConsentLedger>('admin_consent_ledger', { p_include_test: o.includeTest, p_limit: o.limit, p_offset: o.offset })

export const fetchSystem = () => call<SystemHealth>('admin_system')

export const logExport = (kind: string, rows: number) => call<void>('admin_log_export', { p_kind: kind, p_rows: rows })
