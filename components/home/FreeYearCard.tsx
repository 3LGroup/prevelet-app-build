/**
 * Home, before the free year has started (founder, 23 Dec 2026: "Say I didn't connect my bracelet
 * and I pressed skip, what happens now? We need clear logic"): the app works, the year hasn't
 * started, and this card says so until a bracelet starts it. Gone for good once a membership exists.
 */
import React, { useCallback, useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { router, useFocusEffect, type Href } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Card, Button, AppText, iOS } from '../ui'
import { freeYearNotStarted } from '../../lib/membership'
import { useSettingsStore } from '../../stores/settingsStore'
import { tintAlpha } from '../../constants/design'
import { t } from '../../lib/i18n'

export function FreeYearCard() {
  const [show, setShow] = useState(false)
  const pairedBand = useSettingsStore((s) => s.pairedBand)
  useFocusEffect(useCallback(() => {
    let on = true
    freeYearNotStarted().then((v) => { if (on) setShow(v) })
    return () => { on = false }
  }, []))
  if (!show) return null
  // A bracelet is already connected: My Subscription starts the year from it, or says why it can't.
  const open = () => router.push((pairedBand ? '/account/subscription' : '/bracelet/connect') as Href)
  return (
    <Card>
      <View style={styles.row}>
        <View style={styles.tile}><Ionicons name="watch-outline" size={24} color={iOS.tint} /></View>
        <View style={styles.flex}>
          <AppText variant="headline" accessibilityRole="header">{t('mem.homeTitle')}</AppText>
          <AppText variant="callout" color={iOS.secondaryLabel} style={styles.body}>
            {t(pairedBand ? 'mem.homeBodyPaired' : 'mem.homeBody')}
          </AppText>
        </View>
      </View>
      <View style={styles.gap} />
      <Button onPress={open} variant="tinted" fullWidth>{t(pairedBand ? 'mem.startFreeYear' : 'mem.connectBracelet')}</Button>
    </Card>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  tile: {
    width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    marginEnd: 14, backgroundColor: tintAlpha(0.1),
  },
  flex: { flex: 1 },
  body: { marginTop: 2 },
  gap: { height: 14 },
})
