/**
 * Individual onboarding (File 01 §02), after "Monitor my health":
 *
 *   1  Let's get to know you.              name, preferred name, DOB, gender, height, weight
 *   2  Are you monitoring a health condition?   conditions or prevention + quick optional questions
 *   3  Are you taking any medications?     a light, confirmed list (skippable)
 *   4  Mobility & activity                 getting around, memory & thinking, usual activity
 *   5  Insurance & hospitals               optional, skippable
 *   6  One last question.                  personal only, or also share with a caregiver
 *   →  save → "Add Glucose to Home?" (only with diabetes) → "Your account is ready." → bracelet
 *
 * Nothing is written until the end, and the auth store is refreshed only
 * when the person leaves "Your account is ready." — AuthGuard considers setup
 * complete (DOB + mobility + cognition in the store) and would otherwise jump
 * to the bracelet screen before the last two screens are seen.
 */
import React, { useEffect, useRef, useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { AppText, Button, Card, iOS } from '../../components/ui'
import { OnboardingShell } from '../../components/account/onboarding/OnboardingShell'
import { switchToCaregiving } from '../../lib/my-health'
import {
  AboutYouStep, ReasonStep, MedicationsStep, MobilityStep, CoverageStep, SharingStep,
} from '../../components/account/onboarding/Steps'
import { useAuthStore } from '../../stores/authStore'
import { supabase } from '../../lib/supabase'
import {
  initialDraft, saveOnboarding, saveGlucoseOnHome,
  type OnboardingDraft, type SaveProgress,
} from '../../lib/account/onboarding'
import { hasDiabetes } from '../../lib/account/conditions'
import { dobProblem, heightProblem, weightProblem, cleanName } from '../../lib/account/validate'
import { confirmAction, notify } from '../../lib/account/notify'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { leaveOnboarding } from '../../lib/plans'
import { createInvitation, revokeOpenInvitations, type Invitation } from '../../lib/care-team'

const TOTAL = 6
type Errors = Record<string, string | undefined>
type Phase = 'steps' | 'glucose' | 'ready'

function validate(step: number, d: OnboardingDraft, medPending: boolean): Errors {
  const e: Errors = {}
  if (step === 1) {
    if (!cleanName(d.legalName)) e.legalName = t('acct.nameRequired')
    const dob = dobProblem(d.dob); if (dob) e.dob = dob
    const w = weightProblem(d.weightKg); if (w) e.weight = w
    const h = heightProblem(d.heightCm); if (h) e.height = h
  }
  if (step === 2) {
    if (!d.purpose) e.purpose = t('acct.chooseOne')
    else if (d.purpose === 'condition' && d.illnesses.length + d.otherConditions.length === 0) e.conditions = t('acct.conditionsRequired')
  }
  if (step === 3) {
    if (d.takesMeds == null) e.meds = t('acct.chooseOne')
    else if (d.takesMeds && medPending) e.meds = t('acct.medPendingError')
    else if (d.takesMeds && d.meds.length === 0) e.meds = t('acct.medsEmptyError')
  }
  if (step === 4) {
    if (!d.mobility) e.mobility = t('acct.chooseOne')
    if (!d.cognitive) e.cognitive = t('acct.chooseOne')
  }
  if (step === 6) {
    if (!d.sharing) e.sharing = t('acct.chooseOne')
  }
  return e
}

const hasErrors = (e: Errors) => Object.values(e).some(Boolean)

export default function PatientSetupScreen() {
  const { patient, profile, user, fetchPatient, signOut } = useAuthStore()
  const [patientError, setPatientError] = useState<string | null>(null)

  // ── Make sure the patient record exists (unchanged from before) ──────────
  const patientCheckAttemptedRef = useRef(false)
  useEffect(() => {
    if (patientCheckAttemptedRef.current) return
    const ensurePatientExists = async () => {
      if (!user) { router.replace('/(auth)/login'); return }
      patientCheckAttemptedRef.current = true
      if (patient) return
      await fetchPatient()
      if (useAuthStore.getState().patient) return
      const { error } = await supabase
        .from('patients')
        .insert({
          profile_id: user.id,
          chronic_illnesses: [],
          medications: [],
          blood_thinner: false,
          dialysis: false,
          risk_tier: 'low',
          state: 'active',
          check_in_streak: 0,
        })
        .select()
        .single()
      if (error) {
        console.error('[PatientSetup] Failed to create patient:', error)
        setPatientError(t('acct.patientCreateFailed'))
        return
      }
      await fetchPatient()
    }
    ensurePatientExists()
  // patient is deliberately not a dependency (it would loop)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, fetchPatient])

  // ── The answers ──────────────────────────────────────────────────────────
  const [draft, setDraft] = useState<OnboardingDraft>(() => initialDraft(profile, patient))
  const seeded = useRef(!!patient)
  useEffect(() => {
    if (!seeded.current && patient) {
      seeded.current = true
      setDraft(initialDraft(useAuthStore.getState().profile, patient))
    }
  }, [patient])

  const [step, setStep] = useState(1)
  const [errors, setErrors] = useState<Errors>({})
  const [medPending, setMedPending] = useState(false)
  const [phase, setPhase] = useState<Phase>('steps')
  const [saving, setSaving] = useState(false)
  const [warnings, setWarnings] = useState<string[]>([])
  const progress = useRef<SaveProgress>({})

  // The invitation code on the last step: made once, as soon as they choose to share, and kept
  // while they move between steps.
  const [invite, setInvite] = useState<Invitation | null>(null)
  const [inviteError, setInviteError] = useState<string | null>(null)
  const inviting = useRef(false)
  const makeInvite = async () => {
    const id = useAuthStore.getState().patient?.id
    if (!id || inviting.current) return
    inviting.current = true
    setInviteError(null)
    const res = await createInvitation(id).catch(() => null)
    inviting.current = false
    if (res?.ok) setInvite(res.invite)
    else setInviteError('team.codeFailed')
  }
  const wantsCode = step === 6 && draft.sharing === 'with_caregiver' && !!patient
  useEffect(() => {
    if (wantsCode && !invite && !inviteError) void makeInvite()
  // one try per choice; Try Again asks again
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsCode])

  const set = (patch: Partial<OnboardingDraft>) => {
    setDraft((d) => ({ ...d, ...patch }))
    if (hasErrors(errors)) setErrors({})
  }

  // A half-typed medicine doesn't survive leaving its step, so neither does
  // the "unconfirmed medicine" flag.
  const go = (n: number) => { setErrors({}); setMedPending(false); setStep(n) }

  const finish = async () => {
    // Re-check every required answer before writing anything.
    // "Add later" on the medicines step is an answer too (no choice, nothing typed).
    const medsLater = draft.takesMeds == null && draft.meds.length === 0
    for (const s of medsLater ? [1, 2, 4, 6] : [1, 2, 3, 4, 6]) {
      const e = validate(s, draft, medPending)
      if (hasErrors(e)) { setStep(s); setErrors(e); return }
    }
    const current = useAuthStore.getState()
    if (!current.patient || !current.user) {
      notify(t('acct.saveFailedTitle'), t('acct.noRecordBody'))
      return
    }
    setSaving(true)
    try {
      const res = await saveOnboarding(
        { ...draft, legalName: cleanName(draft.legalName), preferredName: cleanName(draft.preferredName) },
        { patientId: current.patient.id, userId: current.user.id },
        progress.current,
      )
      if (!res.ok) {
        notify(t('acct.saveFailedTitle'), t('acct.setupSaveFailed'))
        return
      }
      // They ended on "Just me": a code made on the way must not still let someone in.
      if (draft.sharing === 'personal' && invite) await revokeOpenInvitations(current.patient.id).catch(() => {})
      setWarnings(res.warnings)
      const diabetes = draft.purpose === 'condition' && hasDiabetes(draft.illnesses, draft.otherConditions)
      setPhase(diabetes ? 'glucose' : 'ready')
    } catch (e) {
      console.warn('[onboarding] save failed:', e instanceof Error ? e.message : e)
      notify(t('acct.saveFailedTitle'), t('acct.setupSaveFailed'))
    } finally {
      setSaving(false)
    }
  }

  const next = () => {
    const e = validate(step, draft, medPending)
    if (hasErrors(e)) { setErrors(e); return }
    if (step < TOTAL) go(step + 1)
    else finish()
  }

  const answerGlucose = async (value: boolean) => {
    const id = useAuthStore.getState().patient?.id
    setSaving(true)
    const ok = id ? await saveGlucoseOnHome(id, value) : false
    setSaving(false)
    if (!ok) setWarnings((w) => [...w, t('acct.warnGlucose')])
    setPhase('ready')
  }

  // Leaving: refresh the store, and AuthGuard — now seeing a finished setup
  // while we're on an onboarding route — replaces this screen with the
  // bracelet screen. Replacing here as well would mount that screen twice
  // (two Bluetooth searches), so we only step in if the guard hasn't moved
  // us after a moment.
  const [leaving, setLeaving] = useState(false)
  const mounted = useRef(true)
  useEffect(() => () => { mounted.current = false }, [])
  const leave = async () => {
    setLeaving(true)
    // Onboarding saved the preferred name on the profile: reload it too, or Home
    // greets with the registered name until the next launch.
    await Promise.all([fetchPatient(), useAuthStore.getState().fetchProfile()])
    const p = useAuthStore.getState().patient
    if (!(p?.date_of_birth && p.mobility_status && p.cognitive_status)) {
      setLeaving(false)
      notify(t('acct.saveFailedTitle'), t('acct.saveFailedBody'))
      return
    }
    setTimeout(() => { if (mounted.current) leaveOnboarding('/bracelet/connect?onboarding=1') }, 1500)
  }

  // A caregiver starting My Health isn't signing out — they go back to caregiving.
  const isCaregiver = profile?.role === 'caregiver'
  const askSignOut = async () => {
    if (isCaregiver) {
      switchToCaregiving() // AuthGuard sends them to the caregiver side; the record is kept
      return
    }
    const ok = await confirmAction({
      title: t('acct.signOutTitle'),
      message: t('acct.signOutOnboardingBody'),
      confirmLabel: t('acct.signOut'),
      destructive: true,
    })
    if (ok) await signOut()
  }

  // ── Record still being created / couldn't be created ─────────────────────
  if (!patient && !patientError) {
    return (
      <SafeAreaView style={styles.center}>
        <Ionicons name="person-add-outline" size={38} color={iOS.secondaryLabel} />
        <AppText variant="title3" center style={styles.mt16}>{t('acct.settingUp')}</AppText>
        <AppText variant="body" color={iOS.secondaryLabel} center style={styles.mt6}>{t('acct.pleaseWait')}</AppText>
      </SafeAreaView>
    )
  }
  if (patientError) {
    return (
      <SafeAreaView style={styles.center}>
        <Ionicons name="alert-circle-outline" size={38} color={iOS.red} />
        <AppText variant="title3" center style={styles.mt16}>{t('acct.somethingWentWrong')}</AppText>
        <AppText variant="body" color={iOS.secondaryLabel} center style={[styles.mt6, styles.mb24]}>{patientError}</AppText>
        <Button variant="tinted" onPress={() => { setPatientError(null); router.replace('/onboarding') }}>{t('acct.goBack')}</Button>
      </SafeAreaView>
    )
  }

  // ── After saving ─────────────────────────────────────────────────────────
  if (phase === 'glucose') {
    return (
      <OnboardingShell
        title={t('acct.glucosePromptTitle')}
        subtitle={t('acct.glucosePromptBody')}
        onSkip={() => answerGlucose(false)}
        skipLabel={t('acct.notNow')}
        onNext={() => answerGlucose(true)}
        nextLabel={t('acct.glucosePromptYes')}
        nextLoading={saving}
      >
        <View style={styles.hero} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={styles.heroCircle}><Ionicons name="water-outline" size={48} color={iOS.tint} /></View>
        </View>
        <AppText variant="callout" color={iOS.secondaryLabel} center>{t('acct.glucosePromptNote')}</AppText>
      </OnboardingShell>
    )
  }

  if (phase === 'ready') {
    return (
      <OnboardingShell
        eyebrow={t('acct.welcomeToPrevelet')}
        title={t('acct.accountReady')}
        subtitle={t('acct.accountReadyBody')}
        onNext={leave}
        nextLabel={t('acct.continue')}
        nextLoading={leaving}
      >
        {/* Lower and a bit bigger (founder, 25 Nov 2026). */}
        <View style={styles.readyHero} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={styles.readyCircle}><Ionicons name="checkmark" size={80} color={iOS.tint} /></View>
        </View>
        {warnings.length > 0 ? (
          <Card>
            <View style={styles.noteRow}>
              <Ionicons name="information-circle-outline" size={22} color={iOS.label} />
              <View style={styles.gap12} />
              <View style={styles.flex}>
                <AppText variant="body" weight="600">{t('acct.someNotSaved')}</AppText>
                {warnings.map((w) => (
                  <AppText key={w} variant="callout" color={iOS.secondaryLabel} style={styles.mt4}>{w}</AppText>
                ))}
              </View>
            </View>
          </Card>
        ) : null}
      </OnboardingShell>
    )
  }

  // ── The six steps ────────────────────────────────────────────────────────
  const stepProps = { draft, set, errors }
  const meta: Record<number, { title: string; subtitle: string }> = {
    1: { title: t('acct.getToKnowYou'), subtitle: t('acct.getToKnowYouSub') },
    2: { title: t('acct.monitoringCondition'), subtitle: '' }, // no line under it (founder, 16 Nov 2026)
    3: { title: t('acct.takingMedications'), subtitle: t('acct.takingMedicationsSub') },
    4: { title: t('acct.mobilityTitle'), subtitle: t('acct.mobilitySub') },
    5: { title: t('acct.coverageTitle'), subtitle: t('acct.coverageSub') },
    6: { title: t('acct.oneLastQuestion'), subtitle: t('acct.sharingQuestion') },
  }
  const skippable = step === 5 || (step === 3 && draft.meds.length === 0)

  return (
    <OnboardingShell
      key={step}
      step={step}
      total={TOTAL}
      title={meta[step].title}
      subtitle={meta[step].subtitle}
      onBack={step > 1 ? () => go(step - 1) : undefined}
      onSkip={skippable ? () => {
        if (step === 3) { set({ takesMeds: null, meds: [] }); setMedPending(false) }
        go(step + 1)
      } : undefined}
      skipLabel={step === 3 ? t('acct.addLater') : t('acct.skipForNow')}
      onNext={next}
      nextLabel={step === TOTAL ? t('acct.finish') : step === 2 && draft.purpose === 'condition' ? t('acct.confirmAndContinue') : t('acct.next')}
      nextLoading={saving}
      onSignOut={askSignOut}
      signOutLabel={isCaregiver ? t('acct.backToCaregiving') : undefined}
    >
      {hasErrors(errors) ? (
        <View accessibilityLiveRegion="assertive" style={styles.errorBanner}>
          <Ionicons name="alert-circle-outline" size={20} color={iOS.red} />
          <View style={styles.gap8} />
          <AppText variant="callout" style={styles.flex}>{t('acct.checkAnswers')}</AppText>
        </View>
      ) : null}
      {step === 1 && <AboutYouStep {...stepProps} />}
      {step === 2 && <ReasonStep {...stepProps} />}
      {step === 3 && <MedicationsStep {...stepProps} onPendingChange={setMedPending} />}
      {step === 4 && <MobilityStep {...stepProps} />}
      {step === 5 && <CoverageStep {...stepProps} />}
      {step === 6 && (
        <SharingStep {...stepProps} sharing={{ invite, errorKey: inviteError, onRetry: makeInvite }} />
      )}
    </OnboardingShell>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, backgroundColor: iOS.groupedBg, alignItems: 'center', justifyContent: 'center', padding: 24 },
  mt4: { marginTop: 4 },
  mt6: { marginTop: 6 },
  mt16: { marginTop: 16 },
  mb24: { marginBottom: 24 },
  hero: { alignItems: 'center', marginVertical: 24 },
  readyHero: { alignItems: 'center', marginTop: 72, marginBottom: 24 },
  readyCircle: {
    width: 168, height: 168, borderRadius: 84, alignItems: 'center', justifyContent: 'center',
    backgroundColor: theme.surface.solid,
  },
  heroCircle: {
    width: 120, height: 120, borderRadius: 60, alignItems: 'center', justifyContent: 'center',
    backgroundColor: theme.surface.solid,
  },
  noteRow: { flexDirection: 'row', alignItems: 'flex-start' },
  gap8: { width: 8 },
  gap12: { width: 12 },
  flex: { flex: 1 },
  errorBanner: {
    flexDirection: 'row', alignItems: 'center', marginBottom: 16,
    padding: 12, borderRadius: 14, backgroundColor: theme.status.alertRose,
  },
})
