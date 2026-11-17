/**
 * Strings for Choose Your Plan (Nov 2026 item 11). English and Arabic, key for key.
 * Read with t('plan.<name>'). Plan names and features come from the plan's own row.
 */
export const en: Record<string, string> = {
  'plan.title': 'Choose your plan',
  'plan.subtitle': 'See what each plan includes.',
  'plan.included': 'Included with your device',
  'plan.activate': 'Activate included plan',
  'plan.notEligible': "This account can't use the included plan yet.",
  'plan.failed': "Couldn't activate the plan. Please try again.",
  'plan.notAvailable': "Payment isn't available yet.",
  'plan.later': 'Decide later',
  'plan.perMonth': '{price} {currency} a month',
  'plan.perYear': '{price} {currency} a year',
  'plan.price': '{price} {currency}',
}

export const ar: Record<string, string> = {
  'plan.title': 'اختر خطتك',
  'plan.subtitle': 'اطّلع على ما تتضمنه كل خطة.',
  'plan.included': 'مشمولة مع جهازك',
  'plan.activate': 'تفعيل الخطة المشمولة',
  'plan.notEligible': 'لا يمكن لهذا الحساب استخدام الخطة المشمولة حاليًا.',
  'plan.failed': 'تعذّر تفعيل الخطة. يرجى المحاولة مرة أخرى.',
  'plan.notAvailable': 'الدفع غير متاح حاليًا.',
  'plan.later': 'سأقرر لاحقًا',
  'plan.perMonth': '{price} {currency} شهريًا',
  'plan.perYear': '{price} {currency} سنويًا',
  'plan.price': '{price} {currency}',
}
