/**
 * The fixed lab template, as screen sections (File 06 §6):
 * Overview · Who to Consult · All Results · Original Report.
 * Text comes from lib/records/labTemplate rendered in the app's language;
 * every flag is an icon + a label, never colour alone.
 */
import React from 'react'
import { View, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Card, SectionLabel, AppText, Button, ListSection, Row, NativeChart, iOS, iOSRadius as radius } from '../ui'
import { STATUS } from '../../constants/design'
import {
  LAB_INTERPRETATION_ENABLED, renderOverview, renderConsult, resultDay, byTest, type LabTemplate, type TemplateRow, type LabFlag,
} from '../../lib/records/labTemplate'
import { APP_LANG, analyteLabel, fmtDay, fmtDayShort } from '../../lib/records/appLang'
import type { TrendSeries } from '../../lib/records/labTrend'
import { t } from '../../lib/i18n'

const FLAG: Record<LabFlag, { key: string; icon: keyof typeof Ionicons.glyphMap; color: string }> = {
  low: { key: 'rec.flagLow', icon: 'arrow-down-circle', color: STATUS.elevated },
  normal: { key: 'rec.flagNormal', icon: 'checkmark-circle', color: STATUS.normal },
  high: { key: 'rec.flagHigh', icon: 'arrow-up-circle', color: STATUS.elevated },
  unknown: { key: 'rec.flagUnknown', icon: 'remove-circle-outline', color: iOS.secondaryLabel },
}

/** Left-to-right isolate, so "0.4–4.0 mIU/L" keeps its order inside Arabic. */
const ltr = (s: string) => `⁦${s}⁩`

function rangeText(r: TemplateRow['result']): string | null {
  const u = r.unit ? ` ${r.unit}` : ''
  if (r.ref_low != null && r.ref_high != null) return ltr(`${r.ref_low}–${r.ref_high}${u}`)
  if (r.ref_high != null) return ltr(`≤ ${r.ref_high}${u}`)
  if (r.ref_low != null) return ltr(`≥ ${r.ref_low}${u}`)
  return r.ref_text ? ltr(r.ref_text) : null
}

export function OverviewSection({ tpl }: { tpl: LabTemplate }) {
  if (!LAB_INTERPRETATION_ENABLED) {
    // Saying part of a report couldn't be read isn't a judgement, and people need it.
    if (tpl.kind !== 'unreadable' && !tpl.partial) return null
    return (
      <View style={styles.section}>
        <Card>
          <View style={styles.rowTop}>
            <Ionicons name={FLAG.unknown.icon} size={22} color={FLAG.unknown.color} style={{ marginTop: 2 }} />
            <View style={{ width: 10 }} />
            <AppText variant="body" color={iOS.label} style={{ flex: 1 }}>{t('rec.labUnreadable')}</AppText>
          </View>
        </Card>
      </View>
    )
  }
  if (tpl.overview.length === 0) return null
  const tone = tpl.kind === 'all_normal' ? FLAG.normal : tpl.kind === 'unreadable' || tpl.partial ? FLAG.unknown : null
  return (
    <View style={styles.section}>
      <SectionLabel>{t('rec.overview')}</SectionLabel>
      <Card>
        <View style={styles.rowTop}>
          {tone ? <Ionicons name={tone.icon} size={22} color={tone.color} style={{ marginTop: 2 }} /> : null}
          {tone ? <View style={{ width: 10 }} /> : null}
          <AppText variant="body" color={iOS.label} style={{ flex: 1 }}>{renderOverview(tpl, APP_LANG)}</AppText>
        </View>
      </Card>
    </View>
  )
}

export function ConsultSection({ tpl }: { tpl: LabTemplate }) {
  if (!LAB_INTERPRETATION_ENABLED || tpl.consult.length === 0) return null
  return (
    <View style={styles.section}>
      <SectionLabel>{t('rec.whoToConsult')}</SectionLabel>
      <Card>
        <AppText variant="body" color={iOS.label}>{renderConsult(tpl.consult, APP_LANG)}</AppText>
        <AppText variant="subhead" color={iOS.secondaryLabel} style={{ marginTop: 6 }}>{t('rec.consultNote')}</AppText>
      </Card>
    </View>
  )
}

/** `typed`: results entered by hand (founder, 17 Dec 2026), so never described as imported. */
export function ResultsSection({ tpl, typed, onRemove }: { tpl: LabTemplate; typed?: boolean; onRemove?: (resultId: string) => void }) {
  if (tpl.rows.length === 0) return null
  return (
    <View style={styles.section}>
      <SectionLabel>{t('rec.allResults')}</SectionLabel>
      <View style={styles.list}>
        {byTest(tpl.rows).map((rows, i) => (rows.length > 1
          ? <DatedResults key={rows[0].result.analyte_code} rows={rows} first={i === 0} />
          : <ResultRow key={rows[0].result.id} row={rows[0]} first={i === 0} onRemove={onRemove} />))}
      </View>
      <AppText variant="subhead" color={iOS.secondaryLabel} style={styles.foot}>{t(typed ? 'rec.srcManual' : LAB_INTERPRETATION_ENABLED ? 'rec.rangesNote' : 'rec.labHistoricalNote')}</AppText>
    </View>
  )
}

const valueText = (r: TemplateRow['result']) => (r.readable
  ? ltr(`${r.value_num != null ? r.value_num : (r.value_text ?? '—')}${r.unit ? ` ${r.unit}` : ''}`)
  : t('rec.notReadable'))

/** One test of a history report: its name once, then each date with its result, newest first. */
function DatedResults({ rows, first }: { rows: TemplateRow[]; first: boolean }) {
  const r = rows[0].result
  const read = rows.filter((x) => x.result.readable)
  const ranges = new Set((read.length ? read : rows).map((x) => rangeText(x.result)))
  const [range] = ranges
  return (
    <View style={[styles.result, first ? null : styles.sep]}>
      <AppText variant="body" weight="600" color={iOS.label}>{analyteLabel(r.analyte_code, r.analyte_name)}</AppText>
      {ranges.size === 1 ? (
        <AppText variant="subhead" color={iOS.secondaryLabel} style={{ marginTop: 2 }}>{range ? t('rec.labRange', { range }) : t('rec.noLabRange')}</AppText>
      ) : null}
      {rows.map(({ result }) => {
        const day = result.collected_on ? fmtDay(result.collected_on) : '—'
        return (
          <View key={result.id} style={styles.dated} accessible accessibilityLabel={`${day}. ${valueText(result)}`}>
            <AppText variant="body" color={iOS.label} style={{ flex: 1 }}>{day}</AppText>
            <View style={{ width: 8 }} />
            <AppText variant="body" weight={result.readable ? '600' : undefined} color={iOS.label}>{valueText(result)}</AppText>
          </View>
        )
      })}
    </View>
  )
}

function ResultRow({ row, first, onRemove }: { row: TemplateRow; first: boolean; onRemove?: (id: string) => void }) {
  const r = row.result
  const name = analyteLabel(r.analyte_code, r.analyte_name)
  const f = FLAG[r.readable ? row.flag : 'unknown']
  const value = valueText(r)
  const range = rangeText(r)
  const day = resultDay(r)
  let cmp: string | null = null
  if (LAB_INTERPRETATION_ENABLED && row.previous && row.comparison && row.previous.value_num != null) {
    const key = row.comparison === 'higher' ? 'rec.cmpHigher' : row.comparison === 'lower' ? 'rec.cmpLower' : 'rec.cmpSame'
    cmp = t(key, { value: ltr(`${row.previous.value_num}${row.previous.unit ? ` ${row.previous.unit}` : ''}`), date: fmtDay(resultDay(row.previous)) })
  }
  const flagText = r.readable ? t(f.key) : t('rec.notReadable')
  const showFlag = LAB_INTERPRETATION_ENABLED || !r.readable
  return (
    <View style={[styles.result, first ? null : styles.sep]} accessible accessibilityLabel={[name, value, showFlag ? flagText : null, range ? t('rec.labRange', { range }) : t('rec.noLabRange'), day ? fmtDay(day) : null, cmp].filter(Boolean).join('. ')}>
      <View style={styles.rowTop}>
        <AppText variant="body" weight="600" color={iOS.label} style={{ flex: 1 }}>{name}</AppText>
        <View style={{ width: 8 }} />
        <AppText variant="body" weight="600" color={iOS.label}>{value}</AppText>
      </View>
      {showFlag ? (
        <View style={styles.flagRow}>
          <Ionicons name={f.icon} size={18} color={f.color} />
          <View style={{ width: 6 }} />
          <AppText variant="callout" color={iOS.label}>{flagText}</AppText>
        </View>
      ) : null}
      <AppText variant="subhead" color={iOS.secondaryLabel} style={{ marginTop: 2 }}>
        {[range ? t('rec.labRange', { range }) : t('rec.noLabRange'), day ? fmtDay(day) : null].filter(Boolean).join(' · ')}
      </AppText>
      {cmp ? <AppText variant="subhead" color={iOS.secondaryLabel} style={{ marginTop: 2 }}>{cmp}</AppText> : null}
      {onRemove ? (
        <View style={{ alignSelf: 'flex-start', marginTop: 4 }}>
          <Button variant="plain" size="sm" onPress={() => onRemove(r.id)} accessibilityLabel={t('rec.removeResultA11y', { name })}>
            {t('rec.remove')}
          </Button>
        </View>
      ) : null}
    </View>
  )
}

/**
 * Earlier results of the same test, as the Lab trend SFDA note allows: a dated
 * chart and a table of the recorded values, then the note. No labels, colours
 * of meaning or comparison words. Shown only while LAB_TREND_ENABLED is on.
 */
export function TrendSection({ series }: { series: TrendSeries[] }) {
  if (series.length === 0) return null
  return (
    <View style={styles.section}>
      <SectionLabel>{t('rec.trendTitle')}</SectionLabel>
      {series.map((s) => {
        const name = analyteLabel(s.code, s.name)
        const unit = ltr(s.unit)
        return (
          <Card key={`${s.code}|${s.unit}`} style={{ marginBottom: 12 }}>
            <AppText variant="headline" color={iOS.label}>{name}</AppText>
            <AppText variant="subhead" color={iOS.secondaryLabel} style={{ marginBottom: 8 }}>{t('rec.trendUnit', { unit })}</AppText>
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel={t('rec.trendA11y', { name, points: s.points.map((p) => `${fmtDay(p.day)}: ${p.value} ${s.unit}`).join('; ') })}
            >
              <NativeChart drawn type="line" height={170} data={s.points.map((p) => ({ x: fmtDayShort(p.day), y: p.value, at: Date.parse(p.day) }))} />
            </View>
            <View style={{ marginTop: 8 }}>
              {s.points.map((p, i) => (
                <View key={p.resultId} style={[styles.trendRow, i === 0 ? null : styles.sep]}>
                  <AppText variant="body" color={iOS.label} style={{ flex: 1 }}>{fmtDay(p.day)}</AppText>
                  <AppText variant="body" weight="600" color={iOS.label}>{ltr(`${p.value} ${s.unit}`)}</AppText>
                </View>
              ))}
            </View>
          </Card>
        )
      })}
      <AppText variant="subhead" color={iOS.secondaryLabel} style={styles.foot}>{t('rec.trendNote')}</AppText>
    </View>
  )
}

export function OriginalSection({ fileName, onOpen }: { fileName: string | null; onOpen: () => void }) {
  return (
    <View style={styles.section}>
      <ListSection header={t('rec.originalReport')}>
        <Row icon="document-text-outline" label={t('rec.viewOriginal')} subtitle={fileName ?? undefined} onPress={onOpen} />
      </ListSection>
    </View>
  )
}

const styles = StyleSheet.create({
  trendRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingVertical: 6 },
  dated: { flexDirection: 'row', alignItems: 'center', minHeight: 36, paddingTop: 6 },
  section: { marginTop: 20 },
  rowTop: { flexDirection: 'row', alignItems: 'flex-start' },
  list: { backgroundColor: iOS.card, borderRadius: radius.card, overflow: 'hidden' },
  result: { paddingHorizontal: 16, paddingVertical: 12 },
  sep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  flagRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  foot: { marginTop: 6, marginHorizontal: 16 },
})
