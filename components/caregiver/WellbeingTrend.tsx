import React, { useEffect, useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { iOS, radius } from '../ui/ios'
import { Headline, Footnote, Caption } from '../ui/Text'
import { Card } from '../ui/card'
import { getRecentWellbeing } from '../../lib/clinical-data'
import { theme } from '../../lib/theme'
import type { WellbeingEntry } from '../../types/database'
import { t } from '../../lib/i18n'

// Clinical severity color per wellbeing score (index = score-1) — reserved for
// medical/wellbeing severity, per the iOS palette rules.
const SCORE_HEX = [iOS.red, iOS.red, iOS.amber, iOS.green, iOS.green]

/**
 * Caregiver wellbeing trend (Layer 03). Shows the patient's daily 5-point scores
 * during the 30-day window and a call-prompt banner if score <3 for 2+ days.
 * Self-hides when there are no entries.
 */
export function WellbeingTrend({ patientId }: { patientId: string }) {
  const [entries, setEntries] = useState<WellbeingEntry[]>([])

  useEffect(() => {
    if (patientId) getRecentWellbeing(patientId).then(setEntries)
  }, [patientId])

  if (entries.length === 0) return null

  // Days (last 3) with score < 3
  const lowDays = new Set(
    entries.filter((e) => e.score < 3 && (Date.now() - new Date(e.measured_at).getTime()) <= 3 * 864e5)
      .map((e) => new Date(e.measured_at).toISOString().slice(0, 10))
  )
  const callPrompt = lowDays.size >= 2
  const recent = entries.slice(0, 7).reverse()

  return (
    <Card className="mb-4">
      <View style={styles.header}>
        <Headline color={iOS.label}>{t('cgc.wellbeingLast7')}</Headline>
        <Ionicons name="heart" size={18} color={iOS.tint} />
      </View>
      <View style={styles.chart}>
        {recent.map((e) => (
          <View key={e.id} style={styles.barCol}>
            <View style={[styles.bar, { height: 10 + e.score * 9, backgroundColor: SCORE_HEX[e.score - 1] }]} />
            <Caption color={iOS.secondaryLabel} style={{ marginTop: 4 }}>{e.score}</Caption>
          </View>
        ))}
      </View>
      {callPrompt && (
        <View style={styles.banner}>
          <Ionicons name="call" size={18} color={iOS.red} />
          <Footnote color={theme.status.redText} weight="600" style={{ marginLeft: 8, flex: 1 }}>
            {t('cgc.wellbeingCallPrompt')}
          </Footnote>
        </View>
      )}
    </Card>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 60 },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  bar: { width: '70%', borderRadius: 4 },
  banner: { marginTop: 12, padding: 12, borderRadius: radius.card, backgroundColor: theme.status.roseWash, flexDirection: 'row', alignItems: 'center' },
})

export default WellbeingTrend
