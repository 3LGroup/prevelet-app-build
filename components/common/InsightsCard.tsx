import React from 'react'
import { View, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Card, Headline, Body, Footnote, SecondaryText, iOS, iOSRadius as radius } from '../ui'
import { usePredictiveInsights } from '../../hooks'
import type { Patient } from '../../types/database'
import type { RiskLevel } from '../../lib/predictive'
import { t } from '../../lib/i18n'
import { theme } from '../../lib/theme'

interface Props {
  patient: Patient | null
  emitAlerts?: boolean
  className?: string
}

const LEVEL: Record<RiskLevel, { label: string; riskLabel: string; color: string; text: string }> = {
  low: { label: t('common.levelLow'), riskLabel: t('common.lowRisk'), color: iOS.green, text: theme.status.greenText },
  medium: { label: t('common.levelMedium'), riskLabel: t('common.mediumRisk'), color: iOS.amber, text: theme.status.orangeText },
  high: { label: t('common.levelHigh'), riskLabel: t('common.highRisk'), color: iOS.red, text: theme.status.redText },
}

const MOBILITY_KEY: Record<string, string> = {
  declining: 'common.mobilityDeclining', improving: 'common.mobilityImproving',
  stable: 'common.mobilityStable', limited: 'common.mobilityLimited',
  insufficient: 'common.mobilityInsufficient',
}

const mobilityIcon: Record<string, keyof typeof Ionicons.glyphMap> = {
  declining: 'trending-down-outline', improving: 'trending-up-outline', stable: 'remove-outline', limited: 'accessibility-outline',
  insufficient: 'cloud-offline-outline',
}

/**
 * AI / predictive analytics panel: fall-risk & health-risk prediction, mobility
 * and behavioral analysis, inactivity, and an overall High/Medium/Low class.
 */
export function InsightsCard({ patient, emitAlerts = false, className }: Props) {
  const { analysis, loading } = usePredictiveInsights({ patient, emitAlerts })

  return (
    <Card className={className}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Ionicons name="sparkles-outline" size={18} color={iOS.tint} />
          <Headline style={styles.headerTitle}>{t('common.predictiveInsights')}</Headline>
        </View>
        {analysis && (
          <View style={[styles.pill, { backgroundColor: `${LEVEL[analysis.overall].color}1A` }]}>
            <Footnote weight="600" color={LEVEL[analysis.overall].text}>{LEVEL[analysis.overall].riskLabel}</Footnote>
          </View>
        )}
      </View>

      {loading && !analysis ? (
        <SecondaryText style={styles.empty}>{t('common.analyzingRecentData')}</SecondaryText>
      ) : !analysis ? (
        <SecondaryText style={styles.empty}>{t('common.insightsBuilding')}</SecondaryText>
      ) : (
        <View>
          {/* Risk classification row */}
          <View style={styles.statsRow}>
            <View style={styles.statCol}>
              <View style={styles.statLabelRow}>
                <Ionicons name="walk-outline" size={15} color={LEVEL[analysis.fallRisk.level].color} />
                <Footnote color={iOS.secondaryLabel} style={styles.statLabel}>{t('common.fallRisk')}</Footnote>
              </View>
              <Body weight="600" color={LEVEL[analysis.fallRisk.level].text}>{LEVEL[analysis.fallRisk.level].label}</Body>
            </View>
            <View style={[styles.statCol, styles.statColDivider]}>
              <View style={styles.statLabelRow}>
                <Ionicons name="heart-circle-outline" size={15} color={LEVEL[analysis.healthRisk.level].color} />
                <Footnote color={iOS.secondaryLabel} style={styles.statLabel}>{t('common.healthRisk')}</Footnote>
              </View>
              <Body weight="600" color={LEVEL[analysis.healthRisk.level].text}>{LEVEL[analysis.healthRisk.level].label}</Body>
            </View>
          </View>

          {/* Contributing factors */}
          {(analysis.fallRisk.factors.length > 0 || analysis.healthRisk.factors.length > 0) && (
            <View style={styles.factors}>
              {[...analysis.fallRisk.factors, ...analysis.healthRisk.factors].slice(0, 4).map((f, i) => (
                <View key={i} style={styles.factorRow}>
                  <View style={styles.dot} />
                  <Body style={styles.factorText}>{f}</Body>
                </View>
              ))}
            </View>
          )}

          {/* Mobility */}
          <View style={styles.divRow}>
            <Ionicons name={mobilityIcon[analysis.mobility.trend]} size={18} color={iOS.label} />
            <Body style={styles.rowText}>
              {analysis.mobility.avgSteps != null
                ? t('common.mobilityWithSteps', { trend: t(MOBILITY_KEY[analysis.mobility.trend] ?? analysis.mobility.trend), steps: analysis.mobility.avgSteps })
                : t('common.mobilityLine', { trend: t(MOBILITY_KEY[analysis.mobility.trend] ?? analysis.mobility.trend) })}
            </Body>
          </View>

          {/* Inactivity */}
          {analysis.inactivity.flagged && (
            <View style={styles.divRow}>
              <Ionicons name="alert-circle" size={18} color={iOS.amber} />
              <Body color={iOS.link} style={styles.rowText}>
                {t('common.prolongedInactivity', { h: Math.floor((analysis.inactivity.inactiveMinutes || 0) / 60) })}
              </Body>
            </View>
          )}

          {/* Behavior notes */}
          <View style={styles.notes}>
            {analysis.behavior.notes.map((n, i) => (
              <View key={i} style={styles.noteRow}>
                <Ionicons name="analytics-outline" size={13} color={iOS.secondaryLabel} style={{ marginEnd: 6 }} />
                <Footnote color={iOS.secondaryLabel} style={styles.factorText}>{n}</Footnote>
              </View>
            ))}
          </View>
        </View>
      )}
    </Card>
  )
}

export default InsightsCard

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  headerLeft: { flexDirection: 'row', alignItems: 'center' },
  headerTitle: { marginStart: 8 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  empty: { paddingVertical: 8 },
  statsRow: { flexDirection: 'row', marginBottom: 16 },
  statCol: { flex: 1, paddingEnd: 16 },
  statColDivider: { paddingStart: 16, paddingEnd: 0, borderStartWidth: StyleSheet.hairlineWidth, borderStartColor: iOS.separator },
  statLabelRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  statLabel: { marginStart: 4 },
  factors: { marginBottom: 4 },
  factorRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 6 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: iOS.tint, marginEnd: 9, marginTop: 8 },
  factorText: { flex: 1 },
  divRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  rowText: { marginStart: 8, flex: 1 },
  notes: { paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  noteRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
})
