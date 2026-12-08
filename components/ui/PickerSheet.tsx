/**
 * A long list to choose one item from, with a search box (founder, 25 Nov 2026: "a long drop
 * list of all possible medications", "same thing with specialities when booking an
 * appointment"). A page sheet on iOS, a bottom sheet on the web.
 */
import React, { useMemo, useState } from 'react'
import { Modal, View, FlatList, Pressable, StyleSheet, Platform } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Input } from './input'
import { AppText } from './Text'
import { iOS } from './ios'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { SheetSafeArea } from './AndroidSafe'

export interface PickerItem {
  key: string
  label: string
  /** A second line (for example a medicine's group). */
  detail?: string
  /** A heading drawn above the first item of each run of the same section. */
  section?: string
}

type Row = PickerItem | { key: string; header: string }

export function PickerSheet({ visible, title, items, onPick, onClose, searchPlaceholder, match, otherLabel, onOther }: {
  visible: boolean
  title: string
  items: PickerItem[]
  onPick: (item: PickerItem) => void
  onClose: () => void
  searchPlaceholder?: string
  /** Own search rule (both languages, everyday words…); by default the label and detail contain it. */
  match?: (item: PickerItem, query: string) => boolean
  /** A last row for what is not on the list; it gets what was typed in the search box. */
  otherLabel?: string
  onOther?: (typed: string) => void
}) {
  const [query, setQuery] = useState('')
  const shown = useMemo<Row[]>(() => {
    const q = query.trim().toLowerCase()
    const list = !q ? items : items.filter((i) => match
      ? match(i, query)
      : i.label.toLowerCase().includes(q) || (i.detail ?? '').toLowerCase().includes(q))
    const rows: Row[] = []
    let section: string | undefined
    for (const i of list) {
      if (i.section && i.section !== section) rows.push({ key: `h:${i.section}`, header: i.section })
      section = i.section
      rows.push(i)
    }
    return rows
  }, [items, query, match])

  const close = () => { setQuery(''); onClose() }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={close} transparent={Platform.OS === 'web'}>
      <SheetSafeArea color={iOS.sheet}>
      <View style={[styles.sheet, Platform.OS === 'web' && { marginTop: 'auto', maxHeight: '85%' }]}>
        <View style={styles.grabber} />
        <View style={styles.head}>
          <AppText weight="600" style={styles.title} accessibilityRole="header">{title}</AppText>
          <Pressable onPress={close} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('close')} style={styles.close}>
            <AppText weight="600" color={theme.brand.tintText} style={{ fontSize: 17 }}>{t('close')}</AppText>
          </Pressable>
        </View>
        <Input
          leftIcon="search"
          placeholder={searchPlaceholder ?? t('search')}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          accessibilityLabel={searchPlaceholder ?? t('search')}
        />
        <FlatList
          style={{ marginTop: 8 }}
          data={shown}
          keyExtractor={(i) => i.key}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={30}
          ListFooterComponent={otherLabel && onOther ? (
            <Pressable
              onPress={() => { const typed = query.trim(); setQuery(''); onOther(typed) }}
              accessibilityRole="button"
              accessibilityLabel={otherLabel}
              style={styles.row}
            >
              <View style={{ flex: 1 }}>
                <AppText style={[styles.label, { color: theme.brand.tintText }]}>{otherLabel}</AppText>
              </View>
              <Ionicons name="create-outline" size={22} color={theme.brand.tintText} />
            </Pressable>
          ) : null}
          renderItem={({ item }) => 'header' in item ? (
            <AppText weight="600" accessibilityRole="header" style={styles.section}>{item.header}</AppText>
          ) : (
            <Pressable
              onPress={() => { setQuery(''); onPick(item) }}
              accessibilityRole="button"
              accessibilityLabel={item.detail ? `${item.label}, ${item.detail}` : item.label}
              style={styles.row}
            >
              <View style={{ flex: 1 }}>
                <AppText style={styles.label}>{item.label}</AppText>
                {item.detail ? <AppText style={styles.detail}>{item.detail}</AppText> : null}
              </View>
              <Ionicons name="add-circle-outline" size={22} color={theme.brand.tintText} />
            </Pressable>
          )}
        />
      </View>
      </SheetSafeArea>
    </Modal>
  )
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: iOS.sheet, paddingHorizontal: 20, paddingBottom: 12 },
  grabber: { width: 36, height: 5, borderRadius: 3, backgroundColor: theme.text.tertiary, alignSelf: 'center', marginTop: 8 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, marginBottom: 10 },
  title: { fontSize: 20, color: iOS.label },
  close: { minHeight: 44, justifyContent: 'center' },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: iOS.separator,
  },
  label: { fontSize: 17, color: iOS.label },
  detail: { fontSize: 16, color: iOS.secondaryLabel },
  section: { fontSize: 16, color: iOS.secondaryLabel, paddingTop: 20, paddingBottom: 6 },
})

export default PickerSheet
