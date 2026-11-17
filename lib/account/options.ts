/**
 * Display labels for the values the account area SAVES.
 *
 * Saved values never change and are never translated (they are enum values
 * the clinical engine reads). Labels are looked up at display time, in the
 * app language, in plain words — no clinical jargon (File 01 §02).
 */
import { t } from '../i18n'
import type { MobilityStatus, CognitiveStatus } from '../../types/database'

export type Gender = 'male' | 'female' | 'other' | 'not_specified'
export type ActivityLevel = 'low' | 'moderate' | 'active'
export type SharingIntent = 'personal' | 'with_caregiver'
export type MonitoringPurpose = 'condition' | 'prevention'

export interface Choice<V extends string = string> {
  value: V
  label: string
  description?: string
}

export const GENDERS: Gender[] = ['male', 'female', 'other', 'not_specified']
export const MOBILITY: MobilityStatus[] = ['walks', 'wheelchair', 'bedbound']
export const COGNITIVE: CognitiveStatus[] = ['normal', 'impaired']
export const ACTIVITY: ActivityLevel[] = ['low', 'moderate', 'active']
export const SHARING: SharingIntent[] = ['personal', 'with_caregiver']
export const PURPOSES: MonitoringPurpose[] = ['condition', 'prevention']

/** A label key that may not exist (an unexpected stored value) falls back
 *  to the value itself rather than showing a raw key. */
function labelOr(key: string, fallback: string): string {
  const s = t(key)
  return s === key ? fallback : s
}

export const genderLabel = (g: string | null | undefined) =>
  g ? labelOr(`acct.gender_${g}`, g) : t('acct.notSet')
export const mobilityLabel = (m: string | null | undefined) =>
  m ? labelOr(`acct.mobility_${m}`, m) : t('acct.notSet')
export const cognitiveLabel = (c: string | null | undefined) =>
  c ? labelOr(`acct.cognitive_${c}`, c) : t('acct.notSet')
export const activityLabel = (a: string | null | undefined) =>
  a ? labelOr(`acct.activity_${a}`, a) : t('acct.notSet')
export const sharingLabel = (s: string | null | undefined) =>
  s ? labelOr(`acct.sharing_${s}`, s) : t('acct.notSet')
export const purposeLabel = (p: string | null | undefined) =>
  p ? labelOr(`acct.purpose_${p}`, p) : t('acct.notSet')

export const genderChoices = (): Choice<Gender>[] =>
  GENDERS.map((value) => ({ value, label: genderLabel(value) }))

export const mobilityChoices = (): Choice<MobilityStatus>[] =>
  MOBILITY.map((value) => ({ value, label: mobilityLabel(value) }))

export const cognitiveChoices = (): Choice<CognitiveStatus>[] =>
  COGNITIVE.map((value) => ({ value, label: cognitiveLabel(value), description: t(`acct.cognitive_${value}Desc`) }))

export const activityChoices = (): Choice<ActivityLevel>[] =>
  ACTIVITY.map((value) => ({ value, label: activityLabel(value), description: t(`acct.activity_${value}Desc`) }))

export const sharingChoices = (): Choice<SharingIntent>[] =>
  SHARING.map((value) => ({ value, label: sharingLabel(value), description: t(`acct.sharing_${value}Desc`) }))

export const purposeChoices = (): Choice<MonitoringPurpose>[] =>
  PURPOSES.map((value) => ({ value, label: purposeLabel(value), description: t(`acct.purpose_${value}Desc`) }))
