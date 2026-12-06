/**
 * Profile → My Bracelet: which bracelet is paired, whether readings are
 * arriving, its battery, pairing (the existing /bracelet/connect flow) and
 * how Prevelet collects data (DeviceAccessCard), and the fall-detection
 * opt-in (File 05 §6) — off means a sensor fall alerts nobody; SOS still works.
 *
 * The live Bluetooth link belongs to Home, so "connected" here is judged
 * honestly from the readings that have actually arrived — never assumed.
 */
import { V1_SCOPE } from '../../../lib/v1Scope'
import React, { useCallback, useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { ListSection, Row, Button, Card, AppText, iOS } from '../../ui'
import { SwitchRow } from '../SwitchRow'
import { DeviceAccessCard } from '../../patient'
import { useAuthStore } from '../../../stores/authStore'
import { useSettingsStore } from '../../../stores/settingsStore'
import { supabase } from '../../../lib/supabase'
import { confirmAction } from '../../../lib/account/notify'
import { fmtWhen, t } from '../../../lib/i18n'
import { useBandLink, type LinkProblem } from '../../../stores/bandLinkStore'

/** Readings within this window count as "connected". */
const FRESH_MS = 60 * 60 * 1000
/** At or below this, say the battery is low. */
const LOW_BATTERY = 20
/** A stored battery level older than this says nothing about the band now. */
const BATTERY_FRESH_MS = 24 * 3600e3

/** Why the band isn't connected, as the live link (Home's connection) saw it. */
const PROBLEM_KEY: Partial<Record<LinkProblem, string>> = {
  not_in_range: 'acct.braceletOutOfRange',
  bluetooth_off: 'acct.braceletBluetoothOff',
  no_permission: 'acct.braceletNoPermission',
  not_supported: 'acct.braceletNotSupported',
}

interface BandStatus {
  lastReadingAt: string | null
  batteryPct: number | null
  batteryAt: string | null
}

export function BraceletSection() {
  const patient = useAuthStore((s) => s.patient)
  const pairedBand = useSettingsStore((s) => s.pairedBand)
  const setPairedBand = useSettingsStore((s) => s.setPairedBand)
  const [status, setStatus] = useState<BandStatus | null>(null)
  const [fallOn, setFallOn] = useState<boolean | null>(patient?.fall_detection_enabled ?? null)
  const [savingFall, setSavingFall] = useState(false)

  const load = useCallback(async () => {
    if (!patient?.id) return
    const [last, battery, fall] = await Promise.all([
      supabase.from('bracelet_readings').select('timestamp')
        .eq('patient_id', patient.id).order('timestamp', { ascending: false }).limit(1).maybeSingle(),
      // The paired band's own battery: another band's old level (the W01's "1%") must not show here.
      (pairedBand
        ? supabase.from('bracelet_readings').select('battery_pct, timestamp')
          .eq('patient_id', patient.id).eq('device_name', pairedBand).not('battery_pct', 'is', null)
        : supabase.from('bracelet_readings').select('battery_pct, timestamp')
          .eq('patient_id', patient.id).not('battery_pct', 'is', null)
      ).order('timestamp', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('patients').select('fall_detection_enabled').eq('id', patient.id).maybeSingle(),
    ])
    if (!fall.error && fall.data) setFallOn((fall.data as { fall_detection_enabled?: boolean }).fall_detection_enabled ?? true)
    if (last.error) console.warn('[account] last reading failed:', last.error.message)
    if (battery.error) console.warn('[account] battery failed:', battery.error.message)
    const b = battery.data as { battery_pct?: number | null; timestamp?: string } | null
    setStatus({
      lastReadingAt: (last.data as { timestamp?: string } | null)?.timestamp ?? null,
      batteryPct: b?.battery_pct ?? null,
      batteryAt: b?.timestamp ?? null,
    })
  }, [patient?.id, pairedBand])

  // Re-check whenever the screen comes back (e.g. after pairing).
  useFocusEffect(useCallback(() => { load() }, [load]))

  // The live link first (1 Dec 2026: a band paired a minute ago read "Not connected" because no
  // reading had arrived yet); without one, a reading in the last hour still counts.
  const link = useBandLink()
  const linked = !!pairedBand && link.state === 'connected'
  const fresh = linked || (!!status?.lastReadingAt && Date.now() - new Date(status.lastReadingAt).getTime() < FRESH_MS)
  const statusText = fresh ? t('acct.braceletConnectedShort')
    : pairedBand && link.state === 'connecting' ? t('acct.braceletConnecting')
    : t('acct.braceletNotConnected')
  const problemKey = pairedBand && !fresh && link.problem ? PROBLEM_KEY[link.problem] : undefined
  const storedBattery = status?.batteryPct != null && status.batteryAt
    && Date.now() - Date.parse(status.batteryAt) < BATTERY_FRESH_MS ? status.batteryPct : null
  const batteryPct = linked && link.batteryPct != null ? link.batteryPct : storedBattery
  const lowBattery = batteryPct != null && batteryPct <= LOW_BATTERY && !(linked && link.charging)

  const setFallDetection = async (on: boolean) => {
    if (!patient?.id || savingFall) return
    const prev = fallOn
    setFallOn(on)
    setSavingFall(true)
    const { error } = await supabase.from('patients').update({ fall_detection_enabled: on }).eq('id', patient.id)
    setSavingFall(false)
    if (error) {
      console.warn('[account] fall detection save failed:', error.message)
      setFallOn(prev) // never show a safety setting as saved when it wasn't
      return
    }
    useAuthStore.setState({ patient: { ...patient, fall_detection_enabled: on } })
  }

  const forget = async () => {
    const ok = await confirmAction({
      title: t('acct.forgetBraceletTitle'),
      message: t('acct.forgetBraceletBody'),
      confirmLabel: t('acct.forgetBracelet'),
      destructive: true,
    })
    if (ok) setPairedBand(null)
  }

  return (
    <View>
      <ListSection header={t('acct.yourBracelet')} footer={problemKey ? t(problemKey) : undefined}>
        <Row
          label={t('acct.braceletStatus')}
          icon={fresh ? 'checkmark-circle' : 'ellipse-outline'}
          iconColor={fresh ? iOS.tint : iOS.gray}
          value={statusText}
          accessory="none"
        />
        <Row label={t('acct.pairedBracelet')} value={pairedBand ?? t('acct.braceletNone')} accessory="none" />
        <Row
          label={t('acct.lastReading')}
          value={status?.lastReadingAt ? fmtWhen(status.lastReadingAt) : t('acct.noRecentReadings')}
          accessory="none"
        />
        {link.lastSyncAt && linked ? (
          <Row label={t('acct.lastSynced')} value={fmtWhen(new Date(link.lastSyncAt).toISOString())} accessory="none" />
        ) : null}
        {batteryPct != null ? (
          <Row
            label={t('acct.battery')}
            value={t('acct.batteryValue', { n: Math.round(batteryPct) })}
            accessory="none"
          />
        ) : null}
      </ListSection>

      {lowBattery ? (
        <Card style={styles.notice}>
          <View style={styles.noticeRow} accessibilityRole="alert">
            <Ionicons name="battery-dead-outline" size={24} color={iOS.label} />
            <View style={styles.gap12} />
            <AppText variant="body" style={styles.flex}>{t('acct.batteryLow')}</AppText>
          </View>
        </Card>
      ) : null}

      {V1_SCOPE.automaticFallAlerts ? (
        <ListSection header={t('safety.fallDetection')} footer={fallOn === false ? t('safety.fallDetectionOffTradeoff') : t('safety.fallDetectionWhy')}>
          <SwitchRow
            label={t('safety.fallDetection')}
            value={fallOn ?? false}
            onChange={setFallDetection}
            disabled={fallOn === null || savingFall}
            icon="body-outline"
          />
        </ListSection>
      ) : null}

      <View style={styles.actions}>
        <Button onPress={() => router.push('/bracelet/connect')} fullWidth>
          {pairedBand ? t('acct.connectAgain') : t('acct.connectBraceletAction')}
        </Button>
        {pairedBand ? (
          <Button variant="plain" onPress={forget} fullWidth>{t('acct.forgetBracelet')}</Button>
        ) : null}
      </View>

      <View style={styles.gap}>
        <DeviceAccessCard />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  gap: { marginTop: 28 },
  notice: { marginTop: 16 },
  noticeRow: { flexDirection: 'row', alignItems: 'center' },
  gap12: { width: 12 },
  flex: { flex: 1 },
  actions: { marginTop: 20, gap: 8 },
})

export default BraceletSection
