/**
 * Gauges and progress — the ONLY place the loop gradient is allowed.
 *
 * v2's colour page labels the loop gradient "Gauges and progress only", and
 * this module is where that rule is enforced: these components own the
 * gradient so no card, button or background has a reason to reach for it.
 *
 * BalanceGauge is the system's custom "Balance gauge" widget. Progress and
 * Track are the stock ProgressView and slider track at the system's metrics
 * (4pt, capsule, systemFill ground, tinted fill).
 */
import React from 'react'
import { View, StyleSheet, type ViewStyle, type StyleProp } from 'react-native'
import Svg, { Defs, LinearGradient as SvgGradient, Stop, Path, Circle } from 'react-native-svg'
import { GRADIENT, BRAND, SYSTEM, CONTROL } from '../../constants/design'
import { theme } from '../../lib/theme'

// ── BalanceGauge ────────────────────────────────────────────────────────────

export interface BalanceGaugeProps {
  /** 0–1. Clamped, so a bad input cannot draw outside the arc. */
  value: number
  size?: number
  thickness?: number
  /** Deep mode swaps the track for the sunken Midnight step. */
  deep?: boolean
  children?: React.ReactNode
}

/** A 240-degree arc opening at the bottom — a dial rather than a ring. */
export function BalanceGauge({
  value, size = 132, thickness = 12, deep = false, children,
}: BalanceGaugeProps) {
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))

  const SWEEP = 240
  const START = 150 // degrees from the positive x-axis, clockwise
  const r = (size - thickness) / 2
  const c = size / 2

  const pt = (deg: number) => {
    const rad = (deg * Math.PI) / 180
    return { x: c + r * Math.cos(rad), y: c + r * Math.sin(rad) }
  }
  const arc = (fromDeg: number, sweep: number) => {
    const a = pt(fromDeg), b = pt(fromDeg + sweep)
    return `M ${a.x} ${a.y} A ${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${b.x} ${b.y}`
  }

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs>
          <SvgGradient id="loopArc" x1="0" y1="0" x2="1" y2="1">
            {GRADIENT.loop.map((col, i) => (
              <Stop key={i} offset={`${(i / (GRADIENT.loop.length - 1)) * 100}%`} stopColor={col} />
            ))}
          </SvgGradient>
        </Defs>
        {/* Track: Mist, the brand's designated track colour. */}
        <Path
          d={arc(START, SWEEP)}
          stroke={deep ? theme.brand.inkSunken : BRAND.mist}
          strokeWidth={thickness} strokeLinecap="round" fill="none"
        />
        {v > 0 && (
          <Path
            d={arc(START, Math.max(SWEEP * v, 0.6))}
            stroke="url(#loopArc)"
            strokeWidth={thickness} strokeLinecap="round" fill="none"
          />
        )}
        {v > 0 && (
          <Circle
            cx={pt(START + SWEEP * v).x} cy={pt(START + SWEEP * v).y}
            r={thickness * 0.42} fill={theme.surface.solid}
            stroke={BRAND.indigo} strokeWidth={2}
          />
        )}
      </Svg>
      <View style={styles.center}>{children}</View>
    </View>
  )
}

// ── Ring ────────────────────────────────────────────────────────────────────

/** A closed ring, for a card-sized figure rather than a screen's hero dial. */
export function Ring({
  value, size = 96, thickness = 10, children,
}: { value: number; size?: number; thickness?: number; children?: React.ReactNode }) {
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))
  const r = (size - thickness) / 2
  const circ = 2 * Math.PI * r
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs>
          <SvgGradient id="loopRing" x1="0" y1="0" x2="1" y2="1">
            {GRADIENT.loop.map((col, i) => (
              <Stop key={i} offset={`${(i / (GRADIENT.loop.length - 1)) * 100}%`} stopColor={col} />
            ))}
          </SvgGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={BRAND.mist} strokeWidth={thickness} fill="none" />
        <Circle
          cx={size / 2} cy={size / 2} r={r}
          stroke="url(#loopRing)" strokeWidth={thickness} fill="none" strokeLinecap="round"
          strokeDasharray={`${circ * v} ${circ}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={styles.center}>{children}</View>
    </View>
  )
}

// ── Progress ────────────────────────────────────────────────────────────────

/**
 * Stock ProgressView: a 4pt capsule track in systemFill with a tinted fill.
 * `gradient` swaps the flat tint for the loop ramp, which the system does on
 * its own progress specimen.
 */
export function Progress({
  value, gradient = false, style,
}: { value: number; gradient?: boolean; style?: StyleProp<ViewStyle> }) {
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}
      style={[styles.track, style]}
    >
      <View style={[styles.fill, { width: `${v * 100}%` }]}>
        {gradient ? (
          <Svg width="100%" height="100%">
            <Defs>
              <SvgGradient id="loopBar" x1="0" y1="0" x2="1" y2="0">
                {GRADIENT.loop.map((col, i) => (
                  <Stop key={i} offset={`${(i / (GRADIENT.loop.length - 1)) * 100}%`} stopColor={col} />
                ))}
              </SvgGradient>
            </Defs>
            <Path d="M0 0 H1000 V10 H0 Z" fill="url(#loopBar)" />
          </Svg>
        ) : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  track: {
    height: CONTROL.progress.track,
    borderRadius: CONTROL.progress.track,
    backgroundColor: SYSTEM.fillTertiary,
    overflow: 'hidden',
  },
  fill: { height: '100%', borderRadius: CONTROL.progress.track, backgroundColor: BRAND.indigo },
})

export default BalanceGauge
