/**
 * Calm, scale-style answer cards: one large tappable card per answer
 * (≥56pt), a radio mark that fills with a checkmark when chosen, and an
 * optional three-step level glyph so a scale reads as a scale. No emoji, no
 * badges, no colour-only meaning: the selected state is the check, the
 * border and the accessibility state together.
 */
import React, { useState } from 'react'
import { Platform, Pressable, StyleSheet, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import * as Haptics from 'expo-haptics'
import { AppText, iOS, iOSRadius as radius } from '../ui'
import { TOUCH, tintAlpha } from '../../constants/design'
import { theme } from '../../lib/theme'

export interface Choice {
  value: string
  label: string
  /** 1–3: how far along the scale this answer sits (decorative). */
  level?: 1 | 2 | 3
}

export function ChoiceList({
  label, choices, value, onSelect,
}: {
  /** The question — names the radio group for assistive tech. */
  label: string
  choices: Choice[]
  value: string | undefined
  onSelect: (value: string) => void
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.list}>
      {choices.map((c) => (
        <ChoiceCard key={c.value} choice={c} selected={c.value === value} onPress={() => onSelect(c.value)} />
      ))}
    </View>
  )
}

/** Several answers may be chosen (a checkbox mark instead of a radio), e.g. which conditions a concern is about. */
export function MultiChoiceList({
  label, choices, values, onToggle,
}: { label: string; choices: Choice[]; values: string[]; onToggle: (value: string) => void }) {
  return (
    <View accessibilityLabel={label} style={styles.list}>
      {choices.map((c) => (
        <ChoiceCard key={c.value} choice={c} selected={values.includes(c.value)} onPress={() => onToggle(c.value)} checkbox />
      ))}
    </View>
  )
}

function ChoiceCard({ choice, selected, onPress, checkbox }: { choice: Choice; selected: boolean; onPress: () => void; checkbox?: boolean }) {
  // Static style + pressed state: NativeWind drops function styles on Pressable.
  const [pressed, setPressed] = useState(false)
  return (
    <Pressable
      onPress={() => {
        if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {})
        onPress()
      }}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      accessibilityRole={checkbox ? 'checkbox' : 'radio'}
      accessibilityLabel={choice.label}
      accessibilityState={{ selected, checked: selected }}
      style={[styles.card, selected ? styles.cardOn : styles.cardOff, pressed ? styles.pressed : null]}
    >
      {choice.level ? <Level level={choice.level} on={selected} /> : null}
      {choice.level ? <View style={styles.gap} /> : null}
      <AppText variant="body" weight={selected ? '600' : '500'} color={iOS.label} style={styles.label}>
        {choice.label}
      </AppText>
      <View style={styles.gap} />
      <View style={[styles.radio, checkbox ? styles.box : null, selected ? styles.radioOn : styles.radioOff]}>
        {selected ? <Ionicons name="checkmark" size={16} color={theme.text.onTint} /> : null}
      </View>
    </Pressable>
  )
}

/**
 * Three short bars rising toward the reading direction, filled up to `level`.
 * Like a progress indicator it follows the layout direction (the platform
 * mirrors the row in Arabic) — never flipped by hand.
 */
function Level({ level, on }: { level: 1 | 2 | 3; on: boolean }) {
  return (
    <View style={styles.level} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {[1, 2, 3].map((i) => (
        <View
          key={i}
          style={[
            styles.bar,
            { height: 6 + i * 4 },
            { backgroundColor: i <= level ? (on ? iOS.tint : iOS.secondaryLabel) : iOS.fill },
          ]}
        />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  card: {
    minHeight: TOUCH.critical,
    borderRadius: radius.row,
    borderWidth: 1.5,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardOff: { backgroundColor: iOS.card, borderColor: iOS.separator },
  cardOn: { backgroundColor: tintAlpha(0.1), borderColor: iOS.tint },
  pressed: { opacity: 0.75 },
  label: { flex: 1 },
  gap: { width: 12 },
  radio: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  radioOff: { borderWidth: 2, borderColor: iOS.tertiaryLabel },
  radioOn: { backgroundColor: iOS.tint },
  box: { borderRadius: 7 },
  level: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 18 },
  bar: { width: 5, borderRadius: 2.5 },
})
