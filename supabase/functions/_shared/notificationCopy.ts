// The approved V1 push notifications ("Prevelet notifications Arabic EN",
// Oct 2026), English + Arabic, by kind and audience. ONE copy for the server
// (send-notifications renders pushes in each reader's language) and the app
// (lib/strings/notifications.ts turns it into t('notif.…') keys for the
// in-app history), so the two can never drift apart. Plain TypeScript, no
// Deno or React Native imports: both runtimes load this file.
//
// Placeholders: {patient} {caregiver} {appointment} {task} {date} {time} {count}.
//
// Decided with the founder's team, 31 Oct 2026:
//  - No medicine name in any push (File 05 §6 lock-screen rule): #1 and #2
//    keep the approved titles, the bodies say "your medication".
//  - No instant "Wearable disconnected" (#3): File 05's single 24-hour notice
//    (#4) stands, and "Reconnected" (#5) follows only that notice.

export type Audience = 'patient' | 'caregiver'
export type Lang = 'en' | 'ar'

export type NotificationKind =
  | 'med_due'                // 01 at the dose time
  | 'med_unconfirmed'        // 02 +30 min, only if not confirmed
  | 'band_no_readings'       // 04 24 h without a reliable reading
  | 'band_reconnected'       // 05 readings resumed after a #4
  | 'band_low_battery'       // 06 once at 20 %
  | 'appt_upcoming'          // 07 24 h and 2 h before a booked appointment
  | 'appt_book'              // 08 7 days and 2 days before the target date, while not booked
  | 'appt_attendance'        // 09 after the appointment, asked once
  | 'task_due'               // 10 at the scheduled time
  | 'monthly_review'         // 11 when the review opens
  | 'help_request'           // 12 HELP, one caregiver at a time
  | 'help_acknowledged'      // 13 a caregiver said "I'm responding"
  | 'help_not_acknowledged'  // 14 every caregiver tried, nobody answered
  | 'caregiver_connected'    // 15 an invitation was redeemed
  | 'caregiver_removed'      // 16 access revoked
  | 'weekly_missed_doses'    // W1 Monday 10:00: last week's missed doses (16 Nov 2026 review; DRAFT copy, not one of the 16 approved)
  | 'care_update'            // R1 a Regular notice, only for a caregiver who chose phone notices for this person (24 Nov 2026; DRAFT copy)

type Text = { title: string; body: string }
// ar_f: the Arabic when the person acting is a woman (founder, 24 Nov 2026: "Arabic
// grammar must match the gender of the person performing the action"), from patients.gender.
type Pair = Record<Lang, Text> & { ar_f?: Text }

export const NOTIFICATION_COPY: Record<NotificationKind, Partial<Record<Audience, Pair>>> = {
  med_due: {
    patient: {
      en: { title: 'Time for your medication', body: "It's time to take your medication." },
      ar: { title: 'حان موعد دوائك', body: 'حان وقت تناول دوائك.' },
    },
    caregiver: {
      en: { title: 'Medication Reminder', body: "It's time for {patient} to take their medication." },
      ar: { title: 'تذكير بموعد الدواء', body: 'حان موعد دواء {patient}.' },
    },
  },
  med_unconfirmed: {
    patient: {
      en: { title: 'Medication Not Confirmed', body: "You haven't confirmed taking your medication yet." },
      ar: { title: 'لم يتم تأكيد تناول الدواء', body: 'لم تسجل تناول دوائك حتى الآن.' },
    },
    caregiver: {
      en: { title: 'Medication Not Confirmed', body: "{patient} hasn't confirmed taking their medication yet." },
      ar: { title: 'لم يتم تأكيد تناول الدواء', body: 'لم يتم تسجيل تناول {patient} للدواء حتى الآن.' },
    },
  },
  band_no_readings: {
    patient: {
      en: { title: 'No New Readings', body: "We haven't received new readings from your band for a while." },
      ar: { title: 'آخر تحديث للقراءات', body: 'آخر قراءة مسجلة من سوارك كانت في {time}.' },
    },
    caregiver: {
      en: { title: 'No New Readings', body: "No new readings have been received from {patient}'s band for a while." },
      ar: { title: 'آخر تحديث لقراءات {patient}', body: 'آخر قراءة مسجلة من السوار كانت في {time}.' },
    },
  },
  band_reconnected: {
    patient: {
      en: { title: 'Wearable Reconnected', body: 'Your Prevelet band is connected again, and readings are updating.' },
      ar: { title: 'السوار متصل الآن', body: 'عاد اتصال سوارك بالتطبيق، ويتم تحديث القراءات مجددا.' },
    },
    caregiver: {
      en: { title: 'Wearable Reconnected', body: "{patient}'s band is connected again, and readings are updating." },
      ar: { title: 'السوار متصل الآن', body: 'عاد اتصال سوار {patient}، ويتم تحديث القراءات مجددا.' },
    },
  },
  band_low_battery: {
    patient: {
      en: { title: 'Time to Charge Your Band', body: 'Your band needs charging.' },
      ar: { title: 'تذكير بشحن السوار', body: 'حان وقت شحن سوارك.' },
    },
    caregiver: {
      en: { title: 'Band Charging Reminder', body: "{patient}'s band needs charging." },
      ar: { title: 'تذكير بشحن السوار', body: 'سوار {patient} يحتاج إلى شحن.' },
    },
  },
  appt_upcoming: {
    patient: {
      en: { title: 'Upcoming Appointment', body: 'You have an appointment for {appointment} on {date} at {time}.' },
      ar: { title: 'تذكير بموعدك القادم', body: 'لديك موعد {appointment} بتاريخ {date} الساعة {time}.' },
    },
    caregiver: {
      en: { title: 'Upcoming Appointment', body: '{patient} has an appointment for {appointment} on {date} at {time}.' },
      ar: { title: 'تذكير بموعد قادم', body: 'لدى {patient} موعد {appointment} بتاريخ {date} الساعة {time}.' },
    },
  },
  appt_book: {
    patient: {
      en: { title: 'Time to Book Your Appointment', body: 'A reminder to book your upcoming {appointment} appointment.' },
      ar: { title: 'تذكير بحجز موعد', body: 'حان وقت حجز موعد {appointment} القادم.' },
    },
    caregiver: {
      en: { title: 'Appointment Booking Reminder', body: "A reminder to book {patient}'s upcoming {appointment} appointment." },
      ar: { title: 'تذكير بحجز موعد', body: 'تذكير بحجز موعد {appointment} القادم لـ{patient}.' },
    },
  },
  appt_attendance: {
    patient: {
      en: { title: 'Did You Attend Your Appointment?', body: 'Did you attend your {appointment} appointment today?' },
      ar: { title: 'هل حضرت موعدك؟', body: 'هل حضرت موعد {appointment} اليوم؟' },
    },
    caregiver: {
      en: { title: 'Appointment Attendance', body: 'Was {patient} able to attend their {appointment} appointment today?' },
      ar: { title: 'تأكيد حضور الموعد', body: 'هل حضر {patient} موعد {appointment} اليوم؟' },
      ar_f: { title: 'تأكيد حضور الموعد', body: 'هل حضرت {patient} موعد {appointment} اليوم؟' },
    },
  },
  task_due: {
    patient: {
      en: { title: 'Task Reminder', body: "It's time for your scheduled task: {task}." },
      ar: { title: 'تذكير لك', body: 'حان وقت {task}.' },
    },
    caregiver: {
      en: { title: 'Task Reminder', body: '{patient} has a scheduled task: {task}.' },
      ar: { title: 'تذكير', body: 'حان وقت {task} الخاص بـ{patient}.' },
    },
  },
  monthly_review: {
    patient: {
      en: { title: 'Your Monthly Review', body: "Your monthly review is ready. Take a moment to record how you've been feeling." },
      ar: { title: 'مراجعتك الشهرية', body: 'حان وقت مراجعتك الشهرية، سجل كيف كان شعورك خلال الشهر.' },
    },
    caregiver: {
      en: { title: 'Monthly Review Available', body: "{patient}'s monthly review is now available." },
      ar: { title: 'المراجعة الشهرية', body: 'المراجعة الشهرية لـ{patient} متاحة الآن.' },
    },
  },
  // DRAFT (16 Nov 2026): awaiting the founder's approval of the wording. No medicine name.
  weekly_missed_doses: {
    patient: {
      en: { title: 'Your Weekly Medication Summary', body: "Doses not marked as taken last week: {count}. Open Prevelet to see which." },
      ar: { title: 'ملخص أدويتك الأسبوعي', body: 'عدد الجرعات التي لم يسجل تناولها الأسبوع الماضي: {count}. افتح بريڤيلت لمعرفتها.' },
    },
    caregiver: {
      en: { title: 'Weekly Medication Summary', body: 'Doses {patient} did not mark as taken last week: {count}.' },
      ar: { title: 'ملخص الأدوية الأسبوعي', body: 'عدد الجرعات التي لم يسجل تناولها لـ{patient} الأسبوع الماضي: {count}.' },
    },
  },
  help_request: {
    caregiver: {
      en: { title: 'Help Requested', body: '{patient} is requesting your assistance.' },
      ar: { title: 'طلب مساعدة', body: '{patient} يطلب مساعدتك.' },
      ar_f: { title: 'طلب مساعدة', body: '{patient} تطلب مساعدتك.' },
    },
  },
  help_acknowledged: {
    patient: {
      en: { title: 'Help Request Acknowledged', body: '{caregiver} has acknowledged your help request.' },
      ar: { title: 'تم استلام طلب المساعدة', body: 'أكد {caregiver} استلام طلب مساعدتك.' },
    },
  },
  help_not_acknowledged: {
    patient: {
      en: { title: 'Help Request Not Acknowledged', body: 'None of your caregivers have acknowledged your help request yet.' },
      ar: { title: 'لم يتم استلام طلب المساعدة', body: 'لم يؤكد أي من المرافقين استلام طلب مساعدتك حتى الآن.' },
    },
  },
  caregiver_connected: {
    patient: {
      en: { title: 'Caregiver Connected', body: '{caregiver} has accepted your invitation and is now connected to your account.' },
      ar: { title: 'تم ربط المرافق بحسابك', body: 'قبل {caregiver} دعوتك، وتم ربط حسابه بحسابك بنجاح.' },
    },
  },
  // DRAFT (24 Nov 2026): awaiting the founder's approval of the wording. Names the
  // person only: no medicine, value or detail; the change itself is in the app.
  care_update: {
    caregiver: {
      en: { title: 'Care Update', body: 'There is a new update for {patient}. Open Prevelet to see it.' },
      ar: { title: 'تحديث رعاية', body: 'يوجد تحديث جديد لـ{patient}. افتح بريڤيلت لمعرفته.' },
    },
  },
  caregiver_removed: {
    patient: {
      en: { title: 'Caregiver Access Removed', body: '{caregiver} no longer has access to your account.' },
      ar: { title: 'تم إلغاء ربط المرافق', body: 'لم يعد بإمكان {caregiver} الوصول إلى حسابك.' },
    },
    caregiver: {
      en: { title: 'Account Access Removed', body: "Your access to {patient}'s account has been removed." },
      ar: { title: 'تم إلغاء ربط الحساب', body: 'تم إلغاء صلاحية وصولك إلى حساب {patient}.' },
    },
  },
}

/** Action buttons on the push (#9 attendance, #12 HELP), approved labels. */
export const NOTIFICATION_ACTIONS: Record<string, Record<Lang, string>> = {
  acknowledge: { en: 'Acknowledge', ar: 'تأكيد الاستلام' },
  call: { en: 'Call', ar: 'اتصال' },
  attended: { en: 'Yes', ar: 'نعم' },
  missed: { en: 'No', ar: 'لا' },
  rescheduled: { en: 'Rescheduled', ar: 'تم تغيير الموعد' },
}

/** Push action categories (the app registers them; the server names them). */
export const NOTIFICATION_CATEGORY: Partial<Record<NotificationKind, string>> = {
  help_request: 'help_request',
  appt_attendance: 'attendance',
}

/** Task types as a task name, when a task has no description of its own. */
export const TASK_TYPE_NAME: Record<string, Record<Lang, string>> = {
  medication: { en: 'Medication', ar: 'الدواء' },
  food: { en: 'Meal', ar: 'الوجبة' },
  hydration: { en: 'Drink water', ar: 'شرب الماء' },
  toileting: { en: 'Bathroom', ar: 'دورة المياه' },
  symptom_check: { en: 'Check-in', ar: 'الاطمئنان' },
  exercise: { en: 'Exercise', ar: 'التمارين' },
  rest: { en: 'Rest', ar: 'الراحة' },
  personal: { en: 'Personal task', ar: 'مهمة شخصية' },
}

/**
 * An appointment chosen from the specialty chips saves its code and English
 * name; the push names it in the reader's language. Must match
 * rem.spec.<code> in lib/strings/reminders.ts (a unit test checks it).
 */
export const SPECIALTY_NAME: Record<string, Record<Lang, string>> = {
  family_medicine: { en: 'Family Medicine', ar: 'طب الأسرة' },
  cardiology: { en: 'Cardiology', ar: 'أمراض القلب' },
  endocrinology: { en: 'Endocrinology', ar: 'الغدد الصماء' },
  nephrology: { en: 'Nephrology', ar: 'أمراض الكلى' },
  internal_medicine: { en: 'Internal Medicine', ar: 'الطب الباطني' },
  ophthalmology: { en: 'Ophthalmology', ar: 'طب العيون' },
  dentistry: { en: 'Dentistry', ar: 'طب الأسنان' },
}

/**
 * A name inside a sentence must not turn the sentence around (founder, 23 Nov
 * 2026: "It should remain this way, even if the name is changed to Arabic or
 * English. English is read from left to right; if the whole language is Arabic,
 * we read from right to left").
 *
 * A phone takes a line's direction from its first strong letter, so "ام سلطان
 * is requesting your assistance." was laid out right-to-left, with the name
 * thrown to the right and the full stop on the wrong side. Wrapping a value in
 * the other script in Unicode isolate marks (FSI … PDI) keeps it whole and
 * leaves the sentence in the reader's language direction. The marks are
 * invisible and screen readers skip them.
 *
 * Shared: the app's t() (lib/i18n.ts) imports it from here, and fill() below
 * uses it for push text.
 */
export const FSI = '\u2068'
export const PDI = '\u2069'

const RTL_LETTER = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/
const LTR_LETTER = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF]/

/** The value, isolated when it holds letters of the script opposite to the reader's. */
export function isolateFor(value: string, rtlReader: boolean): string {
  if (!value || value.startsWith(FSI)) return value
  const foreign = rtlReader ? LTR_LETTER.test(value) : RTL_LETTER.test(value)
  return foreign ? `${FSI}${value}${PDI}` : value
}

/** Left-to-right and right-to-left marks: invisible, strong, and first. */
export const LRM = '\u200E'
export const RLM = '\u200F'

/**
 * Start the sentence with the reader's direction mark. Some layouts (the web's
 * dir="auto", older Android) look past isolates at the first letter, so the
 * mark is what holds the line in the language's direction everywhere.
 */
export const anchorDirection = (s: string, rtlReader: boolean) =>
  s.startsWith(LRM) || s.startsWith(RLM) ? s : (rtlReader ? RLM : LRM) + s

/** Remove the marks again (for comparisons, keys and logs). */
export const stripIsolates = (s: string) => s.replace(/[\u2066-\u2069\u200E\u200F]/g, '')

/** The words a push may carry; anything else in params is ignored. */
export type NotificationVars = Partial<Record<'patient' | 'caregiver' | 'appointment' | 'task' | 'date' | 'time' | 'count', string>>

/**
 * Fill the words in. With the reader's language, a name in the other script is
 * isolated so the sentence keeps that language's direction (isolateFor, above).
 */
export function fill(s: string, vars: NotificationVars, lang?: Lang): string {
  let isolated = false
  const out = s.replace(/\{(\w+)\}/g, (m, k) => {
    const v = (vars as Record<string, string | undefined>)[k]
    if (v == null) return m
    if (!lang) return v
    const w = isolateFor(v, lang === 'ar')
    if (w !== v) isolated = true
    return w
  })
  return isolated && lang ? anchorDirection(out, lang === 'ar') : out
}

/** Title and body for one reader, or null when the kind has no copy for that audience. */
export function renderNotification(kind: string, audience: Audience, lang: Lang, vars: NotificationVars, female = false): Text | null {
  const pair = NOTIFICATION_COPY[kind as NotificationKind]?.[audience]
  if (!pair) return null
  const t = (lang === 'ar' && female && pair.ar_f) || pair[lang] || pair.en
  return { title: fill(t.title, vars, lang), body: fill(t.body, vars, lang) }
}

const westernDigits = (s: string) => s
  .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
  .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))

/**
 * A date or time in the PATIENT's zone, in the reader's language: Arabic month
 * names, Gregorian, 12-hour, Western digits ("2:30 م"), as the app shows them.
 */
export function formatIn(iso: string, tz: string | null | undefined, lang: Lang, part: 'date' | 'time' | 'datetime'): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const locale = lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US'
  const opts: Intl.DateTimeFormatOptions = { timeZone: tz || 'Asia/Riyadh' }
  if (part !== 'time') Object.assign(opts, { day: 'numeric', month: 'long' })
  if (part !== 'date') Object.assign(opts, { hour: 'numeric', minute: '2-digit', hour12: true })
  return westernDigits(new Intl.DateTimeFormat(locale, opts).format(d))
}

/**
 * The words for one row's copy: `params` as stored by the producer (names,
 * and ISO instants under `at` / `lastAt`, formatted here for the reader),
 * plus the patient's name as this reader knows them.
 */
export function varsFor(params: Record<string, unknown>, lang: Lang, patientName?: string | null): NotificationVars {
  const p = params as Record<string, string | undefined>
  const tz = p.tz
  const vars: NotificationVars = {}
  if (patientName) vars.patient = patientName
  if (p.caregiver) vars.caregiver = p.caregiver
  if (p.specialty && SPECIALTY_NAME[p.specialty]) vars.appointment = SPECIALTY_NAME[p.specialty][lang]
  else if (p.appointment) vars.appointment = p.appointment
  if (p.task) vars.task = p.task
  else if (p.taskType) vars.task = TASK_TYPE_NAME[p.taskType]?.[lang] ?? p.taskType
  if (p.at) { vars.date = formatIn(p.at, tz, lang, 'date'); vars.time = formatIn(p.at, tz, lang, 'time') }
  if (p.lastAt) vars.time = formatIn(p.lastAt, tz, lang, 'datetime')
  if (p.count != null) vars.count = String(p.count)
  return vars
}
