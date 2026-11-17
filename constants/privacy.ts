/**
 * PDPL-aligned privacy texts, shared by onboarding consent, the patient
 * Profile privacy screen, and the caregiver Settings privacy screen.
 * Version bumps require re-consent (stored in consents with this version).
 */
import { IS_RTL } from '../lib/locale'

export const PRIVACY_POLICY_VERSION = 'v1'

// Each text has an English and an Arabic version with the same content, so
// one consent version covers both. The Arabic is a faithful translation;
// have it legally reviewed alongside the English before a policy change.

const CONSENT_SUMMARY_EN =
  'Prevelet collects sensitive health data: vitals from your device (heart rate, blood pressure, ' +
  'oxygen, temperature, sleep, activity), blood glucose, medications, check-ins, and your ' +
  'location if a fall is detected. We process it to monitor health, alert your chosen care ' +
  'team in emergencies, and show trends to you and your linked caregivers. We do not sell ' +
  'your data. You can withdraw consent and delete your data at any time.'

const PRIVACY_POLICY_EN = `Prevelet Privacy Policy (${PRIVACY_POLICY_VERSION})

WHAT WE COLLECT
Account details (name, email, role, insurance selection), device vitals (heart rate, blood pressure, blood oxygen, temperature, sleep, activity, falls), blood glucose readings, medications and adherence, check-in answers, wellbeing entries, and location only when a fall or SOS is triggered.

WHY WE PROCESS IT
To monitor health and detect deterioration, alert your linked caregivers and emergency contacts, show history and insights, and improve care quality. Processing of health data is based on your explicit consent, which you may withdraw at any time in Settings.

STORAGE AND SECURITY
Data is stored with our cloud database provider (Supabase) with encryption in transit and at rest. Access is restricted by row-level security so only you and the caregivers you link can see your data.

RETENTION
Data is kept while your account is active. If you delete your account or withdraw consent, your personal data is deleted within 30 days, except where a legal obligation requires longer retention.

SHARING
Your data is visible to the caregivers linked to your account and, during an emergency, to your emergency contact. Anonymized, aggregated data may be used for research only if you opt in. We never sell personal data.

YOUR RIGHTS
Under the Saudi Personal Data Protection Law (PDPL) you may request access to, correction of, or deletion of your data, and you may withdraw consent at any time. Contact privacy@prevelet.app for any request; we respond within 30 days.`


const CONSENT_SUMMARY_AR =
  'يجمع بريڤيلت بيانات صحية حساسة: العلامات الحيوية من جهازك (نبض القلب، ضغط الدم، ' +
  'نسبة الأكسجين، درجة الحرارة، النوم، النشاط)، وسكر الدم، والأدوية، وإجابات المتابعة اليومية، ' +
  'وموقعك إذا رُصد سقوط. نعالج هذه البيانات لمتابعة صحتك، وتنبيه فريق الرعاية الذي تختاره ' +
  'في حالات الطوارئ، وعرض التغيّرات لك وللمرافقين المرتبطين بحسابك. لا نبيع بياناتك. ' +
  'يمكنك سحب موافقتك وحذف بياناتك في أي وقت.'

const PRIVACY_POLICY_AR = `سياسة الخصوصية في بريڤيلت (${PRIVACY_POLICY_VERSION})

البيانات التي نجمعها
بيانات الحساب (الاسم، البريد الإلكتروني، الدور، شركة التأمين المختارة)، والعلامات الحيوية من الجهاز (نبض القلب، ضغط الدم، نسبة الأكسجين في الدم، درجة الحرارة، النوم، النشاط، حالات السقوط)، وقراءات سكر الدم، والأدوية ومدى الالتزام بها، وإجابات المتابعة اليومية، وتسجيلات الحالة العامة، والموقع فقط عند رصد سقوط أو الضغط على زر الطوارئ.

لماذا نعالجها
لمتابعة الصحة ورصد أي تدهور، وتنبيه المرافقين المرتبطين بحسابك وجهات الاتصال في حالات الطوارئ، وعرض السجل والملاحظات، وتحسين جودة الرعاية. تستند معالجة البيانات الصحية إلى موافقتك الصريحة، ويمكنك سحبها في أي وقت من الإعدادات.

التخزين والأمان
تُخزَّن البيانات لدى مزوّد قاعدة البيانات السحابية (Supabase) مع التشفير أثناء النقل وأثناء التخزين. ويُقيَّد الوصول بحيث لا يرى بياناتك إلا أنت والمرافقون الذين تربطهم بحسابك.

مدة الاحتفاظ
نحتفظ بالبيانات ما دام حسابك نشطًا. إذا حذفت حسابك أو سحبت موافقتك، تُحذف بياناتك الشخصية خلال 30 يومًا، إلا إذا تطلّب التزام نظامي الاحتفاظ بها مدة أطول.

المشاركة
تظهر بياناتك للمرافقين المرتبطين بحسابك، ولجهة اتصالك في حالات الطوارئ أثناء الطارئ. وقد تُستخدم بيانات مجهولة الهوية ومجمّعة لأغراض البحث فقط إذا وافقت على ذلك. ولا نبيع البيانات الشخصية أبدًا.

حقوقك
وفق نظام حماية البيانات الشخصية في المملكة العربية السعودية، يحق لك طلب الاطلاع على بياناتك أو تصحيحها أو حذفها، ويمكنك سحب موافقتك في أي وقت. تواصل معنا عبر privacy@prevelet.app لأي طلب، ونرد خلال 30 يومًا.`

/** The consent summary in the app language. */
export const CONSENT_SUMMARY = IS_RTL ? CONSENT_SUMMARY_AR : CONSENT_SUMMARY_EN
/** The full privacy policy in the app language. */
export const PRIVACY_POLICY = IS_RTL ? PRIVACY_POLICY_AR : PRIVACY_POLICY_EN
