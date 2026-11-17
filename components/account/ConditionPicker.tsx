/**
 * Known health conditions — searchable, several at once, plus "Other".
 *
 * The list comes from `chronic_illness_options`; what is saved is the
 * option's English name (the risk engine reads it). Search matches the
 * plain-language label in either language and everyday words ("sugar",
 * "ضغط"…). Anything not on the list goes into `other_conditions` as the
 * person wrote it. The chosen list is shown on top so it can be checked.
 */
import React, { useMemo, useState } from 'react'
import { View, Pressable, ActivityIndicator, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { ListSection, Input, Button, AppText, iOS } from '../ui'
import { useIllnessOptions } from '../../lib/account/refData'
import { conditionLabel, conditionMatches, exactCondition, normalizeSearch } from '../../lib/account/conditions'
import { LAYOUT, RADIUS, TOUCH, tintAlpha } from '../../constants/design'
import { t } from '../../lib/i18n'

function CheckRow({ label, checked, onPress }: { label: string; checked: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      style={styles.row}
    >
      <AppText variant="body" weight={checked ? '600' : '400'} style={styles.flex}>{label}</AppText>
      <View style={styles.gap12} />
      <Ionicons name={checked ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={checked ? iOS.tint : iOS.tertiaryLabel} />
    </Pressable>
  )
}

/** A chosen item, with a labelled remove button. */
export function RemovableChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <View style={styles.chip}>
      <AppText variant="callout" weight="600" color={iOS.link} numberOfLines={2} style={styles.chipText}>{label}</AppText>
      <Pressable
        onPress={onRemove}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={t('acct.removeItem', { name: label })}
        style={styles.chipX}
      >
        <Ionicons name="close-circle" size={22} color={iOS.link} />
      </Pressable>
    </View>
  )
}

export function ConditionPicker({
  selected, onChange, other, onOtherChange,
}: {
  selected: string[]
  onChange: (next: string[]) => void
  other: string[]
  onOtherChange: (next: string[]) => void
}) {
  const { items, loading, failed, retry } = useIllnessOptions()
  const [query, setQuery] = useState('')
  const [otherText, setOtherText] = useState('')

  const filtered = useMemo(() => items.filter((o) => conditionMatches(o.name, query)), [items, query])
  const toggle = (name: string) =>
    onChange(selected.includes(name) ? selected.filter((s) => s !== name) : [...selected, name])

  const addOther = (raw: string) => {
    const v = raw.trim().replace(/\s+/g, ' ')
    if (!v) return
    // Typed something that IS on the list ("sugar" → Diabetes) → tick it
    // instead of duplicating it under Other.
    const exact = exactCondition(items, v)
    if (exact) {
      if (!selected.includes(exact.name)) onChange([...selected, exact.name])
    } else if (!other.some((o) => normalizeSearch(o) === normalizeSearch(v))) {
      onOtherChange([...other, v])
    }
    setOtherText('')
    setQuery('')
  }

  const chosenCount = selected.length + other.length

  return (
    <View>
      {chosenCount > 0 ? (
        <View style={styles.block}>
          <AppText variant="footnote" weight="600" color={iOS.secondaryLabel} style={styles.label}>
            {t('acct.conditionsChosen', { count: chosenCount })}
          </AppText>
          <View style={styles.chips}>
            {selected.map((name) => (
              <RemovableChip key={`s-${name}`} label={conditionLabel(name)} onRemove={() => toggle(name)} />
            ))}
            {other.map((name) => (
              <RemovableChip key={`o-${name}`} label={name} onRemove={() => onOtherChange(other.filter((o) => o !== name))} />
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.block}>
        <Input
          value={query}
          onChangeText={setQuery}
          placeholder={t('acct.conditionsSearch')}
          accessibilityLabel={t('acct.conditionsSearchA11y')}
          leftIcon="search-outline"
          autoCorrect={false}
          returnKeyType="search"
        />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={iOS.tint} />
          <AppText variant="callout" color={iOS.secondaryLabel} style={styles.mt8}>{t('acct.loading')}</AppText>
        </View>
      ) : failed ? (
        <View style={styles.center}>
          <AppText variant="callout" color={iOS.secondaryLabel} center>{t('acct.conditionsLoadFailed')}</AppText>
          <Button variant="tinted" size="sm" onPress={retry} className="mt-2">{t('acct.tryAgain')}</Button>
        </View>
      ) : (
        <ListSection style={styles.block}>
          {filtered.map((o) => (
            <CheckRow key={o.id} label={conditionLabel(o.name)} checked={selected.includes(o.name)} onPress={() => toggle(o.name)} />
          ))}
          {query.trim() && !exactCondition(items, query) ? (
            <Pressable
              onPress={() => addOther(query)}
              accessibilityRole="button"
              accessibilityLabel={t('acct.conditionsAddTyped', { name: query.trim() })}
              style={styles.row}
            >
              <Ionicons name="add-circle-outline" size={24} color={iOS.link} />
              <View style={styles.gap12} />
              <AppText variant="body" color={iOS.link} style={styles.flex}>
                {t('acct.conditionsAddTyped', { name: query.trim() })}
              </AppText>
            </Pressable>
          ) : null}
        </ListSection>
      )}

      <View style={styles.block}>
        <AppText variant="footnote" weight="600" color={iOS.secondaryLabel} style={styles.label}>
          {t('acct.conditionsOther')}
        </AppText>
        <View style={styles.otherRow}>
          <View style={styles.flex}>
            <Input
              value={otherText}
              onChangeText={setOtherText}
              placeholder={t('acct.conditionsOtherPlaceholder')}
              accessibilityLabel={t('acct.conditionsOther')}
              onSubmitEditing={() => addOther(otherText)}
              returnKeyType="done"
            />
          </View>
          <View style={styles.gap8} />
          <Button
            variant="tinted"
            onPress={() => addOther(otherText)}
            disabled={!otherText.trim()}
            accessibilityLabel={t('acct.conditionsOtherAdd')}
          >
            {t('acct.add')}
          </Button>
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  block: { marginBottom: 16 },
  label: { marginStart: 4, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row', alignItems: 'center', maxWidth: '100%',
    minHeight: TOUCH.min, paddingStart: 14, paddingEnd: 6,
    borderRadius: RADIUS.capsule, backgroundColor: tintAlpha(0.12),
  },
  chipText: { flexShrink: 1 },
  chipX: { minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center', marginStart: 4 },
  row: {
    minHeight: TOUCH.min + 4, flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: LAYOUT.margin, paddingVertical: 10,
  },
  flex: { flex: 1 },
  gap8: { width: 8 },
  gap12: { width: 12 },
  center: { alignItems: 'center', paddingVertical: 20, marginBottom: 16 },
  mt8: { marginTop: 8 },
  otherRow: { flexDirection: 'row', alignItems: 'center' },
})

export default ConditionPicker
