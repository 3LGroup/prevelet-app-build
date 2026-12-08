/**
 * Arrange Home (founder's voice note, 17 Nov 2026): the person orders Home's
 * lower sections (Medications, Today's Tasks, Activity, Sleep). The top of Home
 * (greeting, logo, Help, Weekly Progress, vitals) stays fixed. Up / Down buttons,
 * not dragging: easier to use and to reach with VoiceOver.
 */
import React, { useState } from 'react'
import { View, Pressable, Modal, ScrollView, Platform, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Footnote, Title2, Body, Button, iOS } from '../ui'
import { BRAND, TOUCH } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { HOME_SECTIONS, moveSection, type HomeSection } from '../../lib/homeSections'
import { SheetSafeArea } from '../ui/AndroidSafe'

export const SECTION_LABEL: Record<HomeSection, string> = {
  meds: 'ind.secMeds', tasks: 'ind.secTasks', activity: 'ind.vitalActivity', sleep: 'ind.vitalSleep',
}
const SECTION_ICON: Record<HomeSection, keyof typeof Ionicons.glyphMap> = {
  meds: 'medkit-outline', tasks: 'checkbox-outline', activity: 'walk-outline', sleep: 'moon-outline',
}

export function ArrangeHomeSheet({ visible, order, onClose, onSave }: {
  visible: boolean
  order: HomeSection[]
  onClose: () => void
  onSave: (order: HomeSection[]) => void
}) {
  const [draft, setDraft] = useState(order)
  React.useEffect(() => { if (visible) setDraft(order) }, [visible, order])
  const total = String(draft.length)

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose} transparent={Platform.OS === 'web'}>
      <SheetSafeArea color={iOS.sheet}>
      <View style={[styles.sheet, Platform.OS === 'web' && { marginTop: 'auto', maxHeight: '85%' }]}>
        <View style={styles.grabber} />
        <Title2 style={{ marginTop: 16 }} accessibilityRole="header">{t('ind.arrangeTitle')}</Title2>
        <Footnote color={iOS.secondaryLabel} style={{ marginTop: 6 }}>{t('ind.arrangeHint')}</Footnote>
        <ScrollView style={{ marginTop: 12 }}>
          {draft.map((k, i) => {
            const name = t(SECTION_LABEL[k])
            return (
              <View key={k} style={styles.row}
                accessible={false}>
                <Ionicons name={SECTION_ICON[k]} size={20} color={BRAND.indigo} />
                <Body style={{ flex: 1 }} accessibilityLabel={t('ind.arrangePosition', { name, n: String(i + 1), total })}>{name}</Body>
                <Pressable
                  onPress={() => setDraft((d) => moveSection(d, k, -1))}
                  disabled={i === 0}
                  accessibilityRole="button"
                  accessibilityLabel={t('ind.moveUp', { name })}
                  accessibilityState={{ disabled: i === 0 }}
                  style={[styles.move, i === 0 && styles.off]}
                >
                  <Ionicons name="arrow-up" size={20} color={theme.brand.tintText} />
                </Pressable>
                <Pressable
                  onPress={() => setDraft((d) => moveSection(d, k, 1))}
                  disabled={i === draft.length - 1}
                  accessibilityRole="button"
                  accessibilityLabel={t('ind.moveDown', { name })}
                  accessibilityState={{ disabled: i === draft.length - 1 }}
                  style={[styles.move, i === draft.length - 1 && styles.off]}
                >
                  <Ionicons name="arrow-down" size={20} color={theme.brand.tintText} />
                </Pressable>
              </View>
            )
          })}
        </ScrollView>
        <View style={{ gap: 8, paddingVertical: 16 }}>
          <Button fullWidth onPress={() => onSave(draft)}>{t('ind.arrangeSave')}</Button>
          <Button fullWidth variant="plain" onPress={() => setDraft([...HOME_SECTIONS])}>{t('ind.arrangeReset')}</Button>
          <Button fullWidth variant="plain" onPress={onClose}>{t('cancel')}</Button>
        </View>
      </View>
      </SheetSafeArea>
    </Modal>
  )
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: iOS.sheet, paddingHorizontal: 20 },
  grabber: { width: 36, height: 5, borderRadius: 3, backgroundColor: theme.text.tertiary, alignSelf: 'center', marginTop: 8 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 60,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: iOS.separator,
  },
  move: {
    width: TOUCH.min, height: TOUCH.min, borderRadius: TOUCH.min / 2, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: theme.surface.separator,
  },
  off: { opacity: 0.35 },
})
