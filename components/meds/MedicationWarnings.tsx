/**
 * Knowledge banners (File 04 §03, File 06 §5) — two distinct signals:
 *
 *  WARNING (triangle): the exact File 06 copy — "Medication Precaution" /
 *  "A possible medication interaction was detected. Please check with your
 *  doctor or pharmacist." / "Got it". No score, mechanism, stop/start advice
 *  or "Explore". "Got it" sets acknowledged_at — it hides the banner and
 *  keeps the warning in the record; it NEVER resolves it. An acknowledged
 *  warning is not shown again.
 *
 *  TIP (lightbulb): a use instruction from the tip register, dismissible.
 *
 * Several interaction rows share the same fixed message, so they show as one
 * banner and "Got it" acknowledges them together.
 */
import React, { useEffect, useMemo, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { AppText, Body, Button, Footnote, iOS } from '../ui'
import { STATUS, TOUCH } from '../../constants/design'
import { accentBorder, useDirection } from '../../lib/direction'
import { t } from '../../lib/i18n'
import { acknowledgeWarnings, fetchKnowledge } from '../../lib/meds/api'
import { visibleWarnings } from '../../lib/meds/knowledge'
import type { Medication, MedicationTip, MedicationWarning } from '../../types/database'

export interface MedicationWarningsProps {
  warnings: MedicationWarning[]
  meds: Medication[]
  /** Called with the rows after an acknowledgement (optimistic). */
  onChange?: (next: MedicationWarning[]) => void
}

/** The seeded register's keys (medication_tips.tip_key), so a tip renders before the register loads. */
const TIP_KEY_BY_ID: Record<string, string> = {
  'levothyroxine-empty-stomach': 'med.tipLevothyroxine',
  'metformin-with-meals': 'med.tipMetformin',
  'alendronate-upright': 'med.tipAlendronate',
  'omeprazole-before-meal': 'med.tipOmeprazole',
  'esomeprazole-before-meal': 'med.tipOmeprazole',
}

export function MedicationWarnings({ warnings, meds, onChange }: MedicationWarningsProps) {
  const dir = useDirection()
  const [busy, setBusy] = useState(false)
  // Tip text keys come from the register (cached for the session).
  const [tips, setTips] = useState<Pick<MedicationTip, 'id' | 'tip_key'>[] | null>(null)
  const needTips = warnings.some((w) => w.kind === 'tip' && !w.acknowledged_at && !w.resolved_at)
  useEffect(() => {
    if (!needTips || tips) return
    let alive = true
    fetchKnowledge().then((k) => { if (alive && k.ok) setTips(k.tips) })
    return () => { alive = false }
  }, [needTips, tips])
  const { interactions, tips: tipRows } = useMemo(() => visibleWarnings(warnings), [warnings])
  const names = useMemo(() => new Map(meds.map((m) => [m.id, m.name])), [meds])
  const tipKey = (id: string | null) => (id && (tips?.find((x) => x.id === id)?.tip_key ?? TIP_KEY_BY_ID[id])) || null

  if (!interactions.length && !tipRows.length) return null

  const acknowledge = async (ids: string[]) => {
    const at = new Date().toISOString()
    onChange?.(warnings.map((w) => (ids.includes(w.id) ? { ...w, acknowledged_at: at } : w)))
    setBusy(true)
    const ok = await acknowledgeWarnings(ids)
    setBusy(false)
    // A failed write leaves the banner hidden for now; it returns on the next load (never lost).
    if (!ok) console.warn('[meds] acknowledgement will be retried on next load')
  }

  return (
    <View style={{ gap: 10 }}>
      {interactions.length ? (
        <View style={[styles.banner, accentBorder(dir, STATUS.elevated, 4)]} accessibilityRole="alert">
          <View style={styles.row}>
            <Ionicons name="warning-outline" size={22} color={STATUS.elevated} accessibilityElementsHidden importantForAccessibility="no" />
            <View style={{ width: 10 }} />
            <View style={{ flex: 1 }}>
              <AppText variant="body" weight="600">{t('med.precautionTitle')}</AppText>
              <Body color={iOS.secondaryLabel} style={{ marginTop: 4 }}>{t('med.precautionBody')}</Body>
            </View>
          </View>
          <Button variant="gray" onPress={() => acknowledge(interactions.map((w) => w.id))} disabled={busy} className="mt-3 self-start"
            accessibilityLabel={t('med.gotItA11y')}>
            {t('med.gotIt')}
          </Button>
        </View>
      ) : null}
      {tipRows.map((w) => {
        const key = tipKey(w.rule_id)
        // A register row whose text isn't in the app yet shows nothing rather than a raw key.
        if (!key || t(key) === key) return null
        const medName = names.get(w.medication_ids[0] ?? '')
        return (
          <View key={w.id} style={[styles.banner, styles.tip]}>
            <View style={styles.row}>
              <Ionicons name="bulb-outline" size={22} color={iOS.tint} accessibilityElementsHidden importantForAccessibility="no" />
              <View style={{ width: 10 }} />
              <View style={{ flex: 1 }}>
                {medName ? <Footnote weight="600" color={iOS.secondaryLabel}>{medName}</Footnote> : null}
                <Body>{t(key)}</Body>
                <Footnote color={iOS.secondaryLabel} style={{ marginTop: 6 }}>{t('med.tipSource')}</Footnote>
              </View>
              <Pressable
                onPress={() => acknowledge([w.id])}
                accessibilityRole="button"
                accessibilityLabel={t('med.dismissTipA11y')}
                hitSlop={4}
                style={styles.close}
              >
                <Ionicons name="close" size={20} color={iOS.secondaryLabel} />
              </Pressable>
            </View>
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  banner: { borderRadius: 14, padding: 12, backgroundColor: iOS.cardRaised },
  tip: { backgroundColor: iOS.fillSecondary },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  close: { minWidth: TOUCH.min, minHeight: TOUCH.min, alignItems: 'center', justifyContent: 'center', marginTop: -10, marginEnd: -10 },
})

export default MedicationWarnings
