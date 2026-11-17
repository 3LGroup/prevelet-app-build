import React, { useEffect, useState } from 'react'
import { ActivityIndicator, Platform, Pressable, View, useWindowDimensions, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { DateField as WheelDateField } from '../records/WhenFields'
import { AppText, TextInput } from '../ui/Text'
import { iOS } from '../ui/ios'
import { RADIUS, SHADOW, SPACE, STATUS, TOUCH } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { IS_RTL } from '../../lib/locale'
import { deltaLabel, fmtClock } from '../../lib/admin/format'
import { isValidRange, type DateRange } from '../../lib/admin/kpi'
import { dayKeyIn } from '../../lib/meds/zone'
import { useAdminFilters, useDemoViewer } from './AdminContext'

const SEPARATOR = iOS.separator as string

/** Which navigation fits: a sidebar on a desktop, a rail on a tablet, tabs on a phone. */
export function useAdminLayout() {
  const { width } = useWindowDimensions()
  const nav: 'sidebar' | 'rail' | 'tabs' = width >= 1100 ? 'sidebar' : width >= 700 ? 'rail' : 'tabs'
  const content = width - (nav === 'sidebar' ? 248 : nav === 'rail' ? 96 : 0)
  return { nav, width, content, kpiColumns: content >= 960 ? 4 : content >= 340 ? 2 : 1, wideTable: content >= 860 }
}

/**
 * A hover style for the website. NativeWind drops a Pressable's whole style when it is a
 * function in the phone apps, so they get the plain style.
 */
export function hoverable(base: StyleProp<ViewStyle>, hover?: ViewStyle): PressableProps['style'] {
  if (Platform.OS !== 'web' || !hover) return base
  return ({ pressed, hovered }: any) => [base, (pressed || hovered) && hover]
}

/** The card: an opaque surface with a hairline, and no shadow. */
export function Panel({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return (
    <View style={[{ flexGrow: 1, backgroundColor: iOS.sheet as string, borderRadius: RADIUS.group, borderWidth: 1, borderColor: SEPARATOR, padding: SPACE[4], ...SHADOW.card }, style]}>
      {children}
    </View>
  )
}

/** Equal columns that wrap. Use for KPI tiles and paired panels. */
export function Columns({ columns, children }: { columns: number; children: React.ReactNode }) {
  const items = React.Children.toArray(children).filter(Boolean)
  const gap = SPACE[3]
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
      {items.map((child, i) => (
        <View key={i} style={{ flexGrow: 1, flexShrink: 1, flexBasis: `${100 / columns - 3}%` as unknown as number, minWidth: 0 }}>{child}</View>
      ))}
    </View>
  )
}

/** A section's heading: a dot, the title in small capitals, a line, and a link to all of it. */
export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACE[3], minHeight: TOUCH.min }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.brand.tint }} />
      <AppText variant="subhead" weight="600" accessibilityRole="header" color={theme.brand.ink} style={{ flexShrink: 1, textTransform: 'uppercase', letterSpacing: 0.5 }}>{title}</AppText>
      <View style={{ flex: 1, height: 1, backgroundColor: SEPARATOR }} />
      {action && onAction ? (
        <Pressable onPress={onAction} accessibilityRole="link" style={{ minHeight: TOUCH.min, justifyContent: 'center' }}>
          <AppText variant="subhead" weight="500" color={iOS.link}>{action}</AppText>
        </Pressable>
      ) : null}
    </View>
  )
}

/** The flat row of numbers along the top of a page. Stacks to two columns on a phone. */
export function StatStrip({ items }: { items: { label: string; value: string | number }[] }) {
  const { content } = useAdminLayout()
  const perRow = content >= 900 ? items.length : Math.min(items.length, content >= 560 ? 3 : 2)
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: SPACE[5], rowGap: SPACE[4] }}>
      {items.map((item) => (
        <View
          key={item.label}
          style={{ flexGrow: 1, flexShrink: 1, flexBasis: `${100 / perRow - 6}%` as unknown as number, minWidth: 0, borderTopWidth: 1, borderTopColor: SEPARATOR, paddingTop: SPACE[2], gap: 2 }}
        >
          <AppText variant="subhead" weight="500" color={theme.text.secondaryStrong} style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>{item.label}</AppText>
          <AppText variant="title1" weight="700" color={theme.brand.ink}>{item.value}</AppText>
        </View>
      ))}
    </View>
  )
}

/** A search box, how many results, and room for one action, above a list. */
export function Toolbar({ value, onChange, onSubmit, placeholder, count, extra }: {
  value: string
  onChange: (v: string) => void
  onSubmit: () => void
  placeholder: string
  count?: string
  extra?: React.ReactNode
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACE[3] }}>
      <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 280, minWidth: 0, maxWidth: 520, flexDirection: 'row', alignItems: 'center', gap: SPACE[2], minHeight: TOUCH.min, paddingHorizontal: SPACE[3], borderRadius: RADIUS.inner, borderWidth: 1, borderColor: SEPARATOR, backgroundColor: iOS.sheet as string }}>
        <Ionicons name="search" size={18} color={theme.text.secondaryStrong} />
        <TextInput
          value={value}
          onChangeText={onChange}
          onSubmitEditing={onSubmit}
          placeholder={placeholder}
          placeholderTextColor={theme.text.secondaryStrong}
          accessibilityLabel={placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          style={{ flex: 1, minWidth: 0, height: TOUCH.min, fontSize: 16, color: iOS.label as string, textAlign: IS_RTL ? 'right' : 'left' }}
        />
      </View>
      <PlainButton label={t('adm.search')} onPress={onSubmit} />
      {count ? <AppText variant="subhead" color={theme.text.secondaryStrong}>{count}</AppText> : null}
      {extra ? <View style={{ marginStart: 'auto' }}>{extra}</View> : null}
    </View>
  )
}

/** The card a list sits in: edge to edge on a wide screen, one card per row on a narrow one. */
export function TableCard<T>(props: { columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string; empty: string }) {
  const { wideTable } = useAdminLayout()
  if (!wideTable && props.rows.length > 0) return <DataTable {...props} />
  return (
    <Panel style={{ padding: 0, overflow: 'hidden' }}>
      <DataTable {...props} inset={wideTable} />
    </Panel>
  )
}

/** The left, wider column and the right, narrower one. Stacks when there isn't room. */
export function TwoColumns({ main, side }: { main: React.ReactNode; side: React.ReactNode }) {
  const { content } = useAdminLayout()
  const wide = content >= 860
  return (
    <View style={{ flexDirection: wide ? 'row' : 'column', gap: SPACE[5], alignItems: 'flex-start' }}>
      <View style={{ flex: wide ? 2 : undefined, width: wide ? undefined : '100%', minWidth: 0, gap: SPACE[3] }}>{main}</View>
      <View style={{ flex: wide ? 1 : undefined, width: wide ? undefined : '100%', minWidth: 0, gap: SPACE[3] }}>{side}</View>
    </View>
  )
}

export function SectionTitle({ children }: { children: string }) {
  return <AppText variant="title3" weight="600" accessibilityRole="header" color={theme.brand.ink} style={{ marginBottom: SPACE[2] }}>{children}</AppText>
}

const DELTA_ICON = { up: 'arrow-up', down: 'arrow-down', same: 'remove', new: 'add', none: 'remove' } as const

/**
 * One number and how it moved. A rise isn't good or bad by itself (more help
 * requests isn't "green"), so the change stays neutral ink with an arrow.
 */
export function KpiCard({ label, value, sub, current, previous, days, onPress }: {
  label: string
  value: string | number
  sub?: string | null
  current?: number
  previous?: number
  days?: number
  onPress?: () => void
}) {
  const change = current !== undefined && previous !== undefined ? deltaLabel(current, previous) : null
  const body = (
    <>
      <AppText variant="subhead" color={theme.text.secondaryStrong}>{label}</AppText>
      <AppText variant="title1" color={theme.brand.ink} style={{ marginTop: SPACE[1] }}>{value}</AppText>
      {sub ? <AppText variant="subhead" color={theme.text.secondaryStrong} style={{ marginTop: SPACE[1] }}>{sub}</AppText> : null}
      {change ? (
        <View
          style={{ flexDirection: 'row', alignItems: 'center', gap: SPACE[1], marginTop: SPACE[2] }}
          accessible
          accessibilityLabel={t('adm.deltaA11y', { change: change.text, days: days ?? 0 })}
        >
          <Ionicons name={DELTA_ICON[change.kind]} size={14} color={theme.text.secondaryStrong} />
          <AppText variant="subhead" color={theme.text.secondaryStrong} style={{ flexShrink: 1 }}>{change.text}</AppText>
        </View>
      ) : null}
    </>
  )
  const frame: ViewStyle = { backgroundColor: iOS.sheet as string, borderRadius: RADIUS.group, borderWidth: 1, borderColor: SEPARATOR, padding: SPACE[4], flexGrow: 1, ...SHADOW.card }
  if (!onPress) return <View style={frame}>{body}</View>
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      style={hoverable(frame, { borderColor: theme.brand.tint })}
    >
      {body}
    </Pressable>
  )
}

/** A tappable filter pill. 44 px tall, like every target in the portal. */
export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      aria-pressed={selected}
      style={{
        minHeight: TOUCH.min, paddingHorizontal: SPACE[4], borderRadius: RADIUS.capsule, justifyContent: 'center',
        backgroundColor: selected ? theme.brand.tintText : iOS.sheet as string,
        borderWidth: 1, borderColor: selected ? theme.brand.tintText : SEPARATOR,
      }}
    >
      <AppText variant="subhead" weight="500" color={selected ? theme.button.filled.title : iOS.label as string}>{label}</AppText>
    </Pressable>
  )
}

export function ChipRow({ children, label }: { children: React.ReactNode; label: string }) {
  return <View accessibilityLabel={label} role="group" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACE[2], flexShrink: 1, maxWidth: '100%' }}>{children}</View>
}

export function PlainButton({ label, icon, onPress, disabled }: { label: string; icon?: keyof typeof Ionicons.glyphMap; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={{
        minHeight: TOUCH.min, paddingHorizontal: SPACE[3], borderRadius: RADIUS.capsule, flexDirection: 'row', alignItems: 'center',
        justifyContent: 'center', gap: SPACE[1], borderWidth: 1, borderColor: SEPARATOR, backgroundColor: iOS.sheet as string,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {icon ? <Ionicons name={icon} size={16} color={iOS.link as string} /> : null}
      <AppText variant="subhead" weight="500" color={iOS.link}>{label}</AppText>
    </Pressable>
  )
}

function DateField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  if (Platform.OS !== 'web') {
    const [y, m, d] = value.split('-').map(Number)
    return (
      <View style={{ width: '100%' }}>
        <WheelDateField label={label} value={new Date(y, m - 1, d)} onChange={(picked) => onChange(dayKeyIn(picked))} />
      </View>
    )
  }
  return (
    <View style={{ gap: SPACE[1] }}>
      <AppText variant="subhead" color={theme.text.secondaryStrong}>{label}</AppText>
      {React.createElement('input', {
        type: 'date',
        value,
        'aria-label': label,
        onChange: (e: any) => onChange(e.target.value),
        // 16 px keeps iOS Safari from zooming the page on focus.
        style: {
          height: TOUCH.min, fontSize: 16, padding: `0 ${SPACE[2]}px`, borderRadius: RADIUS.inner, borderWidth: 1, borderStyle: 'solid',
          borderColor: SEPARATOR, backgroundColor: iOS.sheet as string, color: iOS.label, fontFamily: 'inherit', direction: 'ltr',
        },
      })}
    </View>
  )
}

/** The date range and the test-account switch: one row above the content. */
/** Whether the lists count demo and test accounts. The demo admin only ever has those, so it has no switch. */
export function IncludeTestSwitch() {
  const { includeTest, setIncludeTest } = useAdminFilters()
  if (useDemoViewer()) return null
  return (
    <Pressable
      onPress={() => setIncludeTest(!includeTest)}
      accessibilityRole="switch"
      aria-checked={includeTest}
      style={{ minHeight: TOUCH.min, flexDirection: 'row', alignItems: 'center', gap: SPACE[2], paddingHorizontal: SPACE[1] }}
          >
      <Ionicons name={includeTest ? 'checkbox' : 'square-outline'} size={22} color={iOS.link as string} />
      <AppText variant="subhead" style={{ flexShrink: 1 }}>{t('adm.includeTest')}</AppText>
    </Pressable>
  )
}

export function FilterBar({ extra }: { extra?: React.ReactNode }) {
  const { preset, range, setPreset, setCustom } = useAdminFilters()
  const [draft, setDraft] = useState<DateRange>(range)
  const [customOpen, setCustomOpen] = useState(preset === 'custom')
  useEffect(() => setDraft(range), [range])
  const valid = isValidRange(draft)
  return (
    <View style={{ gap: SPACE[3] }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACE[2], alignItems: 'center' }}>
        <ChipRow label={t('adm.rangeLabel')}>
          {([7, 30, 90] as const).map((d) => (
            <Chip key={d} label={t(`adm.range${d}`)} selected={preset === d && !customOpen} onPress={() => { setCustomOpen(false); setPreset(d) }} />
          ))}
          <Chip label={t('adm.rangeCustom')} selected={customOpen} onPress={() => setCustomOpen(true)} />
        </ChipRow>
        {extra}
      </View>
      {customOpen ? (
        <View style={{ gap: SPACE[2] }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACE[3], alignItems: 'flex-end' }}>
            <DateField label={t('adm.from')} value={draft.from} onChange={(from) => setDraft((d) => ({ ...d, from }))} />
            <DateField label={t('adm.to')} value={draft.to} onChange={(to) => setDraft((d) => ({ ...d, to }))} />
            <PlainButton label={t('adm.apply')} disabled={!valid} onPress={() => setCustom(draft)} />
          </View>
          {!valid ? <AppText variant="subhead" color={theme.text.secondaryStrong}>{t('adm.rangeInvalid')}</AppText> : null}
        </View>
      ) : null}
    </View>
  )
}

export function SearchField({ value, onChange, onSubmit }: { value: string; onChange: (v: string) => void; onSubmit: () => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: SPACE[2], alignItems: 'center', flexGrow: 1, minWidth: 240, maxWidth: 480 }}>
      <TextInput
        value={value}
        onChangeText={onChange}
        onSubmitEditing={onSubmit}
        placeholder={t('adm.searchPlaceholder')}
        placeholderTextColor={theme.text.secondaryStrong}
        accessibilityLabel={t('adm.searchLabel')}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        style={{
          flex: 1, height: TOUCH.min, fontSize: 16, paddingHorizontal: SPACE[3], borderRadius: RADIUS.inner, borderWidth: 1,
          borderColor: SEPARATOR, backgroundColor: iOS.sheet as string, color: iOS.label as string, textAlign: IS_RTL ? 'right' : 'left', minWidth: 0,
        }}
      />
      <PlainButton label={t('adm.search')} onPress={onSubmit} />
    </View>
  )
}

/** Label, count and share as a bar. Tappable when it opens a filtered list. */
export function BarList({ items }: { items: { key: string; label: string; count: number; total: number; caption?: string; onPress?: () => void }[] }) {
  return (
    <View style={{ gap: SPACE[1] }}>
      {items.map((item) => {
        const share = item.total > 0 ? Math.min(1, item.count / item.total) : 0
        const row = (
          <View style={{ paddingVertical: SPACE[1], minHeight: TOUCH.min, justifyContent: 'center' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: SPACE[2], marginBottom: SPACE[1] }}>
              <AppText variant="subhead" style={{ flexShrink: 1 }}>{item.label}</AppText>
              <AppText variant="subhead" weight="600">{item.caption ?? item.count}</AppText>
            </View>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: theme.brand.tintPale, overflow: 'hidden' }}>
              <View style={{ height: 8, width: `${share * 100}%`, borderRadius: 4, backgroundColor: theme.brand.tint }} />
            </View>
          </View>
        )
        return item.onPress ? (
          <Pressable key={item.key} onPress={item.onPress} accessibilityRole="link">{row}</Pressable>
        ) : <View key={item.key}>{row}</View>
      })}
    </View>
  )
}

/** A label and a number, for the small facts on System and Monitoring. */
export function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <View style={{ minWidth: 104, flexGrow: 1, flexBasis: 104 }}>
      <AppText variant="subhead" color={theme.text.secondaryStrong}>{label}</AppText>
      <AppText variant="title3" weight="600">{value}</AppText>
    </View>
  )
}

export function StatRow({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACE[3] }}>{children}</View>
}

/** Status is always icon plus words, never colour alone. */
export function StatusTag({ level, label }: { level: 'normal' | 'elevated' | 'high'; label: string }) {
  const icon = level === 'high' ? 'warning' : level === 'elevated' ? 'alert-circle' : 'checkmark-circle'
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACE[1] }}>
      <Ionicons name={icon} size={16} color={STATUS[level] as string} />
      <AppText variant="subhead" style={{ flexShrink: 1 }}>{label}</AppText>
    </View>
  )
}

export function TestTag() {
  return (
    <View style={{ paddingHorizontal: SPACE[2], borderRadius: RADIUS.capsule, borderWidth: 1, borderColor: SEPARATOR, alignSelf: 'flex-start' }}>
      <AppText variant="subhead" color={theme.text.secondaryStrong}>{t('adm.testTag')}</AppText>
    </View>
  )
}

export function Loading() {
  return (
    <View style={{ paddingVertical: SPACE[6], alignItems: 'center' }}>
      <ActivityIndicator color={iOS.tint as string} />
    </View>
  )
}

export function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <Panel style={{ alignItems: 'flex-start', gap: SPACE[3] }}>
      <StatusTag level="elevated" label={t('adm.loadFailed')} />
      <PlainButton label={t('adm.tryAgain')} onPress={onRetry} />
    </Panel>
  )
}

/** Shown over numbers that are still on screen after a refresh failed. */
export function StaleNotice({ updatedAt, onRetry }: { updatedAt: Date | null; onRetry: () => void }) {
  return (
    <Panel style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: SPACE[2] }}>
      <StatusTag level="elevated" label={t('adm.staleData', { time: updatedAt ? fmtClock(updatedAt) : '' })} />
      <PlainButton label={t('adm.tryAgain')} onPress={onRetry} />
    </Panel>
  )
}

export interface Column<T> {
  key: string
  label: string
  /** Share of the row's width on a wide table. */
  flex?: number
  /** Show the column only when at least one row passes. */
  onlyIf?: (row: T) => boolean
  render: (row: T) => React.ReactNode
}

const cell = (value: React.ReactNode) => (typeof value === 'string' || typeof value === 'number'
  ? <AppText variant="subhead">{value}</AppText>
  : value)

/** A real table where there's room; on a phone or tablet, one card per row. */
export function DataTable<T>({ columns: allColumns, rows, rowKey, empty, inset }: { columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string; empty: string; inset?: boolean }) {
  const { wideTable, width } = useAdminLayout()
  const edge = inset ? SPACE[4] : 0
  const columns = allColumns.filter((c) => !c.onlyIf || rows.some(c.onlyIf))
  if (rows.length === 0) return <AppText color={theme.text.secondaryStrong} style={{ padding: SPACE[4] }}>{empty}</AppText>
  if (wideTable) {
    return (
      <View role="table">
        <View role="row" style={{ flexDirection: 'row', gap: SPACE[3], paddingVertical: SPACE[3], paddingHorizontal: edge, borderBottomWidth: 1, borderBottomColor: SEPARATOR }}>
          {columns.map((c) => (
            <View key={c.key} role="columnheader" style={{ flex: c.flex ?? 1, minWidth: 0 }}>
              <AppText variant="subhead" weight="500" color={theme.text.secondaryStrong} style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>{c.label}</AppText>
            </View>
          ))}
        </View>
        {rows.map((row, index) => (
          <View key={rowKey(row)} role="row" style={{ flexDirection: 'row', gap: SPACE[3], minHeight: TOUCH.min, paddingVertical: SPACE[2], paddingHorizontal: edge, alignItems: 'center', borderBottomWidth: index === rows.length - 1 && inset ? 0 : 1, borderBottomColor: SEPARATOR }}>
            {columns.map((c) => (
              <View key={c.key} role="cell" style={{ flex: c.flex ?? 1, minWidth: 0 }}>{cell(c.render(row))}</View>
            ))}
          </View>
        ))}
      </View>
    )
  }
  const [first, ...rest] = columns
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACE[2] }}>
      {rows.map((row) => (
        <View
          key={rowKey(row)}
          style={{
            flexGrow: 1, flexBasis: width >= 700 ? '48%' : '100%', padding: SPACE[3], borderRadius: RADIUS.inner, borderWidth: 1, borderColor: SEPARATOR, backgroundColor: iOS.sheet as string, gap: SPACE[1],
          }}
        >
          <View style={{ marginBottom: SPACE[1] }}>{cell(first.render(row))}</View>
          {rest.map((c) => (
            <View key={c.key} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: SPACE[3] }}>
              <AppText variant="subhead" color={theme.text.secondaryStrong} style={{ flexShrink: 0 }}>{c.label}</AppText>
              <View style={{ flexShrink: 1, alignItems: 'flex-end' }}>{cell(c.render(row))}</View>
            </View>
          ))}
        </View>
      ))}
    </View>
  )
}

export function Pager({ offset, limit, total, onChange }: { offset: number; limit: number; total: number; onChange: (offset: number) => void }) {
  if (total <= limit) return null
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACE[2], marginTop: SPACE[3], flexWrap: 'wrap' }}>
      <AppText variant="subhead" color={theme.text.secondaryStrong}>
        {t('adm.pageOf', { from: offset + 1, to: Math.min(offset + limit, total), total })}
      </AppText>
      <View style={{ flexDirection: 'row', gap: SPACE[2] }}>
        <PlainButton label={t('adm.previousPage')} disabled={offset === 0} onPress={() => onChange(Math.max(0, offset - limit))} />
        <PlainButton label={t('adm.nextPage')} disabled={offset + limit >= total} onPress={() => onChange(offset + limit)} />
      </View>
    </View>
  )
}

