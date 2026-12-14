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
//
// V1 Backend & Functional Specification (founder, 5 Dec 2026, docs/v1-spec): its
// EN/AR copy replaces the earlier text below wherever it gives one. A copy the
// spec marks "proposed" is noted as such. Western digits stay (app rule), so the
// spec's "٧ أيام" is written "7 أيام". Audiences the spec dropped keep their old
// copy so earlier rows still read in the in-app history; nothing produces them now.

export type Audience = 'patient' | 'caregiver'
export type Lang = 'en' | 'ar'

export type NotificationKind =
  | 'med_due'                // 01 at the dose time, the individual only (spec 3.1)
  | 'med_unconfirmed'        // 02 +30 min, only if not confirmed
  | 'med_confirmed'          // spec 3.1: a caregiver Regular notice when a dose is confirmed
  | 'band_no_readings'       // 04 24 h without a reliable reading
  | 'band_reconnected'       // 05 readings resumed after a #4
  | 'band_low_battery'       // 06 once at 20 %, again only after 30 % (spec 4.2)
  | 'appt_upcoming'          // 07 24 h before a booked appointment
  | 'appt_upcoming_2h'       // 07 2 h before (spec 4.3)
  | 'appt_book'              // 08 7 days before the target date, while not booked
  | 'appt_book_2d'           // 08 2 days before (spec 4.4)
  | 'booking_update'         // spec 4.4: caregivers, once the individual confirms Booked
  | 'appt_attendance'        // 09 3 h after the appointment, the individual only, Yes / No
  | 'appt_attended'          // spec 4.4: caregivers, the answer was Yes
  | 'appt_not_attended'      // spec 4.4: caregivers, the answer was No
  | 'task_due'               // 10 at the scheduled time, the individual only (spec 4.5)
  | 'task_completed'         // spec 4.5: caregivers, once
  | 'task_incomplete'        // spec 4.5: caregivers, once, 24 h after the time without completion
  | 'monthly_review'         // 11 when the review opens, the individual only
  | 'review_open'            // V1 review 06.02: day 1 of the month, the individual only (test accounts until release)
  | 'review_completed'       // V1 review 13.05: the individual submitted; caregivers, Attention
  | 'review_completed_by_admin' // V1 review 13.05: the Admin Caregiver submitted; the individual and the other caregivers, Attention
  | 'help_request'           // 12 HELP, every eligible caregiver at once (spec 4.1)
  | 'help_reminder'          // spec 4.1: one reminder to all, 5 min later, if nobody answered
  | 'help_acknowledged'      // 13 a caregiver said "I'm responding"
  | 'help_not_acknowledged'  // 14 to the individual, 10 min after, if nobody answered
  | 'caregiver_connected'    // 15 an invitation was redeemed
  | 'caregiver_removed'      // 16 access revoked
  | 'weekly_missed_doses'    // W1 RETIRED (spec 1: no Monday push); kept so old rows still read
  | 'membership_ending'      // M1 30 and 7 days before the membership ends, while renewal is not set up (copy approved 14 Dec 2026, Q23)
  | 'care_update'            // R1 RETIRED (spec 4: changes are in-app only); kept so old rows still read

type Text = { title: string; body: string }
// ar_f: the Arabic when the person acting is a woman (founder, 24 Nov 2026: "Arabic
// grammar must match the gender of the person performing the action"), from patients.gender.
type Pair = Record<Lang, Text> & { ar_f?: Text }

export const NOTIFICATION_COPY: Record<NotificationKind, Partial<Record<Audience, Pair>>> = {
  med_due: {
    patient: {
      en: { title: 'Medication Reminder', body: "It's time for your medication." },
      ar: { title: 'تذكير بالدواء', body: 'حان وقت تناول دوائك.' },
    },
    caregiver: {
      en: { title: 'Medication Reminder', body: "It's time for {patient} to take their medication." },
      ar: { title: 'تذكير بموعد الدواء', body: 'حان موعد دواء {patient}.' },
    },
  },
  med_unconfirmed: {
    patient: {
      en: { title: 'Medication Follow Up', body: "You haven't confirmed taking your medication yet." },
      ar: { title: 'متابعة الدواء', body: 'لم تؤكد تناول دوائك بعد.' },
    },
    caregiver: {
      en: { title: 'Medication Reminder', body: '{patient} has not confirmed taking their scheduled medication.' },
      ar: { title: 'متابعة الدواء', body: 'لم يؤكد {patient} تناول الدواء في موعده.' },
      ar_f: { title: 'متابعة الدواء', body: 'لم تؤكد {patient} تناول الدواء في موعده.' },
    },
  },
  // Spec 3.1, "proposed exact copy".
  med_confirmed: {
    caregiver: {
      en: { title: 'Medication Confirmed', body: '{patient} confirmed taking their medication.' },
      ar: { title: 'تم تأكيد تناول الدواء', body: 'أكد {patient} تناول دوائه.' },
      ar_f: { title: 'تم تأكيد تناول الدواء', body: 'أكدت {patient} تناول دوائها.' },
    },
  },
  band_no_readings: {
    patient: {
      en: { title: 'No Recent Readings', body: 'Please check your wearable connection.' },
      ar: { title: 'لم تصل قراءات جديدة', body: 'يرجى التأكد من اتصال السوار.' },
    },
    caregiver: {
      en: { title: 'No Recent Readings', body: "No new readings have been received from {patient}'s wearable in the last 24 hours." },
      ar: { title: 'لم تصل قراءات جديدة', body: 'لم تصل قراءات جديدة من سوار {patient} خلال آخر 24 ساعة.' },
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
      en: { title: 'Low Battery', body: 'Please charge your wearable.' },
      ar: { title: 'بطارية السوار منخفضة', body: 'يرجى شحن السوار.' },
    },
    caregiver: {
      en: { title: 'Low Battery', body: "{patient}'s wearable battery is low." },
      ar: { title: 'بطارية السوار منخفضة', body: 'بطارية سوار {patient} منخفضة.' },
    },
  },
  appt_upcoming: {
    patient: {
      en: { title: 'Appointment Reminder', body: 'You have a medical appointment tomorrow.' },
      ar: { title: 'تذكير بموعد طبي', body: 'لديك موعد طبي غدا.' },
    },
    caregiver: {
      en: { title: 'Appointment Reminder', body: '{patient} has a medical appointment tomorrow.' },
      ar: { title: 'تذكير بموعد طبي', body: 'لدى {patient} موعد طبي غدا.' },
    },
  },
  appt_upcoming_2h: {
    patient: {
      en: { title: 'Appointment Reminder', body: 'You have a medical appointment in two hours.' },
      ar: { title: 'تذكير بموعد طبي', body: 'لديك موعد طبي بعد ساعتين.' },
    },
    caregiver: {
      en: { title: 'Appointment Reminder', body: '{patient} has a medical appointment in two hours.' },
      ar: { title: 'تذكير بموعد طبي', body: 'لدى {patient} موعد طبي بعد ساعتين.' },
    },
  },
  appt_book: {
    patient: {
      en: { title: 'Booking Reminder', body: 'You have 7 days remaining until your selected appointment booking date.' },
      ar: { title: 'تذكير بحجز موعد', body: 'تبقى 7 أيام على التاريخ المحدد لحجز موعدك الطبي.' },
    },
    // Caregiver wording is "proposed" in spec 4.4.
    caregiver: {
      en: { title: 'Booking Reminder', body: '{patient} has 7 days remaining until their selected appointment booking date.' },
      ar: { title: 'تذكير بحجز موعد', body: 'تبقى 7 أيام على التاريخ المحدد لحجز الموعد الطبي لدى {patient}.' },
    },
  },
  appt_book_2d: {
    patient: {
      en: { title: 'Booking Reminder', body: 'You have 2 days remaining until your selected appointment booking date.' },
      ar: { title: 'تذكير بحجز موعد', body: 'تبقى يومان على التاريخ المحدد لحجز موعدك الطبي.' },
    },
    caregiver: {
      en: { title: 'Booking Reminder', body: '{patient} has 2 days remaining until their selected appointment booking date.' },
      ar: { title: 'تذكير بحجز موعد', body: 'تبقى يومان على التاريخ المحدد لحجز الموعد الطبي لدى {patient}.' },
    },
  },
  booking_update: {
    caregiver: {
      en: { title: 'Booking Update', body: '{patient} confirmed booking their medical appointment.' },
      ar: { title: 'تحديث حجز الموعد', body: 'أكد {patient} حجز موعده الطبي.' },
      ar_f: { title: 'تحديث حجز الموعد', body: 'أكدت {patient} حجز موعدها الطبي.' },
    },
  },
  appt_attendance: {
    patient: {
      en: { title: 'Appointment Follow Up', body: 'Did you attend your medical appointment?' },
      ar: { title: 'متابعة الموعد الطبي', body: 'هل حضرت موعدك الطبي؟' },
    },
    caregiver: {
      en: { title: 'Appointment Attendance', body: 'Was {patient} able to attend their {appointment} appointment today?' },
      ar: { title: 'تأكيد حضور الموعد', body: 'هل حضر {patient} موعد {appointment} اليوم؟' },
      ar_f: { title: 'تأكيد حضور الموعد', body: 'هل حضرت {patient} موعد {appointment} اليوم؟' },
    },
  },
  appt_attended: {
    caregiver: {
      en: { title: 'Appointment Update', body: '{patient} confirmed attending their medical appointment.' },
      ar: { title: 'تحديث الموعد الطبي', body: 'أكد {patient} حضور موعده الطبي.' },
      ar_f: { title: 'تحديث الموعد الطبي', body: 'أكدت {patient} حضور موعدها الطبي.' },
    },
  },
  appt_not_attended: {
    caregiver: {
      en: { title: 'Appointment Update', body: '{patient} confirmed missing their medical appointment.' },
      ar: { title: 'تحديث الموعد الطبي', body: 'أكد {patient} عدم حضور موعده الطبي.' },
      ar_f: { title: 'تحديث الموعد الطبي', body: 'أكدت {patient} عدم حضور موعدها الطبي.' },
    },
  },
  task_due: {
    patient: {
      en: { title: 'Task Reminder', body: "It's time for your scheduled task." },
      ar: { title: 'تذكير بمهمة', body: 'حان موعد مهمتك.' },
    },
    caregiver: {
      en: { title: 'Task Reminder', body: '{patient} has a scheduled task: {task}.' },
      ar: { title: 'تذكير', body: 'حان وقت {task} الخاص بـ{patient}.' },
    },
  },
  task_completed: {
    caregiver: {
      en: { title: 'Task Completed', body: '{patient} has completed their task.' },
      ar: { title: 'تم إكمال المهمة', body: 'أكمل {patient} مهمته.' },
      ar_f: { title: 'تم إكمال المهمة', body: 'أكملت {patient} مهمتها.' },
    },
  },
  task_incomplete: {
    caregiver: {
      en: { title: 'Incomplete Task', body: '{patient} has not confirmed completing their task.' },
      ar: { title: 'مهمة غير مكتملة', body: 'لم يسجل {patient} إكمال مهمته.' },
      ar_f: { title: 'مهمة غير مكتملة', body: 'لم تسجل {patient} إكمال مهمتها.' },
    },
  },
  monthly_review: {
    patient: {
      en: { title: "It's time for your monthly health review", body: 'Take a few minutes to check in on your health.' },
      ar: { title: 'حان وقت مراجعتك الصحية الشهرية', body: 'خصص بضع دقائق للاطمئنان على صحتك.' },
    },
    caregiver: {
      en: { title: 'Monthly Review Available', body: "{patient}'s monthly review is now available." },
      ar: { title: 'المراجعة الشهرية', body: 'المراجعة الشهرية لـ{patient} متاحة الآن.' },
    },
  },
  // Monthly Health Review V1.0 (docs/v1-spec, configuration ui_strings, verbatim; the
  // placeholders {individual_name} / {caregiver_name} are written {patient} / {caregiver}).
  // A test checks every line against the configuration. Release-blocked: test accounts only.
  // 06.02: one push on day 1, the individual only (PUSH01).
  // PUSH01, founder's addendum G09 (6 Dec 2026).
  review_open: {
    patient: {
      en: { title: "Monthly Health Review", body: "Your monthly health review is now available." },
      ar: { title: "مراجعتك الصحية الشهرية", body: "مراجعتك الصحية لهذا الشهر متاحة الآن." },
    },
  },
  // 13.05, the individual submitted: every authorized caregiver (Attention).
  review_completed: {
    caregiver: {
      en: { title: "Monthly Health Review Results", body: "{patient} has completed their monthly health review. You can now view the results and recommendations." },
      ar: { title: "نتائج المراجعة الصحية الشهرية", body: "تم إكمال المراجعة الصحية الشهرية لـ {patient}. يمكنك الاطلاع على النتائج والتوصيات." },
    },
  },
  // 13.05, the Admin Caregiver submitted: the individual, and every other authorized
  // caregiver with the submitter's name and role (CG_COMPLETED_BY on its own line).
  review_completed_by_admin: {
    patient: {
      en: { title: "Monthly Health Review Results", body: "Your Admin Caregiver has completed your monthly health review. You can now view your results." },
      ar: { title: "نتائج المراجعة الصحية الشهرية", body: "أكمل مقدم الرعاية الرئيسي مراجعتك الصحية الشهرية. يمكنك الآن الاطلاع على النتائج." },
    },
    caregiver: {
      en: { title: "Monthly Health Review Results", body: "{patient}'s monthly health review has been completed." + '\n' + "Completed by: {caregiver} (Admin Caregiver)" },
      ar: { title: "نتائج المراجعة الصحية الشهرية", body: "تم إكمال المراجعة الصحية الشهرية لـ {patient}." + '\n' + "تمت الإجابة بواسطة: {caregiver} (مقدم الرعاية الرئيسي)" },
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
  // Spec 4.1, "proposed exact copy": the title matches the approved first notice.
  help_reminder: {
    caregiver: {
      en: { title: 'Help Requested', body: '{patient} is still waiting for a response.' },
      ar: { title: 'طلب مساعدة', body: 'لا يزال {patient} بانتظار الاستجابة.' },
      ar_f: { title: 'طلب مساعدة', body: 'لا تزال {patient} بانتظار الاستجابة.' },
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
      en: { title: 'No Response Yet', body: 'None of your caregivers have responded to your HELP request. If you need emergency assistance, call 997.' },
      ar: { title: 'لم يستجب أحد حتى الآن', body: 'لم يستجب أي من مقدمي الرعاية لطلب المساعدة. إذا كنت بحاجة إلى مساعدة طارئة، اتصل بالإسعاف على الرقم 997.' },
    },
  },
  caregiver_connected: {
    patient: {
      en: { title: 'Caregiver Connected', body: '{caregiver} has accepted your invitation and is now connected to your account.' },
      ar: { title: 'تم ربط المرافق بحسابك', body: 'قبل {caregiver} دعوتك، وتم ربط حسابه بحسابك بنجاح.' },
    },
  },
  // DRAFT (25 Nov 2026): awaiting the founder's approval of the wording ("If they say set up
  // later, before the subscription ends we send notification"). The Individual only.
  // Founder's approved wording (14 Dec 2026, Q23): {days} is "30 days" / "7 days" (varsFor).
  membership_ending: {
    patient: {
      en: { title: 'Subscription Reminder', body: 'Your PREVELET subscription expires in {days}.' },
      ar: { title: 'تذكير بتجديد الاشتراك', body: 'ينتهي اشتراكك في بريڤيلت بعد {days}.' },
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
  // Not offered since spec 4.3 (Yes / No only); kept for older app builds.
  rescheduled: { en: 'Rescheduled', ar: 'تم تغيير الموعد' },
}

/** Push action categories (the app registers them; the server names them). */
/**
 * Notices in the Attention class (V1 review 13.05: ATTENTION_NEEDED, #F59E0B, "not ordinary"):
 * a caregiver's copy always pushes, like help, instead of waiting for "Also send these to my phone".
 */
export const ATTENTION_KINDS: ReadonlySet<string> = new Set<NotificationKind>(['review_completed', 'review_completed_by_admin'])

export const NOTIFICATION_CATEGORY: Partial<Record<NotificationKind, string>> = {
  help_request: 'help_request',
  help_reminder: 'help_request',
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
  neurology: { en: 'Neurology', ar: 'الأمراض العصبية' },
  pulmonology: { en: 'Pulmonology', ar: 'الأمراض الصدرية' },
  gastroenterology: { en: 'Gastroenterology', ar: 'أمراض الجهاز الهضمي' },
  rheumatology: { en: 'Rheumatology', ar: 'الروماتيزم' },
  dermatology: { en: 'Dermatology', ar: 'الأمراض الجلدية' },
  orthopedics: { en: 'Orthopedics', ar: 'جراحة العظام' },
  urology: { en: 'Urology', ar: 'المسالك البولية' },
  ent: { en: 'Ear, Nose and Throat (ENT)', ar: 'الأنف والأذن والحنجرة' },
  psychiatry: { en: 'Psychiatry', ar: 'الطب النفسي' },
  psychology: { en: 'Psychology', ar: 'علم النفس' },
  geriatrics: { en: 'Geriatrics', ar: 'طب المسنين' },
  obstetrics_gynecology: { en: 'Obstetrics and Gynecology', ar: 'النساء والولادة' },
  oncology: { en: 'Oncology', ar: 'الأورام' },
  hematology: { en: 'Hematology', ar: 'أمراض الدم' },
  infectious_disease: { en: 'Infectious Diseases', ar: 'الأمراض المعدية' },
  allergy_immunology: { en: 'Allergy and Immunology', ar: 'الحساسية والمناعة' },
  general_surgery: { en: 'General Surgery', ar: 'الجراحة العامة' },
  vascular_surgery: { en: 'Vascular Surgery', ar: 'جراحة الأوعية الدموية' },
  cardiac_surgery: { en: 'Cardiac Surgery', ar: 'جراحة القلب' },
  neurosurgery: { en: 'Neurosurgery', ar: 'جراحة المخ والأعصاب' },
  plastic_surgery: { en: 'Plastic Surgery', ar: 'جراحة التجميل' },
  physical_therapy: { en: 'Physical Therapy', ar: 'العلاج الطبيعي' },
  nutrition: { en: 'Clinical Nutrition', ar: 'التغذية العلاجية' },
  diabetes_education: { en: 'Diabetes Education', ar: 'التثقيف السكري' },
  pain_medicine: { en: 'Pain Management', ar: 'علاج الألم' },
  sleep_medicine: { en: 'Sleep Medicine', ar: 'طب النوم' },
  audiology: { en: 'Audiology (Hearing)', ar: 'السمعيات' },
  optometry: { en: 'Optometry (Eye Test)', ar: 'فحص النظر' },
  wound_care: { en: 'Wound Care', ar: 'العناية بالجروح' },
  podiatry: { en: 'Foot Care (Podiatry)', ar: 'العناية بالقدم' },
  radiology: { en: 'Radiology (Imaging)', ar: 'الأشعة' },
  laboratory: { en: 'Laboratory Tests', ar: 'المختبر' },
  emergency_medicine: { en: 'Emergency Medicine', ar: 'طب الطوارئ' },
  home_care: { en: 'Home Care', ar: 'الرعاية المنزلية' },
  pharmacy: { en: 'Pharmacy', ar: 'الصيدلية' },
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
export type NotificationVars = Partial<Record<'patient' | 'caregiver' | 'appointment' | 'task' | 'date' | 'time' | 'count' | 'days', string>>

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
  // A count of days in words: Arabic counts 3-10 with أيام and 11+ with يوما (Q23: 30 يوما, 7 أيام).
  if (p.days != null) {
    const n = Number(p.days)
    vars.days = lang === 'ar' ? `${n} ${n >= 3 && n <= 10 ? 'أيام' : 'يوما'}` : `${n} days`
  }
  return vars
}
