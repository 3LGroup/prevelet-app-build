/**
 * The content of each Individual onboarding step (File 01 §02). The screen
 * (app/onboarding/patient-setup.tsx) owns the draft, validation and the
 * footer; these only draw the questions.
 */
import { V1_SCOPE } from '../../../lib/v1Scope'
import React, { useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Input, DateWheel, NumberWheel, OptionalNumberWheel, MenuPicker, ListSection, Row, Card, AppText, Button, iOS } from '../../ui'
import { InsurancePicker } from '../../common'
import { Field } from './Field'
import { AddMedicationSheet, draftSchedule } from '../../meds/AddMedicationSheet'
import { ChoiceList } from '../ChoiceList'
import { SwitchRow } from '../SwitchRow'
import { ConditionPicker } from '../ConditionPicker'
import { DIALYSIS, withDialysis } from '../../../supabase/functions/_shared/review/conditions'
import { HospitalPicker } from '../HospitalPicker'
import {
  genderChoices, mobilityChoices, cognitiveChoices, activityChoices, sharingChoices,
  type MonitoringPurpose, type ActivityLevel, type SharingIntent,
} from '../../../lib/account/options'
import { InvitationCode } from '../../patient/InvitationCode'
import { NumberedSteps } from '../NumberedSteps'
import type { Invitation } from '../../../lib/care-team'
import { insuranceLabel } from '../../../constants/insurance'
import { t } from '../../../lib/i18n'
import type { OnboardingDraft } from '../../../lib/account/onboarding'
import type { MobilityStatus, CognitiveStatus, MenstrualStatus } from '../../../types/database'
import { asksMenstrualStatus, menstrualChoices, menstrualQuestion } from '../../../lib/account/menstrual'
import { theme } from '../../../lib/theme'

export interface StepProps {
  draft: OnboardingDraft
  set: (patch: Partial<OnboardingDraft>) => void
  errors: Record<string, string | undefined>
}

// ── 1 · Let's get to know you. ──────────────────────────────────────────────

export function AboutYouStep({ draft, set, errors }: StepProps) {
  const genders = genderChoices().map((g) => ({ value: g.value, label: g.label }))
  return (
    <View>
      <Field label={t('acct.legalName')} help={t('acct.legalNameHelp')} error={errors.legalName}>
        <Input
          value={draft.legalName}
          onChangeText={(v) => set({ legalName: v })}
          placeholder={t('acct.legalNamePlaceholder')}
          accessibilityLabel={t('acct.legalName')}
          autoCapitalize="words"
          textContentType="name"
        />
      </Field>

      <Field label={t('acct.whatShouldWeCallYou')} optional={t('acct.optional')} help={t('acct.preferredNameHelp')}>
        <Input
          value={draft.preferredName}
          onChangeText={(v) => set({ preferredName: v })}
          placeholder={t('acct.preferredNamePlaceholder')}
          accessibilityLabel={t('acct.whatShouldWeCallYou')}
          autoCapitalize="words"
          textContentType="nickname"
        />
      </Field>

      {/* Starts in 1950: the people this is for are older, and scrolling
          from today is a long way to go. */}
      <Field label={t('acct.dob')} error={errors.dob}>
        <DateWheel value={draft.dob} onChange={(d) => set({ dob: d })} />
      </Field>

      <Field label={t('acct.gender')} optional={t('acct.optional')}>
        <MenuPicker
          options={genders}
          value={draft.gender || undefined}
          onChange={(v) => set({ gender: v })}
          placeholder={t('acct.genderPlaceholder')}
        />
      </Field>

      {/* OB_WH01 (Monthly Health Review 04.04): women only, optional; not answered is never menopause. */}
      {asksMenstrualStatus(draft.gender) ? (
        <Field label={menstrualQuestion()} optional={t('acct.optional')}>
          <MenuPicker
            options={menstrualChoices()}
            value={draft.menstrualStatus || undefined}
            onChange={(v) => set({ menstrualStatus: v as MenstrualStatus })}
            placeholder={t('acct.genderPlaceholder')}
          />
        </Field>
      ) : null}

      {/* Opt-in: a wheel always shows a value, so an always-visible height
          wheel would silently record 165 cm for someone who never answered. */}
      <Field label={t('acct.height')} optional={t('acct.optional')} help={t('acct.heightHelp')} error={errors.height}>
        <OptionalNumberWheel
          value={draft.heightCm}
          onChange={(v) => set({ heightCm: v })}
          min={120} max={220} step={1} initial={165}
          unit={t('acct.unitCm')}
          addLabel={t('acct.addHeight')}
          clearLabel={t('acct.clearHeight')}
          accessibilityLabel={t('acct.height')}
        />
      </Field>

      {/* Weight is the BASELINE the heart-failure "Rule of 2" measures
          against (lib/clinical/evaluators/heartFailure.ts), so it is asked
          up front rather than waiting for the first weigh-in. */}
      <Field label={t('acct.weight')} help={t('acct.weightHelp')} error={errors.weight}>
        <NumberWheel
          value={draft.weightKg}
          onChange={(v) => set({ weightKg: v })}
          min={30} max={200} step={0.5} initial={70}
          unit={t('acct.unitKg')}
          accessibilityLabel={t('acct.weight')}
        />
      </Field>
    </View>
  )
}

// ── 2 · Are you monitoring a health condition? ─────────────────────────────

export function ReasonStep({ draft, set, errors }: StepProps) {
  const answers: { value: MonitoringPurpose; label: string; description: string }[] = [
    { value: 'condition', label: t('acct.reasonYes'), description: t('acct.reasonYesDesc') },
    { value: 'prevention', label: t('acct.reasonNo'), description: t('acct.reasonNoDesc') },
  ]
  return (
    <View>
      <ChoiceList<MonitoringPurpose>
        options={answers}
        value={draft.purpose}
        onChange={(v) => set({ purpose: v })}
        icons={{ condition: 'medical-outline', prevention: 'shield-checkmark-outline' }}
      />
      {errors.purpose ? <ErrorLine text={errors.purpose} /> : null}

      {draft.purpose === 'condition' ? (
        <View style={styles.section}>
          <AppText variant="headline" style={styles.sectionTitle}>{t('acct.whichConditions')}</AppText>
          <AppText variant="callout" color={iOS.secondaryLabel} style={styles.sectionSub}>{t('acct.whichConditionsSub')}</AppText>
          <ConditionPicker
            selected={draft.illnesses}
            onChange={(v) => set({ illnesses: v, dialysis: v.includes(DIALYSIS) })}
            other={draft.otherConditions}
            onOtherChange={(v) => set({ otherConditions: v })}
          />
          {errors.conditions ? <ErrorLine text={errors.conditions} /> : null}
        </View>
      ) : null}

      {draft.purpose ? (
        <ListSection header={t('acct.quickQuestions')} footer={t('acct.quickQuestionsFooter')} style={styles.section}>
          <SwitchRow label={t('acct.bloodThinnerQ')} value={draft.bloodThinner} onChange={(v) => set({ bloodThinner: v })} />
          <SwitchRow label={t('acct.dialysisQ')} value={draft.dialysis} onChange={(v) => set({ dialysis: v, illnesses: withDialysis(draft.illnesses, v) })} />
          <SwitchRow label={t('acct.recentAdmissionQ')} value={draft.recentAdmission} onChange={(v) => set({ recentAdmission: v })} />
          <SwitchRow label={t('acct.recentEdQ')} value={draft.recentED} onChange={(v) => set({ recentED: v })} />
          <SwitchRow
            label={t('acct.recentFallQ')}
            value={draft.recentFall}
            onChange={(v) => set({ recentFall: v, fallInjury: v ? draft.fallInjury : false })}
          />
          {draft.recentFall ? (
            <SwitchRow label={t('acct.fallInjuryQ')} value={draft.fallInjury} onChange={(v) => set({ fallInjury: v })} />
          ) : null}
        </ListSection>
      ) : null}
    </View>
  )
}

// ── 3 · Are you taking any medications? ─────────────────────────────────────

export function MedicationsStep({ draft, set, errors, onPendingChange }: StepProps & { onPendingChange: (p: boolean) => void }) {
  const answers: { value: 'no' | 'yes'; label: string }[] = [
    { value: 'no', label: t('acct.medsNo') },
    { value: 'yes', label: t('acct.medsYes') },
  ]
  const value = draft.takesMeds == null ? null : draft.takesMeds ? 'yes' : 'no'
  // The account's own Add Medication screen (founder, 25 Nov 2026).
  const [adding, setAdding] = useState(false)
  return (
    <View>
      <ChoiceList<'no' | 'yes'>
        options={answers}
        value={value}
        onChange={(v) => { set({ takesMeds: v === 'yes' }); if (v === 'no') onPendingChange(false) }}
      />
      {draft.takesMeds ? (
        <View style={styles.section}>
          {draft.meds.length ? (
            <ListSection>
              {draft.meds.map((m) => (
                <Row key={m.key} label={m.draft.name} subtitle={draftSchedule(m.draft)} icon="medkit-outline"
                  value={t('team.remove')} onPress={() => set({ meds: draft.meds.filter((x) => x.key !== m.key) })} accessory="none" />
              ))}
            </ListSection>
          ) : null}
          <Button variant="tinted" icon="plus" onPress={() => setAdding(true)} fullWidth className="mt-3">{t('med.addMedication')}</Button>
          <AddMedicationSheet
            open={adding}
            onClose={() => setAdding(false)}
            onCollect={(d, source) => {
              set({ meds: [...draft.meds, { key: `${Date.now()}-${draft.meds.length}`, draft: d, source }] })
              onPendingChange(false)
              setAdding(false)
            }}
          />
        </View>
      ) : null}
      {errors.meds ? <ErrorLine text={errors.meds} /> : null}
    </View>
  )
}

// ── 4 · Mobility & activity ─────────────────────────────────────────────────

export function MobilityStep({ draft, set, errors }: StepProps) {
  return (
    <View>
      <ChoiceList<MobilityStatus>
        header={t('acct.mobilityQuestion')}
        options={mobilityChoices()}
        value={draft.mobility}
        onChange={(v) => set({ mobility: v })}
      />
      {errors.mobility ? <ErrorLine text={errors.mobility} /> : null}

      <ChoiceList<CognitiveStatus>
        header={t('acct.cognitiveQuestion')}
        options={cognitiveChoices()}
        value={draft.cognitive}
        onChange={(v) => set({ cognitive: v })}
        style={styles.section}
      />
      {errors.cognitive ? <ErrorLine text={errors.cognitive} /> : null}

      <ChoiceList<ActivityLevel>
        header={t('acct.activityQuestionOptional')}
        options={activityChoices()}
        value={draft.activity}
        onChange={(v) => set({ activity: v })}
        style={styles.section}
      />

      {V1_SCOPE.automaticFallAlerts ? <ListSection
        header={t('safety.fallDetectionQuestion')}
        footer={draft.fallDetection ? t('safety.fallDetectionLater') : t('safety.fallDetectionOffTradeoff')}
        style={styles.section}
      >
        <SwitchRow
          label={t('safety.fallDetectionEnable')}
          description={t('safety.fallDetectionWhy')}
          value={draft.fallDetection}
          onChange={(v) => set({ fallDetection: v })}
          icon="body-outline"
        />
      </ListSection> : null}
    </View>
  )
}

// ── 5 · Insurance & hospitals (optional) ────────────────────────────────────

export function CoverageStep({ draft, set }: StepProps) {
  const [insuranceOpen, setInsuranceOpen] = useState(false)
  return (
    <View>
      {/* Dr. Lama, 25 Nov 2026: make it plain that this step isn't required. */}
      <Card style={styles.optionalCard}>
        <View style={styles.noteRow}>
          <Ionicons name="information-circle-outline" size={22} color={iOS.link} />
          <View style={styles.gap12} />
          <AppText variant="callout" weight="600" style={styles.flex}>{t('acct.optionalBanner')}</AppText>
        </View>
      </Card>
      <ListSection header={t('acct.insurance')}>
        <Row
          label={t('acct.healthInsurance')}
          icon="shield-checkmark-outline"
          value={draft.insurance ? insuranceLabel(draft.insurance, draft.insuranceOther) : t('acct.chooseInsurance')}
          onPress={() => setInsuranceOpen(true)}
        />
      </ListSection>

      <View style={styles.section}>
        <AppText variant="headline" style={styles.sectionTitle}>{t('acct.hospitalsQuestion')}</AppText>
        <AppText variant="callout" color={iOS.secondaryLabel} style={styles.sectionSub}>{t('acct.hospitalsIntro')}</AppText>
        <HospitalPicker selected={draft.hospitals} onChange={(v) => set({ hospitals: v })} />
      </View>

      <InsurancePicker
        visible={insuranceOpen}
        provider={draft.insurance}
        other={draft.insuranceOther}
        onCancel={() => setInsuranceOpen(false)}
        onSave={(p, o) => { set({ insurance: p, insuranceOther: o }); setInsuranceOpen(false) }}
      />
    </View>
  )
}

// ── 6 · One last question. ──────────────────────────────────────────────────

/** Choosing "Me and someone who cares for me" gives the invitation code right here, with what
 *  happens next under it (founder, 23 Dec 2026). The screen creates and keeps the code. */
export interface SharingInvite { invite: Invitation | null; errorKey: string | null; onRetry: () => void }

export function SharingStep({ draft, set, errors, sharing }: StepProps & { sharing: SharingInvite }) {
  return (
    <View>
      <ChoiceList<SharingIntent>
        options={sharingChoices()}
        value={draft.sharing}
        onChange={(v) => set({ sharing: v })}
        icons={{ personal: 'person-outline', with_caregiver: 'people-outline' }}
      />
      {errors.sharing ? <ErrorLine text={errors.sharing} /> : null}
      {draft.sharing === 'with_caregiver' ? (
        <Card style={styles.section}>
          <View accessibilityLiveRegion="polite">
            {sharing.invite ? <InvitationCode invite={sharing.invite} />
              : sharing.errorKey ? (
                <>
                  <AppText variant="callout" color={theme.status.redText} style={styles.codeError}>{t(sharing.errorKey)}</AppText>
                  <Button variant="tinted" onPress={sharing.onRetry} fullWidth>{t('auth.tryAgain')}</Button>
                </>
              ) : <AppText variant="callout" color={iOS.secondaryLabel}>{t('acct.creatingCode')}</AppText>}
          </View>
          <View style={styles.stepsGap} />
          <NumberedSteps title={t('acct.howItWorks')} steps={[t('acct.shareStep1'), t('acct.shareStep2'), t('acct.shareStep3')]} />
          <AppText variant="subhead" color={iOS.secondaryLabel} style={styles.laterNote}>{t('acct.sharingLater')}</AppText>
        </Card>
      ) : null}
    </View>
  )
}

function ErrorLine({ text }: { text: string }) {
  return (
    <View accessibilityLiveRegion="polite">
      <AppText variant="callout" color={theme.status.redText} style={styles.error}>{text}</AppText>
    </View>
  )
}

const styles = StyleSheet.create({
  section: { marginTop: 28 },
  sectionTitle: { marginBottom: 4, marginStart: 4 },
  sectionSub: { marginBottom: 16, marginStart: 4 },
  error: { marginTop: 8, marginStart: 4 },
  noteRow: { flexDirection: 'row', alignItems: 'flex-start' },
  codeError: { marginBottom: 12 },
  stepsGap: { height: 20 },
  laterNote: { marginTop: 16 },
  optionalCard: { marginBottom: 20 },
  gap12: { width: 12 },
  flex: { flex: 1 },
})
