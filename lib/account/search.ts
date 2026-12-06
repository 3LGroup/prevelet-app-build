/** Case-, diacritic- and alef-form-insensitive text for matching. Pure (no React Native). */
export function normalizeSearch(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')   // Arabic tashkeel + tatweel (written as codes: the app has no diacritics)
    .replace(/[\u0622\u0623\u0625]/g, '\u0627') // alef forms -> plain alef
    .replace(/\u0629/g, '\u0647')               // teh marbuta -> heh
    .replace(/\u0649/g, '\u064A')               // alef maksura -> yeh
    .replace(/[\u2019']/g, '')
    .trim()
}
