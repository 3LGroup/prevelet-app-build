/**
 * CGM summary on the glucose screen (V1 backend spec 2.6 / 2.7; founder, 6 Dec 2026):
 * average glucose, time in range (70 to 180 mg/dL), below range, above range and data
 * coverage for the latest complete 14 day period, from CGM readings only, plus the
 * Blood Glucose Insights of that period (no push). Descriptive only: no advice.
 * Shown only while CGM_METRICS_ENABLED is on (BUILD_PLAN item 17).
 */
import React, { useEffect, useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { Card, AppText, iOS } from '../ui'
import { Notice } from './Notice'
import { loadCgmSummary, type CgmSummary } from '../../lib/glucose/cgmData'
import { CGM_INSIGHTS_ENABLED, CGM_RANGE, fmtCoverage, fmtWhole } from '../../lib/glucose/cgm'
import { addDays } from '../../lib/dates'
import { t, fmtDate } from '../../lib/i18n'

/** `insights`: the spec's insight sentences speak to the individual ("Your glucose…"), so a caregiver sees the figures only. */
export function CgmSummaryCard({ patientId, refreshKey, insights = true }: { patientId: string; refreshKey?: number; insights?: boolean }) {
  const [sum, setSum] = useState<CgmSummary | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    setFailed(false)
    loadCgmSummary(patientId)
      .then((s) => { if (live) setSum(s) })
      .catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [patientId, refreshKey])

  if (failed) return <Notice tone="warning" body={t('rec.loadFailed')} />
  if (!sum) return null

  const m = sum.metrics
  const rows: { label: string; value: string }[] = m ? [
    { label: t('rec.cgmAverage'), value: m.average == null ? '--' : `${fmtWhole(m.average)} mg/dL` },
    { label: t('rec.cgmTir', { low: CGM_RANGE.low, high: CGM_RANGE.high }), value: m.tir == null ? '--' : `${fmtWhole(m.tir)}%` },
    { label: t('rec.cgmTbr'), value: m.tbr == null ? '--' : `${fmtWhole(m.tbr)}%` },
    { label: t('rec.cgmTar'), value: m.tar == null ? '--' : `${fmtWhole(m.tar)}%` },
    { label: t('rec.cgmCoverage'), value: m.coverage == null ? '--' : `${fmtCoverage(m.coverage)}%` },
  ] : []
  const day = (d: Date) => fmtDate(d.toISOString(), { day: 'numeric', month: 'short' })

  return (
    <Card>
      <AppText variant="headline" color={iOS.label}>{t('rec.cgmSummaryTitle')}</AppText>
      {sum.window ? (
        <AppText variant="subhead" color={iOS.secondaryLabel} style={{ marginTop: 2 }}>
          {t('rec.cgmPeriod', { from: day(sum.window.from), to: day(addDays(sum.window.to, -1)) })}
        </AppText>
      ) : null}
      {m ? (
        <View style={{ marginTop: 12 }}>
          {rows.map((r, i) => (
            <View key={r.label} style={[styles.row, i > 0 ? styles.sep : null]} accessible accessibilityLabel={`${r.label}, ${r.value}`}>
              <AppText variant="body" color={iOS.label} style={{ flex: 1 }}>{r.label}</AppText>
              <AppText variant="body" color={iOS.label} style={{ fontVariant: ['tabular-nums'] }}>{r.value}</AppText>
            </View>
          ))}
          <AppText variant="subhead" color={iOS.secondaryLabel} style={{ marginTop: 10 }}>{t('rec.cgmNote')}</AppText>
        </View>
      ) : (
        <AppText variant="body" color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{t('rec.cgmWaiting')}</AppText>
      )}
      {CGM_INSIGHTS_ENABLED && insights && sum.insights.length > 0 ? (
        <View style={{ marginTop: 12 }}>
          {sum.insights.map((id) => (
            <Notice key={id} tone="info" title={t(`rec.${id}_title`)} body={t(`rec.${id}`)} style={{ marginTop: 8 }} live={false} />
          ))}
        </View>
      ) : null}
    </Card>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingVertical: 8 },
  sep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
})
