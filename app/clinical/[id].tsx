import { V1_SCOPE } from '../../lib/v1Scope'
import React, { useEffect, useState } from 'react'
import { View, ScrollView, Switch, StyleSheet } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams, Stack } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Card, Input, Button, Select, SectionLabel, iOS, Body, Footnote, ListSection, Row, NumberWheel, OptionalNumberWheel, Callout } from '../../components/ui'
import { useResponsive } from '../../hooks'
import { getClinicalProfile, upsertClinicalProfile } from '../../lib/clinical-data'
import type { PatientClinical, CkdStage } from '../../types/database'
import { ScreenGround } from '../../components/ui/Aura'
import { ClinicalSummary } from '../../components/caregiver/ClinicalSummary'
import { theme } from '../../lib/theme'
import { t, fmtDate } from '../../lib/i18n'

type Draft = Partial<PatientClinical>

// label/hint hold string keys; they are translated at render time.
// logs: what switching the condition on adds to the patient's Health page
// (no logs are added: V1 backend spec, no condition-linked logs).
const CONDITIONS: { key: keyof PatientClinical; label: string; hint: string; logs?: string }[] = [
  { key: 'has_diabetes', label: 'cg.condDiabetes', hint: 'cg.condDiabetesHint', logs: 'cg.condDiabetesLogs' },
  { key: 'has_hypertension', label: 'cg.condHypertension', hint: 'cg.condHypertensionHint', logs: 'cg.condHypertensionLogs' },
  { key: 'has_heart_failure', label: 'cg.condHeartFailure', hint: 'cg.condHeartFailureHint', logs: 'cg.condHeartFailureLogs' },
  { key: 'has_ckd', label: 'cg.condCkd', hint: 'cg.condCkdHint', logs: 'cg.condCkdLogs' },
  { key: 'has_dementia', label: 'cg.condDementia', hint: 'cg.condDementiaHint' },
]

/** iOS-style toggle switch, tinted copper — reused across condition/risk rows. */
function IOSSwitch({ value, onValueChange, label }: { value: boolean; onValueChange: () => void; label: string }) {
  return (
    <Switch
      accessibilityLabel={label}
      value={value}
      onValueChange={onValueChange}
      trackColor={{ false: iOS.fill, true: iOS.tint }}
      thumbColor={theme.surface.solid}
      ios_backgroundColor={iOS.fill}
    />
  )
}

// The bar's options, created once (a new object each render rebuilds the
// native bar — components/ui/Screen.tsx). The language is fixed per launch.
const BAR_OPTIONS = { title: t('cgd.clinicalTitle') }

export default function ClinicalProfileEditor() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { isWide } = useResponsive()
  const [draft, setDraft] = useState<Draft>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState(false)

  useEffect(() => {
    (async () => {
      if (!id) return
      const p = await getClinicalProfile(id)
      setDraft(p ?? { safe_zone_radius_m: 150, night_start: '22:00', night_end: '06:00' })
      setLoading(false)
    })()
  }, [id])

  const set = (patch: Draft) => { setDraft((d) => ({ ...d, ...patch })); setSaved(false) }

  const save = async () => {
    if (!id) return
    setSaving(true); setSaveError(false)
    const ok = await upsertClinicalProfile(id, draft)
    setSaving(false)
    if (ok) setSaved(true); else setSaveError(true)
  }

  // Post-discharge start / end take effect at once (they reschedule
  // monitoring), so they save the rest of the draft with them.
  const setDischarge = async (patch: Partial<PatientClinical>) => {
    if (!id) return
    setSaving(true); setSaveError(false)
    const ok = await upsertClinicalProfile(id, { ...draft, ...patch })
    setSaving(false)
    if (ok) { setDraft(ok); setSaved(true) } else setSaveError(true)
  }

  const toggle = (key: keyof PatientClinical) => set({ [key]: !draft[key] } as Draft)
  const num = (v: string) => { const n = parseFloat(v); return isNaN(n) ? null : n }

  if (loading) {
    return (
      // Same tree as the loaded page so the one scroll view persists (the
      // navigation bar tracks it to collapse the large title).
      <ScreenGround>
        <Stack.Screen options={BAR_OPTIONS} />
        <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Body color={iOS.secondaryLabel}>{t('cg.loading')}</Body>
        </ScrollView>
      </ScreenGround>
    )
  }

  return (
    <ScreenGround>
      {/* Native iOS navigation bar (components/ui/nativeHeader). */}
      <Stack.Screen options={BAR_OPTIONS} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.scrollContent, isWide ? styles.scrollContentWide : null]}
        showsVerticalScrollIndicator={false}
      >
        {/* NEWS2, the clinical tier and the monitoring schedule — moved here
            from the family dashboard (File 02: calm cards there, numbers here). */}
        {id && V1_SCOPE.riskScoring ? <ClinicalSummary patientId={id} /> : null}

        {/* Conditions */}
        <SectionLabel className="mt-7">{t('cg.activeConditions')}</SectionLabel>
        <Callout color={iOS.secondaryLabel} style={{ marginHorizontal: 16, marginBottom: 8 }}>{t('cg.conditionsLogsNote')}</Callout>
        <ListSection>
          {CONDITIONS.map((c) => (
            <Row
              key={String(c.key)}
              label={t(c.label)}
              subtitle={c.logs ? `${t(c.hint)}\n${t(c.logs)}` : t(c.hint)}
              accessory={<IOSSwitch label={t(c.label)} value={!!draft[c.key]} onValueChange={() => toggle(c.key)} />}
            />
          ))}
        </ListSection>

        {/* CKD detail */}
        {draft.has_ckd && (
          <View style={{ marginTop: 28 }}>
            <SectionLabel>{t('cg.kidneyFunction')}</SectionLabel>
            <Card>
              <Select label={t('cg.ckdStage')} value={draft.ckd_stage ?? ''} onChange={(v) => set({ ckd_stage: (v || null) as CkdStage })}
                options={['1', '2', '3a', '3b', '4', '5'].map((s) => ({ label: t('cg.stageN', { stage: s }), value: s }))} />
              <View style={{ marginTop: 12 }}>
                <Footnote color={iOS.secondaryLabel} weight="600" style={{ marginBottom: 6 }}>{t('cg.egfrOptional')}</Footnote>
                <OptionalNumberWheel
                  addLabel={t('cg.addEgfr')} clearLabel={t('cg.clearEgfr')}
                  value={draft.egfr ?? null} onChange={(v) => set({ egfr: v })}
                  min={5} max={150} step={1} initial={60} unit="mL/min"
                  accessibilityLabel={t('cg.egfr')}
                />
              </View>
            </Card>
          </View>
        )}

        {/* Heart failure baseline weight */}
        {draft.has_heart_failure && (
          <View style={{ marginTop: 28 }}>
            <SectionLabel>{t('cg.heartFailure')}</SectionLabel>
            <Card>
              <Footnote color={iOS.secondaryLabel} weight="600" style={{ marginBottom: 6 }}>{t('cg.dryBaselineWeight')}</Footnote>
              <OptionalNumberWheel
                addLabel={t('cg.setBaselineWeight')} clearLabel={t('cg.clearBaselineWeight')}
                value={draft.baseline_weight_kg ?? null} onChange={(v) => set({ baseline_weight_kg: v })}
                min={30} max={200} step={0.5} initial={75} unit="kg"
                accessibilityLabel={t('cg.baselineWeightA11y')}
              />
            </Card>
          </View>
        )}

        {/* Risk modifiers — current clinical inputs, kept near the top with other frequently-changed values */}
        <View style={{ marginTop: 28 }}>
          <SectionLabel>{t('cg.riskFactors')}</SectionLabel>
          <ListSection>
            <Row label={t('cg.onAnticoagulant')} accessory={<IOSSwitch label={t('cg.onAnticoagulant')} value={!!draft.on_anticoagulant} onValueChange={() => toggle('on_anticoagulant')} />} />
            <Row label={t('cg.livesAlone')} accessory={<IOSSwitch label={t('cg.livesAlone')} value={!!draft.lives_alone} onValueChange={() => toggle('lives_alone')} />} />
          </ListSection>
        </View>

        {/* Dementia geofence — set-once safe-zone metadata, demoted toward the bottom with other metadata */}
        {draft.has_dementia && (
          <View style={{ marginTop: 28 }}>
            <SectionLabel>{t('cg.safeZoneGeofence')}</SectionLabel>
            <Card>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Input label={t('cg.latitude')} keyboardType="numbers-and-punctuation"
                    value={draft.safe_zone_lat != null ? String(draft.safe_zone_lat) : ''} onChangeText={(v) => set({ safe_zone_lat: num(v) })} />
                </View>
                <View style={{ flex: 1 }}>
                  <Input label={t('cg.longitude')} keyboardType="numbers-and-punctuation"
                    value={draft.safe_zone_lng != null ? String(draft.safe_zone_lng) : ''} onChangeText={(v) => set({ safe_zone_lng: num(v) })} />
                </View>
              </View>
              <View style={{ marginTop: 12 }}>
                <Footnote color={iOS.secondaryLabel} weight="600" style={{ marginBottom: 6 }}>{t('cg.safeZoneRadius')}</Footnote>
                <NumberWheel
                  value={draft.safe_zone_radius_m ?? 150} onChange={(v) => set({ safe_zone_radius_m: v })}
                  min={50} max={5000} step={50} unit="m"
                  accessibilityLabel={t('cg.safeZoneRadiusA11y')}
                />
              </View>
            </Card>
          </View>
        )}

        {/* Emergency contact — set-once metadata */}
        <View style={{ marginTop: 28 }}>
          <SectionLabel>{t('cg.emergencyContact')}</SectionLabel>
          <Card>
            <Input label={t('cg.name')} value={draft.emergency_contact_name ?? ''} onChangeText={(v) => set({ emergency_contact_name: v })} />
            <View style={{ marginTop: 12 }}>
              <Input label={t('cg.phone')} keyboardType="phone-pad" value={draft.emergency_contact_phone ?? ''} onChangeText={(v) => set({ emergency_contact_phone: v })} />
            </View>
          </Card>
        </View>

        {/* Post-discharge */}
        <View style={{ marginTop: 28 }}>
          <SectionLabel>{t('cg.postDischargeMonitoring')}</SectionLabel>
          <Card>
            {draft.post_discharge_active ? (
              <>
                <Footnote color={iOS.secondaryLabel} style={{ marginBottom: 12 }}>
                  {t(draft.post_discharge_surgery ? 'cg.postDischargeActiveSurgical' : 'cg.postDischargeActiveMedical', { date: draft.post_discharge_at ? fmtDate(draft.post_discharge_at, {}) : '--' })}
                </Footnote>
                <Button variant="outline" onPress={() => setDischarge({ post_discharge_active: false })}>{t('cg.endMonitoring')}</Button>
              </>
            ) : (
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Button variant="secondary" onPress={() => setDischarge({ post_discharge_active: true, post_discharge_at: new Date().toISOString(), post_discharge_surgery: false })}>{t('cg.startMedical')}</Button>
                </View>
                <View style={{ flex: 1 }}>
                  <Button variant="secondary" onPress={() => setDischarge({ post_discharge_active: true, post_discharge_at: new Date().toISOString(), post_discharge_surgery: true })}>{t('cg.startSurgical')}</Button>
                </View>
              </View>
            )}
          </Card>
        </View>
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={styles.saveBar}>
        <View style={isWide ? styles.saveBarInnerWide : undefined}>
          {saveError ? (
            <Footnote color={theme.status.redText} center style={{ marginBottom: 10 }}>{t('cg.saveFailed')}</Footnote>
          ) : null}
          <Button onPress={save} loading={saving} fullWidth>{saved ? t('cg.savedCheck') : t('cg.saveClinicalProfile')}</Button>
        </View>
      </SafeAreaView>
    </ScreenGround>
  )
}

const styles = StyleSheet.create({
  scrollContent: { paddingHorizontal: 16, paddingBottom: 120 },
  // Wide web: centered column (macOS System Settings look) instead of full-bleed rows.
  scrollContentWide: { paddingHorizontal: 40, width: '100%', maxWidth: 760, alignSelf: 'center' },
  saveBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
    backgroundColor: iOS.sheet, // opaque: the list mustn't show through
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: iOS.separator,
  },
  saveBarInnerWide: { width: '100%', maxWidth: 760, alignSelf: 'center' },
})
