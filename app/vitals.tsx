/**
 * All vitals ("See all vitals"): the newest reliable value of every measurement,
 * with its own time, and the band's connection. No charts here: founder's
 * handoff, 15 Nov 2026, "View All shows latest values/connectivity, no trend".
 * Tapping a vital opens its trend. Hidden Home tiles still appear here:
 * Customize only changes Home.
 *
 * No reading means a plain "not available", never a made-up number, and an old
 * value carries its date and no verdict (File 06). An old value is grey, by the same per-sensor
 * limits as Home (lib/vitalFreshness), and Sleep and Activity show only last night and today
 * (founder, 14 Dec 2026: a different day under each vital "shouldn't be ok"). A caregiver opens the same
 * screen with ?patientId=… ; RLS decides what they can read.
 */
import React, { useCallback, useEffect, useState } from 'react'
import { View, Pressable, RefreshControl, StyleSheet } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import {
  Screen, AppText, Footnote, Caption, Body, Glass, ForwardChevron, iOS, radius,
} from '../components/ui'
import { cardShadow } from '../components/ui/ios'
import { BRAND, CONTROL, SPACE } from '../constants/design'
import { theme } from '../lib/theme'
import { t, fmtWhen } from '../lib/i18n'
import { supabase } from '../lib/supabase'
import { useTargetPatient } from '../hooks/useTargetPatient'
import { CustomizeSheet } from '../components/home/VitalsPanel'
import { homeVitals, toSaved, type HomeVitalKey } from '../lib/homeVitals'
import { useBandLink } from '../stores/bandLinkStore'
import { useCardVitalsStore } from '../stores/cardVitalsStore'
import { isOutdated, lastNightStart, todayStart, type FreshnessSensor } from '../lib/vitalFreshness'
import { ESTIMATED_VITALS, VITAL_ICON, VITAL_KEYS, VITAL_LABEL, type VitalKey } from '../components/home/vitalTiles'

type Reading = { value: string; at: string } | null
type Latest = Partial<Record<VitalKey, Reading>> & { syncedAt?: string | null; band?: string | null }

/** The band counts as connected while it has sent anything in this long. */
const CONNECTED_MS = 2 * 3600e3

const fmtSleep = (min: number) => t('ind.sleepValue', { h: Math.floor(min / 60), m: Math.round(min % 60) })

/**
 * The newest reliable reading of each vital, one small query each. A rarely
 * measured vital would fall outside any "latest N rows" window.
 */
async function loadLatest(patientId: string, tz?: string): Promise<Latest> {
  const newest = async (column: string, select: string, since?: Date) => {
    let q = supabase.from('bracelet_readings').select(`${select}, timestamp`)
      .eq('patient_id', patientId).eq('quality', 'reliable').gt(column, 0)
    if (since) q = q.gte('timestamp', since.toISOString())
    const { data } = await q.order('timestamp', { ascending: false }).limit(1).maybeSingle()
    return data as Record<string, any> | null
  }
  const now = new Date()
  const [hr, bp, o2, tc, sl, st, glu, any] = await Promise.all([
    newest('heart_rate', 'heart_rate'),
    newest('systolic', 'systolic, diastolic'),
    newest('spo2', 'spo2'),
    newest('body_temperature', 'body_temperature'),
    newest('sleep_minutes', 'sleep_minutes', lastNightStart(now, tz)),
    newest('steps', 'steps', todayStart(now, tz)),
    supabase.from('glucose_readings').select('value_mgdl, measured_at').eq('patient_id', patientId)
      .order('measured_at', { ascending: false }).limit(1).maybeSingle().then((r) => r.data as Record<string, any> | null),
    // The newest packet of any quality: when the band last synced.
    supabase.from('bracelet_readings').select('timestamp, device_name').eq('patient_id', patientId)
      .order('timestamp', { ascending: false }).limit(1).maybeSingle().then((r) => r.data as Record<string, any> | null),
  ])
  return {
    hr: hr && { value: String(hr.heart_rate), at: hr.timestamp },
    bp: bp && { value: bp.diastolic ? `${bp.systolic}/${bp.diastolic}` : String(bp.systolic), at: bp.timestamp },
    spo2: o2 && { value: String(o2.spo2), at: o2.timestamp },
    temp: tc && { value: Number(tc.body_temperature).toFixed(1), at: tc.timestamp },
    sleep: sl && { value: fmtSleep(sl.sleep_minutes), at: sl.timestamp },
    activity: st && { value: Number(st.steps).toLocaleString('en-US'), at: st.timestamp },
    glucose: glu && { value: String(Math.round(Number(glu.value_mgdl))), at: glu.measured_at },
    syncedAt: any?.timestamp ?? null,
    // The exact Bluetooth name of the band that sent it (e.g. "MF91 PRO"), so a tester sees which band is on.
    band: any?.device_name ?? null,
  }
}

/** The tiles with a freshness limit (Q7); sleep, steps and glucose have none. */
const FRESHNESS: Partial<Record<VitalKey, FreshnessSensor>> = { hr: 'heart_rate', bp: 'blood_pressure', spo2: 'spo2', temp: 'temperature' }

const UNIT: Partial<Record<VitalKey, string>> = { hr: 'bpm', bp: 'mmHg', spo2: '%', temp: '°C', glucose: 'mg/dL' }
const DETAIL: Partial<Record<VitalKey, string>> = {
  hr: '/vital/heart_rate', bp: '/vital/blood_pressure', spo2: '/vital/spo2', temp: '/vital/temperature',
  glucose: '/medical/glucose',
  activity: '/activity',
  sleep: '/sleep',
}
/** Rows of two, as on Home. */
function pairs<T>(list: T[]): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += 2) out.push(list.slice(i, i + 2))
  return out
}

export default function AllVitals() {
  const { patient, viewer } = useTargetPatient()
  const [latest, setLatest] = useState<Latest | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  // A caregiver chooses the 4 vitals on this person's card on their Home (founder, 25 Nov 2026).
  const [customizing, setCustomizing] = useState(false)
  const isCaregiver = viewer != null && viewer !== 'patient'
  const myChoice = useCardVitalsStore((s) => (patient?.id ? s.byPerson[patient.id] : undefined))
  const setCardVitals = useCardVitalsStore((s) => s.setFor)
  const cardVitals: HomeVitalKey[] = myChoice?.length ? myChoice
    : homeVitals((patient as any)?.hidden_vitals ?? [], (patient as any)?.glucose_on_home === true)
  const cardSaved = toSaved(cardVitals)

  const loadAll = useCallback(async () => {
    if (patient?.id) setLatest(await loadLatest(patient.id, (patient as any)?.timezone ?? undefined))
  }, [patient?.id, (patient as any)?.timezone])
  useEffect(() => { loadAll() }, [loadAll])

  const onRefresh = async () => {
    setRefreshing(true)
    await loadAll()
    setRefreshing(false)
  }

  const synced = latest?.syncedAt ?? null
  // On the person's own phone the live Bluetooth link counts too: a band paired a minute ago is
  // connected before its first reading arrives (1 Dec 2026). A caregiver's phone has no link.
  const linkConnected = useBandLink((s) => s.state === 'connected')
  const connected = (!isCaregiver && linkConnected) || (!!synced && Date.now() - Date.parse(synced) < CONNECTED_MS)
  const syncWord = t(connected ? 'ind.bandConnected' : 'ind.bandDisconnected')
  const syncTime = synced ? t('ind.lastSynced', { time: fmtWhen(synced) }) : null

  return (
    <Screen
      back
      title={t('ind.allVitalsTitle')}
      ground="home"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={iOS.label} />}
    >
      {/* Connectivity: an icon and words, never colour alone */}
      {latest ? (
        <View style={styles.sync} accessible accessibilityLabel={[syncWord, latest.band, syncTime].filter(Boolean).join('. ')}>
          <Ionicons name={connected ? 'bluetooth' : 'cloud-offline-outline'} size={18}
            color={connected ? theme.brand.tintText : iOS.secondaryLabel} />
          <View style={{ flex: 1 }}>
            <AppText weight="600" style={{ fontSize: 14, color: iOS.label }}>{syncWord}</AppText>
            {latest.band ? <Footnote color={iOS.label}>{latest.band}</Footnote> : null}
            {syncTime ? <Footnote color={iOS.secondaryLabel}>{syncTime}</Footnote> : null}
          </View>
        </View>
      ) : null}

      {isCaregiver && patient?.id ? (
        <Pressable onPress={() => setCustomizing(true)} hitSlop={8} accessibilityRole="button"
          accessibilityLabel={t('ind.customizeTitle')} style={styles.customize}>
          <AppText variant="subhead" weight="600" color={theme.brand.tintText}>{t('ind.customize')}</AppText>
        </Pressable>
      ) : null}

      <View style={{ gap: 12 }}>
        {pairs(VITAL_KEYS).map((row) => (
          <View key={row.join('-')} style={styles.row}>
            {row.map((key) => (
              <VitalTile key={key} vital={key} reading={latest?.[key] ?? null} loaded={latest != null} viewer={viewer} patientId={patient?.id} />
            ))}
            {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
          </View>
        ))}
      </View>

      {isCaregiver && patient?.id ? (
        <CustomizeSheet
          visible={customizing}
          hidden={cardSaved.hidden}
          glucoseOnHome={cardSaved.glucoseOnHome}
          hint={t('cgc.cardVitalsHint')}
          onClose={() => setCustomizing(false)}
          onSave={(chosen) => { setCardVitals(patient.id, chosen as HomeVitalKey[]); setCustomizing(false) }}
        />
      ) : null}
    </Screen>
  )
}

function VitalTile({ vital: key, reading, loaded, viewer, patientId }: {
  vital: VitalKey; reading: Reading; loaded: boolean; viewer: string | null | undefined; patientId?: string
}) {
  const unit = key === 'activity' ? t('ind.steps') : UNIT[key]
  // Past its sensor's limit: grey value, with its time, never a verdict.
  const sensor = FRESHNESS[key]
  const outdated = !!reading && !!sensor && isOutdated(sensor, reading.at)
  // Tapping opens the trend. A caregiver's tap carries ?patientId= so the detail
  // screen shows this person (22 Nov 2026); Insights is the person's own page only.
  const detail = viewer === 'patient' ? (DETAIL[key] ?? '/insights') : (DETAIL[key] && patientId ? { pathname: DETAIL[key], params: { patientId } } : undefined)
  return (
    <Glass material="thick" radius={radius.card} border={false} style={styles.card} flat>
      <Pressable
        onPress={detail ? () => router.push(detail as any) : undefined}
        disabled={!detail}
        accessibilityRole={detail ? 'button' : undefined}
        accessibilityLabel={`${t(VITAL_LABEL[key])}, ${reading ? `${reading.value} ${unit ?? ''}` : t('ind.unavailable')}`}
        style={styles.inner}
      >
        <View style={styles.head}>
          <View style={styles.iconChip}>
            <Ionicons name={VITAL_ICON[key]} size={15} color={theme.text.onTint} />
          </View>
          <AppText weight="500" numberOfLines={2} style={styles.label}>{t(VITAL_LABEL[key])}</AppText>
          {detail ? <ForwardChevron size={13} color={iOS.quaternary} /> : null}
        </View>

        {reading ? (
          <>
            <View style={styles.valueRow}>
              <AppText weight="600" style={[styles.value, outdated ? { color: iOS.secondaryLabel } : null]} numberOfLines={1} adjustsFontSizeToFit>{reading.value}</AppText>
              {unit ? <AppText weight="400" style={[styles.small, { marginStart: 4 }]}>{unit}</AppText> : null}
            </View>
            <Caption color={iOS.secondaryLabel} style={[styles.small, { marginTop: 3 }]}>
              {t('ind.updatedAt', { time: fmtWhen(reading.at) })}
            </Caption>
            {ESTIMATED_VITALS.includes(key) ? <Caption color={iOS.secondaryLabel} style={styles.small}>{t('ind.estimated')}</Caption> : null}
          </>
        ) : loaded ? (
          <>
            {/* Missing = "—" (founder, 14 Dec 2026, Q7); VoiceOver still says "Not available". */}
            <AppText weight="600" style={[styles.value, { color: iOS.secondaryLabel, marginTop: 8 }]}>—</AppText>
            <Caption color={iOS.secondaryLabel} style={[styles.small, { marginTop: 3 }]}>
              {t(viewer === 'patient' ? 'ind.unavailableHint' : 'ind.unavailableHintOther')}
            </Caption>
          </>
        ) : (
          <Body color={iOS.secondaryLabel} style={{ marginTop: 8 }}>—</Body>
        )}
      </Pressable>
    </Glass>
  )
}

const styles = StyleSheet.create({
  customize: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center', paddingHorizontal: 4, marginBottom: 6 },
  sync: {
    flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, marginBottom: 12,
    borderRadius: radius.card, backgroundColor: iOS.card,
  },
  row: { flexDirection: 'row', gap: 12 },
  card: { flex: 1, ...cardShadow },
  // Same as the Home vital cards: at least 112 pt, label 12/500, value 28/600, small text 12/400.
  inner: { paddingHorizontal: SPACE[3], paddingVertical: SPACE[3], minHeight: 112 },
  head: { flexDirection: 'row', alignItems: 'center' },
  iconChip: {
    width: CONTROL.listIconTile.size, height: CONTROL.listIconTile.size,
    borderRadius: CONTROL.listIconTile.radius, backgroundColor: BRAND.indigo,
    alignItems: 'center', justifyContent: 'center',
  },
  label: { marginStart: 7, flex: 1, fontSize: 12, color: iOS.label },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 8 },
  value: { fontSize: 28, lineHeight: 32, color: iOS.label, letterSpacing: -0.3, flexShrink: 1 },
  small: { fontSize: 12, color: iOS.secondaryLabel },
})
