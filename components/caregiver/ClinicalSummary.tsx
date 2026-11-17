/**
 * Clinical detail for one person, at the top of app/clinical/[id] (File 02:
 * the family dashboard is calm cards; the clinical engine's numbers live one
 * level deeper).
 *
 *  - Clinical risk tier, readmission score, NEWS2 and the recommended care
 *    tier (lib/clinical, written to the patients row by clinical-runner).
 *  - Monitoring control: the running schedule (monitoring_tier) with its
 *    score breakdown, "Flag a concern" (caregiver_concern event, +2 for 7
 *    days) and the 7-day safety override (lib/event-manager).
 */
import React, { useCallback, useEffect, useState } from 'react'
import { View, Platform, StyleSheet, Alert as RNAlert } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Card, TierBadge, Button, SectionLabel, iOS, iOSRadius, AppText, Title2, Headline, Body, Footnote, SecondaryText } from '../ui'
import { GradientFill } from '../ui/GradientFill'
import { SHADOW, tintAlpha } from '../../constants/design'
import { theme } from '../../lib/theme'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/authStore'
import { formatDate, getTierDescription } from '../../lib/utils'
import { setCaregiverOverride, clearCaregiverOverride, isOverrideActive, createPatientEvent } from '../../lib/event-manager'
import { t } from '../../lib/i18n'
import type { Patient, MonitoringTier } from '../../types/database'

type Clinical = Pick<Patient,
  'id' | 'monitoring_tier' | 'risk_tier' | 'caregiver_override' | 'caregiver_override_until' | 'caregiver_override_by'
  | 'baseline_score' | 'total_score' | 'clinical_tier_score' | 'readmission_score' | 'care_tier' | 'news2_score'>

export function ClinicalSummary({ patientId }: { patientId: string }) {
  const user = useAuthStore((s) => s.user)
  const [p, setP] = useState<Clinical | null>(null)
  const [overrideLoading, setOverrideLoading] = useState(false)
  const [flagLoading, setFlagLoading] = useState(false)

  const load = useCallback(async () => {
    const [{ data: rpc }, { data: scores }] = await Promise.all([
      supabase.rpc('get_caregiver_patient', { p_patient_id: patientId }),
      supabase.from('patients').select('clinical_tier_score, readmission_score, care_tier, news2_score').eq('id', patientId).maybeSingle(),
    ])
    const r = (rpc as any[] | null)?.[0]
    if (!r) return
    setP({
      id: r.id,
      monitoring_tier: (r.monitoring_tier || 1) as MonitoringTier,
      risk_tier: r.risk_tier,
      caregiver_override: r.caregiver_override || false,
      caregiver_override_until: r.caregiver_override_until,
      caregiver_override_by: r.caregiver_override_by,
      baseline_score: r.baseline_score || 0,
      total_score: r.total_score || 0,
      ...(scores ?? {}),
    })
  }, [patientId])

  useEffect(() => { load() }, [load])

  // A caregiver action that didn't reach the server says so.
  const actionFailed = () => {
    const m = t('cg.ackFailed')
    if (Platform.OS === 'web') window.alert(m); else RNAlert.alert(t('cg.monitoringControl'), m)
  }

  const toggleOverride = async () => {
    if (!p || !user) return
    setOverrideLoading(true)
    try {
      const ok = isOverrideActive(p as Patient)
        ? await clearCaregiverOverride(p.id)
        : await setCaregiverOverride(p.id, user.id, 7)
      if (ok) await load(); else actionFailed()
    } catch (e) {
      console.error('Failed to toggle override:', e)
      actionFailed()
    } finally {
      setOverrideLoading(false)
    }
  }

  const flag = async () => {
    if (!p || !user) return
    setFlagLoading(true)
    try {
      const event = await createPatientEvent(p.id, 'caregiver_concern', {
        notes: 'Flagged by caregiver for monitoring',
        createdBy: user.id,
      })
      if (event) await load(); else actionFailed()
    } catch (e) {
      console.error('Failed to flag patient:', e)
      actionFailed()
    } finally {
      setFlagLoading(false)
    }
  }

  if (!p) return <SecondaryText style={{ paddingVertical: 16 }}>{t('cg.loading')}</SecondaryText>

  const schedule = p.monitoring_tier || 1
  const override = isOverrideActive(p as Patient)

  return (
    <View>
      <SectionLabel className="mt-4">{t('cg.clinicalSnapshot')}</SectionLabel>
      <View style={styles.hero}>
        <GradientFill kind="midnight" radius={iOSRadius.sheet} />
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, paddingEnd: 12 }}>
            <AppText variant="footnote" weight="500" color={tintAlpha(0.6, iOS.creme)}>{t('cg.clinicalRiskTier')}</AppText>
            {p.clinical_tier_score != null ? (
              <AppText
                variant="title2"
                style={{ marginTop: 4 }}
                // The tier is NAMED after its colour, so AMBER takes
                // systemOrange rather than the brand tint.
                color={p.clinical_tier_score >= 61 ? iOS.red : p.clinical_tier_score >= 31 ? iOS.orange : iOS.green}
              >
                {p.clinical_tier_score >= 61 ? t('cg.riskRed') : p.clinical_tier_score >= 31 ? t('cg.riskAmber') : t('cg.riskGreen')} · {p.clinical_tier_score}
              </AppText>
            ) : (
              <AppText variant="subhead" color={iOS.creme} style={{ marginTop: 8 }}>{t('cg.notAssessedYet')}</AppText>
            )}
          </View>
          {p.readmission_score != null && (
            <View style={{ alignItems: 'flex-end' }}>
              <AppText variant="footnote" weight="500" color={tintAlpha(0.6, iOS.creme)}>{t('cg.readmission')}</AppText>
              <AppText variant="title2" color={iOS.creme} style={{ marginTop: 4 }}>
                {p.readmission_score}
                <AppText variant="footnote" color={tintAlpha(0.6, iOS.creme)}> /100</AppText>
              </AppText>
            </View>
          )}
        </View>

        {(p.news2_score != null || p.care_tier != null) && (
          <View style={styles.heroDivider}>
            {p.news2_score != null && (
              <View style={[styles.heroRow, p.care_tier != null ? { marginBottom: 12 } : null]}>
                <AppText variant="subhead" weight="500" color={iOS.creme}>{t('cg.earlyWarningNews2')}</AppText>
                <AppText variant="subhead" weight="700" color={p.news2_score >= 7 ? iOS.red : p.news2_score >= 5 ? iOS.amber : iOS.green}>
                  {p.news2_score} · {p.news2_score >= 7 ? t('cg.levelHigh') : p.news2_score >= 5 ? t('cg.levelElevated') : t('cg.levelLow')}
                </AppText>
              </View>
            )}
            {p.care_tier != null && (
              <View>
                <AppText variant="subhead" weight="500" color={iOS.creme}>
                  {p.care_tier === 3 ? t('cg.monitoringTierDaily', { tier: p.care_tier }) : p.care_tier === 2 ? t('cg.monitoringTier48h', { tier: p.care_tier }) : t('cg.monitoringTierWeekly', { tier: p.care_tier })}
                </AppText>
                <AppText variant="caption1" color={tintAlpha(0.6, iOS.creme)} style={{ marginTop: 2 }}>
                  {p.care_tier === 3 ? t('cg.careTier3Summary') : p.care_tier === 2 ? t('cg.careTier2Summary') : t('cg.careTier1Summary')}
                </AppText>
                {/* This is the clinical engine's recommendation; the schedule
                    below (monitoring_tier) is what actually runs. Say so when
                    they differ, rather than showing two cadences unexplained. */}
                {schedule !== p.care_tier ? (
                  <AppText variant="caption1" color={(p.care_tier ?? 1) > schedule ? iOS.amber : tintAlpha(0.6, iOS.creme)} style={{ marginTop: 6 }}>
                    {t((p.care_tier ?? 1) > schedule ? 'cg.careTierAboveSchedule' : 'cg.careTierBelowSchedule', {
                      schedule: schedule === 3 ? t('cg.daily') : schedule === 2 ? t('cg.every48hShort') : t('cg.weekly'),
                    })}
                  </AppText>
                ) : null}
              </View>
            )}
          </View>
        )}
      </View>

      <View style={{ marginTop: 28 }}>
        <SectionLabel>{t('cg.monitoringControl')}</SectionLabel>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
            <Headline>{t('cg.monitoringControl')}</Headline>
            <TierBadge tier={schedule} />
          </View>
          <Footnote color={iOS.secondaryLabel} style={{ marginBottom: 16 }}>{getTierDescription(schedule)}</Footnote>
          <View style={{ flexDirection: 'row', marginBottom: 16 }}>
            <View style={{ flex: 1 }}>
              <Footnote color={iOS.secondaryLabel} weight="500">{t('cg.total')}</Footnote>
              <Title2 style={{ marginTop: 2 }} color={(p.total_score || 0) >= 6 ? iOS.red : (p.total_score || 0) >= 3 ? iOS.amber : iOS.green}>
                {p.total_score ?? 0}
              </Title2>
            </View>
            <View style={[styles.scoreCol, { flex: 1 }]}>
              <Footnote color={iOS.secondaryLabel} weight="500">{t('cg.baseline')}</Footnote>
              <Title2 style={{ marginTop: 2 }}>{p.baseline_score ?? 0}</Title2>
            </View>
            <View style={[styles.scoreCol, { flex: 1 }]}>
              <Footnote color={iOS.secondaryLabel} weight="500">{t('cg.checkIn')}</Footnote>
              <Body weight="600" style={{ marginTop: 6 }}>
                {schedule === 3 ? t('cg.daily') : schedule === 2 ? t('cg.every48hShort') : t('cg.weekly')}
              </Body>
            </View>
          </View>

          <View style={styles.divider}>
            <Button
              onPress={flag}
              variant="gray"
              size="sm"
              fullWidth
              icon="flag.fill"
              iconColor={iOS.orange}
              loading={flagLoading}
              accessibilityLabel={flagLoading ? t('cg.flaggingConcern') : t('cg.flagConcern')}
            >
              {t('cg.flagConcern')}
            </Button>
          </View>

          <View style={styles.dividerTop}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1, marginEnd: 12 }}>
                <Body weight="600">{t('cg.safetyOverride')}</Body>
                <Footnote color={iOS.secondaryLabel} style={{ marginTop: 2 }}>
                  {override ? t('cg.forcesTier3Until', { date: formatDate(p.caregiver_override_until!) }) : t('cg.forceDailyMonitoring')}
                </Footnote>
              </View>
              <Button onPress={toggleOverride} variant={override ? 'destructive' : 'default'} size="sm" disabled={overrideLoading}>
                {overrideLoading ? t('cg.loading') : override ? t('cg.disable') : t('cg.enable')}
              </Button>
            </View>
            {override && (
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
                <Ionicons name="shield-checkmark" size={16} color={iOS.red} />
                <Footnote color={theme.status.redText} weight="600" style={{ marginStart: 6 }}>{t('cg.overrideActive')}</Footnote>
              </View>
            )}
          </View>
        </Card>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  hero: { backgroundColor: iOS.navy, borderRadius: iOSRadius.sheet, padding: 20, overflow: 'hidden', ...SHADOW.card },
  heroDivider: { marginTop: 20, paddingTop: 16, borderTopWidth: 1, borderTopColor: tintAlpha(0.14, theme.brand.tintPale) },
  heroRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  scoreCol: { paddingStart: 12, borderStartWidth: StyleSheet.hairlineWidth, borderStartColor: iOS.separator },
  divider: { paddingTop: 16, marginBottom: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  dividerTop: { paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
})
