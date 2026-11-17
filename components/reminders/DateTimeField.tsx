/**
 * A date or a time, as an iOS Settings-style row: the label, and the value in
 * a tinted pill; tapping opens the picker inline beneath it (one at a time —
 * the form owns which one is open).
 *
 * iOS: the native SwiftUI wheel (DateWheel), like every other wheel in the
 * app. Web/Android: menus for day · month · year and hour · minute — the
 * shared DateWheel fallback only covers past years (it was built for dates of
 * birth), and appointments and due dates are in the future.
 *
 * The date picker changes only the calendar day and the time picker only the
 * clock time, so the two can share one Date.
 */
import React, { useMemo } from 'react'
import { View, Pressable, StyleSheet, Platform } from 'react-native'
import { AppText, iOS, DateWheel, MenuPicker } from '../ui'
import { t, fmtDate, fmtTime } from '../../lib/i18n'
import { fullDate } from '../../lib/reminders/format'
import { LAYOUT, TOUCH } from '../../constants/design'

export type FieldMode = 'date' | 'time'

/** Keep `base`'s clock time with `picked`'s day, or `base`'s day with `picked`'s time. */
export function mergePicked(base: Date, picked: Date, mode: FieldMode): Date {
  return mode === 'date'
    ? new Date(picked.getFullYear(), picked.getMonth(), picked.getDate(), base.getHours(), base.getMinutes())
    : new Date(base.getFullYear(), base.getMonth(), base.getDate(), picked.getHours(), picked.getMinutes())
}

export function DateTimeField({
  label, mode, value, onChange, open, onToggle, years,
}: {
  label: string
  mode: FieldMode
  value: Date
  onChange: (d: Date) => void
  open: boolean
  onToggle: () => void
  /** Years offered off iOS, [from, to]. Default: this year to five years ahead. */
  years?: [number, number]
}) {
  const text = mode === 'date' ? fullDate(value) : fmtTime(value)
  return (
    <View>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${text}`}
        accessibilityHint={t(open ? 'rem.a11y.closePicker' : 'rem.a11y.openPicker')}
        accessibilityState={{ expanded: open }}
        style={styles.row}
      >
        <AppText variant="body" style={{ flexShrink: 1 }}>{label}</AppText>
        <View style={{ flex: 1, minWidth: 8 }} />
        <View style={[styles.pill, { backgroundColor: open ? iOS.tintFill : iOS.fill }]}>
          <AppText variant="body" weight="500" color={iOS.link} numberOfLines={2}>{text}</AppText>
        </View>
      </Pressable>
      {open ? (
        <View style={{ paddingBottom: 8 }}>
          {Platform.OS === 'ios' ? (
            <DateWheel
              value={value}
              mode={mode === 'date' ? 'date' : 'hourAndMinute'}
              onChange={(d) => onChange(mergePicked(value, d, mode))}
            />
          ) : mode === 'date' ? (
            <DateMenus value={value} onChange={onChange} years={years} />
          ) : (
            <TimeMenus value={value} onChange={onChange} />
          )}
        </View>
      ) : null}
    </View>
  )
}

function DateMenus({ value, onChange, years }: { value: Date; onChange: (d: Date) => void; years?: [number, number] }) {
  const y = value.getFullYear()
  const m = value.getMonth()
  const d = value.getDate()
  const [from, to] = years ?? [new Date().getFullYear(), new Date().getFullYear() + 5]
  const yearOptions = useMemo(() => {
    const out: { label: string; value: string }[] = []
    for (let i = Math.min(from, y); i <= Math.max(to, y); i++) out.push({ label: String(i), value: String(i) })
    return out
  }, [from, to, y])
  const monthOptions = useMemo(
    () => Array.from({ length: 12 }, (_, i) => ({ label: fmtDate(new Date(2000, i, 1), { month: 'long' }), value: String(i) })),
    [],
  )
  const last = new Date(y, m + 1, 0).getDate()
  const dayOptions = Array.from({ length: last }, (_, i) => ({ label: String(i + 1), value: String(i + 1) }))
  const set = (Y: number, M: number, D: number) => {
    const max = new Date(Y, M + 1, 0).getDate()
    onChange(new Date(Y, M, Math.min(D, max), value.getHours(), value.getMinutes()))
  }
  return (
    <View style={styles.menus}>
      <MenuPicker style={{ flex: 1 }} label={t('common.day')} options={dayOptions} value={String(d)} onChange={(v) => set(y, m, Number(v))} />
      <MenuPicker style={{ flex: 1.6 }} label={t('common.month')} options={monthOptions} value={String(m)} onChange={(v) => set(y, Number(v), d)} />
      <MenuPicker style={{ flex: 1.2 }} label={t('common.year')} options={yearOptions} value={String(y)} onChange={(v) => set(Number(v), m, d)} />
    </View>
  )
}

function TimeMenus({ value, onChange }: { value: Date; onChange: (d: Date) => void }) {
  const h = value.getHours()
  const min = value.getMinutes()
  const hourOptions = useMemo(
    () => Array.from({ length: 24 }, (_, i) => ({ label: fmtTime(new Date(2000, 0, 1, i, 0), { hour: 'numeric' }), value: String(i) })),
    [],
  )
  const minutes = Array.from({ length: 12 }, (_, i) => i * 5)
  if (!minutes.includes(min)) minutes.push(min)
  minutes.sort((a, b) => a - b)
  const minuteOptions = minutes.map((x) => ({ label: String(x).padStart(2, '0'), value: String(x) }))
  const set = (H: number, M: number) => {
    const x = new Date(value)
    x.setHours(H, M, 0, 0)
    onChange(x)
  }
  return (
    <View style={styles.menus}>
      <MenuPicker style={{ flex: 1 }} label={t('common.hour')} options={hourOptions} value={String(h)} onChange={(v) => set(Number(v), min)} />
      <MenuPicker style={{ flex: 1 }} label={t('common.minute')} options={minuteOptions} value={String(min)} onChange={(v) => set(h, Number(v))} />
    </View>
  )
}

const styles = StyleSheet.create({
  row: { minHeight: Math.max(TOUCH.min, LAYOUT.rowHeight) + 8, flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  pill: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6, flexShrink: 1 },
  menus: { flexDirection: 'row', gap: 8, paddingTop: 4 },
})
