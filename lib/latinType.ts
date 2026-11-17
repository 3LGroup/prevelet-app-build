/**
 * The English typeface: Geist (founder's UI handoff, 15 Nov 2026, Typography
 * "English font: Geist"). It replaces the system face for all English app text;
 * iOS system UI we can't style (alerts, native bars, pickers) stays SF Pro.
 *
 * Like the Arabic face, each weight is its own named font and a named font
 * ignores fontWeight (or fakes it), so the weight chooses the font. Pure, so it
 * can be tested without React Native; components/ui/Text.tsx applies it.
 */
export const GEIST_FACE = {
  regular: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  semibold: 'Geist_600SemiBold',
  bold: 'Geist_700Bold',
} as const

export function geistFaceFor(weight: string | number | null | undefined): string {
  const n = weight === 'bold' ? 700 : weight === 'normal' ? 400 : Number(weight)
  if (!Number.isFinite(n) || n <= 400) return GEIST_FACE.regular
  if (n < 600) return GEIST_FACE.medium
  return n < 700 ? GEIST_FACE.semibold : GEIST_FACE.bold
}

export const isGeistFace = (family: string | null | undefined) => !!family && family.startsWith('Geist_')
