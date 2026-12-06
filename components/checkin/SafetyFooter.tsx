/**
 * The Monthly Health Review's one safety footer (founder's addendum G03, 6 Dec 2026): "Important
 * Information" and its sentence, below every result whatever the level, never a recommendation
 * card. A stored result shows its own snapshot's text (16.05: history is never re-rendered), so
 * older results keep the line they were shown with.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import { Callout, Headline, iOS } from '../ui'
import { t } from '../../lib/i18n'

export interface FooterText { id: string; title?: string | null; text: string | null }

export function SafetyFooter({ items }: { items?: FooterText[] }) {
  const shown = (items?.length ? items : [{ id: 'SAF_FOOTER', title: t('rev.SAF_FOOTER_TITLE'), text: t('rev.SAF_FOOTER') }]).filter((s) => s.text)
  return (
    <View style={styles.wrap}>
      {shown.map((s) => (
        <View key={s.id} style={styles.item} accessible>
          {s.title ? <Headline color={iOS.label} accessibilityRole="header">{s.title}</Headline> : null}
          <Callout color={iOS.secondaryLabel}>{s.text}</Callout>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { marginTop: 16, gap: 8 },
  item: { gap: 4 },
})
