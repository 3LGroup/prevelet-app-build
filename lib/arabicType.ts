/**
 * The Arabic typeface: Noto Sans Arabic, chosen on 16 Nov 2026 over IBM Plex Sans
 * Arabic, which read as crowded (Nov 2026 item 9 had named Plex). Medium for headings,
 * Regular for body text and descriptions, Semibold for important values and buttons.
 * Nothing goes heavier: the file asks to avoid overly bold type.
 *
 * Each weight is its own named font, and a named font ignores fontWeight (or fakes
 * it), so the weight has to choose the font. Pure, so it can be tested without React
 * Native; components/ui/Text.tsx applies it.
 */
export const ARABIC_FACE = {
  regular: 'NotoSansArabic_400Regular',
  medium: 'NotoSansArabic_500Medium',
  semibold: 'NotoSansArabic_600SemiBold',
} as const

export function arabicFaceFor(weight: string | number | null | undefined): string {
  const n = weight === 'bold' ? 700 : Number(weight)
  if (!Number.isFinite(n) || n <= 400) return ARABIC_FACE.regular
  return n < 600 ? ARABIC_FACE.medium : ARABIC_FACE.semibold
}

export const isArabicFace = (family: string | null | undefined) => !!family && family.startsWith('NotoSansArabic_')

/**
 * Arabic needs taller lines than Latin: its marks sit above and below the letters,
 * and a line set for English clips or crowds them. A line under 1.5 × the size is
 * raised to 1.6 ×; text with no line height keeps the font's own, which is roomy.
 */
export function arabicLineHeight(fontSize: number | undefined, lineHeight: number | undefined): number | undefined {
  if (!fontSize || !lineHeight) return lineHeight
  return lineHeight < fontSize * 1.5 ? Math.round(fontSize * 1.6) : lineHeight
}

/** Morning runs from 4 AM until noon; the rest of the day is evening (Nov 2026 item 8). */
export const arabicGreetingKey = (hour: number) => (hour >= 4 && hour < 12 ? 'ind.greetMorning' : 'ind.greetEvening')
