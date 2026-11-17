/**
 * A clinical alert's title and message in the app language.
 *
 * lib/clinical stays language-free (its tests and the AI forecast function
 * run outside the app), so translation happens here, at display: the title
 * comes from lib/strings/clinical.ts by alert code, the message from the
 * alert's own Arabic text. Anything unknown falls back to the English.
 */
import { t, tCount, IS_RTL, westernDigits } from './i18n'
import { splitReason, reasonLabel } from './alert-reasons'

export function clinicalTitle(a: { code: string; title: string }): string {
  const key = `clinical.title_${a.code}`
  const v = t(key)
  return v === key ? a.title : v
}

export function clinicalMessage(a: { message: string; messageAr?: string }): string {
  // Numbers are always Western digits in the app, Arabic included.
  return IS_RTL && a.messageAr ? westernDigits(a.messageAr) : a.message
}

/**
 * A stored alert reason's message, as saved (English). Clinical alerts are
 * saved as "<code> | <message>"; the code drives de-duplication and titles.
 * Use this for matching on the saved text, never for display.
 */
export function alertMessage(reason: string | null | undefined): string {
  return splitReason(reason).message
}

/**
 * A stored alert reason as a person reads it, in the app language. The saved
 * text is never changed: known shapes are translated here through
 * lib/alert-reasons.ts; a clinical alert with no rule shows its translated
 * title in Arabic; anything else shows as saved, except that the word "patient"
 * reads as "person" (never a generic patient label: UX closure file) and "SOS" as
 * "Help". People never see the code.
 */
export function alertText(reason: string | null | undefined): string {
  const { code, message } = splitReason(reason)
  const label = reasonLabel(message)
  if (label) return label.count != null ? tCount(label.key, label.count, label.params) : t(label.key, label.params)
  if (code && IS_RTL) {
    const key = `clinical.title_${code}`
    const title = t(key)
    if (title !== key) return title
  }
  return message.replace(/\bPatient\b/g, 'Person').replace(/\bpatient\b/g, 'person').replace(/\bSOS\b/g, 'Help')
}
