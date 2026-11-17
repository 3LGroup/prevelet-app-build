/**
 * Small building blocks for the medication screens: the dialog shell, the
 * transient "recorded" confirmation, disclosure headers, check rows, state
 * glyphs and the two time pickers (a time of day for schedules; an intake
 * time for "I took it earlier").
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { AppText, Body, Button, DateWheel, Dialog, Footnote, Headline, Select, iOS } from '../ui'
import { MOTION, STATUS, TOUCH } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t, fmtClock, fmtWhen } from '../../lib/i18n'
import type { HistoryState } from '../../lib/meds/doses'

// ─── Dialog shell ───────────────────────────────────────────────────────────

export interface DialogAction {
  label: string
  onPress: () => void
  variant?: 'filled' | 'gray' | 'plain' | 'delete'
  loading?: boolean
  disabled?: boolean
  accessibilityLabel?: string
}

/** A centred, opaque dialog: title, optional body, free content, then actions. */
export function MedDialog({ open, onClose, title, body, children, actions }: {
  open: boolean
  onClose: () => void
  title: string
  body?: string
  children?: React.ReactNode
  actions: DialogAction[]
}) {
  return (
    <Dialog open={open} onClose={onClose}>
      <View style={styles.dialog} accessibilityViewIsModal>
        <Headline accessibilityRole="header">{title}</Headline>
        {body ? <Body color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{body}</Body> : null}
        {children ? <View style={{ marginTop: 16 }}>{children}</View> : null}
        <View style={styles.actions}>
          {actions.map((a) => (
            <Button
              key={a.label}
              variant={a.variant ?? 'filled'}
              onPress={a.onPress}
              loading={a.loading}
              disabled={a.disabled}
              accessibilityLabel={a.accessibilityLabel}
              className="flex-grow"
            >
              {a.label}
            </Button>
          ))}
        </View>
      </View>
    </Dialog>
  )
}

/** Wait for a closing modal before opening the next (iOS can't present over one that is dismissing). */
export function afterModal(fn: () => void): void {
  setTimeout(fn, Platform.OS === 'ios' ? 450 : 0)
}

// ─── Transient confirmation ─────────────────────────────────────────────────

/**
 * "Medication recorded successfully" for ~3 s. A polite live region (and an
 * explicit announcement on iOS) so screen-reader users hear it too.
 */
export function useToast(): { node: React.ReactNode; show: (msg: string, tone?: 'success' | 'info') => void } {
  const [msg, setMsg] = useState<{ text: string; tone: 'success' | 'info' } | null>(null)
  const opacity = useRef(new Animated.Value(0)).current
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const show = useCallback((text: string, tone: 'success' | 'info' = 'success') => {
    if (timer.current) clearTimeout(timer.current)
    setMsg({ text, tone })
    AccessibilityInfo.announceForAccessibility?.(text)
    Animated.timing(opacity, { toValue: 1, duration: MOTION.base, easing: Easing.out(Easing.quad), useNativeDriver: true }).start()
    timer.current = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: MOTION.base, easing: Easing.in(Easing.quad), useNativeDriver: true })
        .start(() => setMsg(null))
    }, 3000)
  }, [opacity])
  const node = msg ? (
    <Animated.View style={[styles.toast, { opacity }]} accessibilityLiveRegion="polite" accessibilityRole="alert">
      <Ionicons name={msg.tone === 'success' ? 'checkmark-circle' : 'information-circle'} size={20}
        color={msg.tone === 'success' ? STATUS.normal : iOS.secondaryLabel} />
      <View style={{ width: 8 }} />
      <Body style={{ flex: 1 }}>{msg.text}</Body>
    </Animated.View>
  ) : null
  return { node, show }
}

// ─── Controls ───────────────────────────────────────────────────────────────

/** A text button (tappable text uses the AA link colour), 44pt target. */
export function LinkText({ label, onPress, accessibilityLabel }: { label: string; onPress: () => void; accessibilityLabel?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} hitSlop={6} style={styles.link}>
      <AppText variant="body" weight="600" color={iOS.link}>{label}</AppText>
    </Pressable>
  )
}

/** A disclosure header: label + chevron, announces expanded state. */
export function Disclosure({ label, expanded, onToggle, accessibilityLabel }: {
  label: string; expanded: boolean; onToggle: () => void; accessibilityLabel?: string
}) {
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ expanded }}
      style={styles.disclosure}
    >
      <AppText variant="body" weight="600" style={{ flex: 1 }}>{label}</AppText>
      <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={iOS.secondaryLabel} />
    </Pressable>
  )
}

/** A checkbox row (role checkbox, 44pt). */
export function CheckRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable
      onPress={() => onChange(!checked)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      style={styles.check}
    >
      <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={24} color={checked ? iOS.tint : iOS.secondaryLabel} />
      <View style={{ width: 10 }} />
      <Body style={{ flex: 1 }}>{label}</Body>
    </Pressable>
  )
}

/** Choice chips (single select) — large, wrap at 200 % text. */
export function ChoiceChips<T extends string>({ options, value, onChange, accessibilityLabel }: {
  options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; accessibilityLabel?: string
}) {
  return (
    <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel}>
      {options.map((o) => {
        const on = o.value === value
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, checked: on }}
            style={[styles.chip, on ? styles.chipOn : null]}
          >
            {on ? <Ionicons name="checkmark" size={16} color={iOS.link} style={{ marginEnd: 4 }} /> : null}
            <AppText variant="subhead" weight={on ? '600' : '500'} color={on ? iOS.link : iOS.label}>{o.label}</AppText>
          </Pressable>
        )
      })}
    </View>
  )
}

// ─── State glyph (icon + colour; the label is always shown beside it) ───────

export const STATE_GLYPH: Record<HistoryState | 'prn', { icon: keyof typeof Ionicons.glyphMap; color: string }> = {
  on_time: { icon: 'checkmark-circle', color: STATUS.normal },
  late: { icon: 'checkmark-circle-outline', color: STATUS.normal },
  skipped: { icon: 'remove-circle-outline', color: iOS.secondaryLabel },
  unconfirmed: { icon: 'help-circle-outline', color: STATUS.elevated },
  missed: { icon: 'close-circle-outline', color: STATUS.elevated },
  scheduled: { icon: 'ellipse-outline', color: iOS.tertiaryLabel },
  prn: { icon: 'add-circle-outline', color: iOS.tint },
}

// ─── Time pickers ───────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, '0')
const toHHMM = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
const fromHHMM = (s: string) => { const [h, m] = s.split(':').map(Number); const d = new Date(); d.setHours(h || 0, m || 0, 0, 0); return d }

/** A time of day ("HH:MM") for a schedule. iOS: the native wheel; elsewhere 15-minute steps. */
export function TimeOfDayPicker({ value, onChange, label }: { value: string; onChange: (hhmm: string) => void; label?: string }) {
  const options = useMemo(() => {
    const list: string[] = []
    for (let h = 0; h < 24; h++) for (const m of [0, 15, 30, 45]) list.push(`${pad(h)}:${pad(m)}`)
    if (value && !list.includes(value)) list.push(value)
    return list.sort().map((v) => ({ value: v, label: fmtClock(v) }))
  }, [value])
  if (Platform.OS === 'ios') {
    return (
      <View>
        {label ? <Footnote color={iOS.secondaryLabel} style={{ marginBottom: 4 }}>{label}</Footnote> : null}
        <DateWheel mode="hourAndMinute" value={fromHHMM(value)} onChange={(d) => onChange(toHHMM(d))} />
      </View>
    )
  }
  return <Select label={label} options={options} value={value} onChange={onChange} placeholder={t('med.pickTime')} />
}

/**
 * When a dose was actually taken, up to now. iOS: the time wheel (a time
 * later than now is read as yesterday); elsewhere the last 24 hours in
 * 15-minute steps.
 */
export function IntakeTimePicker({ value, onChange, label }: { value: Date; onChange: (d: Date) => void; label?: string }) {
  const options = useMemo(() => {
    const now = new Date()
    const step = new Date(now)
    step.setMinutes(Math.floor(now.getMinutes() / 15) * 15, 0, 0)
    const list: { value: string; label: string }[] = [{ value: String(now.getTime()), label: t('med.justNow') }]
    for (let i = 0; i < 96; i++) {
      const d = new Date(step.getTime() - i * 15 * 60_000)
      if (d.getTime() >= now.getTime() - 60_000) continue
      list.push({ value: String(d.getTime()), label: fmtWhen(d) })
    }
    if (!list.some((o) => o.value === String(value.getTime()))) list.push({ value: String(value.getTime()), label: fmtWhen(value) })
    return list
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (Platform.OS === 'ios') {
    return (
      <View>
        {label ? <Footnote color={iOS.secondaryLabel} style={{ marginBottom: 4 }}>{label}</Footnote> : null}
        <DateWheel
          mode="hourAndMinute"
          value={value}
          onChange={(d) => {
            const now = new Date()
            const x = new Date(now)
            x.setHours(d.getHours(), d.getMinutes(), 0, 0)
            if (x.getTime() > now.getTime()) x.setDate(x.getDate() - 1)
            onChange(x)
          }}
        />
        <Footnote color={iOS.secondaryLabel} style={{ marginTop: 4 }}>{fmtWhen(value)}</Footnote>
      </View>
    )
  }
  return <Select label={label} options={options} value={String(value.getTime())} onChange={(v) => onChange(new Date(Number(v)))} />
}

const styles = StyleSheet.create({
  dialog: { padding: 20 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 20 },
  toast: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 14,
    backgroundColor: iOS.fillSecondary, marginTop: 12,
  },
  link: { minHeight: TOUCH.min, minWidth: TOUCH.min, justifyContent: 'center', alignItems: 'flex-end' },
  disclosure: { minHeight: TOUCH.min, flexDirection: 'row', alignItems: 'center' },
  check: { minHeight: TOUCH.min, flexDirection: 'row', alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: TOUCH.min, paddingHorizontal: 14, borderRadius: 999, flexDirection: 'row', alignItems: 'center',
    backgroundColor: iOS.fillSecondary, borderWidth: 1.5, borderColor: 'transparent',
  },
  chipOn: { backgroundColor: theme.surface.solid, borderColor: iOS.tint },
})
