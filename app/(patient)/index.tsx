import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import { View, Pressable, RefreshControl, Switch, Platform, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { Screen, AppText, Footnote, Card, Button, iOS, iOSRadius as radius } from '../../components/ui'
import { PatientTasks, FallCheckModal } from '../../components/patient'
import { NetworkStatus } from '../../components/common'
import { WeeklyProgressCard } from '../../components/home/WeeklyProgressCard'
import { FreeYearCard } from '../../components/home/FreeYearCard'
import { ActivitySection, SleepSection } from '../../components/home/ActivitySleep'
import { VitalsPanel } from '../../components/home/VitalsPanel'
import { SOSButton, SOSSheet } from '../../components/home/SOSSheet'
import { HomeMedicationCard } from '../../components/meds/HomeMedicationCard'
import { clearLegacyDoseNotifications } from '../../lib/meds/doseNotifications'
import { NotificationBell } from '../../components/notifications/NotificationBell'
import { cardDoses, doseState } from '../../lib/meds/doses'
import { AlertFrame } from '../../components/home/AlertFrame'
import { ArrangeHomeSheet } from '../../components/home/ArrangeHomeSheet'
import { MobilityRecheck } from '../../components/home/MobilityRecheck'
import { homeSectionOrder, toSavedOrder, type HomeSection } from '../../lib/homeSections'
import type { Medication, MedicationLog } from '../../types/database'
import { useAuthStore } from '../../stores/authStore'
import { useBraceletSimulator, useBraceletDevice, useFallCheck, useGlucoseSimulator } from '../../hooks'
import { supabase } from '../../lib/supabase'
import { runTaskMaintenance } from '../../lib/task-generator'
import { speak } from '../../lib/voice'
import { useSettingsStore } from '../../stores/settingsStore'
import { theme } from '../../lib/theme'
import { homeGreeting } from '../../lib/home/greeting'
import { greetingName } from '../../lib/actor'
import { deviceTimeZone } from '../../lib/dates'
import { getCheckinStatus, syncCheckinNotifications } from '../../lib/checkin'
import { refreshReminderNotifications } from '../../lib/reminders/api'
import type { BraceletReading, Task } from '../../types/database'
import { tintAlpha } from '../../constants/design'
import { t as tr } from '../../lib/i18n'
import { PreveletWordmark } from '../../components/brand/PreveletMark'
import { RoleSwitchButton } from '../../components/common/RoleSwitchButton'
import { FIXED_SIDES, WEB_LTR } from '../../lib/direction'

/**
 * Home — the primary daily dashboard (File 01 §03, File 04 §02/§04).
 *
 * In this order: 1 greeting + red SOS · 2 monitoring overview · 3 the
 * customizable vitals · 4 the Prevelet Insights card · 5 the medication card ·
 * 6 today's tasks. Actionable, not a wall of numbers. Insights, Medications
 * and Tasks open from here — they have no tabs of their own.
 */
const WATCH_ACCESS = ['aimura_watch', 'kt17_watch', 'vitala_device', 'apple_watch']

// The logo and name above the greeting (Nov 2026 updates, item 8). A constant,
// so the header isn't rebuilt on every render.
// Her Home header: logo symbol 40 x 40, wordmark 20 pt (15 Nov 2026 handoff).
const HOME_LOGO = <PreveletWordmark height={40} wordSize={20} />

export default function PatientDashboard() {
  const { profile, patient, fetchPatient } = useAuthStore()
  // Only an account with a caregiver side has anywhere to switch to.
  // Recent band rows (newest first, any quality) — each vital's freshness and
  // the monitoring overview read from these.
  const [rows, setRows] = useState<BraceletReading[]>([])
  const [glucose, setGlucose] = useState<{ value: number; at: string } | null>(null)
  const [tasks, setTasks] = useState<Task[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  // Until the first load lands, nothing claims "no data" or "not available".
  const [loaded, setLoaded] = useState(false)
  const [sosOpen, setSosOpen] = useState(false)
  // A dose is due right now (for the optional visual medication alert).
  const [doseDue, setDoseDue] = useState(false)
  const onMedData = useCallback((meds: Medication[], logs: MedicationLog[], tz?: string) => {
    clearLegacyDoseNotifications()
    const now = new Date()
    setDoseDue(cardDoses(meds, logs, now, tz).some((d) => ['due', 'pending'].includes(doseState(d, now))))
  }, [])

  // Two-stage fall verification (wearer side)
  const { pendingAlert, respondOk, respondNeedHelp } = useFallCheck(patient?.id)

  // ---- Simulation Mode -------------------------------------------------
  // Prevelet can stream SIMULATED data (vitals + glucose) through the real pipeline
  // to demo the system end-to-end. This preference is PERSISTED and defaults OFF,
  // so a hard refresh never silently re-enables fake data over a real device.
  const simMode = useSettingsStore((s) => s.simulationMode)
  const setSimMode = useSettingsStore((s) => s.setSimulationMode)
  const [devMode, setDevMode] = useState(false)

  // A real cellular watch (MT4 or KT17S) supplies live vitals over cellular — it
  // doesn't go through the Bluetooth `device` hook, so guard on it explicitly.
  const hasRealWatch =
    patient?.access_method === 'aimura_watch' || patient?.access_method === 'kt17_watch'

  const device = useBraceletDevice({
    patient,
    intervalMs: 60000,
    onReadingGenerated: async () => { await fetchPatient(); await fetchData() },
  })

  // A band paired on the Connect screen: connect to it on our own, and again whenever another
  // band is paired (Home stays mounted under Connect; once per visit missed a band paired after
  // Home opened: the B9, 29 Nov 2026). The hook keeps retrying in the background if it's out of range.
  const pairedBand = useSettingsStore((s) => s.pairedBand)
  // Includes when it was paired: pairing the SAME band again (after a failed connection) must
  // reconnect too (1 Dec 2026: the VB10 re-paired, Home stayed "not connected").
  const pairedKey = useSettingsStore((s) => (s.pairedBand ? `${s.pairedBandKind ?? ''}:${s.pairedBandId ?? s.pairedBand}:${s.pairedAt ?? ''}` : null))
  const connectedKey = useRef<string | null>(null)
  useEffect(() => {
    if (Platform.OS === 'web' || !pairedKey || !patient) return
    if (connectedKey.current === pairedKey) return
    const first = connectedKey.current === null
    connectedKey.current = pairedKey
    // A first look that finds a failed earlier attempt ('error') retries as well.
    if (first) { if (device.state === 'idle' || device.state === 'error') device.connect(); return }
    void device.disconnect().then(() => device.connect())
  }, [pairedKey, patient, device.state, device.connect, device.disconnect])

  const glucoseSim = useGlucoseSimulator({
    patient,
    enabled: simMode,
    intervalMs: 60000,
    onReadingGenerated: async () => { await fetchPatient(); await fetchData() },
  })

  const {
    triggerReading, simulateTier1, simulateTier2, simulateTier3,
    simulateImprovement, simulateDegradation,
  } = useBraceletSimulator({
    patient,
    // Real band (BLE) or real watch (cellular) always wins — never fake over live vitals.
    enabled: simMode && device.state !== 'connected' && !hasRealWatch,
    intervalMs: 120000, // every 2 min — visibly live without spamming
    onReadingGenerated: async () => {
      await fetchPatient()
      await fetchData()
    },
  })

  const fetchData = useCallback(async () => {
    if (!patient) return
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0)
    const todayEnd = new Date(); todayEnd.setHours(23, 59, 59, 999)
    const [readings, glu, todayTasks] = await Promise.all([
      supabase.from('bracelet_readings').select('*').eq('patient_id', patient.id)
        .order('timestamp', { ascending: false }).limit(120),
      supabase.from('glucose_readings').select('value_mgdl, measured_at').eq('patient_id', patient.id)
        .order('measured_at', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('tasks').select('*').eq('patient_id', patient.id)
        .gte('due_at', todayStart.toISOString()).lte('due_at', todayEnd.toISOString()).order('due_at'),
    ])
    if (!readings.error) setRows((readings.data as BraceletReading[]) || [])
    setGlucose(glu.data ? { value: Number((glu.data as any).value_mgdl), at: (glu.data as any).measured_at } : null)
    if (!todayTasks.error) setTasks((todayTasks.data as Task[]) || [])
    setLoaded(true)
  }, [patient])

  // TRUE REALTIME PUSH: a reading inserted by the gateway, the band or the
  // simulator lands at once (bracelet_readings is in supabase_realtime; RLS
  // gates rows to this patient). A slow reconcile self-heals a dropped socket.
  useEffect(() => {
    if (!patient) return
    const channel = supabase
      .channel(`bracelet_readings:${patient.id}`)
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'bracelet_readings', filter: `patient_id=eq.${patient.id}` },
        (payload) => {
          const row = payload.new as BraceletReading
          if (!row?.id) return
          setRows((prev) => [row, ...prev.filter((r) => r.id !== row.id)]
            .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)).slice(0, 120))
        })
      .subscribe()
    const id = setInterval(fetchData, 60000)
    return () => { supabase.removeChannel(channel); clearInterval(id) }
  }, [patient, fetchData])

  const taskMaintenanceRan = useRef(false)
  useEffect(() => {
    const init = async () => {
      if (patient && !taskMaintenanceRan.current) {
        taskMaintenanceRan.current = true
        await runTaskMaintenance(patient.id, patient.state)
      }
      fetchData()
    }
    init()
  }, [fetchData, patient])

  // Reminders and doses run in the patient's local time: keep the zone current.
  const tzSaved = useRef(false)
  useEffect(() => {
    if (!patient || tzSaved.current) return
    tzSaved.current = true
    const tz = deviceTimeZone()
    if (tz && patient.timezone !== tz) {
      supabase.from('patients').update({ timezone: tz }).eq('id', patient.id).then(() => {})
    }
  }, [patient])

  // The optional daily check-in reminder and the one monthly-review notice are
  // kept in step from Home too, so they work even if the tab is never opened.
  useEffect(() => {
    if (!patient) return
    getCheckinStatus(patient).then(({ dailyDone, monthly }) =>
      syncCheckinNotifications(patient, { dailyDoneToday: dailyDone, monthlyDueOn: monthly.notifiable ? monthly.dueOn : null }),
    ).catch(() => {})
    // Lab and personal reminders ring on this phone (appointments are server pushes).
    refreshReminderNotifications(patient.id).catch(() => {})
  }, [patient, refreshKey])

  const name = greetingName(profile)
  const greeting = homeGreeting(name)

  // Name-based voice greeting (opt-in).
  const voiceGuidance = useSettingsStore((s) => s.voiceGuidance)
  const spokenGreetingRef = useRef(false)
  useEffect(() => {
    if (voiceGuidance && name && !spokenGreetingRef.current) {
      spokenGreetingRef.current = true
      speak(`${greeting} ${tr('home.voiceWelcomeBack')}`)
    }
  }, [voiceGuidance, name, greeting])

  const onRefresh = async () => {
    setRefreshing(true)
    await fetchPatient()
    await fetchData()
    setRefreshKey((k) => k + 1)
    setRefreshing(false)
  }

  // Newest RELIABLE reading of any vital — "fresh" means real data, not a
  // heartbeat packet or an unverified spike.
  const lastReliableAt = useMemo(() => {
    const r = rows.find((x: any) => (x.quality ?? 'reliable') === 'reliable'
      && (x.heart_rate != null || x.systolic != null || x.spo2 != null || x.body_temperature != null))
    return r?.timestamp ?? null
  }, [rows])
  // The live band's battery first; otherwise the paired band's own stored level from the last day.
  // (1 Dec 2026: an old band's "1%" from another device showed "Band Battery Low".)
  const battery = device.state === 'connected' && device.battery
    ? (device.battery.charging ? null : device.battery.levelPct)
    : rows.find((r: any) => r.battery_pct != null
        && (!pairedBand || r.device_name === pairedBand)
        && Date.now() - Date.parse(r.timestamp) < 24 * 3600e3)?.battery_pct ?? null
  const hasDevice = !!pairedBand || device.state === 'connected'
    || WATCH_ACCESS.includes(patient?.access_method || '') || rows.length > 0

  // Home's lower sections in the person's order (founder's voice note, 17 Nov 2026).
  const [arranging, setArranging] = useState(false)
  const sectionOrder = useMemo(() => homeSectionOrder(patient?.home_sections), [patient?.home_sections])
  const saveOrder = async (order: HomeSection[]) => {
    setArranging(false)
    if (!patient) return
    await supabase.from('patients').update({ home_sections: toSavedOrder(order) }).eq('id', patient.id)
    await fetchPatient()
  }

  const saveHidden = async (hidden: string[], glucoseOnHome: boolean) => {
    if (!patient) return
    await supabase.from('patients').update({ hidden_vitals: hidden, glucose_on_home: glucoseOnHome }).eq('id', patient.id)
    await fetchPatient()
  }

  // The bell (notification history), then Switch and HELP in that order from
  // left to right (founder's caregiver handoff, 23 Nov 2026), in both languages.
  const sosButton = useMemo(() => (
    <View {...WEB_LTR} style={[{ flexDirection: 'row', alignItems: 'center', gap: 6 }, FIXED_SIDES]}>
      <NotificationBell />
      <RoleSwitchButton side="individual" />
      <SOSButton onPress={() => setSosOpen(true)} />
    </View>
  ), [])

  return (
    <>
      <Screen
        ground="home"
        title={greeting}
        greeting
        headerLeft={HOME_LOGO}
        headerRight={sosButton}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={iOS.label} />}
        maxWidth={760}
      >
        {/* No "My Care Circle" row on My Health (founder, 23 Nov 2026: "when I switch to
            individual screen we don't need this anymore"); the Switch button does it. */}
        {patient ? (
          <View style={{ gap: 24 }}>
            {/* No free year yet: connect a bracelet to start it. A cellular watch isn't one. */}
            {hasRealWatch ? null : <FreeYearCard />}

            {/* 2 · Weekly Progress ring, in the overview's place (15 Nov 2026). Tapping it
                opens Prevelet Insights, which has no card of its own on Home. */}
            <WeeklyProgressCard
              patientId={patient.id}
              timezone={patient.timezone}
              lastReliableAt={lastReliableAt}
              hasDevice={hasDevice}
              batteryPct={battery}
              refreshKey={refreshKey}
            />

            {/* 3 · Customizable vitals */}
            <VitalsPanel
              rows={rows}
              glucose={glucose}
              hidden={patient.hidden_vitals ?? []}
              glucoseOnHome={!!patient.glucose_on_home}
              onOpenVital={(type) => router.push(`/vital/${type}` as any)}
              onOpenGlucose={() => router.push('/medical/glucose' as any)}
              onOpenInsights={() => router.push('/insights')}
              onOpenAll={() => router.push('/vitals' as any)}
              onSaveHidden={saveHidden}
              loading={!loaded}
            />

            {/* 4–7 · Medications, Today's tasks, Activity, Sleep: in the person's order
                (Arrange Home). The sections above stay fixed. */}
            {sectionOrder.map((key) => {
              if (key === 'meds') return (
                <AlertFrame key="meds" active={doseDue}>
                <HomeMedicationCard
                  collapsible
                  key={`meds-${refreshKey}`}
                  patientId={patient.id}
                  patientPreferredName={name}
                  viewer="patient"
                  onData={onMedData}
                  onChanged={fetchData}
                />
                </AlertFrame>
              )
              if (key === 'tasks') return <PatientTasks key="tasks" tasks={tasks} patientId={patient.id} onTaskCompleted={fetchData} collapsible />
              // Activity and Sleep: what the band recorded; each opens its screen.
              if (key === 'activity') return <ActivitySection key="activity" rows={rows} goal={patient.step_goal} />
              return <SleepSection key="sleep" rows={rows} />
            })}

            <Pressable onPress={() => setArranging(true)} accessibilityRole="button" style={styles.arrange}>
              <Ionicons name="swap-vertical-outline" size={18} color={theme.brand.tintText} />
              <AppText variant="subhead" weight="600" color={theme.brand.tintText}>{tr('ind.arrangeButton')}</AppText>
            </Pressable>
            <ArrangeHomeSheet visible={arranging} order={sectionOrder} onClose={() => setArranging(false)} onSave={saveOrder} />
          </View>
        ) : null}

        <View style={{ marginTop: 24 }}>
          <NetworkStatus />
        </View>

        {/* Simulation toggle — subtle, keeps the demo streaming */}
        <View style={{ marginTop: 20 }}>
          <View style={styles.simRow}>
            <View style={styles.simLabelRow}>
              <Ionicons name="flask-outline" size={18} color={iOS.secondaryLabel} />
              <Footnote color={iOS.secondaryLabel} style={{ marginStart: 8, flex: 1 }}>
                {simMode
                  ? (hasRealWatch ? tr('home.simGlucoseWatchLive') : tr('home.simOn'))
                  : (hasRealWatch ? tr('home.simOffWatch') : tr('home.simOff'))}
              </Footnote>
            </View>
            <Switch accessibilityLabel={tr('home.simOff')} value={simMode} onValueChange={setSimMode} trackColor={{ false: iOS.fill, true: iOS.tint }} thumbColor={theme.surface.solid} />
          </View>
        </View>

        {/* Dev Mode (hidden in production) */}
        {__DEV__ && (
          <View style={{ marginTop: 24 }}>
            <Card>
              <View style={styles.devHeadRow}>
                <View style={styles.simLabelRow}>
                  <View style={styles.devIconTile}>
                    <Ionicons name="code-slash" size={18} color={iOS.tint} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText variant="headline">Developer Mode</AppText>
                    <Footnote color={iOS.secondaryLabel}>Simulate bracelet readings</Footnote>
                  </View>
                </View>
                <Switch value={devMode} onValueChange={setDevMode} trackColor={{ false: iOS.fill, true: iOS.tint }} thumbColor={theme.surface.solid} />
              </View>

              {devMode && (
                <View style={{ marginTop: 8 }}>
                  <AppText variant="footnote" color={iOS.secondaryLabel} style={{ marginBottom: 8 }}>SIMULATE TIER</AppText>
                  <View style={styles.btnRow}>
                    <View style={{ flex: 1 }}><Button onPress={simulateTier1} variant="outline" size="sm">Tier 1</Button></View>
                    <View style={{ flex: 1 }}><Button onPress={simulateTier2} variant="secondary" size="sm">Tier 2</Button></View>
                    <View style={{ flex: 1 }}><Button onPress={simulateTier3} variant="destructive" size="sm">Tier 3</Button></View>
                  </View>
                  <View style={[styles.btnRow, { marginTop: 10 }]}>
                    <View style={{ flex: 1 }}><Button onPress={simulateImprovement} variant="outline" size="sm">Improve</Button></View>
                    <View style={{ flex: 1 }}><Button onPress={simulateDegradation} variant="destructive" size="sm">Degrade</Button></View>
                  </View>
                  <View style={[styles.btnRow, { marginTop: 10 }]}>
                    <View style={{ flex: 1 }}><Button onPress={() => triggerReading()} variant="outline" size="sm">Normal</Button></View>
                    <View style={{ flex: 1 }}><Button onPress={() => triggerReading({ simulateAbnormalVitals: true })} variant="secondary" size="sm">Abnormal</Button></View>
                    <View style={{ flex: 1 }}><Button onPress={() => triggerReading({ simulateFall: true })} variant="destructive" size="sm">Fall</Button></View>
                  </View>
                  <View style={[styles.btnRow, { marginTop: 10 }]}>
                    <View style={{ flex: 1 }}><Button onPress={glucoseSim.simulateNormal} variant="outline" size="sm">Gluc normal</Button></View>
                    <View style={{ flex: 1 }}><Button onPress={glucoseSim.simulateLow} variant="destructive" size="sm">Low</Button></View>
                    <View style={{ flex: 1 }}><Button onPress={glucoseSim.simulateHigh} variant="secondary" size="sm">High</Button></View>
                  </View>
                </View>
              )}
            </Card>

            {Platform.OS !== 'web' && (
              <View style={{ marginTop: 16 }}>
                <Card>
                  <View style={styles.devHeadRow}>
                    <View style={styles.simLabelRow}>
                      <View style={styles.devIconTile}>
                        <Ionicons name="bluetooth" size={18} color={iOS.tint} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <AppText variant="headline">Real Band (BLE)</AppText>
                        <Footnote color={iOS.secondaryLabel}>
                          {device.state === 'connected' ? `Connected${device.deviceName ? ` · ${device.deviceName}` : ''}` : device.state === 'connecting' ? 'Connecting…' : 'Live data from the worn device'}
                        </Footnote>
                      </View>
                    </View>
                    <View style={[styles.dot, { backgroundColor: device.state === 'connected' ? iOS.green : device.state === 'error' ? iOS.red : iOS.quaternary }]} />
                  </View>
                  <View style={[styles.btnRow, { marginTop: 12 }]}>
                    {device.state === 'connected' ? (
                      <>
                        <View style={{ flex: 1 }}><Button onPress={device.pushReading} variant="outline" size="sm">Push reading</Button></View>
                        <View style={{ flex: 1 }}><Button onPress={device.disconnect} variant="destructive" size="sm">Disconnect</Button></View>
                      </>
                    ) : (
                      <View style={{ flex: 1 }}>
                        <Button onPress={device.connect} variant="secondary" size="sm">
                          {device.state === 'connecting' ? 'Connecting…' : 'Connect Band'}
                        </Button>
                      </View>
                    )}
                  </View>
                </Card>
              </View>
            )}
          </View>
        )}
      </Screen>

      <SOSSheet visible={sosOpen} onClose={() => setSosOpen(false)} patientId={patient?.id || ''} />
      <FallCheckModal visible={!!pendingAlert} onOkay={respondOk} onNeedHelp={respondNeedHelp} />
      <MobilityRecheck paused={sosOpen || !!pendingAlert} />
    </>
  )
}

const styles = StyleSheet.create({
  arrange: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, alignSelf: 'center', paddingHorizontal: 16 },
  notifBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  notifBadge: {
    position: 'absolute', top: 2, right: 0, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4,
    backgroundColor: theme.status.redText, alignItems: 'center', justifyContent: 'center',
  },
  simRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12, borderRadius: radius.card, backgroundColor: iOS.card,
  },
  simLabelRow: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  devHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  devIconTile: {
    width: 29, height: 29, borderRadius: 7, backgroundColor: tintAlpha(0.12),
    alignItems: 'center', justifyContent: 'center', marginEnd: 10,
  },
  btnRow: { flexDirection: 'row', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
})
