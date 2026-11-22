/**
 * Home §3 — customizable vitals (File 01 §03, File 06 §2–3).
 *
 * Every tile carries its unit, its own last-update time and availability; an
 * unmeasured vital shows a clear unavailable state instead of a made-up
 * number. Wrist BP, SpO₂ and temperature are labelled as estimates. Only
 * RELIABLE readings are shown — an extreme still being re-checked keeps the
 * last reliable value with a "Rechecking" note. Guidance for a reading in an
 * inform/urgent band sits next to the numbers (temperature and SpO₂ are
 * explained here and never pushed).
 *
 * The person chooses up to 4 readings for Home in Customize (founder's
 * handoff, 15 Nov 2026: "Four customizable Home cards"; lib/homeVitals.ts).
 * That only changes Home: monitoring, alerts and caregiver views keep running,
 * and every reading stays on the All vitals screen (app/vitals.tsx).
 */
import React, { useMemo, useState } from 'react'
import { View, Pressable, Modal, ScrollView, Switch, Platform, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { AppText, Subhead, Footnote, Caption, Title2, Body, Button, iOS, radius, ForwardChevron } from '../ui'
import { HomeSectionTitle } from './HomeSectionTitle'
import { Glass } from '../ui/Material'
import { cardShadow } from '../ui/ios'
import { BRAND, CONTROL, SPACE, SYSTEM } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t, fmtWhen } from '../../lib/i18n'
import {
  classifyRestingHr, classifyBp, classifySpo2, classifyTemperature, classifyGlucose, type VitalResponse,
} from '../../lib/clinical/v1Rules'
import type { BraceletReading } from '../../types/database'
import { ESTIMATED_VITALS, VITAL_ICON, VITAL_KEYS, VITAL_LABEL, type VitalKey } from './vitalTiles'
import { homeVitals, toSaved, HOME_VITALS_MAX } from '../../lib/homeVitals'

const LABEL = VITAL_LABEL
const ICON = VITAL_ICON
const ESTIMATED = ESTIMATED_VITALS
const RECENT_GUIDANCE_MS = 2 * 3600e3

type Row = BraceletReading & { quality?: string | null }

interface Tile {
  key: VitalKey
  value: string | null
  unit?: string
  at: string | null
  rechecking?: boolean
  guidance?: VitalResponse | null
  onPress?: () => void
}

function latest<T>(rows: Row[], pick: (r: Row) => T | null | undefined): { v: T; at: string } | null {
  for (const r of rows) {
    if ((r.quality ?? 'reliable') !== 'reliable') continue
    const v = pick(r)
    if (v != null) return { v, at: r.timestamp }
  }
  return null
}

export function VitalsPanel({
  rows, glucose, hidden, glucoseOnHome, onOpenVital, onOpenGlucose, onOpenInsights, onOpenAll, onSaveHidden, loading = false,
}: {
  /** Recent band rows, newest first (any quality). */
  rows: Row[]
  glucose: { value: number; at: string } | null
  hidden: string[]
  glucoseOnHome: boolean
  onOpenVital: (type: string) => void
  onOpenGlucose: () => void
  onOpenInsights: () => void
  /** Every measurement and its history, hidden ones included. */
  onOpenAll: () => void
  /** Persist the hidden set and the glucose-on-Home choice. */
  onSaveHidden: (hidden: string[], glucoseOnHome: boolean) => void
  /** First load still in flight: tiles show a dash, not "Not available". */
  loading?: boolean
}) {
  const [customizing, setCustomizing] = useState(false)

  const tiles = useMemo<Tile[]>(() => {
    const newest = rows[0]
    const recheck = (pick: (r: Row) => unknown) =>
      !!newest && (newest.quality ?? 'reliable') !== 'reliable' && pick(newest) != null
    const recent = (at: string | null) => !!at && Date.now() - Date.parse(at) < RECENT_GUIDANCE_MS

    const hr = latest(rows, (r) => r.heart_rate)
    const bp = latest(rows, (r) => (r.systolic != null && r.diastolic != null ? [r.systolic, r.diastolic] as const : null))
    const o2 = latest(rows, (r) => r.spo2)
    const tc = latest(rows, (r) => (r.body_temperature != null ? Number(r.body_temperature) : null))
    const sl = latest(rows, (r) => (r.sleep_minutes && r.sleep_minutes > 0 ? r.sleep_minutes : null))
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0)
    const today = rows.filter((r) => Date.parse(r.timestamp) >= midnight.getTime() && r.steps != null)
    const steps = today.length ? { v: Math.max(...today.map((r) => Number(r.steps))), at: today[0].timestamp } : null

    const out: Tile[] = [
      { key: 'hr', value: hr ? String(hr.v) : null, unit: 'bpm', at: hr?.at ?? null, rechecking: recheck((r) => r.heart_rate),
        guidance: hr && recent(hr.at) ? classifyRestingHr(hr.v) : null, onPress: () => onOpenVital('heart_rate') },
      { key: 'bp', value: bp ? `${bp.v[0]}/${bp.v[1]}` : null, unit: 'mmHg', at: bp?.at ?? null, rechecking: recheck((r) => r.systolic),
        guidance: bp && recent(bp.at) ? classifyBp(bp.v[0], bp.v[1]) : null, onPress: () => onOpenVital('blood_pressure') },
      { key: 'spo2', value: o2 ? String(o2.v) : null, unit: '%', at: o2?.at ?? null, rechecking: recheck((r) => r.spo2),
        guidance: o2 && recent(o2.at) ? classifySpo2(o2.v) : null, onPress: () => onOpenVital('spo2') },
      { key: 'temp', value: tc ? tc.v.toFixed(1) : null, unit: '°C', at: tc?.at ?? null, rechecking: recheck((r) => r.body_temperature),
        guidance: tc && recent(tc.at) ? classifyTemperature(tc.v, { skin: true }) : null, onPress: () => onOpenVital('temperature') },
      { key: 'sleep', value: sl ? t('ind.sleepValue', { h: Math.floor(sl.v / 60), m: sl.v % 60 }) : null, at: sl?.at ?? null, onPress: () => router.push('/sleep' as never) },
      { key: 'activity', value: steps ? steps.v.toLocaleString('en-US') : null, unit: t('ind.steps'), at: steps?.at ?? null, onPress: () => router.push('/activity' as never) },
    ]
    out.push({ key: 'glucose', value: glucose ? String(Math.round(glucose.value)) : null, unit: 'mg/dL', at: glucose?.at ?? null,
      guidance: glucose && recent(glucose.at) ? classifyGlucose(glucose.value) : null, onPress: onOpenGlucose })
    return out
  }, [rows, glucose, onOpenVital, onOpenGlucose, onOpenInsights])

  // The person's chosen readings, at most 4, in the fixed order. A chosen reading
  // with no data yet shows its clear "not available" state.
  const visible = homeVitals(hidden, glucoseOnHome)
    .map((k) => tiles.find((x) => x.key === k))
    .filter((x): x is Tile => !!x)
  const notes = visible.filter((x) => x.guidance && x.guidance.response !== 'record' && x.guidance.wearerKey)

  return (
    <View>
      <View style={{ marginBottom: 4 }}>
        <HomeSectionTitle trailing={
          <Pressable onPress={() => setCustomizing(true)} hitSlop={8} accessibilityRole="button"
            accessibilityLabel={t('ind.customizeTitle')} style={styles.customize}>
            <AppText variant="subhead" weight="600" color={theme.brand.tintText}>{t('ind.customize')}</AppText>
          </Pressable>
        }>{t('ind.vitalsTitle')}</HomeSectionTitle>
      </View>

      {visible.length === 0 ? (
        <View style={[styles.empty]}><Footnote color={iOS.secondaryLabel} center>{t('ind.allHidden')}</Footnote></View>
      ) : (
        <View style={styles.grid}>
          {pairs(visible).map((row) => (
          <View key={row.map((x) => x.key).join('-')} style={styles.gridRow}>
          {row.map((tile) => (
            <Glass key={tile.key} material="thick" radius={radius.card} border={false} style={styles.tile} flat>
              <Pressable onPress={tile.onPress} disabled={!tile.onPress} style={styles.tileInner}
                accessibilityRole="button"
                accessibilityLabel={`${t(LABEL[tile.key])}, ${tile.value ?? t('ind.unavailable')} ${tile.value ? tile.unit ?? '' : ''}`}>
                <View style={styles.tileHead}>
                  <View style={styles.iconChip}>
                    <Ionicons name={ICON[tile.key]} size={15} color={theme.text.onTint} />
                  </View>
                  {/* Two lines: her labels "Blood Oxygen (SpO₂)" / "Skin Temperature" (15 Nov sheet). */}
                  <AppText weight="500" numberOfLines={2} style={styles.tileLabel}>{t(LABEL[tile.key])}</AppText>
                  {tile.onPress ? <ForwardChevron size={13} color={iOS.quaternary} /> : null}
                </View>
                {tile.value != null ? (
                  <View style={styles.valueRow}>
                    <AppText weight="600" style={styles.value} numberOfLines={1} adjustsFontSizeToFit>{tile.value}</AppText>
                    {tile.unit ? <AppText weight="400" style={[styles.small, { marginStart: 4 }]}>{tile.unit}</AppText> : null}
                  </View>
                ) : (
                  <Body color={iOS.secondaryLabel} style={{ marginTop: 8 }}>{loading ? '—' : t('ind.unavailable')}</Body>
                )}
                {/* The value only (16 Nov 2026 review): its time and "Estimated" show
                    when the vital opens. A reading being re-checked, or none yet, still says so. */}
                {!loading && (tile.rechecking || tile.value == null) ? (
                  <Caption color={iOS.secondaryLabel} style={[styles.small, { marginTop: 3 }]} numberOfLines={2}>
                    {tile.rechecking ? t('ind.rechecking') : t('ind.unavailableHint')}
                  </Caption>
                ) : null}
              </Pressable>
            </Glass>
          ))}
          {row.length === 1 ? <View style={styles.tileSpacer} /> : null}
          </View>
          ))}
        </View>
      )}

      <Pressable onPress={onOpenAll} accessibilityRole="button" style={styles.seeAll}>
        <AppText variant="subhead" weight="600" color={theme.brand.tintText} style={{ flex: 1 }}>{t('ind.seeAllVitals')}</AppText>
        <ForwardChevron size={13} color={theme.brand.tintText} />
      </Pressable>

      {notes.map((n) => (
        <View key={n.key} style={styles.note} accessibilityLiveRegion="polite">
          <Ionicons name={n.guidance!.response === 'urgent' ? 'warning' : 'information-circle'} size={20}
            color={n.guidance!.response === 'urgent' ? SYSTEM.red : SYSTEM.orange} />
          <View style={{ flex: 1 }}>
            <Subhead weight="600">{t(LABEL[n.key])} · {n.value} {n.unit}</Subhead>
            <Footnote color={iOS.label} style={{ marginTop: 2 }}>{t(n.guidance!.wearerKey!)}</Footnote>
          </View>
        </View>
      ))}

      <CustomizeSheet
        visible={customizing}
        hidden={hidden}
        glucoseOnHome={glucoseOnHome}
        onClose={() => setCustomizing(false)}
        onSave={(chosen) => { const v = toSaved(chosen); onSaveHidden(v.hidden, v.glucoseOnHome); setCustomizing(false) }}
      />
    </View>
  )
}

/** Choose up to 4 readings for Home. Once 4 are on, the others wait until one is
 *  switched off, so the limit is visible rather than an error after the fact. */
/** Rows of two tiles. */
function pairs<T>(list: T[]): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += 2) out.push(list.slice(i, i + 2))
  return out
}

function CustomizeSheet({ visible, hidden, glucoseOnHome, onClose, onSave }: {
  visible: boolean; hidden: string[]; glucoseOnHome: boolean
  onClose: () => void; onSave: (chosen: string[]) => void
}) {
  const [draft, setDraft] = useState<string[]>(() => homeVitals(hidden, glucoseOnHome))
  React.useEffect(() => { if (visible) setDraft(homeVitals(hidden, glucoseOnHome)) }, [visible, hidden, glucoseOnHome])
  const full = draft.length >= HOME_VITALS_MAX
  const shown = (k: VitalKey) => draft.includes(k)
  const toggle = (k: VitalKey, on: boolean) => {
    setDraft((d) => (on ? (d.includes(k) || d.length >= HOME_VITALS_MAX ? d : [...d, k]) : d.filter((x) => x !== k)))
  }
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose} transparent={Platform.OS === 'web'}>
      <View style={[styles.sheet, Platform.OS === 'web' && { marginTop: 'auto', maxHeight: '85%' }]}>
        <View style={styles.grabber} />
        <Title2 style={{ marginTop: 16 }}>{t('ind.customizeTitle')}</Title2>
        <Footnote color={iOS.secondaryLabel} style={{ marginTop: 6 }}>{t('ind.customizeHint')}</Footnote>
        <Subhead weight="600" color={theme.brand.tintText} style={{ marginTop: 10 }} accessibilityLiveRegion="polite">
          {t('ind.customizeCount', { n: String(draft.length) })}
        </Subhead>
        <ScrollView style={{ marginTop: 12 }}>
          {VITAL_KEYS.map((k) => (
            <View key={k} style={styles.switchRow}>
              <Ionicons name={ICON[k]} size={18} color={BRAND.indigo} />
              <Body style={{ flex: 1 }}>{t(LABEL[k])}</Body>
              <Switch value={shown(k)} onValueChange={(v) => toggle(k, v)} disabled={!shown(k) && full}
                accessibilityLabel={`${t(LABEL[k])} — ${t('ind.showOnHome')}`}
                trackColor={{ false: iOS.fill, true: iOS.tint }} thumbColor={theme.surface.solid} />
            </View>
          ))}
        </ScrollView>
        <View style={{ gap: 8, paddingVertical: 16 }}>
          <Button fullWidth onPress={() => onSave(draft)}>{t('ind.saveSelection')}</Button>
          <Button fullWidth variant="plain" onPress={onClose}>{t('cancel')}</Button>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  customize: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4, marginBottom: 6 },
  // Her card gap: 12 pt between cards, across and down; two to a row.
  grid: { gap: 12, marginBottom: 12 },
  gridRow: { flexDirection: 'row', gap: 12 },
  tile: { flex: 1, ...cardShadow },
  tileSpacer: { flex: 1 },
  // Her vital cards: at least 112 pt, growing for Arabic and large text.
  tileInner: { paddingHorizontal: 13, paddingVertical: SPACE[3], minHeight: 112 },
  iconChip: {
    width: CONTROL.listIconTile.size, height: CONTROL.listIconTile.size,
    borderRadius: CONTROL.listIconTile.radius, backgroundColor: BRAND.indigo,
    alignItems: 'center', justifyContent: 'center',
  },
  tileHead: { flexDirection: 'row', alignItems: 'center' },
  // Her vital card type: label 12/500, value 28/600, units and times 12/400.
  tileLabel: { marginStart: 7, flex: 1, fontSize: 12, color: iOS.label },
  small: { fontSize: 12, color: iOS.secondaryLabel },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 8 },
  // 28 pt: the founder's "Vital reading size" for the four Home vitals.
  value: { fontSize: 28, lineHeight: 32, color: iOS.label, letterSpacing: -0.3, flexShrink: 1 },
  empty: { padding: 20, marginBottom: 10, borderRadius: radius.card, backgroundColor: iOS.card },
  seeAll: {
    flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 13, paddingVertical: 8,
    marginBottom: 6, borderRadius: radius.card, backgroundColor: iOS.card,
  },
  note: {
    flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 12, marginTop: 4, marginBottom: 6,
    borderRadius: radius.card, backgroundColor: iOS.card,
  },
  sheet: { flex: 1, backgroundColor: iOS.sheet, paddingHorizontal: 20 },
  grabber: { width: 36, height: 5, borderRadius: 3, backgroundColor: theme.text.tertiary, alignSelf: 'center', marginTop: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: iOS.separator },
})
