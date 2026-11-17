/**
 * Hospitals the person follows with — searchable list (by city) plus manual
 * entry. Saves names into `patients.preferred_hospitals`, exactly as the
 * previous onboarding did (the English name from `hospital_options`, or the
 * text typed for one not on the list).
 */
import React, { useMemo, useState } from 'react'
import { View, Pressable, ActivityIndicator, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { ListSection, Input, Button, AppText, iOS } from '../ui'
import { RemovableChip } from './ConditionPicker'
import { useHospitalOptions } from '../../lib/account/refData'
import { normalizeSearch } from '../../lib/account/conditions'
import { LAYOUT, TOUCH } from '../../constants/design'
import { IS_RTL, t } from '../../lib/i18n'
import type { HospitalOption } from '../../types/database'

/** The hospital's name in the app language (Arabic when we have it). */
function hospitalDisplay(h: HospitalOption): { title: string; subtitle?: string } {
  if (IS_RTL && h.name_ar) return { title: h.name_ar, subtitle: h.name }
  return { title: h.name, subtitle: h.name_ar || undefined }
}

export function HospitalPicker({ selected, onChange }: { selected: string[]; onChange: (next: string[]) => void }) {
  const { items, loading, failed, retry } = useHospitalOptions()
  const [query, setQuery] = useState('')
  const [manual, setManual] = useState('')

  const byName = useMemo(() => new Map(items.map((h) => [h.name, h])), [items])
  const filtered = useMemo(() => {
    const q = normalizeSearch(query)
    if (!q) return items
    return items.filter((h) =>
      [h.name, h.name_ar ?? '', h.city, h.region ?? ''].some((s) => normalizeSearch(s).includes(q)))
  }, [items, query])
  const byCity = useMemo(() => {
    const m = new Map<string, HospitalOption[]>()
    for (const h of filtered) m.set(h.city, [...(m.get(h.city) ?? []), h])
    return [...m.entries()]
  }, [filtered])

  const toggle = (name: string) =>
    onChange(selected.includes(name) ? selected.filter((s) => s !== name) : [...selected, name])

  const addManual = () => {
    const v = manual.trim().replace(/\s+/g, ' ')
    if (!v) return
    if (!selected.some((s) => normalizeSearch(s) === normalizeSearch(v))) onChange([...selected, v])
    setManual('')
  }

  return (
    <View>
      {selected.length > 0 ? (
        <View style={styles.block}>
          <AppText variant="footnote" weight="600" color={iOS.secondaryLabel} style={styles.label}>
            {t('acct.hospitalsChosen', { count: selected.length })}
          </AppText>
          <View style={styles.chips}>
            {selected.map((name) => {
              const h = byName.get(name)
              return <RemovableChip key={name} label={h ? hospitalDisplay(h).title : name} onRemove={() => toggle(name)} />
            })}
          </View>
        </View>
      ) : null}

      <View style={styles.block}>
        <Input
          value={query}
          onChangeText={setQuery}
          placeholder={t('acct.hospitalsSearch')}
          accessibilityLabel={t('acct.hospitalsSearch')}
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
          <AppText variant="callout" color={iOS.secondaryLabel} center>{t('acct.hospitalsLoadFailed')}</AppText>
          <Button variant="tinted" size="sm" onPress={retry} className="mt-2">{t('acct.tryAgain')}</Button>
        </View>
      ) : byCity.length === 0 ? (
        <View style={styles.center}>
          <AppText variant="callout" color={iOS.secondaryLabel} center>{t('acct.hospitalsNoMatch')}</AppText>
        </View>
      ) : (
        byCity.map(([city, list]) => (
          <ListSection key={city} header={city} style={styles.block}>
            {list.map((h) => {
              const on = selected.includes(h.name)
              const d = hospitalDisplay(h)
              return (
                <Pressable
                  key={h.id}
                  onPress={() => toggle(h.name)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={d.title}
                  style={styles.row}
                >
                  <View style={styles.flex}>
                    <AppText variant="body" weight={on ? '600' : '400'}>{d.title}</AppText>
                    {d.subtitle ? <AppText variant="callout" color={iOS.secondaryLabel}>{d.subtitle}</AppText> : null}
                  </View>
                  <View style={styles.gap12} />
                  <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={on ? iOS.tint : iOS.tertiaryLabel} />
                </Pressable>
              )
            })}
          </ListSection>
        ))
      )}

      <View style={styles.block}>
        <AppText variant="footnote" weight="600" color={iOS.secondaryLabel} style={styles.label}>
          {t('acct.hospitalsManual')}
        </AppText>
        <View style={styles.manualRow}>
          <View style={styles.flex}>
            <Input
              value={manual}
              onChangeText={setManual}
              placeholder={t('acct.hospitalsManualPlaceholder')}
              accessibilityLabel={t('acct.hospitalsManual')}
              onSubmitEditing={addManual}
              returnKeyType="done"
            />
          </View>
          <View style={styles.gap8} />
          <Button variant="tinted" onPress={addManual} disabled={!manual.trim()} accessibilityLabel={t('acct.hospitalsManualAdd')}>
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
  row: {
    minHeight: TOUCH.min + 4, flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: LAYOUT.margin, paddingVertical: 10,
  },
  flex: { flex: 1 },
  gap8: { width: 8 },
  gap12: { width: 12 },
  center: { alignItems: 'center', paddingVertical: 20, marginBottom: 16 },
  mt8: { marginTop: 8 },
  manualRow: { flexDirection: 'row', alignItems: 'center' },
})

export default HospitalPicker
