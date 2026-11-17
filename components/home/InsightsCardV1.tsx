/**
 * Home §4 — the one small Prevelet Insights card (File 06 §4, File 04 §02).
 *
 * One short, cautious sentence from the 14-day baseline engine
 * (lib/insights/v1.ts) and "View trends" into the detailed Insights page.
 * Never a push, a diagnosis, a "healthy" verdict, or reassurance built on
 * missing data.
 */
import React, { useCallback, useEffect, useState } from 'react'
import { View, Pressable, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { Card, Headline, Body, Footnote, AppText, iOS, ForwardChevron } from '../ui'
import { supabase } from '../../lib/supabase'
import { analyzeInsights, insightSentence, type InsightResult } from '../../lib/insights/v1'
import { theme } from '../../lib/theme'
import { BRAND } from '../../constants/design'
import { t } from '../../lib/i18n'

const SUBJECT: Record<string, string> = { hr: 'ind.subjHr', bp: 'ind.subjBp', spo2: 'ind.subjSpo2' }

/** "a", "a and b", "a, b and c" — in the app language. */
function subjects(csv: string): string {
  const names = csv.split(',').filter(Boolean).map((k) => t(SUBJECT[k] ?? k))
  if (names.length <= 1) return names[0] ?? ''
  return names.slice(0, -1).join(t('ind.listSep')) + t('ind.and') + names[names.length - 1]
}

export function renderInsight(r: InsightResult): string[] {
  return insightSentence(r).map(({ key, params }) => {
    if (!params) return t(key)
    const p: Record<string, string> = {}
    for (const k of Object.keys(params)) p[k] = subjects(params[k])
    return t(key, p)
  })
}

export function useInsights(patientId: string | undefined, refreshKey = 0) {
  const [result, setResult] = useState<InsightResult | null>(null)
  const load = useCallback(async () => {
    if (!patientId) return
    const since = new Date(Date.now() - 21 * 864e5).toISOString()
    const { data } = await supabase.from('bracelet_readings')
      .select('timestamp, heart_rate, systolic, diastolic, spo2, steps, activity, quality')
      .eq('patient_id', patientId).gte('timestamp', since)
      .order('timestamp', { ascending: false }).limit(4000)
    setResult(analyzeInsights((data as any[]) || []))
  }, [patientId])
  useEffect(() => { load() }, [load, refreshKey])
  return result
}

export function InsightsCardV1({ patientId, refreshKey }: { patientId: string; refreshKey?: number }) {
  const r = useInsights(patientId, refreshKey)
  const lines = r ? renderInsight(r) : []
  return (
    <Card>
      <Pressable onPress={() => router.push('/insights')} accessibilityRole="button"
        accessibilityLabel={`${t('ind.insightsTitle')}. ${lines.join(' ')} ${t('ind.viewTrends')}`}>
        <View style={styles.head}>
          <Ionicons name="analytics-outline" size={20} color={BRAND.indigo} />
          <Headline style={{ flex: 1 }}>{t('ind.insightsTitle')}</Headline>
          <ForwardChevron size={16} color={iOS.tertiaryLabel} />
        </View>
        {r ? (
          <View style={{ marginTop: 8, gap: 4 }}>
            {lines.map((l, i) => <Body key={i}>{l}</Body>)}
            {r.status === 'learning' ? (
              <Footnote color={iOS.secondaryLabel}>{t('ind.insightLearningDays', { n: Math.min(14, r.daysOfData) })}</Footnote>
            ) : null}
            {r.bpRepeatedlyElevated && r.status !== 'insufficient' ? (
              <Footnote color={iOS.label} style={{ marginTop: 4 }}>{t('ind.insightBpCheck')}</Footnote>
            ) : null}
          </View>
        ) : (
          <Footnote color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{t('loading')}</Footnote>
        )}
        <AppText variant="subhead" weight="600" color={theme.brand.tintText} style={{ marginTop: 10 }}>
          {t('ind.viewTrends')}
        </AppText>
      </Pressable>
    </Card>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
})
