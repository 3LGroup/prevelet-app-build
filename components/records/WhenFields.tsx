/**
 * Date and time fields for things that ALREADY happened — a reading taken
 * earlier, a visit, an admission, a report's collection date. A compact row
 * shows the value; tapping it opens the wheel underneath.
 *
 * iOS: the native date / hour-and-minute wheels (any past date). Web and
 * Android: the design system's day · month · year wheels for dates, and two
 * menus (hour on the 12-hour clock, minute) for times — the shared
 * DateTimeWheel only looks two weeks AHEAD, which suits tasks, not records.
 */
import React, { useMemo, useState } from 'react'
import { View, Pressable, StyleSheet, Platform } from 'react-native'
import { AppText, DateWheel, MenuPicker, iOS } from '../ui'
import { t, fmtDate, fmtTime } from '../../lib/i18n'
import { TOUCH } from '../../constants/design'

function FieldRow({ label, value, open, onPress }: { label: string; value: string; open: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      accessibilityHint={open ? t('rec.fieldCloseHint') : t('rec.fieldChangeHint')}
      accessibilityState={{ expanded: open }}
      style={styles.row}
    >
      <AppText variant="body" color={iOS.label} style={{ flex: 1 }}>{label}</AppText>
      <View style={{ width: 12 }} />
      <AppText variant="body" weight="600" color={iOS.link}>{value}</AppText>
    </Pressable>
  )
}

export function DateField({ label, value, onChange }: { label: string; value: Date; onChange: (d: Date) => void }) {
  const [open, setOpen] = useState(false)
  const shown = fmtDate(value, { day: 'numeric', month: 'long', year: 'numeric' })
  return (
    <View>
      <FieldRow label={label} value={shown} open={open} onPress={() => setOpen((o) => !o)} />
      {open ? (
        <DateWheel
          value={value}
          onChange={(d) => {
            // Keep the time of day; change only the calendar day.
            const x = new Date(value)
            x.setFullYear(d.getFullYear(), d.getMonth(), d.getDate())
            onChange(x)
          }}
        />
      ) : null}
    </View>
  )
}

export function TimeField({ label, value, onChange }: { label: string; value: Date; onChange: (d: Date) => void }) {
  const [open, setOpen] = useState(false)
  const set = (h: number, m: number) => {
    const x = new Date(value)
    x.setHours(h, m, 0, 0)
    onChange(x)
  }
  const hours = useMemo(() => Array.from({ length: 24 }, (_, h) => ({
    label: fmtTime(new Date(2000, 0, 1, h, 0), { hour: 'numeric' }), value: String(h),
  })), [])
  const minutes = useMemo(() => {
    const opts = new Set<number>(Array.from({ length: 12 }, (_, i) => i * 5))
    opts.add(value.getMinutes())
    return [...opts].sort((a, b) => a - b).map((m) => ({ label: String(m).padStart(2, '0'), value: String(m) }))
  }, [value])
  return (
    <View>
      <FieldRow label={label} value={fmtTime(value)} open={open} onPress={() => setOpen((o) => !o)} />
      {open ? (
        Platform.OS === 'ios' ? (
          <DateWheel mode="hourAndMinute" value={value} onChange={(d) => set(d.getHours(), d.getMinutes())} />
        ) : (
          <View style={styles.menus}>
            <MenuPicker
              style={{ flex: 1 }}
              label={t('rec.hour')}
              options={hours}
              value={String(value.getHours())}
              onChange={(v) => set(Number(v), value.getMinutes())}
            />
            <View style={{ width: 12 }} />
            <MenuPicker
              style={{ flex: 1 }}
              label={t('rec.minute')}
              options={minutes}
              value={String(value.getMinutes())}
              onChange={(v) => set(value.getHours(), Number(v))}
            />
          </View>
        )
      ) : null}
    </View>
  )
}

/** "Measured: Today, 2:30 PM" — date and time for a past moment. */
export function DateTimeFields({
  dateLabel, timeLabel, value, onChange,
}: { dateLabel: string; timeLabel: string; value: Date; onChange: (d: Date) => void }) {
  return (
    <View>
      <DateField label={dateLabel} value={value} onChange={onChange} />
      <View style={styles.sep} />
      <TimeField label={timeLabel} value={value} onChange={onChange} />
    </View>
  )
}

const styles = StyleSheet.create({
  row: { minHeight: TOUCH.min, flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  menus: { flexDirection: 'row', paddingVertical: 8 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: iOS.separator },
})
