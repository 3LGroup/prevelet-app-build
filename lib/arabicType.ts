/**
 * The Arabic typeface: IBM Plex Sans Arabic (founder, 14 Dec 2026, Q20, replacing Noto Sans
 * Arabic, chosen 16 Nov). Regular 400 for body, Medium 500 for headings, Semibold 600 for
 * buttons and important values. Nothing goes heavier. English stays Geist.
 *
 * Each weight is its own named font, and a named font ignores fontWeight (or fakes
 * it), so the weight has to choose the font. Pure, so it can be tested without React
 * Native; components/ui/Text.tsx applies it.
 */
export const ARABIC_FACE = {
  regular: 'IBMPlexSansArabic_400Regular',
  medium: 'IBMPlexSansArabic_500Medium',
  semibold: 'IBMPlexSansArabic_600SemiBold',
} as const

export function arabicFaceFor(weight: string | number | null | undefined): string {
  const n = weight === 'bold' ? 700 : Number(weight)
  if (!Number.isFinite(n) || n <= 400) return ARABIC_FACE.regular
  return n < 600 ? ARABIC_FACE.medium : ARABIC_FACE.semibold
}

export const isArabicFace = (family: string | null | undefined) => !!family && family.startsWith('IBMPlexSansArabic_')

/**
 * Arabic needs taller lines than Latin: its marks sit above and below the letters,
 * and a line set for English clips or crowds them. A line under 1.5 × the size is
 * raised to 1.6 ×; text with no line height keeps the font's own, which is roomy.
 */
export function arabicLineHeight(fontSize: number | undefined, lineHeight: number | undefined): number | undefined {
  if (!fontSize || !lineHeight) return lineHeight
  return lineHeight < fontSize * 1.5 ? Math.round(fontSize * 1.6) : lineHeight
}

