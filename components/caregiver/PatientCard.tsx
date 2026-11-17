import { V1_SCOPE } from '../../lib/v1Scope'
import React from 'react'
import { View, StyleSheet } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { formatRelativeTime } from '../../lib/utils'
import { glucoseStatus, STATUS_HEX, TREND_ARROW } from '../../lib/glucose'
import { iOS } from '../ui/ios'
import { Headline, Footnote, AppText } from '../ui/Text'
import { GradientFill } from '../ui/GradientFill'
import { HealthCard, VitalChip, TierPill, CARE_TIER } from './health-ui'
import type { PatientWithLatestReading, MonitoringTier } from '../../types/database'
import { ForwardChevron } from '../../components/ui'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { monitoringStatus, STATUS_ICON, type MonitoringStatus } from '../../lib/monitoring-status'
import { statusLabel, lastUpdatedText } from '../../lib/monitoring-labels'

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

interface PatientCardProps {
  patient: PatientWithLatestReading
  onPress?: () => void
}

export function PatientCard({ patient, onPress }: PatientCardProps) {
  const handlePress = () => {
    if (onPress) onPress()
    else router.push(`/patient/${patient.id}`)
  }

  const tier: MonitoringTier = patient.monitoring_tier ||
    (patient.risk_tier === 'high' ? 3 : patient.risk_tier === 'medium' ? 2 : 1)
  const tierColor = CARE_TIER[tier].color
  const hasAlerts = (patient.unacknowledged_alerts_count || 0) > 0
  const g = patient.latest_glucose
  const adherence = patient.medication_adherence
  const admitted = patient.state === 'admitted'
  // File 03a: never "Stable" on stale or missing data, and an old reading is
  // never shown as if it were current.
  const status = cardStatus(patient)
  const fresh = FRESH.has(status)
  const r = fresh ? patient.latest_reading : null
  // The tier pill says "Stable" for tier 1 — only when the data says so too.
  const showTier = !admitted && (tier > 1 ? fresh : status === 'stable')
  const updated = lastUpdatedText(patient.monitoring?.lastReliableAt ?? patient.latest_reading?.timestamp)

  return (
    <HealthCard onPress={handlePress} className="p-3.5">
      {/* Header row */}
      <View style={styles.headerRow}>
        {/* Indigo-gradient avatar — urgency is communicated by the tier pill +
            alert badge, not a screaming red circle (calm surfaces, coloured data). */}
        <View style={[styles.avatar, { backgroundColor: iOS.navy, overflow: 'hidden' }]}>
          <GradientFill kind="identity" radius={999} />
          <AppText variant="headline" color={theme.text.onTint}>
            {(patient.nickname || patient.profiles?.name)?.[0]?.toUpperCase() || '?'}
          </AppText>
        </View>
        <View style={styles.headerText}>
          <Headline color={iOS.label} numberOfLines={1}>
            {patient.nickname || patient.profiles?.name || t('cgc.unknown')}
          </Headline>
          <View style={styles.statusRow}>
            {admitted ? (
              <Ionicons name="bed-outline" size={14} color={iOS.secondaryLabel} style={{ marginEnd: 6 }} />
            ) : (
              <Ionicons name={STATUS_ICON[status] as any} size={14} color={iOS.secondaryLabel} style={{ marginEnd: 6 }} />
            )}
            <Footnote color={iOS.secondaryLabel} numberOfLines={1} style={{ flexShrink: 1 }}>
              {admitted
                ? t('cgc.inHospital')
                : status === 'no_device' ? statusLabel(status)
                : fresh ? `${statusLabel(status)} · ${formatRelativeTime(patient.monitoring?.lastReliableAt ?? patient.latest_reading!.timestamp)}`
                : `${statusLabel(status)}${updated ? ` · ${updated}` : ''}`}
            </Footnote>
          </View>
        </View>
        <View style={styles.trailing}>
          {hasAlerts && (
            <View style={styles.alertBadge}>
              <AppText variant="caption1" weight="700" color={theme.text.onTint}>{patient.unacknowledged_alerts_count}</AppText>
            </View>
          )}
          {showTier && V1_SCOPE.riskScoring ? <TierPill tier={tier} /> : null}
          <ForwardChevron size={18} color={iOS.quaternary} style={{ marginStart: 4 }} />
        </View>
      </View>

      {/* Inline vitals */}
      {(r || g) && (
        <View style={styles.vitalsRow}>
          {r?.heart_rate != null && (
            <VitalChip icon={<Ionicons name="heart" size={14} color={iOS.metric.heart} />} value={`${r.heart_rate}`} />
          )}
          {r?.systolic != null && r?.diastolic != null && (
            <VitalChip icon={<Ionicons name="pulse" size={14} color={iOS.metric.bp} />} value={`${r.systolic}/${r.diastolic}`} />
          )}
          {r?.spo2 != null && (
            <VitalChip icon={<Ionicons name="water-outline" size={14} color={iOS.metric.spo2} />} value={`${r.spo2}%`} />
          )}
          {g && (
            <VitalChip
              icon={<Ionicons name="water" size={14} color={STATUS_HEX[glucoseStatus(g.value_mgdl)]} />}
              value={`${Math.round(g.value_mgdl)}${g.trend ? ' ' + TREND_ARROW[g.trend] : ''}`}
              color={STATUS_HEX[glucoseStatus(g.value_mgdl)]}
            />
          )}
          {r?.battery_pct != null && (
            <VitalChip
              icon={<Ionicons name={r.battery_pct <= 20 ? 'battery-dead' : 'battery-half'} size={14} color={r.battery_pct <= 20 ? iOS.amber : iOS.secondaryLabel} />}
              value={`${r.battery_pct}%`}
              color={r.battery_pct <= 20 ? iOS.amber : iOS.secondaryLabel}
            />
          )}
        </View>
      )}

      {/* Medication adherence */}
      {adherence && (
        <View style={styles.adherenceRow}>
          <Ionicons name="medical-outline" size={14} color={iOS.secondaryLabel} />
          <Footnote color={iOS.secondaryLabel} style={{ marginStart: 6, marginEnd: 8 }}>
            {t('cgc.medsProgress', { taken: adherence.taken, total: adherence.total })}
          </Footnote>
          <View style={styles.track}>
            <View
              style={[
                styles.trackFill,
                {
                  width: `${Math.min(adherence.percentage, 100)}%`,
                  backgroundColor: adherence.percentage >= 100 ? iOS.green : adherence.percentage >= 50 ? iOS.amber : iOS.red,
                },
              ]}
            />
          </View>
        </View>
      )}
    </HealthCard>
  )
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center' },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  headerText: { marginStart: 12, flex: 1 },
  statusRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  trailing: { flexDirection: 'row', alignItems: 'center' },
  alertBadge: { backgroundColor: theme.status.redText, borderRadius: 11, minWidth: 22, height: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, marginEnd: 8 },
  vitalsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginTop: 12, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  adherenceRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: iOS.fill },
  trackFill: { height: '100%', borderRadius: 3 },
})

export default PatientCard
