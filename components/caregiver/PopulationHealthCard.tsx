import React, { useMemo } from 'react'
import { View, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { iOS } from '../ui/ios'
import { Headline, Title3, Footnote, Caption, AppText } from '../ui/Text'
import { Card } from '../ui/card'
import { glucoseStatus } from '../../lib/glucose'
import type { PatientWithLatestReading } from '../../types/database'
import { t } from '../../lib/i18n'
import { STATUS } from '../../constants/design'
import { STATUS_ICON } from '../../lib/monitoring-status'
import { statusLabel } from '../../lib/monitoring-labels'
import { cardStatus } from './PatientCard'

/**
 * Population-health analytics across a caregiver's patients: how many are in
 * each monitoring status, active alerts, average glucose and medication
 * adherence. The status row counts the SAME honest status the cards show
 * (lib/monitoring-status) — never "Stable" on stale or missing data — and
 * never the monitoring tier, which says nothing about freshness.
 */
export function PopulationHealthCard({ patients, className }: { patients: PatientWithLatestReading[]; className?: string }) {
  const stats = useMemo(() => {
    const total = patients.length
    let stable = 0, learning = 0, review = 0, notCurrent = 0, admitted = 0
    for (const p of patients) {
      if (p.state === 'admitted') { admitted++; continue }
      const st = cardStatus(p)
      if (st === 'stable') stable++
      else if (st === 'learning') learning++
      else if (st === 'review') review++
      else notCurrent++ // not_current, unavailable, no_device
    }
    const activeAlerts = patients.reduce((s, p) => s + (p.unacknowledged_alerts_count || 0), 0)
    const glucoseVals = patients.map((p) => p.latest_glucose?.value_mgdl).filter((v): v is number => v != null)
    const avgGlucose = glucoseVals.length ? Math.round(glucoseVals.reduce((a, b) => a + b, 0) / glucoseVals.length) : null
    const inRange = patients.filter((p) => p.latest_glucose && glucoseStatus(p.latest_glucose.value_mgdl) === 'in_range').length
    const adh = patients.map((p) => p.medication_adherence?.percentage).filter((v): v is number => v != null)
    const avgAdh = adh.length ? Math.round(adh.reduce((a, b) => a + b, 0) / adh.length) : null
    return { total, stable, learning, review, notCurrent, admitted, activeAlerts, avgGlucose, inRange, avgAdh }
  }, [patients])

  if (stats.total === 0) return null

  const Stat = ({ label, value, color }: { label: string; value: string; color?: string }) => (
    <View style={{ flex: 1 }}>
      <Title3 color={color ?? iOS.label}>{value}</Title3>
      <Caption color={iOS.secondaryLabel} numberOfLines={1} style={{ marginTop: 2 }}>{label}</Caption>
    </View>
  )

  // An icon AND a label with every count — never colour alone.
  const StatusStat = ({ icon, color, label, value }: { icon: string; color: string; label: string; value: number }) => (
    <View style={styles.tierStat}>
      <Ionicons name={icon as any} size={15} color={color} style={{ marginEnd: 6 }} />
      <AppText variant="subhead" weight="600" color={iOS.label} style={{ marginEnd: 6 }}>{value}</AppText>
      <Footnote color={iOS.secondaryLabel}>{label}</Footnote>
    </View>
  )

  return (
    <Card className={className}>
      <View style={styles.header}>
        <Ionicons name="bar-chart" size={16} color={iOS.tint} />
        <Headline color={iOS.label} style={{ marginStart: 8 }}>{t('cgc.populationHealth')}</Headline>
      </View>
      <View style={styles.statsRow}>
        <Stat label={t('cgc.patients')} value={String(stats.total)} />
        <Stat label={t('cgc.alerts')} value={String(stats.activeAlerts)} color={stats.activeAlerts > 0 ? iOS.red : undefined} />
        <Stat label={t('cgc.glucose')} value={stats.avgGlucose != null ? `${stats.avgGlucose}` : '--'} />
        <Stat label={t('cgc.adherence')} value={stats.avgAdh != null ? `${stats.avgAdh}%` : '--'} />
      </View>
      <View style={styles.tierRow}>
        {stats.stable > 0 ? <StatusStat icon={STATUS_ICON.stable} color={STATUS.normal} label={statusLabel('stable')} value={stats.stable} /> : null}
        {stats.review > 0 ? <StatusStat icon={STATUS_ICON.review} color={STATUS.elevated} label={statusLabel('review')} value={stats.review} /> : null}
        {stats.learning > 0 ? <StatusStat icon={STATUS_ICON.learning} color={iOS.secondaryLabel} label={statusLabel('learning')} value={stats.learning} /> : null}
        {stats.notCurrent > 0 ? <StatusStat icon="cloud-offline-outline" color={iOS.secondaryLabel} label={t('cgd.popNotCurrent')} value={stats.notCurrent} /> : null}
        {stats.admitted > 0 ? <StatusStat icon="bed-outline" color={iOS.secondaryLabel} label={t('cgc.inHospital')} value={stats.admitted} /> : null}
      </View>
    </Card>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  statsRow: { flexDirection: 'row' },
  tierRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 16, rowGap: 8, marginTop: 16, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  tierStat: { flexDirection: 'row', alignItems: 'center' },
})

export default PopulationHealthCard
