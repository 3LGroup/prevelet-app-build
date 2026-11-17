/**
 * Condition logs — the quick, condition-specific logs that used to live on
 * the Health tab, kept under Health Observations:
 *   diabetes          → HbA1c, foot check
 *   HTN / HF / CKD    → blood pressure (home cuff → the bracelet pipeline,
 *                       because bracelet_readings is where the clinical
 *                       engine reads blood pressure from)
 *   HF / CKD          → daily weight
 *   after surgery     → wound check
 *   after discharge   → daily wellbeing (feeds the readmission model)
 * Which logs show comes from the conditions on the person's clinical profile
 * (patient_clinical) — one log per need, never a fixed list. Blood sugar is
 * logged under Blood Glucose only, never twice. Copy reuses the existing
 * patient.* strings.
 */
import React, { useCallback, useEffect, useState } from 'react'
import { View, Pressable, StyleSheet } from 'react-native'
import {
  Card, Button, SectionLabel, AppText, Headline, Body, Footnote, NumberWheel, iOS, iOSRadius as radius, Callout } from '../ui'
import { Notice } from './Notice'
import {
  getClinicalProfile, getClinicalSnapshot, addHba1c, addWeight, addFootCheck, addWoundCheck, addWellbeing,
} from '../../lib/clinical-data'
import { processBraceletReading } from '../../lib/bracelet-ingest'
import { clinicalTitle, clinicalMessage } from '../../lib/clinical-display'
import { formatRelativeTime } from '../../lib/utils'
import { t } from '../../lib/i18n'
import type { Patient, PatientClinical } from '../../types/database'

const WOUND_LABEL_KEY: Record<string, string> = {
  healing_well: 'patient.woundHealingWell', redness: 'patient.woundRedness', swelling: 'patient.woundSwelling',
  discharge: 'patient.woundDischarge', pain: 'patient.woundPain',
}

export function ConditionLogs({ patient, refreshKey = 0 }: { patient: Patient; refreshKey?: number }) {
  const [profile, setProfile] = useState<PatientClinical | null>(null)
  const [snap, setSnap] = useState<Awaited<ReturnType<typeof getClinicalSnapshot>> | null>(null)
  const [hba1c, setHba1c] = useState<number | null>(null)
  const [weight, setWeight] = useState<number | null>(null)
  const [sys, setSys] = useState<number | null>(null)
  const [dia, setDia] = useState<number | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [savedKey, setSavedKey] = useState<string | null>(null)
  const [failedKey, setFailedKey] = useState<string | null>(null)
  const busy = busyKey != null

  const load = useCallback(async () => {
    try {
      const [p, s] = await Promise.all([getClinicalProfile(patient.id), getClinicalSnapshot(patient)])
      setProfile(p); setSnap(s)
    } catch (e) {
      console.warn('[records] condition logs unavailable:', e)
    }
  }, [patient])

  useEffect(() => { load() }, [load, refreshKey])

  // Every log reports a failed save instead of quietly doing nothing.
  const saveLog = async (key: string, write: () => Promise<boolean>) => {
    setBusyKey(key); setSavedKey(null); setFailedKey(null)
    const ok = await write().catch(() => false)
    await load()
    setBusyKey(null)
    if (ok) {
      setSavedKey(key)
      setTimeout(() => setSavedKey((k) => (k === key ? null : k)), 4000)
    } else {
      setFailedKey(key)
    }
  }

  const phase = snap?.assessment.phase
  const ctx = snap?.context
  const logsHba1c = !!profile?.has_diabetes
  const logsBp = !!(profile?.has_hypertension || profile?.has_heart_failure || profile?.has_ckd)
  const logsWeight = !!(profile?.has_heart_failure || profile?.has_ckd)
  const logsFoot = !!profile?.has_diabetes
  const logsWound = !!(profile?.post_discharge_surgery && phase?.phase)
  const logsWellbeing = !!phase?.phase
  const reminders = (snap?.assessment.alerts ?? []).filter((a) => a.recipient === 'patient')
  if (!(logsHba1c || logsBp || logsWeight || logsFoot || logsWound || logsWellbeing || reminders.length)) return null

  const lastHba1c = ctx?.hba1c[0]
  const lastWeight = ctx?.weights[0]
  const lastBp = ctx?.bp[0]
  const lastFoot = ctx?.footChecks[0]
  const lastWound = ctx?.woundChecks[0]

  /** "Last: 7.2% · 3 days ago", or the saved / failed state of this log. */
  const status = (key: string, value: string | null, at: string | undefined) => (
    savedKey === key ? (
      <Footnote weight="600" color={iOS.label} style={styles.status}>{t('patient.healthSaved')}</Footnote>
    ) : failedKey === key ? (
      <Notice tone="warning" body={t('patient.healthSaveFailed')} style={{ marginBottom: 10 }} />
    ) : (
      <Footnote color={iOS.secondaryLabel} style={styles.status}>
        {/* The value is isolated left-to-right so "122/71 mmHg" keeps its order in Arabic. */}
        {value && at ? t('patient.healthLastLogged', { value: `⁦${value}⁩`, time: formatRelativeTime(at) }) : t('patient.healthNotLoggedYet')}
      </Footnote>
    )
  )

  return (
    <View>
      <SectionLabel>{t('rec.conditionLogs')}</SectionLabel>
      <AppText variant="subhead" color={iOS.secondaryLabel} style={styles.intro}>{t('rec.conditionLogsIntro')}</AppText>

      {reminders.map((a) => (
        <Card key={a.code} className="mb-3">
          <Headline color={iOS.label}>{clinicalTitle(a)}</Headline>
          <Body color={iOS.secondaryLabel} style={{ marginTop: 4 }}>{clinicalMessage(a)}</Body>
        </Card>
      ))}

      {logsBp ? (
        <Card className="mb-3">
          <Headline color={iOS.label} style={{ marginBottom: 4 }}>{t('patient.healthLogBp')}</Headline>
          {status('bp', lastBp ? `${lastBp.sys}/${lastBp.dia} mmHg` : null, lastBp?.at)}
          <View style={styles.pair}>
            <View style={styles.half}>
              <Footnote color={iOS.secondaryLabel}>{t('patient.healthSystolic')}</Footnote>
              <NumberWheel value={sys} onChange={setSys} min={70} max={250} step={1}
                initial={lastBp?.sys ?? 125} accessibilityLabel={t('patient.healthSystolicA11y')} />
            </View>
            <View style={{ width: 12 }} />
            <View style={styles.half}>
              <Footnote color={iOS.secondaryLabel}>{t('patient.healthDiastolic')}</Footnote>
              <NumberWheel value={dia} onChange={setDia} min={40} max={150} step={1}
                initial={lastBp?.dia ?? 80} accessibilityLabel={t('patient.healthDiastolicA11y')} />
            </View>
          </View>
          <Button
            onPress={() => sys != null && dia != null && saveLog('bp', async () => {
              await processBraceletReading(patient, { heart_rate: null, systolic: sys, diastolic: dia }); return true
            })}
            loading={busyKey === 'bp'} disabled={busy || sys == null || dia == null} fullWidth
          >{t('patient.healthSaveBp')}</Button>
        </Card>
      ) : null}

      {logsHba1c ? (
        <Card className="mb-3">
          <Headline color={iOS.label} style={{ marginBottom: 4 }}>{t('patient.healthLogHba1c')}</Headline>
          {status('hba1c', lastHba1c ? `${lastHba1c.pct}%` : null, lastHba1c?.at)}
          <NumberWheel value={hba1c} onChange={setHba1c} min={4} max={15} step={0.1}
            initial={lastHba1c?.pct ?? 7} unit="%" accessibilityLabel={t('patient.healthHba1cA11y')} />
          <Button onPress={() => hba1c != null && saveLog('hba1c', () => addHba1c(patient.id, hba1c))}
            loading={busyKey === 'hba1c'} disabled={busy || hba1c == null} fullWidth>{t('patient.healthSaveHba1c')}</Button>
        </Card>
      ) : null}

      {logsWeight ? (
        <Card className="mb-3">
          <Headline color={iOS.label} style={{ marginBottom: 4 }}>{t('patient.healthDailyWeight')}</Headline>
          {status('weight', lastWeight ? `${lastWeight.kg} kg` : null, lastWeight?.at)}
          <NumberWheel value={weight} onChange={setWeight} min={30} max={200} step={0.5}
            initial={lastWeight?.kg ?? profile?.baseline_weight_kg ?? 75} unit="kg" accessibilityLabel={t('patient.healthWeightA11y')} />
          <Button onPress={() => weight != null && saveLog('weight', () => addWeight(patient.id, weight))}
            loading={busyKey === 'weight'} disabled={busy || weight == null} fullWidth>{t('patient.healthSaveWeight')}</Button>
          <Footnote color={iOS.secondaryLabel} style={{ marginTop: 10 }}>{t('patient.healthWeighTip')}</Footnote>
        </Card>
      ) : null}

      {logsFoot ? (
        <Card className="mb-3">
          <Headline color={iOS.label} style={{ marginBottom: 4 }}>{t('patient.healthFootCheck')}</Headline>
          {status('foot', lastFoot ? t(lastFoot.status === 'ok' ? 'patient.healthAllGood' : 'patient.healthSeeProblem') : null, lastFoot?.at)}
          <Callout color={iOS.secondaryLabel} style={{ marginBottom: 14 }}>{t('patient.healthFootQuestion')}</Callout>
          <View style={styles.pair}>
            <View style={styles.half}>
              <Button variant="gray" icon="checkmark" iconColor={iOS.green} disabled={busy}
                onPress={() => saveLog('foot', () => addFootCheck(patient.id, 'ok'))}>{t('patient.healthAllGood')}</Button>
            </View>
            <View style={{ width: 12 }} />
            <View style={styles.half}>
              <Button variant="gray" icon="exclamationmark.circle.fill" iconColor={iOS.orange} disabled={busy}
                onPress={() => saveLog('foot', () => addFootCheck(patient.id, 'concern'))}>{t('patient.healthSeeProblem')}</Button>
            </View>
          </View>
        </Card>
      ) : null}

      {logsWound ? (
        <Card className="mb-3">
          <Headline color={iOS.label} style={{ marginBottom: 4 }}>{t('patient.healthWoundCheck')}</Headline>
          {status('wound', lastWound ? (WOUND_LABEL_KEY[lastWound.status] ? t(WOUND_LABEL_KEY[lastWound.status]) : lastWound.status) : null, lastWound?.at)}
          <View style={styles.chips}>
            {(['healing_well', 'redness', 'swelling', 'discharge', 'pain'] as const).map((s) => (
              <Pressable key={s} onPress={() => saveLog('wound', () => addWoundCheck(patient.id, s))} disabled={busy}
                accessibilityRole="button" accessibilityLabel={t(WOUND_LABEL_KEY[s])} style={styles.chip}>
                <AppText variant="callout" color={iOS.label}>{t(WOUND_LABEL_KEY[s])}</AppText>
              </Pressable>
            ))}
          </View>
        </Card>
      ) : null}

      {logsWellbeing ? (
        <Card className="mb-3">
          <Headline color={iOS.label} style={{ marginBottom: 4 }}>{t('patient.healthFeelingToday')}</Headline>
          {savedKey === 'wellbeing' ? (
            <Footnote weight="600" color={iOS.label} style={styles.status}>{t('patient.healthSaved')}</Footnote>
          ) : failedKey === 'wellbeing' ? (
            <Notice tone="warning" body={t('patient.healthSaveFailed')} style={{ marginBottom: 10 }} />
          ) : (
            <Footnote color={iOS.secondaryLabel} style={styles.status}>{t('patient.healthWellbeingScale')}</Footnote>
          )}
          <View style={styles.scale}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} onPress={() => saveLog('wellbeing', () => addWellbeing(patient.id, n))} disabled={busy}
                accessibilityRole="button" accessibilityLabel={t('patient.healthWellbeingA11y', { n })} style={styles.scaleChip}>
                <AppText variant="headline" color={iOS.label}>{n}</AppText>
              </Pressable>
            ))}
          </View>
        </Card>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  intro: { marginStart: 16, marginEnd: 16, marginBottom: 10 },
  status: { marginBottom: 10 },
  pair: { flexDirection: 'row' },
  half: { flex: 1, alignItems: 'stretch' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: radius.pill, backgroundColor: iOS.fill },
  scale: { flexDirection: 'row', justifyContent: 'space-between' },
  scaleChip: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: iOS.fill },
})
