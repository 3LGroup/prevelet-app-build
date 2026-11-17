import React, { useState } from 'react'
import { Modal, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { FlashingOverlay } from '../common/FlashingOverlay'
import { useSettingsStore } from '../../stores/settingsStore'
import { Button, iOS, Title3, SecondaryText } from '../ui'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'

interface FallCheckModalProps {
  visible: boolean
  onOkay: () => Promise<void> | void
  onNeedHelp: () => Promise<void> | void
}

/**
 * "Are you okay?" prompt shown to the wearer when a fall is detected.
 * If ignored, the fall auto-escalates to caregivers (handled by useFallCheck).
 */
export function FallCheckModal({ visible, onOkay, onNeedHelp }: FallCheckModalProps) {
  const [busy, setBusy] = useState<'ok' | 'help' | null>(null)

  const handle = async (which: 'ok' | 'help', fn: () => Promise<void> | void) => {
    if (busy) return
    setBusy(which)
    try { await fn() } finally { setBusy(null) }
  }

  const visualAlerts = useSettingsStore((s) => s.visualAlerts)

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
      <FlashingOverlay active={visible && visualAlerts} color={iOS.amber} />
      <View className="flex-1 items-center justify-center px-6" style={{ backgroundColor: theme.surface.scrim }}>
        <View
          className="w-full max-w-sm p-5 items-center"
          style={{ backgroundColor: iOS.card, borderRadius: 14 }}
        >
          <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: `${iOS.amber}1F` }} className="items-center justify-center mb-3">
            <Ionicons name="alert-circle" size={30} color={iOS.amber} />
          </View>
          <Title3 center>{t('home.areYouOkay')}</Title3>
          <SecondaryText center style={{ marginTop: 8, marginBottom: 20 }}>
            {t('home.fallCheckBody')}
          </SecondaryText>

          <Button
            onPress={() => handle('ok', onOkay)}
            disabled={!!busy}
            loading={busy === 'ok'}
            variant="gray"
            icon="checkmark"
            iconColor={iOS.green}
            fullWidth
            className="mb-2"
          >
            {t('home.imOkay')}
          </Button>

          <Button
            onPress={() => handle('help', onNeedHelp)}
            disabled={!!busy}
            loading={busy === 'help'}
            variant="destructive"
            fullWidth
          >
            {t('home.iNeedHelp')}
          </Button>
        </View>
      </View>
    </Modal>
  )
}

export default FallCheckModal
