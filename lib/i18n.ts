/**
 * Lightweight i18n with English + Arabic and RTL support.
 *
 * Scope: provides the full translation infrastructure (dictionary, `t()`,
 * language switching, RTL flip) and translates the core/most-visible UI strings.
 * New strings are added to both dictionaries and accessed via t('key').
 */
import { LANG, IS_RTL, DATE_LOCALE, applyLanguage, type Language } from './locale'
import { anchorDirection, isolateFor } from '../supabase/functions/_shared/notificationCopy'
import { AR_FEMALE } from './strings/arFemale'
import * as S_auth from './strings/auth'
import * as S_patientHome from './strings/patientHome'
import * as S_patientMore from './strings/patientMore'
import * as S_caregiverScreens from './strings/caregiverScreens'
import * as S_caregiverComponents from './strings/caregiverComponents'
import * as S_common from './strings/common'
import * as S_clinical from './strings/clinical'
import * as S_records from './strings/records'
import * as S_reminders from './strings/reminders'
import * as S_checkin from './strings/checkin'
import * as S_meds from './strings/meds'
import * as S_individual from './strings/individual'
import * as S_account from './strings/account'
import * as S_clinicalV1 from './strings/clinicalV1'
import * as S_safety from './strings/safety'
import * as S_careTeam from './strings/careTeam'
import * as S_caregiverDashboard from './strings/caregiverDashboard'
import * as S_alertReasons from './strings/alertReasons'
import * as S_notifications from './strings/notifications'
import * as S_admin from './strings/admin'
import * as S_switching from './strings/switching'
import * as S_plans from './strings/plans'
import * as S_membership from './strings/membership'
import * as S_review from './strings/review'

type Dict = Record<string, string>

const en: Dict = {
  health_conditions: 'Health conditions',
  privacy_consent_title: 'Privacy & Consent',
  data_collection: 'Health data collection',
  data_collection_desc: 'Allow Prevelet to collect my vitals, glucose and activity.',
  caregiver_sharing: 'Share with my care team',
  caregiver_sharing_desc: 'Allow my family caregivers to see my health data and alerts.',
  research: 'Anonymized research',
  research_desc: 'Allow my anonymized data to improve care (optional).',
  accessibility: 'Accessibility',
  language_label: 'Language',
  // tabs
  tab_home: 'Home',
  tab_glucose: 'Glucose',
  tab_health: 'Health',
  tab_checkin: 'Check-in',
  tab_profile: 'Profile',
  tab_family: 'Family',
  tab_alerts: 'Alerts',
  tab_settings: 'Settings',
  // common
  good_morning: 'Good morning',
  good_afternoon: 'Good afternoon',
  good_evening: 'Good evening',
  i_need_help: 'I Need Help',
  tap_alert_caregivers: 'Tap to alert your caregivers',
  sos_button: 'Help',
  sos_hint: 'Tap to alert your family right away',
  blood_sugar: 'Blood Sugar',
  your_vitals: 'Your Vitals',
  medications: 'Medications',
  todays_tasks: "Today's Tasks",
  all_done: 'All Done!',
  log: 'Log',
  save: 'Save',
  cancel: 'Cancel',
  sign_out: 'Sign Out',
  // roles
  care_dependent: 'Care Dependent',
  family_caregiver: 'Family Caregiver',
  my_care_team: 'My Care Team',
  // settings
  language: 'Language',
  larger_text: 'Larger text',
  high_contrast: 'High contrast',
  voice_guidance: 'Voice guidance',
  privacy_consent: 'Privacy & Consent',
  send_feedback: 'Send feedback',
  send_diagnostics: 'Send diagnostics',
  export_health_record: 'Export health record (FHIR)',
  check_for_updates: 'Check for updates',
  // ---- profile / account ----
  profile: 'Profile',
  personal_info: 'Personal info',
  date_of_birth: 'Date of Birth',
  gender: 'Gender',
  mobility: 'Mobility',
  insurance: 'Insurance',
  not_set: 'Not set',
  walks: 'Walks',
  wheelchair: 'Wheelchair',
  bedbound: 'Bedbound',
  self_management: 'Self-management',
  my_medications: 'My Medications',
  my_tasks: 'My Tasks',
  account: 'Account',
  edit_profile: 'Edit Profile',
  change_password: 'Change Password',
  settings: 'Settings',
  notifications: 'Notifications',
  privacy: 'Privacy',
  help_support: 'Help & Support',
  how_you_connect: 'How you connect',
  how_you_connect_sub: 'Choose how Prevelet collects your health data.',
  days: 'days',
  primary: 'Primary',
  since: 'since',
  // ---- dashboard ----
  todays_overview: "Today's overview",
  how_youre_doing: "How you're doing",
  vitals: 'Vitals',
  heart_rate: 'Heart Rate',
  blood_pressure: 'Blood Pressure',
  blood_oxygen: 'Blood Oxygen',
  blood_glucose: 'Blood Glucose',
  temperature: 'Temperature',
  sleep: 'Sleep',
  next_medication: 'Next medication',
  no_upcoming_meds: 'No upcoming medications today.',
  predictive_insights: 'Predictive Insights',
  current_status: 'Current Status',
  vitals_trend: 'Vitals Trend',
  day: 'Day', week: 'Week', month: 'Month',
  // ---- status / risk ----
  normal: 'Normal',
  elevated: 'Elevated',
  high_status: 'High',
  stable: 'Stable',
  needs_attention: 'Needs attention',
  in_range: 'In Range',
  out_of_range: 'Out of range',
  low: 'Low', medium: 'Medium',
  // ---- alerts ----
  alerts: 'Alerts',
  active: 'active',
  acknowledge: 'Acknowledge',
  clear_all: 'Clear All',
  view_patient: 'View details',
  view_location: 'View location',
  call_emergency: 'Call emergency services',
  fall_detected: 'Fall detected',
  // ---- caregiver ----
  family: 'Family',
  patients: 'People',
  add_patient: 'Add someone',
  population_health: 'Population Health',
  adherence: 'Adherence',
  no_patients_yet: 'No one added yet',
  // ---- common actions ----
  add: 'Add', edit: 'Edit', delete: 'Delete', close: 'Close',
  confirm: 'Confirm', back: 'Back', next: 'Next', done: 'Done',
  retry: 'Retry', loading: 'Loading…',
  // ---- states ----
  building_trend: 'Your trend is building.',
  no_readings_yet: 'No readings yet.',
  offline_mode: 'Offline mode',
  reconnecting: 'Reconnecting automatically. Your changes are saved and will sync on their own — nothing for you to do.',

}

const ar: Dict = {
  health_conditions: 'الحالات الصحية',
  privacy_consent_title: 'الخصوصية والموافقة',
  data_collection: 'جمع البيانات الصحية',
  data_collection_desc: 'السماح لتطبيق بريڤيلت بجمع مؤشراتي الحيوية والسكر والنشاط.',
  caregiver_sharing: 'المشاركة مع فريق الرعاية',
  caregiver_sharing_desc: 'السماح لمقدمي الرعاية من عائلتي بالاطلاع على بياناتي الصحية والتنبيهات.',
  research: 'أبحاث مجهولة الهوية',
  research_desc: 'السماح باستخدام بياناتي مجهولة الهوية لتحسين الرعاية (اختياري).',
  accessibility: 'إمكانية الوصول',
  language_label: 'اللغة',
  tab_home: 'الرئيسية',
  tab_glucose: 'السكر',
  tab_health: 'صحتي',
  tab_checkin: 'الاطمئنان',
  tab_profile: 'الملف',
  tab_family: 'العائلة',
  tab_alerts: 'التنبيهات',
  tab_settings: 'الإعدادات',
  good_morning: 'صباح الخير',
  good_afternoon: 'مساء الخير',
  good_evening: 'مساء الخير',
  i_need_help: 'أحتاج مساعدة',
  tap_alert_caregivers: 'اضغط لتنبيه مقدمي الرعاية',
  sos_button: 'طلب مساعدة',
  sos_hint: 'اضغط لتنبيه عائلتك فورا',
  blood_sugar: 'سكر الدم',
  your_vitals: 'مؤشراتك الحيوية',
  medications: 'الأدوية',
  todays_tasks: 'مهام اليوم',
  all_done: 'تم كل شيء!',
  log: 'تسجيل',
  save: 'حفظ',
  cancel: 'إلغاء',
  sign_out: 'تسجيل الخروج',
  care_dependent: 'المعتمد على الرعاية',
  family_caregiver: 'مقدم الرعاية العائلي',
  my_care_team: 'فريق الرعاية',
  language: 'اللغة',
  larger_text: 'نص أكبر',
  high_contrast: 'تباين عال',
  voice_guidance: 'الإرشاد الصوتي',
  privacy_consent: 'الخصوصية والموافقة',
  send_feedback: 'إرسال ملاحظات',
  send_diagnostics: 'إرسال التشخيصات',
  export_health_record: 'تصدير السجل الصحي (FHIR)',
  check_for_updates: 'التحقق من التحديثات',
  // ---- profile / account ----
  profile: 'الملف الشخصي',
  personal_info: 'المعلومات الشخصية',
  date_of_birth: 'تاريخ الميلاد',
  gender: 'الجنس',
  mobility: 'الحركة',
  insurance: 'التأمين',
  not_set: 'غير محدد',
  walks: 'يمشي',
  wheelchair: 'كرسي متحرك',
  bedbound: 'ملازم للفراش',
  self_management: 'الإدارة الذاتية',
  my_medications: 'أدويتي',
  my_tasks: 'مهامي',
  account: 'الحساب',
  edit_profile: 'تعديل الملف الشخصي',
  change_password: 'تغيير كلمة المرور',
  settings: 'الإعدادات',
  notifications: 'الإشعارات',
  privacy: 'الخصوصية',
  help_support: 'المساعدة والدعم',
  how_you_connect: 'طريقة الاتصال',
  how_you_connect_sub: 'اختر كيف يجمع بريڤيلت بياناتك الصحية.',
  days: 'أيام',
  primary: 'الأساسي',
  since: 'منذ',
  // ---- dashboard ----
  todays_overview: 'ملخص اليوم',
  how_youre_doing: 'كيف حالك',
  vitals: 'المؤشرات الحيوية',
  heart_rate: 'معدل ضربات القلب',
  blood_pressure: 'ضغط الدم',
  blood_oxygen: 'أكسجين الدم',
  blood_glucose: 'سكر الدم',
  temperature: 'درجة الحرارة',
  sleep: 'النوم',
  next_medication: 'الدواء التالي',
  no_upcoming_meds: 'لا توجد أدوية مجدولة اليوم.',
  predictive_insights: 'التحليلات التنبؤية',
  current_status: 'الحالة الحالية',
  vitals_trend: 'اتجاه المؤشرات الحيوية',
  day: 'يوم', week: 'أسبوع', month: 'شهر',
  // ---- status / risk ----
  normal: 'طبيعي',
  elevated: 'مرتفع',
  high_status: 'مرتفع جدا',
  stable: 'مستقر',
  needs_attention: 'يحتاج إلى انتباه',
  in_range: 'ضمن النطاق',
  out_of_range: 'خارج النطاق',
  low: 'منخفض', medium: 'متوسط',
  // ---- alerts ----
  alerts: 'التنبيهات',
  active: 'نشط',
  acknowledge: 'تأكيد الاستلام',
  clear_all: 'مسح الكل',
  view_patient: 'عرض التفاصيل',
  view_location: 'عرض الموقع',
  call_emergency: 'الاتصال بالطوارئ',
  fall_detected: 'تم رصد سقوط',
  // ---- caregiver ----
  family: 'العائلة',
  patients: 'الأشخاص',
  add_patient: 'إضافة شخص',
  population_health: 'صحة المجموعة',
  adherence: 'الالتزام بالعلاج',
  no_patients_yet: 'لا يوجد أشخاص بعد',
  // ---- common actions ----
  add: 'إضافة', edit: 'تعديل', delete: 'حذف', close: 'إغلاق',
  confirm: 'تأكيد', back: 'رجوع', next: 'التالي', done: 'تم',
  retry: 'إعادة المحاولة', loading: 'جار التحميل…',
  // ---- states ----
  building_trend: 'يجري تكوين الرسم البياني.',
  no_readings_yet: 'لا توجد قراءات بعد.',
  offline_mode: 'وضع عدم الاتصال',
  reconnecting: 'تتم إعادة الاتصال تلقائيا. تم حفظ تغييراتك وستتم مزامنتها تلقائيا — لا حاجة لأي إجراء منك.',

}

/** Every area's strings (lib/strings/*.ts), merged over the core set above. */
const AREAS = [
  S_auth, S_patientHome, S_patientMore, S_caregiverScreens, S_caregiverComponents, S_common, S_clinical,
  S_records, S_reminders, S_checkin, S_meds, S_individual, S_account, S_clinicalV1, S_safety, S_careTeam,
  S_caregiverDashboard, S_alertReasons, S_notifications, S_admin, S_switching, S_plans, S_membership, S_review,
]
for (const a of AREAS) { Object.assign(en, a.en); Object.assign(ar, a.ar) }

const DICTS: Record<Language, Dict> = { en, ar }
const DICT = DICTS[LANG]

/**
 * Dictionary parity guard.
 *
 * A key present in `en` but missing from `ar` silently falls back to English,
 * so Arabic regressions are invisible at runtime. In development this shouts
 * about it instead. Keep both dictionaries in lockstep.
 */
if (__DEV__) {
  const missingAr = Object.keys(en).filter((k) => !(k in ar))
  const orphanAr = Object.keys(ar).filter((k) => !(k in en))
  if (missingAr.length) console.warn('[i18n] missing Arabic for:', missingAr.join(', '))
  if (orphanAr.length) console.warn('[i18n] Arabic keys with no English:', orphanAr.join(', '))
}

/** Keys currently covered. Useful for tracking localisation progress. */
export const I18N_COVERAGE = { keys: Object.keys(en).length }

/**
 * Translate a key into this launch's language (English is the fallback, then
 * the key itself). `{name}` placeholders are filled from `params`:
 *   t('home.greeting', { name: 'Sara' })
 */
/**
 * t() for a line whose subject is the Individual: in Arabic, the female form when
 * their recorded gender is female (lib/strings/arFemale.ts; founder, 24 Nov 2026).
 */
export function tg(key: string, params: Record<string, string | number> | undefined, gender: string | null | undefined): string {
  return t(LANG === 'ar' && gender === 'female' && AR_FEMALE[key] ? `${key}#f` : key, params)
}

export function t(key: string, params?: Record<string, string | number>): string {
  let s = key.endsWith('#f') ? AR_FEMALE[key.slice(0, -2)] : DICT[key] ?? en[key] ?? key
  // A filled-in name in the other script is isolated, so the sentence keeps
  // the app language's direction (founder, 23 Nov 2026; isolateFor in supabase/functions/_shared/notificationCopy.ts).
  if (!params) return s
  let isolated = false
  for (const k in params) {
    const v = String(params[k])
    const w = isolateFor(v, IS_RTL)
    if (w !== v) isolated = true
    s = s.split(`{${k}}`).join(w)
  }
  // ...and the sentence starts with the language's direction mark, so it holds
  // on every platform (the web's dir="auto" looks past isolates).
  return isolated ? anchorDirection(s, IS_RTL) : s
}

/**
 * A count phrase with Arabic plural agreement. Arabic has four forms by
 * number — one (1), two (2), few (3–10) and many (11+, and 0) — so a count
 * key is four keys: `${base}One|Two|Few|Many` (English repeats the plural).
 * `{n}` / `{count}` are filled with the number.
 */
export function tCount(base: string, n: number, params?: Record<string, string | number>): string {
  const m = Math.abs(n) % 100
  const form = n === 1 ? 'One' : n === 2 ? 'Two' : m >= 3 && m <= 10 ? 'Few' : 'Many'
  return t(`${base}${form}`, { n, count: n, ...params })
}

/** tCount with the Arabic female line when the person is a woman (see tg). */
export function tgCount(base: string, n: number, gender: string | null | undefined, params?: Record<string, string | number>): string {
  const m = Math.abs(n) % 100
  const form = n === 1 ? 'One' : n === 2 ? 'Two' : m >= 3 && m <= 10 ? 'Few' : 'Many'
  return tg(`${base}${form}`, { n, count: n, ...params }, gender)
}

/** Hook form, for call sites that already use it. The language is fixed per
 *  launch (a change restarts the app), so this is just `t`. */
export function useT(): typeof t {
  return t
}

export function isRTL(): boolean {
  return IS_RTL
}

export { LANG, IS_RTL, applyLanguage }
export type { Language }

/**
 * Digits stay Western (0-9) in both languages — the design rule. The locale
 * asks for Latin digits (-u-nu-latn) but iOS's Intl ignores that extension
 * and emits Arabic-Indic ones, so every formatted date/time is folded back.
 */
export function westernDigits(s: string): string {
  return s
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
}

/** Dates in the app language: Arabic month and day names, Gregorian, Western digits. */
export function fmtDate(d: Date | string | number, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }): string {
  return westernDigits(new Date(d).toLocaleDateString(DATE_LOCALE, opts))
}
/** Times read "2:30 PM" in English (en-US) and "2:30 م" in Arabic. */
const TIME_LOCALE = IS_RTL ? DATE_LOCALE : 'en-US'
// Times are 12-hour in both languages, as the app has always shown them
// ("2:30 PM" / "2:30 م") — the date locale alone (en-GB) would make them 24-hour.
export function fmtTime(d: Date | string | number, opts: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' }): string {
  return westernDigits(new Date(d).toLocaleTimeString(TIME_LOCALE, { hour12: true, ...opts }))
}
export function fmtDateTime(d: Date | string | number, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }): string {
  return westernDigits(new Date(d).toLocaleString(TIME_LOCALE, { hour12: true, ...opts }))
}

/** @deprecated The language now switches with applyLanguage (saves + restarts). */
export function applyDirection(lang: Language) {
  void applyLanguage(lang)
}

/**
 * Read the persisted language WITHOUT pulling in the Zustand store.
 *
 * RN Web bakes logical->physical style resolution in at StyleSheet.create time,
 * which runs on module load — long before any React effect. Direction therefore
 * has to be set at module scope, before the first component imports styles.
 */
export function bootstrapDirection() {
  // lib/locale.ts sets the direction when it is first imported.
}


/** A stored "HH:MM" time of day (medication schedules), on the 12-hour clock. */
export function fmtClock(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  if (Number.isNaN(h)) return hhmm
  const d = new Date()
  d.setHours(h, m || 0, 0, 0)
  return fmtTime(d)
}

/**
 * When something is (or was) due — "Today, 6:00 PM", "Tomorrow, 9:00 AM",
 * "Yesterday, 2:00 PM", else "Mon 13 Oct, 2:00 PM". Unlike a relative time
 * ("2 hours ago") it reads the same for past and future times.
 */
export function fmtWhen(d: Date | string | number): string {
  const when = new Date(d)
  const day0 = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diff = Math.round((day0(when) - day0(new Date())) / 864e5)
  const day = diff === 0 ? t('common.today') : diff === 1 ? t('common.tomorrow') : diff === -1 ? t('common.yesterday')
    : fmtDate(when, { weekday: 'short', day: 'numeric', month: 'short' })
  return t('common.dayAtTime', { day, time: fmtTime(when) })
}
