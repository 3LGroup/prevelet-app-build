/**
 * Arabic that matches the gender of the person acting (founder, 24 Nov 2026:
 * "Arabic grammar must match the gender of the person performing the action,
 * especially in notifications"; "عدلت أم سلطان تذكيرا", "أكدت أم سلطان تناول
 * دوائها", "أكملت أم سلطان الاطمئنان اليومي").
 *
 * The female form of each Arabic line whose subject is the Individual, read by
 * tg() in lib/i18n.ts when the app is in Arabic and the person's recorded gender
 * (patients.gender) is female. Everything else, and English, is unchanged.
 * Caregivers have no gender on record yet, so lines about what a caregiver did
 * stay as they are until that is decided.
 *
 * Push notices take theirs from NOTIFICATION_COPY's ar_f (one copy for the
 * server and the app). Plain TypeScript: the node tests load it.
 */
import { NOTIFICATION_COPY } from '../../supabase/functions/_shared/notificationCopy'

const APP: Record<string, string> = {
  'cgc.actMedConfirmedSelf': 'أكدت {patient} تناول دوائها.',
  'cgc.actScheduleUpdatedSelf': 'تم تحديث جدول أدوية {patient} من حسابها الشخصي.',
  'cgc.actCheckin': 'أكملت {patient} الاطمئنان اليومي.',
  'cgc.actMedSkippedSelf': 'تخطت {patient} جرعة مجدولة.',
  'cgc.actTaskAddedSelf': 'أضافت {patient} مهمة.',
  'cgc.actTaskEditedSelf': 'عدلت {patient} مهمة.',
  'cgc.actTaskRemovedSelf': 'حذفت {patient} مهمة.',
  'cgc.actReminderAddedSelf': 'أضافت {patient} تذكيرا.',
  'cgc.actReminderEditedSelf': 'عدلت {patient} تذكيرا.',
  'cgc.actReminderRemovedSelf': 'حذفت {patient} تذكيرا.',
  'cgc.actReadingSelf': 'أدخلت {patient} قراءة {reading}.',
  'cgd.helpRowRequested': 'طلبت {name} المساعدة',
  'safety.checkInBody': 'قد تحتاج {name} إلى انتباهك. يرجى التحقق من حالتها.',
}

function fromCopy(): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [kind, sides] of Object.entries(NOTIFICATION_COPY)) {
    for (const [audience, pair] of Object.entries(sides ?? {})) {
      const f = (pair as { ar_f?: { title: string; body: string } } | undefined)?.ar_f
      if (!f) continue
      out[`notif.${kind}.${audience}.title`] = f.title
      out[`notif.${kind}.${audience}.body`] = f.body
    }
  }
  return out
}

export const AR_FEMALE: Record<string, string> = { ...APP, ...fromCopy() }
