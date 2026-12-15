import { isUrgentCategory } from '../../lib/alert-delivery'
import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import { View, FlatList, RefreshControl, Pressable, Platform, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Screen, Card, CardContent, Button, SectionLabel, AppText, SecondaryText, iOS, Columns } from '../../components/ui'
import { PatientCard, AddPatientDialog, AlertPopup } from '../../components/caregiver'
import { RoleSwitchButton } from '../../components/common/RoleSwitchButton'
import { router, useFocusEffect } from 'expo-router'
import { takePendingPerson } from '../../lib/my-health'
import { homeGreeting } from '../../lib/home/greeting'
import { NetworkStatus } from '../../components/common'
import { useSettingsStore } from '../../stores/settingsStore'
import { useAuthStore } from '../../stores/authStore'
import { useRealtimeAlerts, useResponsive } from '../../hooks'
import { supabase } from '../../lib/supabase'
import { initAudioContext } from '../../lib/alert-sound'
import { coalesceReadings } from '../../lib/vitals'
import { greetingName } from '../../lib/actor'
import { theme } from '../../lib/theme'
import type { PatientWithLatestReading, Alert, Profile, MonitoringTier, Medication, MedicationLog } from '../../types/database'
import { hasLateDose } from '../../lib/meds/doses'
import { cardNotice, noticeClass, CARD_URGENT_WINDOW_MS } from '../../lib/caregiverInbox'
import { t } from '../../lib/i18n'
import { PreveletWordmark } from '../../components/brand/PreveletMark'
import { stepsToday } from '../../components/home/ActivitySleep'

// Type for the RPC get_caregiver_patients response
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
  monitoring_tier: number | null
  state: string
  next_check_in: string | null
  last_check_in: string | null
  check_in_streak: number
  created_at: string
  profile_name: string | null
  profile_email: string | null
  unacknowledged_alerts_count: number
}

// The logo and name above the greeting (Nov 2026 updates, item 8), as on the
// patient Home. A constant, so the header isn't rebuilt on every render.
// Her Home header: logo symbol 40 x 40, wordmark 20 pt (15 Nov 2026 handoff).
const HOME_LOGO = <PreveletWordmark height={40} wordSize={20} />

export default function CaregiverDashboard() {
  const { profile, user } = useAuthStore()
  const { isWide } = useResponsive()
  const [patients, setPatients] = useState<PatientWithLatestReading[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [showAddPatient, setShowAddPatient] = useState(false)

  // Alert popup state
  const [showAlertPopup, setShowAlertPopup] = useState(false)
  const [currentAlert, setCurrentAlert] = useState<Alert | null>(null)

  // Memoize patient IDs to prevent unnecessary re-renders and re-subscriptions
  const patientIds = useMemo(() => patients.map((p) => p.id), [patients])

  // Handle a new ROUTINE alert. Falls and SOS (assistance / critical) are the
  // root-mounted UrgentAlertHost's job on every screen, not this popup's.
  // Which routine severities pop up is the caregiver's choice (Settings →
  // Notifications).
  const handleNewAlert = useCallback((alert: Alert) => {
    const prefs = useSettingsStore.getState()
    if (isUrgentCategory(alert.category) || /^(sos\b|fall detected)/i.test(alert.reason || '')) return
    // In-app-only information (File 06: temperature, SpO₂, the clinical
    // engine's findings) waits in Alerts; it never pops up or rings.
    if (alert.push === false) return
    const wanted = alert.severity === 'high' ? prefs.notifHigh
      : alert.severity === 'medium' ? prefs.notifMedium
      : prefs.notifLow
    if (wanted) {
      setCurrentAlert(alert)
      setShowAlertPopup(true)
    }
  }, [])

  // Use realtime alerts hook with callback
  const { unreadCount, acknowledgeAlert } = useRealtimeAlerts({
    patientIds,
    onNewAlert: handleNewAlert,
  })

  // Track if audio context has been initialized
  const audioInitializedRef = useRef(false)

  // Initialize audio context on first user interaction (web only)
  useEffect(() => {
    if (Platform.OS !== 'web') return
    if (audioInitializedRef.current) return

    const handleInteraction = () => {
      if (!audioInitializedRef.current) {
        audioInitializedRef.current = true
        initAudioContext()
      }
      window.removeEventListener('click', handleInteraction)
      window.removeEventListener('touchstart', handleInteraction)
    }

    window.addEventListener('click', handleInteraction)
    window.addEventListener('touchstart', handleInteraction)

    return () => {
      window.removeEventListener('click', handleInteraction)
      window.removeEventListener('touchstart', handleInteraction)
    }
  }, [])

  const fetchPatients = useCallback(async () => {
    if (!user) return

    try {
      // Use RPC function to get all patients linked to this caregiver
      // This bypasses RLS and returns patient data with profile info
      const { data: rpcData, error: rpcError } = await supabase
        .rpc('get_caregiver_patients')

      if (rpcError) {
        console.error('RPC error:', rpcError)
        throw rpcError
      }

      const patientData = rpcData as CaregiverPatientRPCResult[] | null

      if (!patientData || patientData.length === 0) {
        setPatients([])
        setLoading(false)
        return
      }

      // Freshness for every card in one call: never "Stable" on stale data.
      const { data: summaryRows } = await supabase
        .rpc('get_monitoring_summary', { p_patient_ids: patientData.map((p) => p.id) })
      const summary = new Map(((summaryRows as any[] | null) ?? []).map((s) => [s.patient_id, s]))
      // The person's own Home choices and step goal, for the card's vitals row and Activity ring.
      const { data: choiceRows } = await supabase.from('patients')
        .select('id, step_goal, hidden_vitals, glucose_on_home, timezone').in('id', patientData.map((p) => p.id))
      const choices = new Map(((choiceRows as any[] | null) ?? []).map((c) => [c.id, c]))

      // Fetch additional data for each patient with error handling per patient
      const patientResults = await Promise.allSettled(
        patientData.map(async (rpcPatient) => {
          try {
            // Build profile object from RPC result
            const profile: Profile = {
              id: rpcPatient.profile_id,
              name: rpcPatient.profile_name,
              email: rpcPatient.profile_email,
              role: 'patient',
              created_at: rpcPatient.created_at,
            }

            // Coalesce a window of readings rather than taking the newest row. The
            // cellular watch sends each vital in its own sparse packet and emits a
            // steps/battery heartbeat in between, so the single newest row is
            // usually one with every vital null — this card showed a patient with
            // no vitals at all while HR, BP and SpO2 were arriving fine. The other
            // two vitals screens already coalesce; this one was the last holdout.
            // The five lookups are independent — run them together.
            const today = new Date()
            today.setHours(0, 0, 0, 0)
            const tomorrow = new Date(today.getTime() + 864e5)
            const [{ data: readingRows }, { data: glucose }, { count: tasksCount }, { data: medications }, { count: takenCount }, { data: todayTasks }, { data: help }, { data: doseMeds }, { data: doseLogs }] = await Promise.all([
              supabase.from('bracelet_readings').select('*').eq('patient_id', rpcPatient.id).eq('quality', 'reliable')
                .order('timestamp', { ascending: false }).limit(30),
              supabase.from('glucose_readings').select('*').eq('patient_id', rpcPatient.id)
                .order('measured_at', { ascending: false }).limit(1).maybeSingle(),
              supabase.from('tasks').select('*', { count: 'exact', head: true })
                .eq('patient_id', rpcPatient.id).eq('status', 'pending'),
              supabase.from('medications').select('id, times').eq('patient_id', rpcPatient.id).eq('status', 'active'),
              supabase.from('medication_logs').select('*', { count: 'exact', head: true })
                .eq('patient_id', rpcPatient.id).eq('status', 'taken').gte('created_at', today.toISOString()),
              supabase.from('tasks').select('status').eq('patient_id', rpcPatient.id)
                .gte('due_at', today.toISOString()).lt('due_at', tomorrow.toISOString()),
              // Open alerts for the card's dot (V1 backend spec 4: urgent red, attention
              // amber), over the Notifications tab's 30 days; an urgent one counts only
              // within the hour, so an old test alert left open can't keep it red.
              supabase.from('alerts').select('id, category, severity, state, acknowledged, responder_id, push, created_at')
                .eq('patient_id', rpcPatient.id).in('state', ['open', 'escalated']).is('responder_id', null)
                .eq('acknowledged', false).gte('created_at', new Date(Date.now() - 30 * 864e5).toISOString())
                .order('created_at', { ascending: false }).limit(50),
              // A dose 30 min late with no answer: the Regular (purple) dot.
              supabase.from('medications').select('*').eq('patient_id', rpcPatient.id).eq('status', 'active'),
              supabase.from('medication_logs').select('*').eq('patient_id', rpcPatient.id)
                .gte('scheduled_time', new Date(Date.now() - 2 * 864e5).toISOString()),
            ])
            const choice = choices.get(rpcPatient.id)
            const openAlerts = (help as (Pick<Alert, 'id' | 'category' | 'severity' | 'state' | 'acknowledged' | 'responder_id' | 'push' | 'created_at'>)[] | null) ?? []
            const openHelp = openAlerts.find((a) => noticeClass(a) === 'urgent' && (a.category === 'assistance' || a.category === 'critical')
              && Date.now() - Date.parse(a.created_at) <= CARD_URGENT_WINDOW_MS)
            const lateDose = hasLateDose((doseMeds as Medication[] | null) ?? [], (doseLogs as MedicationLog[] | null) ?? [], new Date(), choice?.timezone ?? undefined)
            const taskList = (todayTasks as { status: string }[] | null) ?? []
            const reading = coalesceReadings(readingRows as any)

            // Total scheduled doses today (a medication can have several times;
            // one with no times counts as one dose).
            let totalScheduledDoses = 0
            if (medications) {
              for (const med of medications) {
                const times = med.times as string[] | null
                totalScheduledDoses += times && times.length > 0 ? times.length : 1
              }
            }

            // Build the patient object matching PatientWithLatestReading
            const patient: PatientWithLatestReading = {
              id: rpcPatient.id,
              profile_id: rpcPatient.profile_id,
              date_of_birth: rpcPatient.date_of_birth,
              gender: rpcPatient.gender,
              chronic_illnesses: rpcPatient.chronic_illnesses || [],
              medications: [], // Legacy field
              blood_thinner: rpcPatient.blood_thinner,
              mobility_status: rpcPatient.mobility_status as any,
              cognitive_status: rpcPatient.cognitive_status as any,
              dialysis: rpcPatient.dialysis,
              risk_tier: rpcPatient.risk_tier as any,
              monitoring_tier: (rpcPatient.monitoring_tier as MonitoringTier) || 1,
              caregiver_override: false,
              caregiver_override_until: null,
              caregiver_override_by: null,
              baseline_score: 0,
              total_score: 0,
              preferred_hospitals: [],
              state: rpcPatient.state as any,
              next_check_in: rpcPatient.next_check_in,
              last_check_in: rpcPatient.last_check_in,
              check_in_streak: rpcPatient.check_in_streak,
              admission_reason: null,
              admitted_at: null,
              created_at: rpcPatient.created_at,
              profiles: profile,
              latest_reading: reading || null,
              latest_glucose: glucose || null,
              monitoring: {
                lastReliableAt: summary.get(rpcPatient.id)?.last_reliable_at ?? (readingRows as any[] | null)?.[0]?.timestamp ?? null,
                baselineDays: summary.get(rpcPatient.id)?.baseline_days,
                openInterruption: !!summary.get(rpcPatient.id)?.open_interruption,
              },
              unacknowledged_alerts_count: rpcPatient.unacknowledged_alerts_count || 0,
              pending_tasks_count: tasksCount || 0,
              medication_adherence: totalScheduledDoses > 0 ? {
                taken: takenCount || 0,
                total: totalScheduledDoses,
                percentage: Math.round(((takenCount || 0) / totalScheduledDoses) * 100),
              } : null,
              tasks_today: { done: taskList.filter((x) => x.status === 'completed').length, total: taskList.length },
              steps_today: stepsToday((readingRows as any[]) ?? [])?.value ?? null,
              step_goal: choice?.step_goal ?? null,
              hidden_vitals: choice?.hidden_vitals ?? [],
              glucose_on_home: choice?.glucose_on_home ?? null,
              active_help_id: openHelp?.id ?? null,
              late_dose: lateDose,
              notice_level: cardNotice(openAlerts, lateDose),
            }

            return patient
          } catch (error) {
            console.error(`Failed to fetch data for patient ${rpcPatient.id}:`, error)
            // Return patient with default values on error
            const profile: Profile = {
              id: rpcPatient.profile_id,
              name: rpcPatient.profile_name,
              email: rpcPatient.profile_email,
              role: 'patient',
              created_at: rpcPatient.created_at,
            }

            return {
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
              monitoring_tier: (rpcPatient.monitoring_tier as MonitoringTier) || 1,
              caregiver_override: false,
              caregiver_override_until: null,
              caregiver_override_by: null,
              baseline_score: 0,
              total_score: 0,
              preferred_hospitals: [],
              state: rpcPatient.state as any,
              next_check_in: rpcPatient.next_check_in,
              last_check_in: rpcPatient.last_check_in,
              check_in_streak: rpcPatient.check_in_streak,
              admission_reason: null,
              admitted_at: null,
              created_at: rpcPatient.created_at,
              profiles: profile,
              latest_reading: null,
              unacknowledged_alerts_count: rpcPatient.unacknowledged_alerts_count || 0,
              pending_tasks_count: 0,
              medication_adherence: null,
            } as PatientWithLatestReading
          }
        })
      )

      // Filter successful results
      const patientsWithData = patientResults
        .filter((result): result is PromiseFulfilledResult<PatientWithLatestReading> =>
          result.status === 'fulfilled'
        )
        .map(result => result.value)

      // Sort by monitoring tier (Tier 3 first) then by alerts
      const sortedPatients = patientsWithData.sort((a, b) => {
        // Higher tier = more urgent, should come first
        const aTier = a.monitoring_tier || 1
        const bTier = b.monitoring_tier || 1
        const tierDiff = bTier - aTier // Descending (3 before 2 before 1)
        if (tierDiff !== 0) return tierDiff
        return (b.unacknowledged_alerts_count || 0) - (a.unacknowledged_alerts_count || 0)
      })

      // Apply caregiver's custom nicknames (warm, recognizable names)
      try {
        const { data: prefs } = await supabase
          .from('notification_preferences')
          .select('patient_id, nickname, enabled')
          .eq('profile_id', user.id)
        const nickMap = new Map(
          (prefs || [])
            .filter((p: any) => p.enabled && p.nickname)
            .map((p: any) => [p.patient_id, p.nickname as string])
        )
        for (const p of sortedPatients) p.nickname = nickMap.get(p.id) || null
      } catch { /* nicknames are optional */ }

      setPatients(sortedPatients)
    } catch (error) {
      console.error('Failed to fetch patients:', error)
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    fetchPatients()
  }, [fetchPatients])

  // Arrived here from My Health with a person already chosen (lib/my-health.ts).
  useFocusEffect(useCallback(() => {
    const id = takePendingPerson()
    if (id) router.push(`/patient/${id}` as never)
  }, []))

  const onRefresh = async () => {
    setRefreshing(true)
    await fetchPatients()
    setRefreshing(false)
  }

  const renderPatient = useCallback(
    ({ item }: { item: PatientWithLatestReading }) => (
      <View style={isWide ? { flex: 1, maxWidth: '50%', paddingEnd: 8, paddingStart: 8, marginBottom: 16 } : undefined} className={isWide ? undefined : 'mb-2.5'}>
        <PatientCard patient={item} />
      </View>
    ),
    [isWide]
  )

  const keyExtractor = useCallback((item: PatientWithLatestReading) => item.id, [])

  const ListHeaderComponent = useCallback(() => (
    <>
      {/* Offline / sync status */}
      <NetworkStatus />

      {/* No Needs attention section and no Population Health card (caregiver notes,
          22 Nov 2026): open alerts reach caregivers in the Notifications tab and the
          urgent pop-up (UrgentAlertHost). */}
      {/* "People you care for" with + to add another person (founder's handoff, 23 Nov 2026). */}
      <View style={{ marginTop: 16, marginBottom: 12, flexDirection: 'row', alignItems: 'center' }}>
        <AppText variant="title3" weight="600" accessibilityRole="header" style={{ flex: 1 }}>{t('cg.patients')}</AppText>
        <Pressable
          onPress={() => setShowAddPatient(true)}
          accessibilityRole="button"
          accessibilityLabel={t('cg.addPerson')}
          hitSlop={6}
          style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: iOS.card, borderWidth: StyleSheet.hairlineWidth, borderColor: iOS.separator }}
        >
          <Ionicons name="add" size={24} color={theme.brand.tintText} />
        </Pressable>
      </View>
    </>
  ), [])

  const ListEmptyComponent = useCallback(() => {
    if (loading) {
      return (
        <Card>
          <CardContent className="py-10 items-center">
            <View className="w-16 h-16 rounded-full items-center justify-center mb-4" style={{ backgroundColor: iOS.fillSecondary }}>
              <Ionicons name="hourglass-outline" size={32} color={iOS.secondaryLabel} />
            </View>
            <AppText variant="headline" style={{ marginBottom: 4 }}>{t('cg.loading')}</AppText>
            <SecondaryText>{t('cg.fetchingPatientData')}</SecondaryText>
          </CardContent>
        </Card>
      )
    }
    return (
      <Card>
        <CardContent className="py-10 items-center">
          <View className="w-20 h-20 rounded-full items-center justify-center mb-5" style={{ backgroundColor: iOS.fillSecondary }}>
            <Ionicons name="people-outline" size={40} color={iOS.label} />
          </View>
          <AppText variant="title3" style={{ marginBottom: 6 }}>{t('cg.noPatientsYet')}</AppText>
          <SecondaryText center style={{ marginBottom: 20, paddingHorizontal: 16 }}>
            {t('cg.noPatientsBody')}
          </SecondaryText>
          <Button onPress={() => setShowAddPatient(true)} size="lg">
            <View className="flex-row items-center">
              <Ionicons name="person-add" size={20} color={theme.text.onTint} />
              <AppText variant="body" weight="600" color={theme.text.onTint} style={{ marginStart: 8 }}>{t('cg.addFirstPatient')}</AppText>
            </View>
          </Button>
        </CardContent>
      </Card>
    )
  }, [loading])

  const greeting = homeGreeting(greetingName(profile))
  // Upper right: the Switch button alone (founder's caregiver handoff, 23 Nov
  // 2026): one tap to My Health, or its onboarding the first time.
  const switchButton = useMemo(() => <RoleSwitchButton side="caregiver" />, [])

  return (
    <Screen
      // Only "Hello, {name}." under the logo and Switch: no date, no sub-line
      // (caregiver notes, 22 Nov 2026).
      title={greeting}
      greeting
      scroll={false}
      headerLeft={HOME_LOGO}
      headerRight={switchButton}
    >
      <FlatList
        key={isWide ? 'grid2' : 'list1'}
        numColumns={isWide ? 2 : 1}
        style={{ flex: 1 }}
        data={patients}
        renderItem={renderPatient}
        keyExtractor={keyExtractor}
        contentContainerStyle={{ paddingBottom: 40 }}
        ListHeaderComponent={ListHeaderComponent}
        ListEmptyComponent={ListEmptyComponent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={iOS.secondaryLabel} />
        }
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={true}
        maxToRenderPerBatch={10}
        windowSize={5}
      />

      {/* Add Patient Dialog */}
      <AddPatientDialog
        open={showAddPatient}
        onClose={() => setShowAddPatient(false)}
        onPatientAdded={fetchPatients}
      />

      {/* Alert Popup */}
      <AlertPopup
        alert={currentAlert}
        visible={showAlertPopup}
        onClose={() => {
          setShowAlertPopup(false)
          setCurrentAlert(null)
        }}
        onAcknowledge={async (alertId) => {
          const success = await acknowledgeAlert(alertId, user?.id || '')
          if (success) {
            fetchPatients() // Refresh patient data after acknowledging
          }
          return success
        }}
        userId={user?.id || ''}
      />
    </Screen>
  )
}
