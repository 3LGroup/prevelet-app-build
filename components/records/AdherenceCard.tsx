/**
 * "Medication adherence · this month" — Scheduled / Confirmed / Adherence: confirmed ÷
 * eligible scheduled doses, the same count as Insights and the physician report (founder,
 * 14 Dec 2026, Q8; V1 spec 3.2). A dose is eligible once its 24 hours have passed, so one
 * still unanswered is not counted yet. Opens My Medications.
 */
import React, { useCallback, useEffect, useState } from 'react'
import { View, Pressable, StyleSheet, ActivityIndicator } from 'react-native'
import { useRouter } from 'expo-router'
import { AppText, ForwardChevron, Glass, iOS, iOSRadius as radius } from '../ui'
import { supabase } from '../../lib/supabase'
import { weeklyAdherence, withScheduleHistory, type WeeklyAdherence } from '../../lib/meds/doses'
import { partsIn, wallToDate } from '../../lib/meds/zone'
import type { Medication, MedicationChange, MedicationLog } from '../../types/database'
import { t } from '../../lib/i18n'

export function AdherenceCard({ patientId, refreshKey = 0 }: { patientId: string; refreshKey?: number }) {
  const router = useRouter()
  // null with loaded = no eligible dose this month yet.
  const [sum, setSum] = useState<WeeklyAdherence | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    // This month on the person's own clock (their zone), like Insights and the dose schedule.
    const { data: pz } = await supabase.from('patients').select('timezone').eq('id', patientId).maybeSingle()
    const tz = (pz as { timezone?: string | null } | null)?.timezone ?? undefined
    const p = partsIn(new Date(), tz)
    const from = wallToDate(p.y, p.m, 1, 0, 0, tz)
    const to = p.m === 12 ? wallToDate(p.y + 1, 1, 1, 0, 0, tz) : wallToDate(p.y, p.m + 1, 1, 0, 0, tz)
    const [meds, logs, changes] = await Promise.all([
      supabase.from('medications').select('*').eq('patient_id', patientId),
      supabase.from('medication_logs').select('*').eq('patient_id', patientId)
        .gte('scheduled_time', new Date(from.getTime() - 864e5).toISOString())
        .lt('scheduled_time', new Date(to.getTime() + 864e5).toISOString()),
      // Schedule edits since the month began: past days keep the times in force then.
      supabase.from('medication_changes').select('*').eq('patient_id', patientId)
        .eq('change_type', 'schedule_changed').gte('effective_at', from.toISOString()),
    ])
    if (meds.error || logs.error) {
      setFailed(true)
    } else {
      setFailed(false)
      const history = withScheduleHistory((meds.data as Medication[]) ?? [], (changes.data as MedicationChange[]) ?? [])
      setSum(weeklyAdherence(history, (logs.data as MedicationLog[]) ?? [], from, to, new Date(), tz))
      setLoaded(true)
    }
    setLoading(false)
  }, [patientId])

  useEffect(() => { load() }, [load, refreshKey])

  const stats = [
    { label: t('rec.adhScheduled'), value: sum ? String(sum.eligible) : '—' },
    { label: t('rec.adhConfirmed'), value: sum ? String(sum.confirmed) : '—' },
    { label: t('rec.adhPctAll'), value: sum ? `${sum.pct}%` : '—' },
  ]
  const a11y = sum
    ? t('rec.adhA11yAll', { confirmed: sum.confirmed, scheduled: sum.eligible, pct: sum.pct })
    : t('rec.adhTitle')

  return (
    <Pressable
      onPress={() => router.push('/medical/medications' as any)}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityHint={t('rec.adhHint')}
    >
      <Glass material="thick" radius={radius.card} border={false} style={styles.card}>
        <View style={styles.head}>
          <AppText variant="headline" color={iOS.label} style={{ flex: 1 }}>{t('rec.adhTitle')}</AppText>
          <ForwardChevron size={18} color={iOS.quaternary} />
        </View>
        {loading && !loaded ? (
          <ActivityIndicator color={iOS.secondaryLabel} style={{ marginVertical: 16 }} />
        ) : failed ? (
          <AppText variant="callout" color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{t('rec.loadFailed')}</AppText>
        ) : !sum ? (
          <AppText variant="callout" color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{t('rec.adhNone')}</AppText>
        ) : (
          <View style={styles.stats}>
            {stats.map((s, i) => (
              <React.Fragment key={s.label}>
                {i > 0 ? <View style={styles.divider} /> : null}
                <View style={styles.stat}>
                  <AppText variant="title2" color={iOS.label} style={{ fontVariant: ['tabular-nums'] }}>{s.value}</AppText>
                  <AppText variant="subhead" color={iOS.secondaryLabel} center>{s.label}</AppText>
                </View>
              </React.Fragment>
            ))}
          </View>
        )}
        <AppText variant="subhead" color={iOS.secondaryLabel} style={{ marginTop: 10 }}>{t('rec.adhFootnote')}</AppText>
      </Glass>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: { padding: 16 },
  head: { flexDirection: 'row', alignItems: 'center', minHeight: 24 },
  stats: { flexDirection: 'row', alignItems: 'stretch', marginTop: 12 },
  stat: { flex: 1, alignItems: 'center' },
  divider: { width: StyleSheet.hairlineWidth, backgroundColor: iOS.separator },
})
