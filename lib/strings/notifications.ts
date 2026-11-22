/**
 * Strings for the "notifications" area — the in-app notification history and
 * the push action buttons. Read with t('notif.<name>').
 *
 * The notification copy itself (approved V1 push text, Oct 2026) is NOT
 * written here: it is generated from supabase/functions/_shared/notificationCopy.ts,
 * the one copy the server also pushes from. Keys:
 *   notif.<kind>.<audience>.title / .body   e.g. notif.med_due.patient.title
 *   notif.action.<id>                       Acknowledge / Call / Yes / No / Rescheduled
 */
import { NOTIFICATION_ACTIONS, NOTIFICATION_COPY, type Lang } from '../../supabase/functions/_shared/notificationCopy'

function fromCopy(lang: Lang): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [kind, sides] of Object.entries(NOTIFICATION_COPY)) {
    for (const [audience, pair] of Object.entries(sides)) {
      if (!pair) continue
      out[`notif.${kind}.${audience}.title`] = pair[lang].title
      out[`notif.${kind}.${audience}.body`] = pair[lang].body
    }
  }
  for (const [id, label] of Object.entries(NOTIFICATION_ACTIONS)) out[`notif.action.${id}`] = label[lang]
  return out
}

export const en: Record<string, string> = {
  ...fromCopy('en'),
  'notif.screenTitle': 'Notifications',
  'notif.empty': 'You\'re All Caught Up',
  'notif.emptyHint': 'Reminders and updates will appear here, even when phone notifications are off.',
  'notif.openA11y': 'Open notifications',
  'notif.unreadA11y': 'Notifications, {count} unread',
  'notif.markAllRead': 'Mark all as read',
  'notif.attendanceSaved': 'Thank you. Your answer was saved.',
  'notif.attendanceAlready': 'This appointment already has an answer.',
}

export const ar: Record<string, string> = {
  ...fromCopy('ar'),
  'notif.screenTitle': 'الإشعارات',
  'notif.empty': 'لا توجد إشعارات جديدة',
  'notif.emptyHint': 'ستظهر التذكيرات والتحديثات هنا، حتى عند إيقاف إشعارات الهاتف.',
  'notif.openA11y': 'فتح الإشعارات',
  'notif.unreadA11y': 'الإشعارات، {count} غير مقروءة',
  'notif.markAllRead': 'تحديد الكل كمقروء',
  'notif.attendanceSaved': 'شكرًا لك. تم حفظ إجابتك.',
  'notif.attendanceAlready': 'تمت الإجابة عن هذا الموعد مسبقًا.',
}
