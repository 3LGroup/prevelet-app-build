/**
 * "Why this interval?" — the File 06 clinical qualification for a library
 * test, in plain language, plus the standing reminder that these are options
 * and the clinician's plan comes first. Opaque sheet (iOS.sheet via Dialog's
 * bg-popover), never the translucent card fill.
 */
import React from 'react'
import { View } from 'react-native'
import { Dialog, AppText, Button, iOS } from '../ui'
import { t } from '../../lib/i18n'
import { labTest } from '../../lib/reminders/labCatalog'
import { libraryIntervalText } from '../../lib/reminders/format'

export function IntervalInfo({ code, open, onClose }: { code: string | null; open: boolean; onClose: () => void }) {
  const test = labTest(code)
  if (!test) return null
  const interval = libraryIntervalText(test)
  return (
    <Dialog open={open} onClose={onClose}>
      <View style={{ padding: 20 }}>
        <AppText variant="title3" accessibilityRole="header">{t(test.nameKey)}</AppText>
        <AppText variant="callout" color={iOS.secondaryLabel} style={{ marginTop: 2 }}>{interval}</AppText>
        <AppText variant="body" style={{ marginTop: 14 }}>{t(test.noteKey)}</AppText>
        <AppText variant="callout" color={iOS.secondaryLabel} style={{ marginTop: 14 }}>{t('rem.labForm.guidanceFoot')}</AppText>
        <View style={{ marginTop: 20 }}>
          <Button onPress={onClose} variant="tinted" fullWidth>{t('rem.close')}</Button>
        </View>
      </View>
    </Dialog>
  )
}
