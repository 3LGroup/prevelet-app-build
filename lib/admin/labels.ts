/** Words for the portal's values, shared between screens. Saved values stay in English; these translate at display. */
import { t } from '../i18n'
import type { AlertRow, SafetyRow } from './api'

export function safetyOutcome(r: SafetyRow): { level: 'normal' | 'elevated' | 'high'; label: string } {
  if (r.responded_at) return { level: 'normal', label: t('adm.outAnswered') }
  if (r.wearer_response === 'ok') return { level: 'normal', label: t('adm.outCleared') }
  if (r.no_ack) return { level: 'high', label: t('adm.outNoAck') }
  if (r.state === 'resolved') return { level: 'normal', label: t('adm.outResolved') }
  return { level: 'elevated', label: t('adm.outOpen') }
}

export const safetyKind = (r: Pick<SafetyRow, 'kind'>) => (r.kind === 'help' ? t('adm.kHelp') : t('adm.kFall'))

/** A saved key's label, or the key itself in readable form when it has none. */
function labelled(prefix: string, key: string): string {
  const id = `${prefix}${key.replace(/\./g, '_')}`
  const label = t(id)
  return label === id ? key.replace(/[._]/g, ' ') : label
}

export const auditAction = (action: string) => labelled('adm.audit_', action)
export const auditEntity = (entity: string) => labelled('adm.entity_', entity)
export const consentType = (key: string) => labelled('adm.consent_', key)
export const policyType = (key: string) => labelled('adm.policy_', key)
export const privacyType = (key: string) => labelled('adm.privacyType_', key)
export const privacyStatus = (key: string) => labelled('adm.privacyStatus_', key)

export const alertKind = (kind: string) => (kind === 'help' ? t('adm.kHelp') : kind === 'fall' ? t('adm.kFall') : t('adm.kRoutine'))

export function alertSeverity(severity: string | null): { level: 'normal' | 'elevated' | 'high'; label: string } {
  if (severity === 'high') return { level: 'high', label: t('adm.levelHigh') }
  if (severity === 'medium') return { level: 'elevated', label: t('adm.levelElevated') }
  return { level: 'normal', label: t('adm.levelLow') }
}

export const alertStatus = (r: Pick<AlertRow, 'acknowledged' | 'state'>) =>
  (r.state === 'resolved' ? t('adm.outResolved') : r.acknowledged ? t('adm.statAcknowledged') : t('adm.statOpen'))
