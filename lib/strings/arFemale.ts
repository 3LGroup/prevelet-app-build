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
  // Delete account (DRAFT wording), said to the Individual.
  'acct.deleteItemCaring': 'وصولك إلى الأشخاص الذين تعتنين بهم',
  'acct.deleteKeptCaring': 'تبقى سجلات الأشخاص الذين تعتنين بهم لديهم، بما في ذلك ما سجلته لهم باسمك.',
  'acct.deleteConfirmTitle': 'هل تريدين حذف حسابك؟',
  'acct.deleteFailed': 'تعذر حذف حسابك. تحققي من اتصالك وحاولي مرة أخرى.',
  // Sleep Planner on Android: an earlier alarm left in the Clock app.
  'ind.sleepClockOld': 'إذا كان المنبه السابق لا يزال في تطبيق الساعة في هاتفك، فاحذفيه من هناك.',
  // V1 spec 3.3 Daily Check in Review, said to the Individual.
  'ci.lowPattern4': 'أشرت خلال أربعة أيام من هذا الأسبوع إلى أنك لم تكوني بأفضل حال أو أن مستوى طاقتك كان منخفضا.',
  'ci.lowPattern5': 'أشرت خلال خمسة أيام من هذا الأسبوع إلى أنك لم تكوني بأفضل حال أو أن مستوى طاقتك كان منخفضا.',
  'ci.lowPattern6': 'أشرت خلال ستة أيام من هذا الأسبوع إلى أنك لم تكوني بأفضل حال أو أن مستوى طاقتك كان منخفضا.',
  'ci.lowPattern7': 'أشرت خلال سبعة أيام من هذا الأسبوع إلى أنك لم تكوني بأفضل حال أو أن مستوى طاقتك كان منخفضا.',
  // V1 spec 3.2 weekly adherence, said to the Individual.
  'ind.adhAllConfirmed': 'تم تسجيل تناول جميع الجرعات المجدولة لهذا الأسبوع. استمري في المحافظة على التزامك.',
  'ind.adhNotConfirmedOne': 'لم يتم تسجيل تناول جرعة واحدة من الأدوية خلال هذا الأسبوع. احرصي على الالتزام بمواعيد أدويتك.',
  'ind.adhNotConfirmedTwo': 'لم يتم تسجيل تناول جرعتين من الأدوية خلال هذا الأسبوع. احرصي على الالتزام بمواعيد أدويتك.',
  'ind.adhNotConfirmedFew': 'لم يتم تسجيل تناول {count} جرعات من الأدوية خلال هذا الأسبوع. احرصي على الالتزام بمواعيد أدويتك.',
  'ind.adhNotConfirmedMany': 'لم يتم تسجيل تناول {count} جرعة من الأدوية خلال هذا الأسبوع. احرصي على الالتزام بمواعيد أدويتك.',
  'cgc.actMedConfirmedSelf': 'أكدت {patient} تناول دوائها',
  'cgc.actTaskCompletedSelf': 'أكملت {patient} مهمتها',
  'cgc.actBookedSelf': 'أكدت {patient} حجز موعدها الطبي',
  'cgc.actAttendedSelf': 'أكدت {patient} حضور موعدها الطبي',
  'cgc.actNotAttendedSelf': 'أكدت {patient} عدم حضور موعدها الطبي',
  'cgc.actScheduleUpdatedSelf': 'تم تحديث جدول أدوية {patient} من حسابها الشخصي',
  'cgc.actCheckin': 'أكملت {patient} الاطمئنان اليومي',
  'cgc.actMedSkippedSelf': 'تخطت {patient} جرعة مجدولة',
  'cgc.actTaskAddedSelf': 'أضافت {patient} مهمة',
  'cgc.actTaskEditedSelf': 'عدلت {patient} مهمة',
  'cgc.actTaskRemovedSelf': 'حذفت {patient} مهمة',
  'cgc.actReminderAddedSelf': 'أضافت {patient} تذكيرا',
  'cgc.actReminderEditedSelf': 'عدلت {patient} تذكيرا',
  'cgc.actReminderRemovedSelf': 'حذفت {patient} تذكيرا',
  'cgc.actReadingSelf': 'أدخلت {patient} قراءة {reading}',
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
