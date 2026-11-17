/**
 * Cross-platform message and confirm — `Alert.alert` does nothing on web.
 */
import { Alert, Platform } from 'react-native'
import { t } from '../../lib/i18n'

export function showMessage(title: string, message: string): void {
  if (Platform.OS === 'web') { if (typeof window !== 'undefined') window.alert(message) }
  else Alert.alert(title, message)
}

/** A failed save/update/delete, said kindly. */
export function showError(messageKey: string): void {
  showMessage(t('rem.title'), t(messageKey))
}

export function confirmAction(opts: {
  title: string
  message: string
  confirmLabel: string
  destructive?: boolean
  onConfirm: () => void
}): void {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.confirm(`${opts.title}\n\n${opts.message}`)) opts.onConfirm()
    return
  }
  Alert.alert(opts.title, opts.message, [
    { text: t('rem.cancel'), style: 'cancel' },
    { text: opts.confirmLabel, style: opts.destructive ? 'destructive' : 'default', onPress: opts.onConfirm },
  ])
}
