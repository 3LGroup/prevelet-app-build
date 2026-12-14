/**
 * A person on caregiver Home (founder's caregiver handoff, 23 Nov 2026):
 * avatar, name and connection status; the person's own 4 Home vitals in one
 * row, value over a short label; and three rings: Medications, Tasks, Activity.
 * Compact even when only one person is connected.
 *
 * The dot on the avatar shows the highest pending notice (V1 backend spec 4):
 * urgent red (an open help request or fall), attention amber, regular purple
 * (a dose with no answer), none no dot; the line under the name says which.
 * Tapping the card always opens the person.
 *
 * Values are shown only from a fresh reliable reading: never an old reading
 * as if it were current (File 03a).
 */
import React from 'react'
import { View, StyleSheet } from 'react-native'
import { router } from 'expo-router'
import { iOS } from '../ui/ios'
import { Headline, Footnote, AppText } from '../ui/Text'
import { GradientFill } from '../ui/GradientFill'
import { Ring } from '../ui/Gauge'
import { HealthCard } from './health-ui'
import type { PatientWithLatestReading } from '../../types/database'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { isOutdated, type FreshnessSensor } from '../../lib/vitalFreshness'
import { formatRelativeTime } from '../../lib/utils'
import { monitoringStatus, type MonitoringStatus } from '../../lib/monitoring-status'
import { statusLabel } from '../../lib/monitoring-labels'
import { homeVitals, type HomeVitalKey } from '../../lib/homeVitals'
import { useCardVitalsStore } from '../../stores/cardVitalsStore'
import { goalOf } from '../../lib/activity'

/** Statuses backed by a recent reliable reading — the only ones that show values. */
const FRESH: ReadonlySet<MonitoringStatus> = new Set(['stable', 'learning', 'review'])

/** The honest monitoring status for a Home card (also counted by PopulationHealthCard). */
export function cardStatus(patient: PatientWithLatestReading): MonitoringStatus {
  return monitoringStatus({
    lastReliableAt: patient.monitoring?.lastReliableAt ?? patient.latest_reading?.timestamp ?? null,
    openInterruption: patient.monitoring?.openInterruption,
    openConcerns: patient.unacknowledged_alerts_count || 0,
    baselineDays: patient.monitoring?.baselineDays,
  })
}

const SHORT: Record<HomeVitalKey, string> = {
  hr: 'cgc.vShortHr', bp: 'cgc.vShortBp', spo2: 'cgc.vShortSpo2', temp: 'cgc.vShortTemp',
  sleep: 'cgc.vShortSleep', activity: 'cgc.vShortSteps', glucose: 'cgc.vShortGlucose',
}

/** "3.1k" for the steps ring; Western digits in both languages. */
function compact(n: number): string {
  return n >= 1000 ? `${(Math.round(n / 100) / 10).toString()}k` : String(n)
}

/** Founder, 14 Dec 2026, Q7: a reading past its sensor's limit shows grey (lib/vitalFreshness.ts). */
const FRESHNESS: Partial<Record<HomeVitalKey, FreshnessSensor>> = { hr: 'heart_rate', bp: 'blood_pressure', spo2: 'spo2', temp: 'temperature' }

function vitalValue(key: HomeVitalKey, p: PatientWithLatestReading, fresh: boolean): string {
  const r = fresh ? p.latest_reading : null
  switch (key) {
    case 'hr': return r?.heart_rate != null ? String(r.heart_rate) : '—'
    case 'bp': return r?.systolic != null && r?.diastolic != null ? `${r.systolic}/${r.diastolic}` : '—'
    case 'spo2': return r?.spo2 != null ? `${r.spo2}%` : '—'
    case 'temp': return r?.body_temperature != null ? `${Number(r.body_temperature).toFixed(1)}°` : '—'
    case 'sleep': {
      const m = r?.sleep_minutes
      return m != null && m > 0 ? `${Math.floor(m / 60)}h ${m % 60}m` : '—'
    }
    case 'activity': return p.steps_today != null ? compact(p.steps_today) : '—'
    case 'glucose': return p.latest_glucose ? String(Math.round(Number(p.latest_glucose.value_mgdl))) : '—'
  }
}

function CardRing({ value, text, label }: { value: number; text: string; label: string }) {
  return (
    <View style={styles.ringCell} accessible accessibilityLabel={`${label}: ${text}`}>
      <Ring value={value} size={52} thickness={5}>
        <AppText style={styles.ringText} weight="600" numberOfLines={1}>{text}</AppText>
      </Ring>
      <Footnote color={iOS.secondaryLabel} style={styles.ringLabel} numberOfLines={1}>{label}</Footnote>
    </View>
  )
}

interface PatientCardProps {
  patient: PatientWithLatestReading
  onPress?: () => void
}

export function PatientCard({ patient, onPress }: PatientCardProps) {
  const helpId = patient.active_help_id ?? null
  const level = patient.notice_level ?? null
  const lateDose = level === 'regular'
  const DOT = { urgent: theme.notice.urgent, attention: theme.notice.attention, regular: theme.notice.regular } as const
  const notice = helpId ? t('cgc.helpRequested') : level === 'urgent' || level === 'attention' ? t('cg.needsAttention') : lateDose ? t('cgc.doseLate') : null
  // The card always opens the person (founder, 23 Nov 2026: "when I press on Sara
  // it doesn't open"). An open help request reaches the caregiver through the
  // pop-up and the Notifications tab; the red dot only shows it is there.
  const handlePress = () => {
    if (onPress) onPress()
    else router.push(`/patient/${patient.id}`)
  }

  const name = patient.nickname || patient.profiles?.name || t('cgc.unknown')
  const admitted = patient.state === 'admitted'
  const status = cardStatus(patient)
  const fresh = FRESH.has(status)
  const lastAt = patient.monitoring?.lastReliableAt ?? patient.latest_reading?.timestamp ?? null
  const connection = admitted ? t('cgc.inHospital')
    : fresh ? t('cgc.connected')
    : status === 'no_device' ? statusLabel(status)
    : lastAt ? t('cgc.lastReadingAgo', { time: formatRelativeTime(lastAt) })
    : statusLabel(status)

  // The caregiver's own choice for this person (All vitals › Customize), else the person's Home 4.
  const mine = useCardVitalsStore((s) => s.byPerson[patient.id])
  const vitals = mine?.length ? mine : homeVitals(patient.hidden_vitals ?? [], patient.glucose_on_home === true)
  const meds = patient.medication_adherence
  const tasks = patient.tasks_today
  // No default goal (founder, 14 Dec 2026, Q9): an empty ring with the step count until one is set.
  const goal = goalOf(patient.step_goal)
  const steps = patient.steps_today ?? 0

  return (
    <HealthCard
      onPress={handlePress}
      className="p-3.5"
      accessibilityLabel={helpId ? `${name}. ${t('cgc.helpRequestedA11y')}` : notice ? `${name}. ${notice}` : name}
    >
      <View style={styles.headerRow}>
        <View>
          <View style={[styles.avatar, { backgroundColor: iOS.navy, overflow: 'hidden' }]}>
            <GradientFill kind="identity" radius={999} />
            <AppText variant="headline" color={theme.text.onTint}>{name[0]?.toUpperCase() || '?'}</AppText>
          </View>
          {level ? <View style={[styles.dot, { backgroundColor: DOT[level] }]} accessibilityElementsHidden importantForAccessibility="no" /> : null}
        </View>
        <View style={styles.headerText}>
          <Headline color={iOS.label} numberOfLines={1}>{name}</Headline>
          <Footnote color={iOS.secondaryLabel} numberOfLines={1}>{notice ?? connection}</Footnote>
        </View>
      </View>

      {vitals.length > 0 ? (
        <View style={styles.vitalsRow}>
          {vitals.map((k) => {
            const v = vitalValue(k, patient, fresh)
            const sensor = FRESHNESS[k]
            const old = v !== '—' && !!sensor && isOutdated(sensor, patient.latest_reading?.timestamp)
            return (
              <View key={k} style={styles.vitalCell} accessible accessibilityLabel={`${t(SHORT[k])}: ${v === '—' ? t('cgc.noValue') : v}`}>
                <AppText variant="headline" weight="600" color={old ? iOS.secondaryLabel : iOS.label} numberOfLines={1} style={styles.vitalValue}>{v}</AppText>
                <Footnote color={iOS.secondaryLabel} numberOfLines={1}>{t(SHORT[k])}</Footnote>
              </View>
            )
          })}
        </View>
      ) : null}

      <View style={styles.ringsRow}>
        <CardRing
          value={meds && meds.total > 0 ? meds.taken / meds.total : 0}
          text={meds ? `${meds.taken}/${meds.total}` : '—'}
          label={t('cgc.ringMeds')}
        />
        <CardRing
          value={tasks && tasks.total > 0 ? tasks.done / tasks.total : 0}
          text={tasks && tasks.total > 0 ? `${tasks.done}/${tasks.total}` : '—'}
          label={t('cgc.ringTasks')}
        />
        <CardRing value={goal != null ? steps / goal : 0} text={patient.steps_today != null ? compact(steps) : '—'} label={t('cgc.ringActivity')} />
      </View>
    </HealthCard>
  )
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center' },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  dot: {
    position: 'absolute', top: 0, end: 0, width: 12, height: 12, borderRadius: 6,
    borderWidth: 2, borderColor: iOS.card,
  },
  headerText: { marginStart: 12, flex: 1 },
  vitalsRow: { flexDirection: 'row', marginTop: 14, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  vitalCell: { flex: 1, alignItems: 'center', paddingHorizontal: 2 },
  vitalValue: { fontVariant: ['tabular-nums'] },
  ringsRow: { flexDirection: 'row', justifyContent: 'space-around', marginTop: 14 },
  ringCell: { alignItems: 'center', minWidth: 72 },
  ringText: { fontSize: 13 },
  ringLabel: { marginTop: 4 },
})

export default PatientCard
