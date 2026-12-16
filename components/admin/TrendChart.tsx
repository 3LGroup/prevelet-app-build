import React, { useMemo, useState } from 'react'
import { Platform, Pressable, View } from 'react-native'
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg'
import { AppText } from '../ui/Text'
import { iOS } from '../ui/ios'
import { SPACE, TOUCH } from '../../constants/design'
import { CHART_DIRECTION, WEB_LTR } from '../../lib/direction'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { niceMax } from '../../lib/admin/kpi'
import { fmtDay } from '../../lib/admin/format'

export interface TrendPoint { day: string; value: number }

const HEIGHT = 200
const PAD = { top: 12, right: 8, bottom: 28, left: 36 }
const AXIS = 14 // the label minimum

/** The bar's top corners are rounded and its foot sits flat on the baseline. */
function barPath(x: number, y: number, w: number, base: number) {
  const r = Math.min(4, w / 2, (base - y) / 2)
  return `M${x},${base} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${base} Z`
}

/**
 * One series per day, in one hue: bars for events, a line for a level. The title
 * names the series, so there is no legend. Hover, tap or the arrow keys read any
 * day, and the same numbers are one tap away as a table. Time always runs
 * left to right, in Arabic too.
 */
export function TrendChart({ title, data, kind = 'bar' }: { title: string; data: TrendPoint[]; kind?: 'bar' | 'line' }) {
  const [width, setWidth] = useState(0)
  const [active, setActive] = useState<number | null>(null)
  const [asTable, setAsTable] = useState(false)

  const total = useMemo(() => data.reduce((sum, p) => sum + p.value, 0), [data])
  const top = useMemo(() => niceMax(Math.max(0, ...data.map((p) => p.value))), [data])
  const empty = total === 0

  const inner = Math.max(0, width - PAD.left - PAD.right)
  const base = HEIGHT - PAD.bottom
  const step = data.length ? inner / data.length : 0
  const X = (i: number) => PAD.left + step * (i + 0.5)
  const Y = (v: number) => base - (v / top) * (base - PAD.top)
  const barW = Math.max(2, Math.min(14, step * 0.6))

  const fromPointer = (e: any) => {
    const x = e?.nativeEvent?.offsetX ?? e?.nativeEvent?.locationX
    if (typeof x !== 'number' || !step) return
    setActive(Math.max(0, Math.min(data.length - 1, Math.floor((x - PAD.left) / step))))
  }
  const onKey = (e: any) => {
    if (e?.key !== 'ArrowLeft' && e?.key !== 'ArrowRight') return
    e.preventDefault?.()
    const move = e.key === 'ArrowRight' ? 1 : -1
    setActive((i) => Math.max(0, Math.min(data.length - 1, i === null ? (move > 0 ? 0 : data.length - 1) : i + move)))
  }

  // Pointer events on the web; a tap or drag in the phone apps, where the scroll view still scrolls.
  const reading = Platform.OS === 'web'
    ? { onPointerMove: fromPointer, onPointerDown: fromPointer, onPointerLeave: () => setActive(null) }
    : { onStartShouldSetResponder: () => true, onResponderGrant: fromPointer, onResponderMove: fromPointer }

  const point = active !== null ? data[active] : null
  const tipLeft = active !== null ? Math.max(0, Math.min(width - 120, X(active) - 60)) : 0
  const labelled = data.length > 2 ? [0, Math.floor((data.length - 1) / 2), data.length - 1] : data.map((_, i) => i)

  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACE[2], flexWrap: 'wrap' }}>
        <AppText variant="headline" style={{ flexShrink: 1 }}>{title}</AppText>
        {!empty ? (
          <Pressable
            onPress={() => setAsTable((on) => !on)}
            accessibilityRole="button"
            style={{ minHeight: TOUCH.min, justifyContent: 'center' }}
          >
            <AppText variant="subhead" color={iOS.link}>{asTable ? t('adm.showChart') : t('adm.showTable')}</AppText>
          </Pressable>
        ) : null}
      </View>

      {empty ? (
        <AppText color={theme.text.secondaryStrong} style={{ paddingVertical: SPACE[5] }}>{t('adm.chartEmpty')}</AppText>
      ) : asTable ? (
        <View style={{ marginTop: SPACE[2] }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: SPACE[1] }}>
            <AppText variant="subhead" color={theme.text.secondaryStrong}>{t('adm.day')}</AppText>
            <AppText variant="subhead" color={theme.text.secondaryStrong}>{t('adm.value')}</AppText>
          </View>
          {data.filter((p) => p.value > 0).map((p) => (
            <View key={p.day} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: SPACE[1], borderTopWidth: 1, borderTopColor: iOS.separator as string }}>
              <AppText>{fmtDay(p.day)}</AppText>
              <AppText weight="600">{p.value}</AppText>
            </View>
          ))}
        </View>
      ) : (
        <View
          {...WEB_LTR}
          style={[{ height: HEIGHT, alignSelf: 'stretch', marginTop: SPACE[2] }, CHART_DIRECTION]}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          accessible
          accessibilityLabel={`${title}: ${total}. ${fmtDay(data[0].day)} – ${fmtDay(data[data.length - 1].day)}`}
          {...({ focusable: true, onKeyDown: onKey, tabIndex: 0 } as object)}
        >
          {width > 0 ? (
            <Svg width={width} height={HEIGHT} style={{ pointerEvents: 'none' } as object}>
              {[0, top / 2, top].map((v) => (
                <React.Fragment key={v}>
                  <Line x1={PAD.left} x2={width - PAD.right} y1={Y(v)} y2={Y(v)} stroke={iOS.separator as string} strokeWidth={1} />
                  {Number.isInteger(v) ? (
                    <SvgText x={PAD.left - 6} y={Y(v) + 5} fontSize={AXIS} fill={theme.text.secondaryStrong} textAnchor="end">{v}</SvgText>
                  ) : null}
                </React.Fragment>
              ))}
              {kind === 'bar'
                ? data.map((p, i) => (p.value > 0 ? (
                    <Path
                      key={p.day}
                      d={barPath(X(i) - barW / 2, Y(p.value), barW, base)}
                      fill={theme.brand.tint}
                      opacity={active === null || active === i ? 1 : 0.45}
                    />
                  ) : null))
                : (
                  <Path
                    d={data.map((p, i) => `${i ? 'L' : 'M'}${X(i)},${Y(p.value)}`).join(' ')}
                    stroke={theme.brand.tint}
                    strokeWidth={2}
                    fill="none"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}
              {active !== null ? (
                <>
                  <Line x1={X(active)} x2={X(active)} y1={PAD.top} y2={base} stroke={theme.text.secondaryStrong} strokeWidth={1} />
                  {kind === 'line' ? <Circle cx={X(active)} cy={Y(data[active].value)} r={5} fill={theme.brand.tint} stroke={theme.surface.solid} strokeWidth={2} /> : null}
                </>
              ) : null}
              {labelled.map((i) => (
                <SvgText
                  key={i}
                  x={i === 0 ? PAD.left : i === data.length - 1 ? width - PAD.right : X(i)}
                  y={HEIGHT - 8}
                  fontSize={AXIS}
                  fill={theme.text.secondaryStrong}
                  textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'}
                >
                  {fmtDay(data[i].day)}
                </SvgText>
              ))}
            </Svg>
          ) : null}
          {/* The hit area covers the whole plot, far bigger than any mark. */}
          <View
            style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, touchAction: 'pan-y' } as object}
            {...reading}
          />
          {point ? (
            <View
              style={{
                position: 'absolute', top: 0, left: tipLeft, width: 120, padding: SPACE[2], borderRadius: 10,
                backgroundColor: theme.surface.solid, borderWidth: 1, borderColor: iOS.separator as string, pointerEvents: 'none',
              }}
            >
              <AppText variant="subhead" color={theme.text.secondaryStrong}>{fmtDay(point.day)}</AppText>
              <AppText weight="600">{point.value}</AppText>
            </View>
          ) : null}
        </View>
      )}
    </View>
  )
}
