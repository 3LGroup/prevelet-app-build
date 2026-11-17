/**
 * Profile → Accessibility: larger text, high contrast and voice guidance —
 * each applies across the whole app (app/_layout reads the same settings) —
 * plus OPTIONAL visual medication alerts (File 01 §08):
 *
 *   Standard · Highlight without flashing · Flashing
 *
 * Flashing is opt-in only and always preceded by a photosensitivity warning
 * that offers the non-flashing highlight instead. The language choice lives
 * at the top of Profile, not here.
 */
import React, { useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import {
  ListSection, Dialog, DialogHeader, DialogTitle, DialogContent, AppText, Button, iOS,
} from '../../ui'
import { SwitchRow } from '../SwitchRow'
import { ChoiceList } from '../ChoiceList'
import { useSettingsStore } from '../../../stores/settingsStore'
import { useVisualAlertMode, setVisualAlertMode, type VisualAlertMode } from '../../../lib/account/alertStyle'
import { speak } from '../../../lib/voice'
import { t } from '../../../lib/i18n'
import type { Choice } from '../../../lib/account/options'

export function AccessibilitySection() {
  const largeText = useSettingsStore((s) => s.largeText)
  const highContrast = useSettingsStore((s) => s.highContrast)
  const voiceGuidance = useSettingsStore((s) => s.voiceGuidance)
  const setLargeText = useSettingsStore((s) => s.setLargeText)
  const setHighContrast = useSettingsStore((s) => s.setHighContrast)
  const setVoiceGuidance = useSettingsStore((s) => s.setVoiceGuidance)
  const mode = useVisualAlertMode()
  const [warning, setWarning] = useState(false)

  const modes: Choice<VisualAlertMode>[] = [
    { value: 'standard', label: t('acct.alertStandard'), description: t('acct.alertStandardDesc') },
    { value: 'highlight', label: t('acct.alertHighlight'), description: t('acct.alertHighlightDesc') },
    { value: 'flash', label: t('acct.alertFlash'), description: t('acct.alertFlashDesc') },
  ]

  const chooseMode = (m: VisualAlertMode) => {
    if (m === mode) return
    if (m === 'flash') { setWarning(true); return }
    setVisualAlertMode(m)
  }

  return (
    <View>
      <ListSection footer={t('acct.a11yAppliesEverywhere')}>
        <SwitchRow
          label={t('acct.largerText')}
          description={t('acct.largerTextDesc')}
          value={largeText}
          onChange={setLargeText}
        />
        <SwitchRow
          label={t('acct.highContrast')}
          description={t('acct.highContrastDesc')}
          value={highContrast}
          onChange={setHighContrast}
        />
        <SwitchRow
          label={t('acct.voiceGuidance')}
          description={t('acct.voiceGuidanceDesc')}
          value={voiceGuidance}
          onChange={(v) => { setVoiceGuidance(v); if (v) speak(t('acct.voiceGuidanceOn'), { force: true }) }}
        />
      </ListSection>

      <ChoiceList<VisualAlertMode>
        header={t('acct.visualAlerts')}
        footer={t('acct.visualAlertsFooter')}
        options={modes}
        value={mode}
        onChange={chooseMode}
        icons={{ standard: 'notifications-outline', highlight: 'square-outline', flash: 'flash-outline' }}
        style={styles.gap}
      />

      {/* Photosensitivity warning — shown every time flashing is turned on. */}
      <Dialog open={warning} onClose={() => setWarning(false)}>
        <DialogHeader onClose={() => setWarning(false)}>
          <DialogTitle>{t('acct.flashWarningTitle')}</DialogTitle>
        </DialogHeader>
        <DialogContent>
          <View style={styles.warnRow} accessibilityRole="alert">
            <Ionicons name="warning-outline" size={26} color={iOS.label} />
            <View style={styles.gap12} />
            <AppText variant="body" style={styles.flex}>{t('acct.flashWarningBody')}</AppText>
          </View>
          <AppText variant="callout" color={iOS.secondaryLabel} style={styles.mt12}>{t('acct.flashWarningAlt')}</AppText>
          <View style={styles.actions}>
            <Button variant="tinted" fullWidth onPress={() => { setVisualAlertMode('highlight'); setWarning(false) }}>
              {t('acct.flashUseHighlight')}
            </Button>
            <Button variant="gray" fullWidth onPress={() => { setVisualAlertMode('flash'); setWarning(false) }}>
              {t('acct.flashTurnOn')}
            </Button>
            <Button variant="plain" fullWidth onPress={() => setWarning(false)}>{t('acct.cancel')}</Button>
          </View>
        </DialogContent>
      </Dialog>
    </View>
  )
}

const styles = StyleSheet.create({
  gap: { marginTop: 28 },
  warnRow: { flexDirection: 'row', alignItems: 'flex-start' },
  gap12: { width: 12 },
  flex: { flex: 1 },
  mt12: { marginTop: 12 },
  actions: { marginTop: 20, gap: 8, paddingBottom: 8 },
})

export default AccessibilitySection
