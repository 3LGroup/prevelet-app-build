/**
 * The profile question OB_WH01, "What is your current menstrual status?" (Monthly Health Review
 * V1.0, master spec 04.04; BUILD_PLAN item 24). Asked of women only, at registration and in My
 * Health Profile; never inferred from age, answers or sensors, never changed automatically (07.03).
 * Not recorded = null, which is not menopause: the review then asks no women's routine questions.
 * The words are the configuration's own (t('rev.Q_OB_WH01'), t('rev.A_<code>')).
 */
import { t } from '../i18n'
import type { Choice } from './options'
import type { MenstrualStatus } from '../../types/database'

export const MENSTRUAL_STATUSES: MenstrualStatus[] = ['MENSTRUATING', 'MENOPAUSE', 'OTHER_NO_MENSES']

/** Female only (04.04 "Female only"): no age inference, no other gender. */
export const asksMenstrualStatus = (gender: string | null | undefined) => gender === 'female'

export const menstrualQuestion = () => t('rev.Q_OB_WH01')
export const menstrualChoices = (): Choice<MenstrualStatus>[] => MENSTRUAL_STATUSES.map((v) => ({ value: v, label: t(`rev.A_${v}`) }))
export const menstrualLabel = (v: MenstrualStatus | null | undefined) => (v ? t(`rev.A_${v}`) : t('acct.notSet'))
