/**
 * Native iOS controls — the scroll wheel, the segmented control, the date
 * wheel and Swift Charts — each with a drawn fallback for web and Android.
 *
 * On iOS these are SwiftUI views rendered through @expo/ui (0.2.0-beta.9):
 *   NumberWheel   Picker  variant="wheel"      — the Clock / Settings wheel
 *   Segmented     Picker  variant="segmented"  — UISegmentedControl
 *   DateWheel     DateTimePicker variant="wheel"
 *   NativeChart   Chart   (Swift Charts)       — line, bar, area
 * The platform draws them, animates them and handles their accessibility.
 *
 * WHY WHEELS. Typing a number is the hardest thing to do on a phone for the
 * people who use this app: a small keypad, a decimal point, easy to mistype
 * 72 as 7.2. A wheel is bounded to sensible values, starts on a sensible
 * value, and cannot produce an impossible reading.
 */
import React, { useEffect, useMemo, useRef } from 'react'
import {
  View, Pressable, Animated, StyleSheet, Platform,
  type StyleProp, type ViewStyle, type NativeSyntheticEvent, type NativeScrollEvent,
} from 'react-native'
import Svg, { Path, Rect, Line, Circle, Defs, LinearGradient as SvgLinear, Stop, Text as SvgText } from 'react-native-svg'
import { AppText } from './Text'
import { BRAND, PLAIN, SYSTEM } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t as tr, fmtDate, fmtTime } from '../../lib/i18n'
import { IS_RTL } from '../../lib/locale'
import { CHART_DIRECTION, FIXED_SIDES, WEB_LTR } from '../../lib/direction'
import { labelsThatFit, timeFractions } from '../../lib/chartAxis'

const IOS = Platform.OS === 'ios'

type SwiftUIModule = typeof import('@expo/ui/swift-ui')
let SwiftUI: SwiftUIModule | null = null
if (IOS) {
  try { SwiftUI = require('@expo/ui/swift-ui') } catch { SwiftUI = null }
}

// ── NumberWheel ─────────────────────────────────────────────────────────────

export interface NumberWheelProps {
  value: number | null
  onChange: (value: number) => void
  min: number
  max: number
  step?: number
  /** Digits after the point, e.g. 1 for HbA1c 7.2. Inferred from `step` if omitted. */
  decimals?: number
  unit?: string
  /** Where the wheel starts when `value` is empty — a sensible, typical value. */
  initial?: number
  style?: StyleProp<ViewStyle>
  accessibilityLabel?: string
}

function buildValues(min: number, max: number, step: number, decimals: number) {
  const out: number[] = []
  const n = Math.round((max - min) / step)
  for (let i = 0; i <= n; i++) out.push(Number((min + i * step).toFixed(decimals)))
  return out
}

function nearestIndex(values: number[], v: number) {
  let best = 0
  for (let i = 1; i < values.length; i++) if (Math.abs(values[i] - v) < Math.abs(values[best] - v)) best = i
  return best
}

export function NumberWheel({
  value, onChange, min, max, step = 1, decimals, unit, initial, style, accessibilityLabel,
}: NumberWheelProps) {
  const dp = decimals ?? (String(step).split('.')[1]?.length ?? 0)
  const values = useMemo(() => buildValues(min, max, step, dp), [min, max, step, dp])
  const labels = useMemo(
    () => values.map((v) => `${v.toFixed(dp)}${unit ? ` ${unit}` : ''}`),
    [values, dp, unit],
  )
  const index = nearestIndex(values, value ?? initial ?? values[Math.floor(values.length / 2)])

  // A wheel always shows a value, so commit the starting one — otherwise the
  // screen shows "74" while the form still holds nothing.
  const seeded = useRef(false)
  useEffect(() => {
    if (!seeded.current && value == null) { seeded.current = true; onChange(values[index]) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (SwiftUI) {
    const { Host, Picker } = SwiftUI
    return (
      <Host style={[{ height: 200, alignSelf: 'stretch' }, style]}>
        <Picker
          variant="wheel"
          options={labels}
          selectedIndex={index}
          onOptionSelected={({ nativeEvent }) => onChange(values[nativeEvent.index])}
        />
      </Host>
    )
  }
  return (
    <JsWheel
      labels={labels}
      index={index}
      onIndex={(i) => onChange(values[i])}
      style={style}
      accessibilityLabel={accessibilityLabel}
    />
  )
}

/**
 * A wheel for a value that may legitimately be ABSENT (height, eGFR, a
 * baseline weight). A wheel always shows a number, so rendering one
 * unconditionally would record a value nobody entered. This shows an "Add"
 * button until the person opts in, and a way back to "not set".
 */
export function OptionalNumberWheel({
  addLabel, clearLabel = tr('common.remove'), value, onChange, ...wheel
}: Omit<NumberWheelProps, 'onChange' | 'value'> & {
  value: number | null
  onChange: (value: number | null) => void
  addLabel: string
  clearLabel?: string
}) {
  const { Button } = require('./button') as typeof import('./button')
  if (value == null) {
    return <Button variant="tinted" onPress={() => onChange(wheel.initial ?? wheel.min)}>{addLabel}</Button>
  }
  return (
    <View>
      <NumberWheel {...wheel} value={value} onChange={onChange} />
      <Button variant="plain" onPress={() => onChange(null)}>{clearLabel}</Button>
    </View>
  )
}

/**
 * The drawn wheel for web and Android: a snapping list whose rows tilt and
 * fade away from the centre band, like the iOS wheel it stands in for.
 */
const ROW = 40
const VISIBLE = 5

function JsWheel({
  labels, index, onIndex, style, accessibilityLabel,
}: {
  labels: string[]; index: number; onIndex: (i: number) => void
  style?: StyleProp<ViewStyle>; accessibilityLabel?: string
}) {
  const scrollY = useRef(new Animated.Value(index * ROW)).current
  const ref = useRef<any>(null)
  const current = useRef(index)
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const t = setTimeout(() => ref.current?.scrollTo?.({ y: index * ROW, animated: false }), 0)
    return () => clearTimeout(t)
  // only on mount: afterwards the wheel is the source of truth
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y
    const i = Math.max(0, Math.min(labels.length - 1, Math.round(y / ROW)))
    if (i !== current.current) { current.current = i; onIndex(i) }
    // web has no reliable momentum-end event: snap once scrolling goes quiet
    if (settle.current) clearTimeout(settle.current)
    settle.current = setTimeout(() => ref.current?.scrollTo?.({ y: i * ROW, animated: true }), 110)
  }

  return (
    <View
      style={[{ height: ROW * VISIBLE, alignSelf: 'stretch' }, style]}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text: labels[current.current] }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        const d = e.nativeEvent.actionName === 'increment' ? 1 : -1
        const i = Math.max(0, Math.min(labels.length - 1, current.current + d))
        ref.current?.scrollTo?.({ y: i * ROW, animated: true })
      }}
    >
      {/* the selection band, behind the rows */}
      <View pointerEvents="none" style={styles.band} />
      <Animated.ScrollView
        ref={ref}
        showsVerticalScrollIndicator={false}
        snapToInterval={ROW}
        decelerationRate="fast"
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingVertical: ROW * 2 }}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: false, listener: onScroll,
        })}
        style={Platform.OS === 'web' ? ({ scrollSnapType: 'y mandatory' } as any) : null}
      >
        {labels.map((l, i) => {
          const r = [(i - 2) * ROW, (i - 1) * ROW, i * ROW, (i + 1) * ROW, (i + 2) * ROW]
          const opacity = scrollY.interpolate({ inputRange: r, outputRange: [0.18, 0.45, 1, 0.45, 0.18], extrapolate: 'clamp' })
          const rotateX = scrollY.interpolate({ inputRange: r, outputRange: ['46deg', '24deg', '0deg', '-24deg', '-46deg'], extrapolate: 'clamp' })
          const scale = scrollY.interpolate({ inputRange: r, outputRange: [0.84, 0.93, 1, 0.93, 0.84], extrapolate: 'clamp' })
          return (
            <Animated.View
              key={i}
              style={[styles.row, { opacity, transform: [{ perspective: 500 }, { rotateX }, { scale }] },
                Platform.OS === 'web' ? ({ scrollSnapAlign: 'center' } as any) : null]}
            >
              <AppText style={styles.rowText}>{l}</AppText>
            </Animated.View>
          )
        })}
      </Animated.ScrollView>
    </View>
  )
}

// ── Segmented ───────────────────────────────────────────────────────────────

export function Segmented({
  options, selectedIndex, onChange, style,
}: {
  options: string[]
  selectedIndex: number
  onChange: (index: number) => void
  style?: StyleProp<ViewStyle>
}) {
  if (SwiftUI) {
    const { Host, Picker } = SwiftUI
    return (
      <Host matchContents={{ vertical: true }} style={[{ alignSelf: 'stretch' }, style]}>
        <Picker
          variant="segmented"
          options={options}
          selectedIndex={selectedIndex}
          onOptionSelected={({ nativeEvent }) => onChange(nativeEvent.index)}
        />
      </Host>
    )
  }
  return (
    <View style={[styles.segTrack, style]} accessibilityRole="tablist">
      {options.map((o, i) => {
        const on = i === selectedIndex
        return (
          <Pressable
            key={o}
            onPress={() => onChange(i)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.seg, on ? styles.segOn : null]}
          >
            <AppText weight={on ? '600' : '500'} style={{ fontSize: 14, color: on ? PLAIN.label : PLAIN.secondaryLabel }}>
              {o}
            </AppText>
          </Pressable>
        )
      })}
    </View>
  )
}

// ── MenuPicker ──────────────────────────────────────────────────────────────

/**
 * A choice from a short list — "When was this?", a relationship, a status.
 * On iOS: SwiftUI Picker variant="menu", the system pop-up button. Elsewhere
 * the design system's Select.
 */
export function MenuPicker({
  label, options, value, onChange, placeholder, style,
}: {
  label?: string
  options: { label: string; value: string }[]
  value: string | undefined
  onChange: (value: string) => void
  placeholder?: string
  style?: StyleProp<ViewStyle>
}) {
  const idx = options.findIndex((o) => o.value === value)
  if (SwiftUI) {
    const { Host, Picker } = SwiftUI
    return (
      <View style={style}>
        {label ? <AppText weight="500" style={styles.menuLabel}>{label}</AppText> : null}
        <View style={styles.menuWell}>
          <Host matchContents={{ vertical: true }} style={{ alignSelf: 'stretch' }}>
            <Picker
              variant="menu"
              options={options.map((o) => o.label)}
              selectedIndex={idx >= 0 ? idx : null}
              onOptionSelected={({ nativeEvent }) => onChange(options[nativeEvent.index].value)}
              color={BRAND.indigo}
            />
          </Host>
        </View>
      </View>
    )
  }
  const { Select } = require('./select') as typeof import('./select')
  return (
    <View style={style}>
      <Select label={label} placeholder={placeholder} options={options} value={value} onChange={onChange} />
    </View>
  )
}

// ── DateWheel ───────────────────────────────────────────────────────────────

/**
 * The date and time wheels keep the English column order in Arabic (founder,
 * 23 Nov 2026: "the numbers keep them the same, they don't have to change
 * positions"). SwiftUI's wheel follows the app's right-to-left direction and has
 * no way to opt out (like Swift Charts), so in Arabic the JS wheels draw it,
 * held left-to-right with FIXED_SIDES.
 */
const NATIVE_WHEEL = !!SwiftUI && !IS_RTL
const pad2 = (n: number) => String(n).padStart(2, '0')

export function DateWheel({
  value, onChange, mode = 'date', style,
}: {
  value: Date | null
  onChange: (d: Date) => void
  mode?: 'date' | 'hourAndMinute'
  style?: StyleProp<ViewStyle>
}) {
  if (NATIVE_WHEEL && SwiftUI) {
    const { Host, DateTimePicker } = SwiftUI
    return (
      <Host style={[{ height: 200, alignSelf: 'stretch' }, style]}>
        <DateTimePicker
          variant="wheel"
          displayedComponents={mode}
          initialDate={(value ?? new Date(1950, 0, 1)).toISOString()}
          onDateSelected={onChange}
          color={BRAND.indigo}
        />
      </Host>
    )
  }
  if (mode === 'hourAndMinute') {
    // hour · minute
    const t0 = value ?? new Date(2000, 0, 1, 8, 0)
    const setHM = (h: number, m: number) => { const n = new Date(t0); n.setHours(h, m, 0, 0); onChange(n) }
    const hours = Array.from({ length: 24 }, (_, h) => fmtTime(new Date(2000, 0, 1, h, 0), { hour: 'numeric' }))
    return (
      <View {...WEB_LTR} style={[{ flexDirection: 'row', gap: 6 }, FIXED_SIDES, style]}>
        <View style={{ flex: 1.2 }}>
          <JsWheel labels={hours} index={t0.getHours()}
            onIndex={(h) => setHM(h, t0.getMinutes())} accessibilityLabel={tr('common.hour')} />
        </View>
        <View style={{ flex: 1 }}>
          <JsWheel labels={Array.from({ length: 60 }, (_, m) => pad2(m))} index={t0.getMinutes()}
            onIndex={(m) => setHM(t0.getHours(), m)} accessibilityLabel={tr('common.minute')} />
        </View>
      </View>
    )
  }
  // web / Android / Arabic: three wheels, day · month · year
  const d = value ?? new Date(1950, 0, 1)
  const years = Array.from({ length: 111 }, (_, i) => new Date().getFullYear() - 110 + i)
  const months = Array.from({ length: 12 }, (_, i) => fmtDate(new Date(2000, i, 1), { month: 'short' }))
  const set = (y: number, m: number, day: number) => {
    const last = new Date(y, m + 1, 0).getDate()
    onChange(new Date(y, m, Math.min(day, last)))
  }
  return (
    <View {...WEB_LTR} style={[{ flexDirection: 'row', gap: 6 }, FIXED_SIDES, style]}>
      <View style={{ flex: 1 }}>
        <JsWheel labels={Array.from({ length: 31 }, (_, i) => String(i + 1))} index={d.getDate() - 1}
          onIndex={(i) => set(d.getFullYear(), d.getMonth(), i + 1)} accessibilityLabel={tr('common.day')} />
      </View>
      <View style={{ flex: 1.3 }}>
        <JsWheel labels={months} index={d.getMonth()}
          onIndex={(i) => set(d.getFullYear(), i, d.getDate())} accessibilityLabel={tr('common.month')} />
      </View>
      <View style={{ flex: 1.4 }}>
        <JsWheel labels={years.map(String)} index={years.indexOf(d.getFullYear())}
          onIndex={(i) => set(years[i], d.getMonth(), d.getDate())} accessibilityLabel={tr('common.year')} />
      </View>
    </View>
  )
}

// ── DateTimeWheel ───────────────────────────────────────────────────────────

/**
 * A day + time for something upcoming (a task's due time). The native
 * date-and-time wheel on iOS; elsewhere three wheels — the next two weeks,
 * the hour and the quarter-hour. Works in local time throughout.
 */
export function DateTimeWheel({
  value, onChange, style,
}: {
  value: Date
  onChange: (d: Date) => void
  style?: StyleProp<ViewStyle>
}) {
  if (NATIVE_WHEEL && SwiftUI) {
    const { Host, DateTimePicker } = SwiftUI
    return (
      <Host style={[{ height: 200, alignSelf: 'stretch' }, style]}>
        <DateTimePicker
          variant="wheel"
          displayedComponents="dateAndTime"
          initialDate={value.toISOString()}
          onDateSelected={onChange}
          color={BRAND.indigo}
        />
      </Host>
    )
  }
  const start = new Date(); start.setHours(0, 0, 0, 0)
  const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() + i); return d })
  const dayIndex = Math.max(0, Math.min(13, Math.round((new Date(value).setHours(0, 0, 0, 0) - start.getTime()) / 864e5)))
  const dayLabels = days.map((d, i) => (i === 0 ? tr('common.today') : i === 1 ? tr('common.tomorrow') : fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' })))
  const hours = Array.from({ length: 24 }, (_, h) => fmtTime(new Date(2000, 0, 1, h, 0), { hour: 'numeric' }))
  const mins = [0, 15, 30, 45]
  const set = (di: number, h: number, m: number) => {
    const d = new Date(days[di]); d.setHours(h, m, 0, 0); onChange(d)
  }
  const mi = Math.max(0, mins.indexOf(Math.floor(value.getMinutes() / 15) * 15))
  return (
    <View {...WEB_LTR} style={[{ flexDirection: 'row', gap: 6 }, FIXED_SIDES, style]}>
      <View style={{ flex: 1.6 }}>
        <JsWheel labels={dayLabels} index={dayIndex}
          onIndex={(i) => set(i, value.getHours(), mins[mi])} accessibilityLabel={tr('common.day')} />
      </View>
      <View style={{ flex: 1 }}>
        <JsWheel labels={hours} index={value.getHours()}
          onIndex={(h) => set(dayIndex, h, mins[mi])} accessibilityLabel={tr('common.hour')} />
      </View>
      <View style={{ flex: 0.8 }}>
        <JsWheel labels={mins.map((m) => String(m).padStart(2, '0'))} index={mi}
          onIndex={(i) => set(dayIndex, value.getHours(), mins[i])} accessibilityLabel={tr('common.minute')} />
      </View>
    </View>
  )
}

// ── NativeChart ─────────────────────────────────────────────────────────────

export interface ChartPoint {
  x: string
  y: number
  /** The point's real time (ms). When every point has one, the drawn chart spaces them by it. */
  at?: number
}

/**
 * Swift Charts on iOS. The fallback draws the same line or bar chart in SVG,
 * scaled to the data, with the same labels.
 */
export function NativeChart({
  data, type = 'line', height = 170, color = BRAND.indigo, drawn, style,
}: {
  data: ChartPoint[]
  type?: 'line' | 'bar' | 'area'
  height?: number
  color?: string
  /** Use the drawn chart on iOS too: it leaves out labels that would overlap (a lab test's many dates). */
  drawn?: boolean
  style?: StyleProp<ViewStyle>
}) {
  // Charts never mirror: time runs left-to-right in both languages (the
  // design rule, lib/direction.ts). Swift Charts follows the app's RTL
  // direction and has no way to opt out, so in Arabic the chart is drawn by
  // the SVG version, pinned left-to-right.
  if (SwiftUI && data.length > 0 && !IS_RTL && !drawn) {
    const { Host, Chart } = SwiftUI
    return (
      <Host style={[{ height, alignSelf: 'stretch' }, style]}>
        <Chart
          type={type}
          data={data.map((p) => ({ ...p, color }))}
          showGrid
          animate
          lineStyle={{ color, width: 3, pointStyle: 'circle', pointSize: 7 }}
          areaStyle={{ color }}
          barStyle={{ cornerRadius: 5, width: 16 }}
        />
      </Host>
    )
  }
  return <SvgChart data={data} type={type} height={height} color={color} style={style} />
}

const AXIS_SIZE = 14 // the label minimum; nothing in the type scale goes below it
const AXIS_CHAR = 7.6 // rough width of one axis character, for fitting labels

function SvgChart({
  data, type, height, color, style,
}: { data: ChartPoint[]; type: 'line' | 'bar' | 'area'; height: number; color: string; style?: StyleProp<ViewStyle> }) {
  const [w, setW] = React.useState(0)
  const ys = data.map((d) => d.y)
  const lo = Math.min(...ys, type === 'bar' ? 0 : Infinity), hi = Math.max(...ys)
  const span = hi - lo || 1
  // Small values keep their decimals, so 0.91 to 1.02 isn't labelled 1, 1, 1.
  const digits = ys.every(Number.isInteger) || span >= 4 ? 0 : span >= 0.4 ? 1 : 2
  const ticks = [...new Set([lo, lo + span / 2, hi].map((t) => Number(t.toFixed(digits))))]
  // The left margin fits the widest value (steps run to five digits).
  const padL = Math.max(30, Math.max(...ticks.map((t) => String(t).length)) * AXIS_CHAR + 10), padB = 26, padT = 10
  const iw = Math.max(0, w - padL - 6), ih = height - padB - padT
  // Bigger labels take more room: show every nth so they never overlap (the last one ends
  // at the edge, so it reaches half a label further left), counted
  // back from the newest so the latest point always has its label.
  const labelW = Math.max(0, ...data.map((d) => d.x.length)) * AXIS_CHAR
  const every = data.length > 1 ? Math.max(1, Math.ceil((labelW * 1.5 + 6) / (iw / (data.length - 1) || 1))) : 1
  const byTime = timeFractions(data.map((d) => d.at))
  const X = (i: number) => padL + (byTime ? byTime[i] * iw : data.length <= 1 ? iw / 2 : (i / (data.length - 1)) * iw)
  // A label is centred under its point, except the newest, which ends at the edge.
  const last = data.length - 1
  const labelX = (i: number) => Math.max(X(i), data[i].x.length * AXIS_CHAR / 2)
  const fits = byTime ? labelsThatFit(data.map((d, i) => {
    const wide = d.x.length * AXIS_CHAR, x = labelX(i)
    return i === last ? { left: x - wide, right: x } : { left: x - wide / 2, right: x + wide / 2 }
  })) : null
  const showLabel = (i: number) => (fits ? fits.has(i) : (last - i) % every === 0)
  const Y = (v: number) => padT + ih - ((v - lo) / span) * ih
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${X(i)},${Y(d.y)}`).join(' ')
  const bw = Math.min(18, iw / Math.max(1, data.length) * 0.5)
  return (
    <View {...WEB_LTR} style={[{ height, alignSelf: 'stretch' }, CHART_DIRECTION, style]} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && data.length > 0 ? (
        <Svg width={w} height={height}>
          <Defs>
            <SvgLinear id="areaFill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity={0.22} />
              <Stop offset="1" stopColor={color} stopOpacity={0} />
            </SvgLinear>
          </Defs>
          {ticks.map((t, i) => (
            <React.Fragment key={i}>
              <Line x1={padL} x2={w - 4} y1={Y(t)} y2={Y(t)} stroke={PLAIN.separator} strokeWidth={0.5} strokeDasharray="3 4" />
              <SvgText x={padL - 6} y={Y(t) + 5} fontSize={AXIS_SIZE} fill={PLAIN.secondaryLabel} textAnchor="end">{t}</SvgText>
            </React.Fragment>
          ))}
          {type === 'bar'
            ? data.map((d, i) => (
                <Rect key={i} x={X(i) - bw / 2} y={Y(d.y)} width={bw} height={Math.max(2, padT + ih - Y(d.y))} rx={5} fill={color} />
              ))
            : (
              <>
                <Path d={`${line} L${X(data.length - 1)},${padT + ih} L${X(0)},${padT + ih} Z`} fill="url(#areaFill)" />
                <Path d={line} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
                {data.map((d, i) => <Circle key={i} cx={X(i)} cy={Y(d.y)} r={3.5} fill={theme.surface.solid} stroke={color} strokeWidth={2} />)}
              </>
            )}
          {data.map((d, i) => (showLabel(i) ? (
            <SvgText key={`x${i}`} x={labelX(i)} y={height - 6} fontSize={AXIS_SIZE} fill={PLAIN.secondaryLabel} textAnchor={i > 0 && i === last ? 'end' : 'middle'}>{d.x}</SvgText>
          ) : null))}
        </Svg>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  menuLabel: { fontSize: 14, color: PLAIN.secondaryLabel, marginBottom: 6, marginStart: 4 },
  menuWell: {
    minHeight: 50, borderRadius: 14, paddingHorizontal: 8, justifyContent: 'center',
    backgroundColor: theme.surface.wheelWell,
  },
  band: {
    position: 'absolute', left: 4, right: 4, top: ROW * 2, height: ROW,
    borderRadius: 12, backgroundColor: theme.surface.wheelBand,
  },
  row: { height: ROW, alignItems: 'center', justifyContent: 'center' },
  rowText: { fontSize: 21, color: PLAIN.label, fontVariant: ['tabular-nums'] },
  segTrack: {
    flexDirection: 'row', height: 34, borderRadius: 999, padding: 2,
    backgroundColor: SYSTEM.fillSecondary as unknown as string,
  },
  seg: { flex: 1, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  segOn: {
    backgroundColor: theme.surface.solid,
    shadowColor: theme.surface.controlShadow, shadowOpacity: 0.1, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
})

export default NumberWheel
