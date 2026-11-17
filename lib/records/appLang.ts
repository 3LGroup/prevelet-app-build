/**
 * The lab template rendered in the app's language (Arabic or English). The
 * stored overview and the physician report use labTemplate's ENGLISH instead.
 */
import { t, fmtDate, IS_RTL } from '../i18n'
import { parseDateKey } from '../dates'
import { analyteByCode, type Analyte } from './analytes'
import type { TemplateLang } from './labTemplate'

export function analyteLabel(code: string, fallback: string): string {
  const a: Analyte | undefined = analyteByCode(code)
  if (!a) return fallback
  return IS_RTL ? a.ar : a.en
}

/** "12 March 2026" / "12 مارس 2026". */
export function fmtDay(day: string): string {
  return fmtDate(parseDateKey(day.slice(0, 10)), { day: 'numeric', month: 'long', year: 'numeric' })
}

/** "12 Mar 2026": where a full date has no room, such as a chart axis. */
export function fmtDayShort(day: string): string {
  return fmtDate(parseDateKey(day.slice(0, 10)), { day: 'numeric', month: 'short', year: 'numeric' })
}

function joinList(items: string[], conj: 'and' | 'or'): string {
  if (items.length <= 1) return items.join('')
  const last = items[items.length - 1]
  const head = items.slice(0, -1)
  if (IS_RTL) return `${head.join('، ')} ${conj === 'and' ? `و${last}` : `أو ${last}`}`
  return `${head.join(', ')} ${conj} ${last}`
}

export const APP_LANG: TemplateLang = {
  t,
  date: fmtDay,
  test: (ref) => {
    const a = analyteByCode(ref.code)
    if (!a) return ref.name
    return IS_RTL ? a.arSentence : a.enSentence
  },
  join: joinList,
  specialty: (code) => t(`rec.spec_${code}`),
}
