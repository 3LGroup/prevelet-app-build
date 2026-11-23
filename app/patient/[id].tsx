import { V1_SCOPE } from '../../lib/v1Scope'
import React, { useEffect, useState, useCallback, useMemo } from 'react'
import { View, ScrollView, RefreshControl, Pressable, Platform, StyleSheet, Alert as RNAlert } from 'react-native'
import { useLocalSearchParams, Stack, router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import {
  Card,
  Badge,
  Button,
  SectionLabel,
  iOS,
  Body,
  Footnote,
  ListSection,
  Row,
  Columns,
} from '../../components/ui'
import { useResponsive } from '../../hooks'
import { AdmissionToggle, VitalsHistoryChart, MedicationManager, TaskManager, WellbeingTrend } from '../../components/caregiver'
import {
  OverviewCard, VitalsCard, RecordsCard, RemindersCard, CheckinsCard, LocationCard, CareTeamPanel,
} from '../../components/caregiver/PatientDashboardCards'
import { HomeMedicationCard } from '../../components/meds/HomeMedicationCard'
import { ActivitySection, SleepSection } from '../../components/home/ActivitySleep'
import { useCanEditCare } from '../../hooks/useCanEditCare'
import { displayName } from '../../lib/actor'
import { NicknameEditor } from '../../components/caregiver/NicknameEditor'
import { ProfileSwitcher } from '../../components/common/ProfileSwitcher'
import { GlucoseHistoryChart, InsightsCard, CaregiverOutlook } from '../../components/common'
import { useHealthOutlook } from '../../hooks/useHealthOutlook'
import { t } from '../../lib/i18n'
import { monitoringStatus } from '../../lib/monitoring-status'
import { TOUCH } from '../../constants/design'

const cap = (s?: string | null) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '--')

// Display labels for stored values. The stored value is never changed; an
// unknown value falls back to the capitalised raw value.
const GENDER_LABEL: Record<string, string> = { male: 'cg.genderMale', female: 'cg.genderFemale' }
const MOBILITY_LABEL: Record<string, string> = { walks: 'cg.mobilityWalks', wheelchair: 'cg.mobilityWheelchair', bedbound: 'cg.mobilityBedbound' }
const COGNITIVE_LABEL: Record<string, string> = { normal: 'cg.cognitiveNormal', impaired: 'cg.cognitiveImpaired' }
const labelFor = (map: Record<string, string>, s?: string | null) => (s && map[s] ? t(map[s]) : cap(s))
import { useAuthStore } from '../../stores/authStore'
import { supabase } from '../../lib/supabase'
import { coalesceReadings, mergeIncoming } from '../../lib/vitals'
import { formatDate } from '../../lib/utils'
import { ScreenGround } from '../../components/ui/Aura'
import type {
  Patient,
  Profile,
  BraceletReading,
  Medication,
  Task,
  Alert,
  MonitoringTier,
} from '../../types/database'
import { goBack } from '../../lib/nav'

interface PatientDetail extends Patient {
  profiles: Profile | null
}

/** get_monitoring_summary, for this one person. */
interface MonitoringSummary {
  last_reliable_at: string | null
  baseline_days: number | null
  open_interruption: boolean | null
  open_concerns: number | null
  last_location_lat: number | null
  last_location_lng: number | null
  last_location_at: string | null
}

// Type for the RPC get_caregiver_patient response
interface CaregiverPatientRPCResult {
  id: string
  profile_id: string
  date_of_birth: string | null
  gender: string | null
  chronic_illnesses: string[]
  blood_thinner: boolean
  mobility_status: string | null
  cognitive_status: string | null
  dialysis: boolean
  risk_tier: string
  state: string
  next_check_in: string | null
  last_check_in: string | null
  check_in_streak: number
  created_at: string
  profile_name: string | null
  profile_email: string | null
  // New monitoring tier fields
  preferred_hospitals: string[]
  monitoring_tier: number
  caregiver_override: boolean
  caregiver_override_until: string | null
  caregiver_override_by: string | null
  baseline_score: number
  total_score: number
}

// Bar options for the loading / not-found states, created once.
const LOADING_BAR = { title: '' }
const NOT_FOUND_BAR = { title: t('cg.patient') }

/**
 * A caregiver's dashboard for one person (File 02 §5): a set of calm,
 * tappable cards — Overview, Vitals & Trends, Medications, Tasks & Reminders,
 * Medical Records, Check-ins, Location and Care Team. NEWS2, the clinical
 * tier and the monitoring schedule live one level deeper, in
 * app/clinical/[id] (Overview › Clinical detail).
 */
export default function PatientDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { user } = useAuthStore()
  const { isWide } = useResponsive()
  const [patient, setPatient] = useState<PatientDetail | null>(null)
  // Open alerts in total — the list below only holds the newest 20.
  const [openAlertCount, setOpenAlertCount] = useState<number | null>(null)
  const [latestReading, setLatestReading] = useState<BraceletReading | null>(null)
  // Steps and sleep rows for the Activity & Sleep cards (22 Nov 2026).
  const [actRows, setActRows] = useState<BraceletReading[]>([])
  // get_caregiver_patient doesn't return the step goal; read it as the Activity screen does.
  const [stepGoal, setStepGoal] = useState<number | null>(null)
  // Adding / changing medicines and tasks: the Care Admin only (File 02, 22 Nov 2026).
  const canEdit = useCanEditCare(id, 'caregiver') === true
  const [summary, setSummary] = useState<MonitoringSummary | null>(null)
  const [medications, setMedications] = useState<Medication[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [manageMeds, setManageMeds] = useState(false)
  // Bumped on pull-to-refresh so the self-loading cards reload too.
  const [refreshKey, setRefreshKey] = useState(0)
  // The forecast runs once the patient row lands and then only on refresh —
  // it reads weeks of data and, in AI mode, costs a model call.
  const outlook = useHealthOutlook(patient)

  const fetchPatientData = useCallback(async () => {
    if (!id) return

    try {
      // Use RPC function to get patient data (bypasses RLS)
      const { data: rpcData, error: rpcError } = await supabase
        .rpc('get_caregiver_patient', { p_patient_id: id })

      if (rpcError) {
        console.error('RPC error:', rpcError)
        throw rpcError
      }

      // RPC returns array, get first result
      const rpcPatient = (rpcData as CaregiverPatientRPCResult[] | null)?.[0]

      if (rpcPatient) {
        const profile: Profile = {
          id: rpcPatient.profile_id,
          name: rpcPatient.profile_name,
          email: rpcPatient.profile_email,
          role: 'patient',
          created_at: rpcPatient.created_at,
        }

        setPatient({
          id: rpcPatient.id,
          profile_id: rpcPatient.profile_id,
          date_of_birth: rpcPatient.date_of_birth,
          gender: rpcPatient.gender,
          chronic_illnesses: rpcPatient.chronic_illnesses || [],
          medications: [],
          blood_thinner: rpcPatient.blood_thinner,
          mobility_status: rpcPatient.mobility_status as any,
          cognitive_status: rpcPatient.cognitive_status as any,
          dialysis: rpcPatient.dialysis,
          risk_tier: rpcPatient.risk_tier as any,
          state: rpcPatient.state as any,
          next_check_in: rpcPatient.next_check_in,
          last_check_in: rpcPatient.last_check_in,
          check_in_streak: rpcPatient.check_in_streak,
          admission_reason: null,
          admitted_at: null,
          created_at: rpcPatient.created_at,
          preferred_hospitals: rpcPatient.preferred_hospitals || [],
          monitoring_tier: (rpcPatient.monitoring_tier || 1) as MonitoringTier,
          caregiver_override: rpcPatient.caregiver_override || false,
          caregiver_override_until: rpcPatient.caregiver_override_until,
          caregiver_override_by: rpcPatient.caregiver_override_by,
          baseline_score: rpcPatient.baseline_score || 0,
          total_score: rpcPatient.total_score || 0,
          profiles: profile,
        })
      }

      // Readings, medications, tasks, alerts and the monitoring summary are
      // independent — fetch them together (one after another took several
      // seconds on a phone). Readings are a window, coalesced: the MT4 watch
      // sends each vital in its own sparse packet, so the newest row alone is
      // usually a heartbeat with null HR/SpO2/temp/BP (see lib/vitals).
      const [{ data: readings }, { data: meds }, { data: taskData }, { data: alertData }, { count: openCount }, { data: sum }, { data: act }, { data: goalRow }] = await Promise.all([
        supabase.from('bracelet_readings').select('*').eq('patient_id', id).eq('quality', 'reliable').order('timestamp', { ascending: false }).limit(30),
        supabase.from('medications').select('*').eq('patient_id', id).order('name'),
        supabase.from('tasks').select('*').eq('patient_id', id).order('due_at', { ascending: false }).limit(20),
        supabase.from('alerts').select('*').eq('patient_id', id).neq('state', 'pending').order('created_at', { ascending: false }).limit(20),
        supabase.from('alerts').select('id', { count: 'exact', head: true })
          .eq('patient_id', id).eq('acknowledged', false).neq('state', 'pending'),
        supabase.rpc('get_monitoring_summary', { p_patient_ids: [id] }),
        supabase.from('bracelet_readings').select('id, timestamp, steps, sleep_minutes, quality').eq('patient_id', id)
          .eq('quality', 'reliable').or('steps.not.is.null,sleep_minutes.gt.0')
          .order('timestamp', { ascending: false }).limit(120),
        supabase.from('patients').select('step_goal').eq('id', id).maybeSingle(),
      ])
      setActRows((act as BraceletReading[] | null) ?? [])
      setStepGoal((goalRow as { step_goal?: number | null } | null)?.step_goal ?? null)
      setOpenAlertCount(openCount ?? null)
      setLatestReading(coalesceReadings(readings))
      setSummary(((sum as MonitoringSummary[] | null) ?? [])[0] ?? null)
      if (meds) setMedications(meds)
      if (taskData) setTasks(taskData)
      if (alertData) setAlerts(alertData)
    } catch (error) {
      console.error('Failed to fetch patient data:', error)
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    fetchPatientData()
  }, [fetchPatientData])

  // TRUE REALTIME: push each new reading into the vitals card the instant it lands
  // (MT4 gateway / in-app / simulator), mirroring the patient dashboard. The
  // caregiver's RLS already grants read on linked patients' readings, so realtime
  // delivers them; mergeIncoming carries forward sparse-packet vitals.
  useEffect(() => {
    if (!id) return
    const channel = supabase
      .channel(`cg_bracelet_readings:${id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'bracelet_readings',
          filter: `patient_id=eq.${id}`,
        },
        (payload) => setLatestReading((prev) => mergeIncoming(prev, payload.new as BraceletReading)),
      )
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [id])

  const onRefresh = async () => {
    setRefreshing(true)
    setRefreshKey((k) => k + 1)
    await fetchPatientData()
    setRefreshing(false)
  }

  const handleAcknowledgeAlert = async (alertId: string) => {
    // Optionally capture a note (Layer 03: "Acknowledge alert · Add a note").
    let note: string | null = null
    if (Platform.OS === 'web') {
      const r = window.prompt(t('cg.addNoteOptional'), '')
      note = r && r.trim() ? r.trim() : null
    }

    const nowIso = new Date().toISOString()
    const { error } = await supabase
      .from('alerts')
      .update({
        acknowledged: true,
        acknowledged_at: nowIso,
        acknowledged_by: user?.id || null,
        ...(note ? { note } : {}),
      })
      .eq('id', alertId)

    if (error) {
      console.error('Failed to acknowledge alert:', error)
      const m = t('cg.ackFailed')
      if (Platform.OS === 'web') window.alert(m); else RNAlert.alert(t('cg.alertsTitle'), m)
      return
    }

    setAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? { ...a, acknowledged: true, acknowledged_at: nowIso, note: note ?? a.note } : a))
    )
    setOpenAlertCount((n) => (n == null ? n : Math.max(0, n - 1)))
  }

  // Stable bar options (components/ui/Screen.tsx explains why). Declared
  // before the early returns so the hook order never changes.
  const barName = patient?.profiles?.name || t('cg.patient')
  const barOptions = useMemo(() => ({ title: barName }), [barName])

  if (loading) {
    return (
      // Same tree as the loaded page (ground > header options > ScrollView),
      // so React keeps ONE native scroll view from the first frame — the one
      // the navigation bar tracks to collapse its large title.
      <ScreenGround>
        <Stack.Screen options={LOADING_BAR} />
        <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.centerFill}>
          <Body color={iOS.secondaryLabel}>{t('cg.loading')}</Body>
        </ScrollView>
      </ScreenGround>
    )
  }

  if (!patient) {
    return (
      <ScreenGround>
        <Stack.Screen options={NOT_FOUND_BAR} />
        <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[styles.centerFill, { padding: 24 }]}>
          <Ionicons name="person-outline" size={64} color={iOS.secondaryLabel} />
          <Body color={iOS.secondaryLabel} style={{ marginTop: 16 }}>{t('cg.patientNotFound')}</Body>
          <View style={{ marginTop: 16 }}>
            <Button onPress={() => goBack()}>{t('cg.goBack')}</Button>
          </View>
        </ScrollView>
      </ScreenGround>
    )
  }

  const openCount = openAlertCount ?? alerts.filter((a) => !a.acknowledged).length
  const lastReliableAt = summary?.last_reliable_at ?? latestReading?.timestamp ?? null
  // File 03a: never "Stable" on stale or missing data.
  const status = monitoringStatus({
    lastReliableAt,
    openInterruption: !!summary?.open_interruption,
    openConcerns: summary?.open_concerns ?? openCount,
    baselineDays: summary?.baseline_days ?? undefined,
  })
  const pendingTasks = tasks.filter((x) => x.status === 'pending').length
  const name = displayName(patient.profiles)

  return (
    <ScreenGround>
      {/* The real iOS navigation bar (components/ui/nativeHeader): the name is
          its large title, collapsing into the bar on scroll; system back
          button and swipe-back. */}
      <Stack.Screen options={barOptions} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.scrollContent, isWide ? styles.scrollContentWide : null]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={iOS.tint} />
        }
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.switcher}>
          <ProfileSwitcher current={{ kind: 'person', id: patient.id, name: barName }} />
        </View>

        {/* Nickname and admission state, under the title */}
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <NicknameEditor patientId={patient.id} formalName={patient.profiles?.name || t('cg.thisPerson')} />
          </View>
          <AdmissionToggle
            patient={patient}
            patientName={patient.profiles?.name || t('cg.patient')}
            onUpdate={fetchPatientData}
          />
        </View>

        <Columns cols={2} gap={16}>
          <OverviewCard
            patientId={patient.id}
            status={status}
            lastReliableAt={lastReliableAt}
            admitted={patient.state === 'admitted'}
            alerts={alerts}
            openCount={openCount}
            pendingTasks={pendingTasks}
            nextCheckIn={patient.next_check_in}
            lastCheckIn={patient.last_check_in}
            onAcknowledge={handleAcknowledgeAlert}
          />
          <VitalsCard
            reading={latestReading} status={status} lastReliableAt={lastReliableAt}
            onSeeAll={() => router.push({ pathname: '/vitals', params: { patientId: id! } } as any)}
          />
        </Columns>

        {/* Trends — supporting detail for the Vitals card */}
        <SectionLabel className="mt-7">{t('cgd.trends')}</SectionLabel>
        <Columns cols={2} gap={16}>
          <VitalsHistoryChart patientId={id!} hours={24} />
          <GlucoseHistoryChart patientId={id!} hours={24} />
        </Columns>
        {/* Activity & Sleep — the person's own screens, read-only for a caregiver
            (no goal editing, no planner): founder's 15 Nov design, 22 Nov 2026. */}
        <SectionLabel className="mt-7">{t('cgd.activitySleep')}</SectionLabel>
        <Columns cols={2} gap={16}>
          <ActivitySection rows={actRows} goal={stepGoal} patientId={id!} />
          <SleepSection rows={actRows} patientId={id!} />
        </Columns>
        <View style={{ marginTop: 16, gap: 16 }}>
          {/* Wellbeing trend (post-discharge; self-hides if no entries) */}
          <WellbeingTrend patientId={id} />
          {/* Health outlook — the disease-risk forecast, written for a family
              member — above the short-horizon Insights card. */}
          {V1_SCOPE.predictiveInsights ? (
            <CaregiverOutlook forecast={outlook.forecast} loading={outlook.loading}
              dataLimited={status === 'not_current' || status === 'unavailable' || status === 'no_device'} />
          ) : null}
          {V1_SCOPE.predictiveInsights ? <InsightsCard patient={patient} /> : null}
        </View>

        {/* Medications — today's doses first. A caregiver confirms with the
            same two-step flow ("Did {name} take their medication?"),
            recorded as caregiver-confirmed, never "administered". */}
        <SectionLabel className="mt-7">{t('cg.tabMeds')}</SectionLabel>
        <HomeMedicationCard
          patientId={id!}
          patientPreferredName={name}
          viewer="caregiver"
          showManage={false}
          onChanged={fetchPatientData}
          onManage={() => setManageMeds(true)}
          onAdd={() => setManageMeds(true)}
          canEdit={canEdit}
        />
        {canEdit ? null : <Footnote color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{t('cgd.adminOnlyEdits')}</Footnote>}
        {canEdit ? <Pressable
          onPress={() => setManageMeds((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded: manageMeds }}
          style={styles.disclosure}
        >
          <Body weight="600" color={iOS.link} style={{ flex: 1 }}>{t('cgd.manageMedications')}</Body>
          <Ionicons name={manageMeds ? 'chevron-up' : 'chevron-down'} size={16} color={iOS.link} />
        </Pressable> : null}
        {manageMeds && canEdit ? (
          <MedicationManager patientId={id!} medications={medications} onUpdate={fetchPatientData} />
        ) : null}

        {/* Tasks & Reminders */}
        <SectionLabel className="mt-7">{t('cgd.tasks')}</SectionLabel>
        <TaskManager patientId={id!} tasks={tasks} onUpdate={fetchPatientData} canEdit={canEdit} />

        <View style={{ marginTop: 28 }}>
          <Columns cols={2} gap={16}>
            <RecordsCard patientId={patient.id} refreshKey={refreshKey} />
            <RemindersCard patientId={patient.id} refreshKey={refreshKey} />
            <CheckinsCard
              patientId={patient.id}
              lastCheckIn={patient.last_check_in}
              refreshKey={refreshKey}
              timezone={patient.timezone}
              monthlyDueOn={patient.monthly_review_due_on}
              createdAt={patient.created_at}
            />
            <LocationCard
              lat={summary?.last_location_lat ?? null}
              lng={summary?.last_location_lng ?? null}
              at={summary?.last_location_at ?? null}
            />
            <CareTeamPanel patientId={patient.id} patientName={name ?? t('cg.patient')} refreshKey={refreshKey} />
          </Columns>
        </View>

        {/* Background information, set once — last. */}
        <View style={{ marginTop: 28 }}>
          <ListSection header={t('cg.patientInformation')}>
            {patient.date_of_birth ? <Row label={t('cg.dateOfBirth')} value={formatDate(patient.date_of_birth)} /> : null}
            {patient.gender ? <Row label={t('cg.gender')} value={labelFor(GENDER_LABEL, patient.gender)} /> : null}
            {patient.mobility_status ? <Row label={t('cg.mobility')} value={labelFor(MOBILITY_LABEL, patient.mobility_status)} /> : null}
            {patient.cognitive_status ? <Row label={t('cg.cognitiveStatus')} value={labelFor(COGNITIVE_LABEL, patient.cognitive_status)} /> : null}
          </ListSection>

          {(patient.chronic_illnesses.length > 0 || patient.blood_thinner || patient.dialysis) && (
            <View style={{ marginTop: 12 }}>
              <Card>
                <Body weight="600" style={{ marginBottom: 10 }}>{t('cg.conditions')}</Body>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {patient.chronic_illnesses.map((illness) => (
                    <Badge key={illness} variant="secondary">{illness}</Badge>
                  ))}
                  {patient.blood_thinner && <Badge variant="warning">{t('cg.bloodThinner')}</Badge>}
                  {patient.dialysis && <Badge variant="secondary">{t('cg.dialysis')}</Badge>}
                </View>
              </Card>
            </View>
          )}
        </View>
      </ScrollView>
    </ScreenGround>
  )
}

const styles = StyleSheet.create({
  switcher: { marginBottom: 12 },
  // Under the native large title, inside the scroll view (which already pads
  // the sides), so it scrolls with the page like an iOS detail screen.
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 2,
    paddingBottom: 14,
  },
  disclosure: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH.min, marginTop: 4 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 40 },
  centerFill: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  // Wide web: centered, capped-width column so the cards fill the desktop
  // area next to the sidebar without stretching edge-to-edge.
  scrollContentWide: { paddingHorizontal: 40, width: '100%', maxWidth: 1100, alignSelf: 'center' },
})
