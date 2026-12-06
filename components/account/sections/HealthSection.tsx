/**
 * Profile → My Health Profile: why Prevelet is used (a condition or
 * prevention), known conditions, menstrual status (women only, OB_WH01: the
 * Monthly Health Review's women's questions follow it), blood thinner / dialysis, the medication
 * profile, mobility, memory & thinking, usual activity, and whether glucose
 * shows on Home.
 *
 * Anything that feeds the monitoring tier (conditions, treatments, mobility,
 * cognition) re-runs the tier engine after saving.
 */
import React, { useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { router } from 'expo-router'
import { ListSection, Row, Button, FullScreenDialog, AppText, iOS } from '../../ui'
import { ChoiceList } from '../ChoiceList'
import { ChoiceDialog } from '../ChoiceDialog'
import { SwitchRow } from '../SwitchRow'
import { ConditionPicker } from '../ConditionPicker'
import { useAuthStore } from '../../../stores/authStore'
import { savePatient } from '../../../lib/account/save'
import { conditionLabel } from '../../../lib/account/conditions'
import { DIALYSIS, withDialysis } from '../../../supabase/functions/_shared/review/conditions'
import {
  purposeChoices, mobilityChoices, cognitiveChoices, activityChoices,
  mobilityLabel, mobilityChosen, cognitiveLabel, activityLabel,
  type MonitoringPurpose, type ActivityLevel,
} from '../../../lib/account/options'
import { t } from '../../../lib/i18n'
import type { MobilityStatus, CognitiveStatus, MenstrualStatus } from '../../../types/database'
import { asksMenstrualStatus, menstrualChoices, menstrualLabel, menstrualQuestion } from '../../../lib/account/menstrual'

type Dialog = 'conditions' | 'menstrual' | 'mobility' | 'cognitive' | 'activity' | null

export function HealthSection() {
  const patient = useAuthStore((s) => s.patient)
  const [dialog, setDialog] = useState<Dialog>(null)

  // Switches answer immediately; the store catches up after the save.
  const [pending, setPending] = useState<Partial<Record<'blood_thinner' | 'dialysis' | 'glucose_on_home', boolean>>>({})
  const flag = (k: 'blood_thinner' | 'dialysis' | 'glucose_on_home') =>
    pending[k] ?? (k === 'glucose_on_home' ? patient?.glucose_on_home === true : !!patient?.[k])
  const setFlag = async (k: 'blood_thinner' | 'dialysis' | 'glucose_on_home', v: boolean) => {
    setPending((p) => ({ ...p, [k]: v }))
    await savePatient({ [k]: v }, { recalcTier: k !== 'glucose_on_home' })
    setPending((p) => { const n = { ...p }; delete n[k]; return n })
  }

  // Draft for the conditions editor.
  const [conds, setConds] = useState<string[]>([])
  const [other, setOther] = useState<string[]>([])
  const [savingConds, setSavingConds] = useState(false)
  const openConditions = () => {
    // Someone who turned on the dialysis switch before it was on the list sees it ticked.
    setConds(withDialysis(patient?.chronic_illnesses, !!patient?.dialysis || !!patient?.chronic_illnesses?.includes(DIALYSIS)))
    setOther(patient?.other_conditions ?? [])
    setDialog('conditions')
  }

  const saveConditions = async () => {
    setSavingConds(true)
    const any = conds.length + other.length > 0
    const ok = await savePatient(
      {
        chronic_illnesses: conds,
        other_conditions: other,
        // Adding a condition answers "why" too; removing them all leaves the
        // person's own answer alone.
        ...(any && !patient?.monitoring_purpose ? { monitoring_purpose: 'condition' as const } : {}),
      },
      { recalcTier: true },
    )
    setSavingConds(false)
    if (ok) setDialog(null)
  }

  const chosen = [...(patient?.chronic_illnesses ?? []).map(conditionLabel), ...(patient?.other_conditions ?? [])]

  return (
    <View>
      <ChoiceList<MonitoringPurpose>
        header={t('acct.whyPrevelet')}
        options={purposeChoices()}
        value={patient?.monitoring_purpose ?? null}
        onChange={(v) => { if (v !== patient?.monitoring_purpose) savePatient({ monitoring_purpose: v }) }}
      />

      <ListSection header={t('acct.healthConditions')} style={styles.gap}>
        {chosen.length === 0 ? (
          <Row label={t('acct.noConditions')} accessory="none" />
        ) : (
          chosen.map((c) => <Row key={c} label={c} accessory="none" />)
        )}
        <Row label={t('acct.editConditions')} icon="create-outline" onPress={openConditions} />
      </ListSection>

      {asksMenstrualStatus(patient?.gender) ? (
        <ListSection style={styles.gap}>
          <Row label={menstrualQuestion()} value={menstrualLabel(patient?.menstrual_status)} onPress={() => setDialog('menstrual')} />
        </ListSection>
      ) : null}

      <ListSection header={t('acct.treatments')} style={styles.gap}>
        <SwitchRow
          label={t('acct.bloodThinner')}
          description={t('acct.bloodThinnerDesc')}
          value={flag('blood_thinner')}
          onChange={(v) => setFlag('blood_thinner', v)}
        />
        <SwitchRow
          label={t('acct.dialysis')}
          description={t('acct.dialysisDesc')}
          value={flag('dialysis')}
          onChange={(v) => setFlag('dialysis', v)}
        />
      </ListSection>

      <ListSection header={t('acct.medicinesAndCare')} style={styles.gap}>
        <Row label={t('acct.myMedications')} subtitle={t('acct.myMedicationsSub')} icon="medical-outline" onPress={() => router.push('/medications')} />
        <Row label={t('acct.myTasks')} subtitle={t('acct.myTasksSub')} icon="checkbox-outline" onPress={() => router.push('/tasks')} />
      </ListSection>

      <ListSection header={t('acct.dayToDay')} style={styles.gap}>
        <Row label={t('acct.mobility')} value={mobilityLabel(patient?.mobility_status)} onPress={() => setDialog('mobility')} />
        <Row label={t('acct.cognitive')} value={cognitiveLabel(patient?.cognitive_status)} onPress={() => setDialog('cognitive')} />
        <Row label={t('acct.activity')} value={activityLabel(patient?.activity_level)} onPress={() => setDialog('activity')} />
      </ListSection>

      <ListSection header={t('acct.homeScreen')} style={styles.gap}>
        <SwitchRow
          label={t('acct.glucoseOnHome')}
          description={t('acct.glucoseOnHomeDesc')}
          value={flag('glucose_on_home')}
          onChange={(v) => setFlag('glucose_on_home', v)}
        />
      </ListSection>

      <ChoiceDialog<MenstrualStatus>
        open={dialog === 'menstrual'}
        title={menstrualQuestion()}
        options={menstrualChoices()}
        value={patient?.menstrual_status ?? null}
        onClose={() => setDialog(null)}
        onSave={(v) => savePatient({ menstrual_status: v }, { quiet: true })}
      />
      <ChoiceDialog<MobilityStatus>
        open={dialog === 'mobility'}
        title={t('acct.mobilityQuestion')}
        options={mobilityChoices()}
        value={mobilityChosen(patient?.mobility_status)}
        onClose={() => setDialog(null)}
        onSave={(v) => savePatient({ mobility_status: v }, { recalcTier: true, quiet: true })}
      />
      <ChoiceDialog<CognitiveStatus>
        open={dialog === 'cognitive'}
        title={t('acct.cognitiveQuestion')}
        options={cognitiveChoices()}
        value={patient?.cognitive_status ?? null}
        onClose={() => setDialog(null)}
        onSave={(v) => savePatient({ cognitive_status: v }, { recalcTier: true, quiet: true })}
      />
      <ChoiceDialog<ActivityLevel>
        open={dialog === 'activity'}
        title={t('acct.activityQuestion')}
        options={activityChoices()}
        value={patient?.activity_level ?? null}
        onClose={() => setDialog(null)}
        onSave={(v) => savePatient({ activity_level: v }, { quiet: true })}
      />

      <FullScreenDialog open={dialog === 'conditions'} onClose={() => setDialog(null)} title={t('acct.healthConditions')}>
        <View style={styles.sheet}>
          <AppText variant="callout" color={iOS.secondaryLabel} style={styles.sheetIntro}>{t('acct.conditionsIntro')}</AppText>
          <ConditionPicker selected={conds} onChange={setConds} other={other} onOtherChange={setOther} />
          <Button onPress={saveConditions} loading={savingConds} fullWidth>{t('acct.saveList')}</Button>
        </View>
      </FullScreenDialog>
    </View>
  )
}

const styles = StyleSheet.create({
  gap: { marginTop: 28 },
  sheet: { padding: 16, paddingBottom: 40 },
  sheetIntro: { marginBottom: 16 },
})

export default HealthSection
