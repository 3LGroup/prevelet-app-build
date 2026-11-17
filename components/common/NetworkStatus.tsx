import React from 'react'
import { View, Pressable, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Footnote, Body, iOS, iOSRadius as radius } from '../ui'
import { useOfflineSync } from '../../hooks/useOfflineSync'
import { tintAlpha } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'

interface NetworkStatusProps {
  showPendingCount?: boolean
  compact?: boolean
  className?: string
}

export function NetworkStatus({
  showPendingCount = true,
  compact = false,
  className,
}: NetworkStatusProps) {
  const { isOnline, pendingCount, isSyncing, syncNow } = useOfflineSync()

  // Don't show anything if online and no pending items
  if (isOnline && pendingCount === 0) {
    return null
  }

  if (compact) {
    return (
      <View style={styles.compactRow} className={className}>
        {!isOnline && (
          <View style={[styles.chip, styles.chipOffline]}>
            <Ionicons name="cloud-offline-outline" size={14} color={iOS.amber} />
            <Footnote color={iOS.link} style={styles.chipText}>{t('common.offline')}</Footnote>
          </View>
        )}
        {pendingCount > 0 && (
          <View style={[styles.chip, styles.chipPending, { marginStart: 8 }]}>
            <Ionicons name="sync-outline" size={14} color={iOS.tint} />
            <Footnote color={iOS.link} style={styles.chipText}>{pendingCount}</Footnote>
          </View>
        )}
      </View>
    )
  }

  // Quiet utility strip — matches the simulation-toggle row style on the patient home screen.
  return (
    <View
      style={[styles.strip, isOnline ? styles.stripOnline : styles.stripOffline]}
      className={className}
    >
      <View style={styles.left}>
        <Ionicons
          name={isOnline ? 'cloud-done-outline' : 'cloud-offline-outline'}
          size={18}
          color={isOnline ? iOS.secondaryLabel : iOS.amber}
        />
        <View style={styles.textCol}>
          <Body weight={isOnline ? '400' : '600'} color={isOnline ? iOS.secondaryLabel : iOS.link}>
            {isOnline ? t('common.online') : t('common.offlineMode')}
            {showPendingCount && pendingCount > 0
              ? ` · ${pendingCount === 1 ? t('common.oneActionPendingSync') : t('common.actionsPendingSync', { n: pendingCount })}`
              : ''}
          </Body>
          {!isOnline && (
            <Footnote color={iOS.secondaryLabel} style={styles.hint}>
              {t('common.reconnectingHint')}
            </Footnote>
          )}
        </View>
      </View>

      {isOnline && pendingCount > 0 && (
        <Pressable
          onPress={syncNow}
          disabled={isSyncing}
          accessibilityLabel={t('common.syncPendingChanges')}
          style={[styles.syncBtn, { backgroundColor: isSyncing ? iOS.fill : iOS.tint }]}
        >
          <Ionicons name={isSyncing ? 'sync' : 'sync-outline'} size={17} color={isSyncing ? iOS.secondaryLabel : theme.text.onTint} />
        </Pressable>
      )}
    </View>
  )
}

export default NetworkStatus

const styles = StyleSheet.create({
  compactRow: { flexDirection: 'row', alignItems: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  chipOffline: { backgroundColor: theme.status.amberWash },
  chipPending: { backgroundColor: tintAlpha(0.10) },
  chipText: { marginStart: 4 },
  strip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderRadius: radius.card, marginBottom: 12 },
  stripOnline: { backgroundColor: iOS.fillSecondary },
  stripOffline: { backgroundColor: theme.status.amberWash },
  left: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  textCol: { marginStart: 10, flex: 1 },
  hint: { marginTop: 2 },
  syncBtn: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, marginStart: 8 },
})
