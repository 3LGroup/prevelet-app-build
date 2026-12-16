/**
 * A progress ring with a word or number in its centre (Activity's step goal).
 * Same drawing as the Weekly Progress ring: track #C2C8E6, periwinkle fill,
 * stroke 7, clockwise from the top and never mirrored. The centre text is always
 * written, so progress never rests on colour alone.
 */
import React from 'react'
import { View, StyleSheet } from 'react-native'
import Svg, { Circle } from 'react-native-svg'
import { AppText } from './Text'
import { theme } from '../../lib/theme'
import { CHART_DIRECTION, WEB_LTR } from '../../lib/direction'
import { GEIST_FACE } from '../../lib/latinType'

export function ProgressRing({ share, label, size = 96, stroke = 7 }: {
  /** 0–1 */
  share: number
  label: string
  size?: number
  stroke?: number
}) {
  const v = Math.max(0, Math.min(1, Number.isFinite(share) ? share : 0))
  const r = (size - stroke) / 2
  const circ = 2 * Math.PI * r
  return (
    <View {...WEB_LTR} style={[{ width: size, height: size }, CHART_DIRECTION]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={theme.progress.track} strokeWidth={stroke} fill="none" />
        {v > 0 ? (
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={theme.progress.fill} strokeWidth={stroke} fill="none"
            strokeLinecap="round" strokeDasharray={`${circ * v} ${circ}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        ) : null}
      </Svg>
      <View style={styles.center}>
        <AppText weight="600" maxFontSizeMultiplier={1.3}
          style={{ fontFamily: GEIST_FACE.semibold, fontWeight: 'normal', fontSize: size >= 90 ? 20 : 14, lineHeight: size >= 90 ? 28 : 20, color: theme.text.primary, writingDirection: 'ltr' }}>
          {label}
        </AppText>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
})
