/**
 * Strings for the "checkin" area — Check-in tab — Daily Check-in and Monthly Health Review.
 * English and Arabic, key for key. Keys are "ci.<name>"; read them with
 * t('ci.<name>') from lib/i18n. Placeholders in {braces} are filled by
 * t(key, { name: value }).
 *
 * Copy follows the Language & Personality reference (10 Oct 2026): calm,
 * concise English; clear, simple formal Arabic in product and clinical
 * content; light Saudi warmth only in greetings and earned encouragement.
 *
 * Approved copy-library strings (docs/individual-experience-v1.md §11) are
 * verbatim: dailyTitle, monthlyTitle, q_feeling, q_energy, q_unusual, saved,
 * monthlyReady, monthlyIntro, outcome_no_concerns, lowPattern, and the
 * English of outcome_consult.
 *
 * ⚠️ The monthly question bank (mq_*) and its answers, outcome_watch and the
 * Arabic of outcome_consult are PROVISIONAL Arabic — final wording is pending
 * the File 06 localization table. The English mq_* text must match `en` /
 * `enExamples` in lib/checkin/monthlyBank.ts (a unit test checks it).
 *
 * Pure data: no imports, so unit tests can read it under node.
 */
export const en: Record<string, string> = {
  // ── Landing ──
  'ci.title': 'Check-in',
  'ci.dailyTitle': 'Daily Check-in',
  'ci.dailyIntro': 'How are you today? A quick check-in helps us understand your patterns.',
  'ci.dailyDuration': 'Three short questions, about 30 seconds.',
  'ci.dailyStart': 'Start Check-in',
  'ci.saved': 'Check-in saved.',
  'ci.dailyDoneBody': 'Your next check-in opens tomorrow.',
  'ci.monthlyTitle': 'Monthly Health Review',
  'ci.monthlyReady': 'Your monthly review is ready.',
  'ci.monthlyDuration': 'A few short questions about the past month.',
  'ci.monthlyStart': 'Start Review',
  'ci.monthlyNext': 'Next Review: {date}',
  'ci.monthlyLockedBody': 'It opens on this date. There is nothing you need to do until then.',
  'ci.locked': 'Locked',
  'ci.completed': 'Completed',
  'ci.lowPattern': 'You have reported lower energy and wellbeing over recent days. If this continues or affects daily life, consider a family medicine review.',
  'ci.reminderToggle': 'Daily Check-in Reminder',
  'ci.reminderToggleHint': "One gentle reminder at {time} if you haven't checked in that day.",
  'ci.reminderPushOff': 'Notifications are turned off in your settings.',
  'ci.reminderDailyBody': 'How are you today? Your check-in takes about 30 seconds.',
  'ci.loading': 'Loading…',
  'ci.loadFailed': "We couldn't load your check-ins. Please try again.",
  'ci.tryAgain': 'Try Again',
  'ci.noCheckinNeeded': 'No check-in needed',
  'ci.noCheckinNeededBody': "We keep an eye on things for you automatically — through your Prevelet watch and your caregiver. There's nothing you need to do here today.",

  // ── Daily Check-in ──
  'ci.q_feeling': 'How have you been feeling today?',
  'ci.q_energy': 'How was your energy today?',
  'ci.q_unusual': 'Have you noticed anything unusual about your health today?',
  'ci.q_unusualObserved': "Have you noticed anything unusual about {name}'s health today?",
  'ci.a_feeling_good': 'Good',
  'ci.a_feeling_okay': 'Okay',
  'ci.a_feeling_not_great': 'Not great',
  'ci.a_energy_high': 'High',
  'ci.a_energy_moderate': 'Moderate',
  'ci.a_energy_low': 'Low',
  'ci.a_unusual_no': 'No, nothing unusual',
  'ci.a_unusual_yes_note': 'Yes, I would like to add a note',
  'ci.a_unusual_skip': 'Prefer to skip',
  'ci.stepOf': 'Question {current} of {total}',
  'ci.examples': '({text})',
  'ci.next': 'Next',
  'ci.previous': 'Previous question',
  'ci.saveCheckin': 'Submit Answers',
  // ---- Caregiver helping (File 02 §11) ----
  'ci.helpTitle': 'Helping {name} with today\'s check-in',
  'ci.helpBody': 'Only answer what you know. Your answers are saved as yours.',
  'ci.helpTold': '{name} told me these answers',
  'ci.helpObserved': 'I\'m reporting what I observed',
  'ci.helpSomeone': 'them',
  'ci.helpRelay': 'Ask {name} — enter what they tell you',
  'ci.finish': 'Finish',
  'ci.done': 'Done',
  'ci.noteLabel': 'Your note (optional)',
  'ci.notePlaceholder': 'What have you noticed?',
  'ci.safety': 'If you have severe symptoms such as chest pain, trouble breathing or fainting, call 997.',
  'ci.callNumber': 'Call {number}',
  'ci.savedThanks': 'Thank you — see you tomorrow.',
  'ci.saveFailed': "We couldn't save your answers. Check your connection and try again.",

  // ── Monthly Health Review ──
  'ci.monthlyIntro': 'Has anything changed since last month?',
  'ci.pastMonth': 'In the past month',
  'ci.a_no': 'No',
  'ci.a_sometimes': 'Sometimes',
  'ci.a_often': 'Often',
  'ci.a_good': 'Good',
  'ci.a_fair': 'Fair',
  'ci.a_poor': 'Poor',
  'ci.a_yes': 'Yes',
  'ci.monthlyNoteLabel': 'Add a short note (optional)',
  'ci.monthlyNotePlaceholder': 'What has changed?',
  'ci.monthlyCompleteTitle': 'Your monthly review is complete',
  'ci.outcome_no_concerns': "No significant concerns were reported in this month's review. See you next month!",
  'ci.outcome_watch': "Thank you. We'll look at how things change next month.",
  'ci.outcome_consult': "You've reported ongoing difficulties over recent reviews. Consider discussing these with your doctor.",
  'ci.monthlyAlready': "This month's review is already saved.",

  // Core questions (File 04 p.15)
  'ci.mq_G1': 'How would you describe your health over the past month?',
  'ci.mq_G2': 'Have you had difficulty carrying out your usual daily activities?',
  'ci.mq_G3': 'How has your sleep been over the past month?',
  'ci.mq_G4': 'Have you experienced any new or worsening symptoms this month?',
  'ci.mq_G5': 'Is there anything about your health you would like to discuss with a healthcare professional?',
  // Diabetes
  'ci.mq_DM1': 'Low blood sugar symptoms?',
  'ci.mq_DM1_ex': 'shaking, sweating, dizziness, sudden hunger',
  'ci.mq_DM2': 'Difficulty keeping glucose in your personal target range?',
  'ci.mq_DM3': 'Has diabetes management affected daily activities?',
  // Hypertension
  'ci.mq_HTN1': 'BP readings higher than usual/personal target?',
  'ci.mq_HTN2': 'Difficulty following BP medication or clinician plan?',
  'ci.mq_HTN3': 'New/unusual symptoms?',
  'ci.mq_HTN3_ex': 'headache, dizziness, blurred vision',
  // Heart disease
  'ci.mq_HD1': 'Breathlessness during normal activities?',
  'ci.mq_HD2': 'Swelling of feet or legs?',
  'ci.mq_HD3': 'Daily activities harder than previously?',
  'ci.mq_HD3_ex': 'walking, climbing stairs',
  // Cancer
  'ci.mq_CA1': 'New or worsening symptoms?',
  'ci.mq_CA1_ex': 'pain, nausea, appetite loss',
  'ci.mq_CA2': 'Suspected treatment-related effects?',
  'ci.mq_CA2_ex': 'fatigue, nausea, skin change',
  'ci.mq_CA3': 'Difficulty with usual activities?',
  // Chronic kidney disease
  'ci.mq_CKD1': 'Unusual swelling?',
  'ci.mq_CKD1_ex': 'feet, legs, face',
  'ci.mq_CKD2': 'Changes in urine?',
  'ci.mq_CKD2_ex': 'amount, color, smell, foam',
  'ci.mq_CKD3': 'Difficulty following kidney treatment plan?',
  // Asthma / COPD
  'ci.mq_RSP1': 'Daytime breathing difficulty?',
  'ci.mq_RSP1_ex': 'shortness of breath, wheezing',
  'ci.mq_RSP2': 'Breathing symptoms disturbing sleep?',
  'ci.mq_RSP2_ex': 'cough/waking breathlessness',
  'ci.mq_RSP3': 'Rescue inhaler used more than usual?',
  // Thyroid disorders
  'ci.mq_THY1': 'More tired than usual?',
  'ci.mq_THY1_ex': 'persistent despite rest',
  'ci.mq_THY2': 'Unusual weight change?',
  'ci.mq_THY2_ex': 'without known lifestyle changes',
  'ci.mq_THY3': 'Increased sensitivity to heat or cold?',
}

export const ar: Record<string, string> = {
  // ── Landing ──
  'ci.title': 'الاطمئنان',
  'ci.dailyTitle': 'الاطمئنان اليومي',
  'ci.dailyIntro': 'كيف حالك اليوم؟ يساعدنا الاطمئنان السريع على فهم أنماطك الصحية.',
  'ci.dailyDuration': 'ثلاثة أسئلة قصيرة، نحو 30 ثانية.',
  'ci.dailyStart': 'ابدأ الاطمئنان',
  'ci.saved': 'تم حفظ إجاباتك.',
  'ci.dailyDoneBody': 'يُتاح الاطمئنان التالي غدًا.',
  'ci.monthlyTitle': 'المراجعة الصحية الشهرية',
  'ci.monthlyReady': 'مراجعتك الصحية الشهرية جاهزة.',
  'ci.monthlyDuration': 'بضعة أسئلة قصيرة عن الشهر الماضي.',
  'ci.monthlyStart': 'بدء المراجعة',
  'ci.monthlyNext': 'المراجعة القادمة: {date}',
  'ci.monthlyLockedBody': 'تُتاح المراجعة في هذا التاريخ، ولا يلزمك فعل شيء حتى ذلك الحين.',
  'ci.locked': 'مقفلة',
  'ci.completed': 'مكتملة',
  'ci.lowPattern': 'لاحظنا أنك سجّلت انخفاضًا في مستوى نشاطك وشعورك العام خلال الأيام الماضية. إذا استمر هذا الشعور أو بدأ يؤثر على حياتك اليومية، ننصحك بمراجعة طبيب الأسرة لتقييم الأسباب وتحديد ما إذا كنت بحاجة إلى دعم إضافي.',
  'ci.reminderToggle': 'تذكير الاطمئنان اليومي',
  'ci.reminderToggleHint': 'تذكير لطيف واحد الساعة {time} إذا لم تُكمل الاطمئنان في ذلك اليوم.',
  'ci.reminderPushOff': 'الإشعارات متوقفة في إعداداتك.',
  'ci.reminderDailyBody': 'كيف حالك اليوم؟ يستغرق الاطمئنان نحو 30 ثانية.',
  'ci.loading': 'جارٍ التحميل…',
  'ci.loadFailed': 'تعذّر تحميل بيانات الاطمئنان. يُرجى المحاولة مرة أخرى.',
  'ci.tryAgain': 'إعادة المحاولة',
  'ci.noCheckinNeeded': 'لا حاجة إلى الاطمئنان',
  'ci.noCheckinNeededBody': 'نتابع حالتك تلقائيًا من خلال ساعة بريڤيلت ومقدّم الرعاية. لا يوجد ما يلزمك فعله هنا اليوم.',

  // ── Daily Check-in ──
  'ci.q_feeling': 'كيف كان شعورك اليوم؟',
  'ci.q_energy': 'كيف كان مستوى نشاطك اليوم؟',
  'ci.q_unusual': 'هل لاحظت أي أعراض صحية غير معتادة اليوم؟',
  'ci.q_unusualObserved': 'هل لاحظت أي أعراض صحية غير معتادة على {name} اليوم؟',
  'ci.a_feeling_good': 'جيد',
  'ci.a_feeling_okay': 'لا بأس',
  'ci.a_feeling_not_great': 'لست على ما يرام',
  'ci.a_energy_high': 'مرتفع',
  'ci.a_energy_moderate': 'متوسط',
  'ci.a_energy_low': 'منخفض',
  'ci.a_unusual_no': 'لا، لا يوجد شيء غير معتاد',
  'ci.a_unusual_yes_note': 'نعم، أودّ إضافة ملاحظة',
  'ci.a_unusual_skip': 'أفضّل التخطي',
  'ci.stepOf': 'السؤال {current} من {total}',
  'ci.examples': '({text})',
  'ci.next': 'التالي',
  'ci.previous': 'السؤال السابق',
  'ci.saveCheckin': 'إرسال الإجابات',
  'ci.helpTitle': 'مساعدة {name} في اطمئنان اليوم',
  'ci.helpBody': 'أجب فقط عمّا تعرفه. تُحفظ الإجابات باسمك.',
  'ci.helpTold': 'إجابات {name} كما سمعتها',
  'ci.helpObserved': 'أنقل ما لاحظته بنفسي',
  'ci.helpSomeone': 'من ترعاه',
  'ci.helpRelay': 'إدخال إجابات {name}',
  'ci.finish': 'إنهاء',
  'ci.done': 'تم',
  'ci.noteLabel': 'ملاحظتك (اختياري)',
  'ci.notePlaceholder': 'ما الذي لاحظته؟',
  'ci.safety': 'إذا كانت لديك أعراض شديدة مثل ألم في الصدر أو صعوبة في التنفس أو إغماء، اتصل بـ 997.',
  'ci.callNumber': 'اتصل بـ {number}',
  'ci.savedThanks': 'شكرًا لك، نلقاك غدًا.',
  'ci.saveFailed': 'تعذّر حفظ إجاباتك. تحقّق من الاتصال وحاول مرة أخرى.',

  // ── Monthly Health Review ──
  'ci.monthlyIntro': 'هل طرأ أي تغيير منذ الشهر الماضي؟',
  'ci.pastMonth': 'خلال الشهر الماضي',
  'ci.a_no': 'لا',
  'ci.a_sometimes': 'أحيانًا',
  'ci.a_often': 'غالبًا',
  'ci.a_good': 'جيد',
  'ci.a_fair': 'متوسط',
  'ci.a_poor': 'غير جيد',
  'ci.a_yes': 'نعم',
  'ci.monthlyNoteLabel': 'أضف ملاحظة قصيرة (اختياري)',
  'ci.monthlyNotePlaceholder': 'ما الذي تغيّر؟',
  'ci.monthlyCompleteTitle': 'اكتملت مراجعتك الصحية الشهرية',
  'ci.outcome_no_concerns': 'لم نُسجّل أي مؤشرات تستدعي المتابعة بناءً على إجاباتك. نلقاك الشهر الجاي!',
  // Provisional Arabic (pending File 06).
  'ci.outcome_watch': 'شكرًا لك. سنتابع أي تغيّر في مراجعة الشهر القادم.',
  'ci.outcome_consult': 'أشرت إلى صعوبات مستمرة خلال المراجعات الأخيرة. ننصحك بمناقشتها مع طبيبك.',
  'ci.monthlyAlready': 'تم حفظ مراجعة هذا الشهر مسبقًا.',

  // Question bank — PROVISIONAL Arabic, pending the File 06 localization table.
  'ci.mq_G1': 'كيف تصف صحتك خلال الشهر الماضي؟',
  'ci.mq_G2': 'هل واجهت صعوبة في القيام بأنشطتك اليومية المعتادة؟',
  'ci.mq_G3': 'كيف كان نومك خلال الشهر الماضي؟',
  'ci.mq_G4': 'هل ظهرت لديك أعراض جديدة أو ازدادت أعراض سابقة سوءًا هذا الشهر؟',
  'ci.mq_G5': 'هل هناك ما تودّ مناقشته بشأن صحتك مع أحد المختصين الصحيين؟',
  // السكري
  'ci.mq_DM1': 'هل شعرت بأعراض انخفاض السكر في الدم؟',
  'ci.mq_DM1_ex': 'رجفة، تعرّق، دوخة، جوع مفاجئ',
  'ci.mq_DM2': 'هل واجهت صعوبة في إبقاء مستوى السكر ضمن نطاقك المستهدف؟',
  'ci.mq_DM3': 'هل أثّرت إدارة السكري على أنشطتك اليومية؟',
  // ارتفاع ضغط الدم
  'ci.mq_HTN1': 'هل كانت قراءات ضغط الدم أعلى من المعتاد أو من هدفك الشخصي؟',
  'ci.mq_HTN2': 'هل واجهت صعوبة في الالتزام بأدوية الضغط أو بخطة الطبيب؟',
  'ci.mq_HTN3': 'هل ظهرت لديك أعراض جديدة أو غير معتادة؟',
  'ci.mq_HTN3_ex': 'صداع، دوخة، تشوّش في الرؤية',
  // أمراض القلب
  'ci.mq_HD1': 'هل شعرت بضيق في التنفس أثناء أنشطتك المعتادة؟',
  'ci.mq_HD2': 'هل لاحظت تورّمًا في القدمين أو الساقين؟',
  'ci.mq_HD3': 'هل أصبحت أنشطتك اليومية أصعب من السابق؟',
  'ci.mq_HD3_ex': 'المشي، صعود الدرج',
  // السرطان
  'ci.mq_CA1': 'هل ظهرت لديك أعراض جديدة أو ازدادت سوءًا؟',
  'ci.mq_CA1_ex': 'ألم، غثيان، فقدان الشهية',
  'ci.mq_CA2': 'هل لاحظت آثارًا يُحتمل أنها مرتبطة بالعلاج؟',
  'ci.mq_CA2_ex': 'إرهاق، غثيان، تغيّرات في الجلد',
  'ci.mq_CA3': 'هل واجهت صعوبة في أنشطتك المعتادة؟',
  // أمراض الكلى المزمنة
  'ci.mq_CKD1': 'هل لاحظت تورّمًا غير معتاد؟',
  'ci.mq_CKD1_ex': 'القدمان، الساقان، الوجه',
  'ci.mq_CKD2': 'هل لاحظت تغيّرات في البول؟',
  'ci.mq_CKD2_ex': 'الكمية، اللون، الرائحة، الرغوة',
  'ci.mq_CKD3': 'هل واجهت صعوبة في الالتزام بخطة علاج الكلى؟',
  // الربو / الانسداد الرئوي المزمن
  'ci.mq_RSP1': 'هل واجهت صعوبة في التنفس خلال النهار؟',
  'ci.mq_RSP1_ex': 'ضيق في التنفس، أزيز في الصدر',
  'ci.mq_RSP2': 'هل أثّرت أعراض التنفس على نومك؟',
  'ci.mq_RSP2_ex': 'سعال، أو الاستيقاظ بسبب ضيق التنفس',
  'ci.mq_RSP3': 'هل استخدمت بخاخ الإسعاف أكثر من المعتاد؟',
  // اضطرابات الغدة الدرقية
  'ci.mq_THY1': 'هل شعرت بتعب أكثر من المعتاد؟',
  'ci.mq_THY1_ex': 'تعب مستمر رغم الراحة',
  'ci.mq_THY2': 'هل لاحظت تغيّرًا غير معتاد في وزنك؟',
  'ci.mq_THY2_ex': 'دون تغيّر معروف في نمط حياتك',
  'ci.mq_THY3': 'هل أصبحت أكثر حساسية للحر أو البرد؟',
}
