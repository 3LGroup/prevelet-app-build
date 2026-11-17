/**
 * Profile → Notifications: push, sound and medication reminders, each with a
 * plain explanation. Saved on this device (settingsStore). Emergencies — SOS,
 * falls and the "Are you okay?" check — ignore these and always alert.
 */
import React from 'react'
import { View, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { ListSection, Card, AppText, iOS } from '../../ui'
import { SwitchRow } from '../SwitchRow'
import { useSettingsStore } from '../../../stores/settingsStore'
import { t } from '../../../lib/i18n'

export function NotificationsSection() {
  const notifPush = useSettingsStore((s) => s.notifPush)
  const notifSound = useSettingsStore((s) => s.notifSound)
  const notifMedReminders = useSettingsStore((s) => s.notifMedReminders)
  const setNotif = useSettingsStore((s) => s.setNotif)

  return (
    <View>
      <ListSection footer={t('acct.notifDeviceFooter')}>
        <SwitchRow
          label={t('acct.notifPush')}
          description={t('acct.notifPushDesc')}
          value={notifPush}
          onChange={(v) => setNotif({ notifPush: v })}
        />
        <SwitchRow
          label={t('acct.notifMedReminders')}
          description={t('acct.notifMedRemindersDesc')}
          value={notifMedReminders}
          onChange={(v) => setNotif({ notifMedReminders: v })}
        />
        <SwitchRow
          label={t('acct.notifSound')}
          description={t('acct.notifSoundDesc')}
          value={notifSound}
          onChange={(v) => setNotif({ notifSound: v })}
        />
      </ListSection>

      <Card style={styles.gap}>
        <View style={styles.row}>
          <Ionicons name="shield-checkmark-outline" size={22} color={iOS.label} />
          <View style={styles.gap12} />
          <AppText variant="callout" style={styles.flex}>{t('acct.notifEmergencyNote')}</AppText>
        </View>
      </Card>
    </View>
  )
}

const styles = StyleSheet.create({
  gap: { marginTop: 28 },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  gap12: { width: 12 },
  flex: { flex: 1 },
})

export default NotificationsSection
