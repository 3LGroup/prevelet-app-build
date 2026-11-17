/**
 * Edit one thing at a time: a calm dialog with the field, an inline error,
 * and Cancel / Save. `onSave` returns null on success (the dialog closes) or
 * a message to show under the field (the dialog stays open).
 */
import React, { useState } from 'react'
import { View } from 'react-native'
import { Dialog, DialogHeader, DialogTitle, DialogContent, DialogFooter, Button, AppText, iOS } from '../ui'
import { t } from '../../lib/i18n'
import { theme } from '../../lib/theme'

export function EditDialog({
  open, title, description, onClose, onSave, saveLabel = t('acct.save'), children, saveDisabled,
}: {
  open: boolean
  title: string
  description?: string
  onClose: () => void
  onSave: () => Promise<string | null>
  saveLabel?: string
  children: React.ReactNode
  saveDisabled?: boolean
}) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const close = () => { if (!saving) { setError(null); onClose() } }
  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      const message = await onSave()
      if (message) setError(message)
      else onClose()
    } catch (e) {
      console.warn('[account] save failed:', e instanceof Error ? e.message : e)
      setError(t('acct.saveFailedBody'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onClose={close}>
      <DialogHeader onClose={close}>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <DialogContent>
        {description ? (
          <AppText variant="callout" color={iOS.secondaryLabel} style={{ marginBottom: 12 }}>{description}</AppText>
        ) : null}
        {children}
        {error ? (
          <View accessibilityLiveRegion="polite" style={{ marginTop: 12 }}>
            <AppText variant="callout" color={theme.status.redText}>{error}</AppText>
          </View>
        ) : null}
      </DialogContent>
      <DialogFooter>
        <Button variant="ghost" onPress={close} disabled={saving}>{t('acct.cancel')}</Button>
        <Button onPress={save} loading={saving} disabled={saveDisabled}>{saveLabel}</Button>
      </DialogFooter>
    </Dialog>
  )
}

export default EditDialog
