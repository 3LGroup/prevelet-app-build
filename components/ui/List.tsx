import React from 'react'
import { View, Pressable, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { iOS, radius, cardShadow, type as T } from './ios'
import { AppText } from './Text'
import { Glass } from './Material'
import { BRAND, LAYOUT, CONTROL } from '../../constants/design'
import { ForwardChevron } from '../../components/ui'
import { theme } from '../../lib/theme'

/**
 * iOS grouped-inset list. Compose <ListSection> around <Row> children — the
 * section paints the rounded white card, inset hairline separators, and the
 * (optional) grouped header/footer text.
 */
export function ListSection({
  header, footer, children, className, style,
}: { header?: string; footer?: string; children: React.ReactNode; className?: string; style?: any }) {
  const rows = React.Children.toArray(children).filter(Boolean)
  return (
    <View style={style} className={className}>
      {header ? <AppText variant="footnote" color={iOS.secondaryLabel} style={styles.header}>{header.toUpperCase()}</AppText> : null}
      {/* Inset grouped: the section IS the material, the rows sit on it. */}
      <Glass material="thick" radius={radius.card} border={false} style={styles.card}>
        {rows.map((child, i) => (
          <View key={i}>
            {i > 0 ? <View style={styles.sep} /> : null}
            {child}
          </View>
        ))}
      </Glass>
      {/* Footers are sentences: body size (16), not the 14px label size. */}
      {footer ? <AppText variant="callout" color={iOS.secondaryLabel} style={styles.footer}>{footer}</AppText> : null}
    </View>
  )
}

type RowProps = {
  label: string
  subtitle?: string
  value?: string
  icon?: keyof typeof Ionicons.glyphMap
  iconColor?: string        // rounded-square fill behind the icon (SF-symbol style)
  onPress?: () => void
  accessory?: 'chevron' | 'none' | React.ReactNode  // right-side control (e.g. a Switch)
  destructive?: boolean
  valueColor?: string
}

/** A single iOS cell. 44pt min height, optional leading icon tile + trailing accessory. */
export function Row({ label, subtitle, value, icon, iconColor = iOS.tint, onPress, accessory = onPress ? 'chevron' : 'none', destructive, valueColor }: RowProps) {
  const labelColor = destructive ? theme.status.redText : iOS.label
  // Gaps between the icon, text, value and chevron are fixed-width SPACERS, not
  // margins: a spacer has no side, so the row is correct whichever way it's
  // laid out — the platform mirrors the row in Arabic by itself, and no
  // left/right choice here can double-flip it (or miss on web, where physical
  // margins don't mirror).
  const inner = (
    <>
      {/* Icon tile: 29x29 at the 7pt icon radius — the system's list tile, a
          flat tint like UIKit's rather than a gradient chip. */}
      {icon ? (
        <View style={[styles.iconTile, { backgroundColor: iconColor }]}>
          <Ionicons name={icon} size={17} color={theme.text.onTint} />
        </View>
      ) : null}
      {icon ? <View style={{ width: 12 }} /> : null}
      <View style={styles.textCol}>
        <AppText variant="body" color={labelColor} numberOfLines={1}>{label}</AppText>
        {subtitle ? <AppText variant="callout" color={iOS.secondaryLabel}>{subtitle}</AppText> : null}
      </View>
      {value ? <View style={{ width: 8 }} /> : null}
      {value ? <AppText variant="body" color={valueColor ?? iOS.secondaryLabel} numberOfLines={1} style={styles.value}>{value}</AppText> : null}
      {accessory === 'chevron' ? <View style={{ width: 6 }} /> : null}
      {accessory === 'chevron' ? <ForwardChevron size={18} color={iOS.quaternary} /> : null}
      {accessory && accessory !== 'chevron' && accessory !== 'none' ? <View style={{ width: 8 }} /> : null}
      {accessory && accessory !== 'chevron' && accessory !== 'none' ? accessory : null}
    </>
  )
  // Use a STATIC style array only. NativeWind wraps every Pressable/View and
  // mishandles a FUNCTION `style` ({pressed}=>[...]), silently dropping
  // flexDirection:'row' so the row collapses to a column. Static works on both.
  const Comp: any = onPress ? Pressable : View
  return <Comp onPress={onPress} style={styles.row}>{inner}</Comp>
}

// RTL: every inset uses the LOGICAL start/end properties, never physical
// left/right. React Native maps marginStart/marginEnd to the leading/trailing
// edge and flips them with the layout direction; marginLeft/marginRight do not
// flip, which made rows pile their icon, label and value on top of each other
// in Arabic. textAlign 'auto' follows the resolved direction for the same reason.
const styles = StyleSheet.create({
  header: { marginStart: 16, marginBottom: 7, letterSpacing: 0.5 },
  footer: { marginStart: 16, marginEnd: 16, marginTop: 7 },
  card: { ...cardShadow },
  row: { minHeight: LAYOUT.rowHeight, flexDirection: 'row', alignItems: 'center', paddingHorizontal: LAYOUT.margin, paddingVertical: 11 },
  iconTile: { width: CONTROL.listIconTile.size, height: CONTROL.listIconTile.size, borderRadius: CONTROL.listIconTile.radius, alignItems: 'center', justifyContent: 'center' },
  textCol: { flex: 1 },
  value: { textAlign: 'auto', flexShrink: 1 },
  /* 0.5pt, inset to the TEXT column (16 gutter + 29 tile + 12 gap), not the card edge. */
  sep: { height: LAYOUT.separator, backgroundColor: iOS.separator, marginStart: LAYOUT.separatorInset },
})
