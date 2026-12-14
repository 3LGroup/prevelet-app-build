import React, { useEffect, useState, useCallback, useMemo } from 'react'
import { View, ScrollView, RefreshControl, Platform, StyleSheet, Alert as RNAlert } from 'react-native'
import { useLocalSearchParams, Stack } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Button, iOS, Body } from '../../components/ui'
import { useResponsive } from '../../hooks'
import { AdmissionToggle } from '../../components/caregiver'
import { OverviewCard } from '../../components/caregiver/PatientDashboardCards'
import { PersonSections } from '../../components/caregiver/PersonSections'
import { NicknameEditor } from '../../components/caregiver/NicknameEditor'
import { t } from '../../lib/i18n'
import { monitoringStatus } from '../../lib/monitoring-status'

import { useAuthStore } from '../../stores/authStore'
import { supabase } from '../../lib/supabase'
import { coalesceReadings, mergeIncoming } from '../../lib/vitals'
import { ScreenGround } from '../../components/ui/Aura'
import type {
  Patient,
  Profile,
  BraceletReading,
  Task,
  Alert,
  MonitoringTier,
  Medication,
  MedicationLog,
} from '../../types/database'
import { goBack } from '../../lib/nav'
import { dosesForDay } from '../../lib/meds/doses'
import { dayKeyIn } from '../../lib/meds/zone'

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
 * A caregiver's screen for one person (founder, 24 Nov 2026): the header, the
 * Overview card, then one plain row per part (components/caregiver/
 * PersonSections), each opening its own screen. NEWS2, the clinical
 * tier and the monitoring schedule live one level deeper, in
 * app/clinical/[id], which is no longer linked in V1 (founder, 24 Nov 2026).
 */
export default function PatientDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { user } = useAuthStore()
  const { isWide } = useResponsive()
  const [patient, setPatient] = useState<PatientDetail | null>(null)
  // Open alerts in total — the list below only holds the newest 20.
  const [openAlertCount, setOpenAlertCount] = useState<number | null>(null)
  const [latestReading, setLatestReading] = useState<BraceletReading | null>(null)
  const [summary, setSummary] = useState<MonitoringSummary | null>(null)
  const [tasks, setTasks] = useState<Task[]>([])
  const [alerts, setAlerts] = useState<Alert[]>([])
  // Today's doses and the person's clock, for the Overview card.
  const [doseData, setDoseData] = useState<{ meds: Medication[]; logs: MedicationLog[]; tz?: string } | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [loading, setLoading] = useState(true)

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
      const [{ data: readings }, { data: taskData }, { data: alertData }, { count: openCount }, { data: sum }, { data: medRows }, { data: logRows }, { data: tzRow }] = await Promise.all([
        supabase.from('bracelet_readings').select('*').eq('patient_id', id).eq('quality', 'reliable').order('timestamp', { ascending: false }).limit(30),
        supabase.from('tasks').select('*').eq('patient_id', id).order('due_at', { ascending: false }).limit(20),
        supabase.from('alerts').select('*').eq('patient_id', id).neq('state', 'pending').order('created_at', { ascending: false }).limit(20),
        supabase.from('alerts').select('id', { count: 'exact', head: true })
          .eq('patient_id', id).eq('acknowledged', false).neq('state', 'pending'),
        supabase.rpc('get_monitoring_summary', { p_patient_ids: [id] }),
        supabase.from('medications').select('*').eq('patient_id', id).eq('status', 'active'),
        supabase.from('medication_logs').select('*').eq('patient_id', id)
          .gte('scheduled_time', new Date(Date.now() - 2 * 864e5).toISOString()),
        supabase.from('patients').select('timezone').eq('id', id).maybeSingle(),
      ])
      setDoseData({
        meds: (medRows as Medication[] | null) ?? [],
        logs: (logRows as MedicationLog[] | null) ?? [],
        tz: (tzRow as { timezone?: string | null } | null)?.timezone ?? undefined,
      })
      setOpenAlertCount(openCount ?? null)
      setLatestReading(coalesceReadings(readings))
      setSummary(((sum as MonitoringSummary[] | null) ?? [])[0] ?? null)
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
  // Today only, on the person's clock: a task left pending days ago isn't today's (founder, 14 Dec 2026).
  const tz = doseData?.tz
  const todayKey = dayKeyIn(new Date(), tz)
  const pendingTasks = tasks.filter((x) => x.status === 'pending' && x.due_at && dayKeyIn(new Date(x.due_at), tz) === todayKey).length
  const todayDoses = doseData ? dosesForDay(doseData.meds, doseData.logs, new Date(), tz) : null
  const medsToday = todayDoses
    ? { taken: todayDoses.filter((d) => d.log?.status === 'taken').length, total: todayDoses.length }
    : null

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
        {/* No My Care Circle row here (founder, 24 Nov 2026): the person's screen is
            the header, Overview, then one row per part, "clean and clear". */}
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

        <OverviewCard
          patientId={patient.id}
          status={status}
          lastReliableAt={lastReliableAt}
          admitted={patient.state === 'admitted'}
          alerts={alerts}
          openCount={openCount}
          pendingTasks={pendingTasks}
          meds={medsToday}
          onAcknowledge={handleAcknowledgeAlert}
        />

        <View style={{ marginTop: 16 }}>
          <PersonSections patientId={patient.id} />
        </View>
      </ScrollView>
    </ScreenGround>
  )
}

const styles = StyleSheet.create({
  // Under the native large title, inside the scroll view (which already pads
  // the sides), so it scrolls with the page like an iOS detail screen.
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 2,
    paddingBottom: 14,
  },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 40 },
  centerFill: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  // Wide web: centered, capped-width column so the cards fill the desktop
  // area next to the sidebar without stretching edge-to-edge.
  scrollContentWide: { paddingHorizontal: 40, width: '100%', maxWidth: 1100, alignSelf: 'center' },
})
