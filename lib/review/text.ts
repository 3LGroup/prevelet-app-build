import { LANG } from '../locale'
import type { Pair } from './flow'

/** The server's text in the app's language (the configuration's own EN / AR, 13.03). */
export const textOf = (x: { text_en: string; text_ar: string }) => (LANG === 'ar' ? x.text_ar : x.text_en)
export const pairText = (p: Pair | undefined, fallback: string) => (p ? (LANG === 'ar' ? p.ar : p.en) : fallback)
