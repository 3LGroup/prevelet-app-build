import { IS_RTL } from '../lib/locale'

/**
 * Health-insurance options captured at sign-up (both roles). Slugs are stored
 * in profiles.insurance_provider; 'other' pairs with the free-text field.
 * List covers the major KSA health insurers, per product direction.
 */
// `label` is shown in the app language; the slug is what's stored.
const INSURERS: { slug: string; en: string; ar: string }[] = [
  { slug: 'bupa', en: 'Bupa Arabia', ar: 'بوبا العربية' },
  { slug: 'tawuniya', en: 'Tawuniya', ar: 'التعاونية' },
  { slug: 'medgulf', en: 'MedGulf', ar: 'ميدغلف' },
  { slug: 'alrajhi_takaful', en: 'Al Rajhi Takaful', ar: 'تكافل الراجحي' },
  { slug: 'walaa', en: 'Walaa', ar: 'ولاء' },
  { slug: 'saico', en: 'SAICO', ar: 'سايكو' },
  { slug: 'gig', en: 'GIG Saudi', ar: 'جي آي جي السعودية' },
  { slug: 'malath', en: 'Malath', ar: 'ملاذ' },
  { slug: 'saudi_enaya', en: 'Saudi Enaya', ar: 'عناية السعودية' },
  { slug: 'other', en: 'Other', ar: 'أخرى' },
  { slug: 'none', en: 'No insurance', ar: 'بدون تأمين' },
]

export const KSA_INSURERS: { slug: string; label: string }[] =
  INSURERS.map((i) => ({ slug: i.slug, label: IS_RTL ? i.ar : i.en }))

/** Display label for a stored insurance selection. */
export function insuranceLabel(provider?: string | null, other?: string | null): string {
  if (!provider) return IS_RTL ? 'غير محدد' : 'Not set'
  if (provider === 'other') return other?.trim() ? other.trim() : (IS_RTL ? 'أخرى' : 'Other')
  return KSA_INSURERS.find((i) => i.slug === provider)?.label ?? provider
}
