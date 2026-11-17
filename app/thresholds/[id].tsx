/**
 * Caregiver "Alert settings" — see every rule, and tune it if needed.
 *
 * Transparency first: each row shows the rule in plain language, what actually
 * fires, and where the number comes from. Editing is secondary and guarded —
 * making a threshold LESS sensitive requires an explicit confirmation, because
 * loosening one can silently switch off the alert that would have caught a
 * deterioration.
 */
import React, { useEffect, useMemo, useState, useCallback } from 'react'
import { View, ScrollView, Pressable, Modal, StyleSheet } from 'react-native'
import { useLocalSearchParams, Stack } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Card, Button, SectionLabel, iOS, radius, Title3, Body, Footnote, AppText, NumberWheel, Callout } from '../../components/ui'
import { TOUCH } from '../../constants/design'
import {
  resolveAll, saveOverride, resetOverride, resetAll,
  type ResolvedThreshold,
} from '../../lib/clinical/resolveThresholds'
import { describeChange, classifyChange } from '../../lib/clinical/thresholdRegistry'
import { supabase } from '../../lib/supabase'
import { ScreenGround } from '../../components/ui/Aura'
import { theme } from '../../lib/theme'
import type { AlertMode } from '../../lib/clinical/aiTriage'
import { t } from '../../lib/i18n'

const CHANGE_COLOR = {
  tighter: iOS.green,
  looser: iOS.red,
  unchanged: iOS.secondaryLabel,
} as const

// The bar's options, created once (a new object each render rebuilds the
// native bar — components/ui/Screen.tsx). The language is fixed per launch.
const BAR_OPTIONS = { title: t('cg.alertSettings') }

export default function ThresholdSettings() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const patientId = String(id)

  const [rows, setRows] = useState<ResolvedThreshold[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<ResolvedThreshold | null>(null)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<AlertMode>('algorithmic')
  const [modeBusy, setModeBusy] = useState(false)

  useEffect(() => {
    let alive = true
    supabase.from('patients').select('alert_mode').eq('id', patientId).single()
      .then(({ data }) => { if (alive && data?.alert_mode) setMode(data.alert_mode as AlertMode) })
    return () => { alive = false }
  }, [patientId])

  const changeMode = useCallback(async (next: AlertMode) => {
    if (next === mode || modeBusy) return
    setModeBusy(true)
    const previous = mode
    setMode(next)
    const { error: err } = await supabase
      .from('patients').update({ alert_mode: next }).eq('id', patientId)
    if (err) { setMode(previous); setError(t('cg.modeChangeFailed')) }
    setModeBusy(false)
  }, [mode, modeBusy, patientId])
  const [confirmLooser, setConfirmLooser] = useState(false)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setRows(await resolveAll(patientId))
    setLoading(false)
  }, [patientId])

  useEffect(() => { load() }, [load])

  const groups = useMemo(() => {
    const m = new Map<string, ResolvedThreshold[]>()
    for (const r of rows) {
      const g = m.get(r.spec.group) ?? []
      g.push(r)
      m.set(r.spec.group, g)
    }
    return [...m.entries()]
  }, [rows])

  const overriddenCount = rows.filter((r) => r.overridden).length
  const looserCount = rows.filter((r) => r.change === 'looser').length

  const openEditor = (r: ResolvedThreshold) => {
    setEditing(r)
    setDraft(String(r.value))
    setError(null)
    setConfirmLooser(false)
  }

  const pendingChange = editing
    ? classifyChange(editing.spec, parseFloat(draft))
    : 'unchanged'

  const commit = async () => {
    if (!editing) return
    setSaving(true)
    const res = await saveOverride(patientId, editing.spec.key, parseFloat(draft), {
      acknowledgedLooser: confirmLooser,
    })
    setSaving(false)
    if (!res.ok) {
      if (res.error === 'LOOSER_NEEDS_CONFIRMATION') {
        setConfirmLooser(true)
        setError(null)
        return
      }
      setError(res.error ?? t('cg.couldNotSave'))
      return
    }
    setEditing(null)
    await load()
  }

  const revert = async (r: ResolvedThreshold) => {
    await resetOverride(patientId, r.spec.key)
    await load()
  }

  return (
    <ScreenGround>
      {/* Native iOS navigation bar (components/ui/nativeHeader). */}
      <Stack.Screen options={BAR_OPTIONS} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Body color={iOS.secondaryLabel} style={{ marginBottom: 20 }}>
          {t('cg.thresholdsIntro')}
        </Body>

        <SectionLabel>{t('cg.whoDecides')}</SectionLabel>
        <Card style={{ marginBottom: 20 }}>
          <Pressable
            onPress={() => changeMode('algorithmic')}
            disabled={modeBusy}
            accessibilityRole="radio"
            accessibilityState={{ selected: mode === 'algorithmic' }}
            accessibilityLabel={t('cg.fixedRules')}
            style={[styles.modeRow, mode === 'algorithmic' && styles.modeRowOn]}
          >
            <Ionicons
              name={mode === 'algorithmic' ? 'radio-button-on' : 'radio-button-off'}
              size={22}
              color={mode === 'algorithmic' ? iOS.tint : iOS.secondaryLabel}
            />
            <View style={styles.modeText}>
              <AppText style={styles.modeTitle}>{t('cg.fixedRules')}</AppText>
              <Callout color={iOS.secondaryLabel}>
                {t('cg.fixedRulesDesc')}
              </Callout>
            </View>
          </Pressable>

          <View style={styles.modeDivider} />

          <Pressable
            onPress={() => changeMode('ai')}
            disabled={modeBusy}
            accessibilityRole="radio"
            accessibilityState={{ selected: mode === 'ai' }}
            accessibilityLabel={t('cg.rulesThenAi')}
            style={[styles.modeRow, mode === 'ai' && styles.modeRowOn]}
          >
            <Ionicons
              name={mode === 'ai' ? 'radio-button-on' : 'radio-button-off'}
              size={22}
              color={mode === 'ai' ? iOS.tint : iOS.secondaryLabel}
            />
            <View style={styles.modeText}>
              <AppText style={styles.modeTitle}>{t('cg.rulesThenAi')}</AppText>
              <Callout color={iOS.secondaryLabel}>
                {t('cg.rulesThenAiDesc')}
              </Callout>
            </View>
          </Pressable>

          <View style={styles.modeNote}>
            <Ionicons name="lock-closed-outline" size={15} color={iOS.green} />
            <Callout color={iOS.secondaryLabel} style={{ flex: 1 }}>
              {t('cg.urgentAlwaysReaches')}
            </Callout>
          </View>
        </Card>

        {looserCount > 0 && (
          <Card style={styles.warnCard}>
            <View style={styles.warnRow}>
              <Ionicons name="alert-circle" size={20} color={iOS.red} />
              <Body style={{ flex: 1, marginStart: 10 }}>
                {looserCount === 1 ? t('cg.looserWarningOne') : t('cg.looserWarningOther', { count: looserCount })}
              </Body>
            </View>
          </Card>
        )}

        {loading ? (
          <Body color={iOS.secondaryLabel}>{t('cg.loading')}</Body>
        ) : (
          groups.map(([group, items]) => (
            <View key={group} style={{ marginTop: 22 }}>
              <SectionLabel>{group}</SectionLabel>
              {items.map((r) => (
                <Card key={r.spec.key} style={{ marginBottom: 10 }}>
                  <View style={styles.headRow}>
                    <View style={{ flex: 1, paddingEnd: 12 }}>
                      <Title3>{r.spec.label}</Title3>
                      {r.spec.appliesTo && (
                        <Footnote color={iOS.secondaryLabel} style={{ marginTop: 2 }}>
                          {t('cg.onlyFor', { value: r.spec.appliesTo })}
                        </Footnote>
                      )}
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <AppText variant="title3" weight="700">
                        {r.value}
                        <AppText variant="footnote" color={iOS.secondaryLabel}> {r.spec.unit}</AppText>
                      </AppText>
                      {r.overridden && (
                        <Footnote color={CHANGE_COLOR[r.change]}>
                          {r.change === 'looser' ? t('cg.lessSensitive') : t('cg.moreSensitive')}
                        </Footnote>
                      )}
                    </View>
                  </View>

                  <Body color={iOS.secondaryLabel} style={{ marginTop: 10 }}>{r.spec.rule}</Body>

                  <View style={styles.firesRow}>
                    <Ionicons name="notifications-outline" size={15} color={iOS.secondaryLabel} />
                    <Footnote color={iOS.secondaryLabel} style={{ flex: 1, marginStart: 6 }}>
                      {r.spec.fires}
                    </Footnote>
                  </View>

                  <Footnote color={iOS.tertiaryLabel} style={{ marginTop: 6 }}>
                    {t('cg.standardValue', { value: r.spec.default, unit: r.spec.unit, source: r.spec.source })}
                  </Footnote>

                  <View style={styles.actions}>
                    <Pressable
                      onPress={() => openEditor(r)}
                      accessibilityRole="button"
                      accessibilityLabel={t('cg.changeThresholdA11y', { label: r.spec.label })}
                      style={styles.actionBtn}
                    >
                      <Body weight="600" color={iOS.link}>{t('cg.change')}</Body>
                    </Pressable>
                    {r.overridden && (
                      <Pressable
                        onPress={() => revert(r)}
                        accessibilityRole="button"
                        accessibilityLabel={t('cg.resetThresholdA11y', { label: r.spec.label })}
                        style={styles.actionBtn}
                      >
                        <Body weight="600" color={iOS.link}>{t('cg.reset')}</Body>
                      </Pressable>
                    )}
                  </View>
                </Card>
              ))}
            </View>
          ))
        )}

        {overriddenCount > 0 && (
          <Button
            variant="outline"
            onPress={async () => { await resetAll(patientId); await load() }}
            size="critical"
            fullWidth
            className="mt-6"
          >
            {t('cg.resetAllToDefaults')}
          </Button>
        )}

        <Footnote color={iOS.tertiaryLabel} style={{ marginTop: 24 }}>
          {t('cg.changesRecorded')}
        </Footnote>
      </ScrollView>

      {/* Editor */}
      <Modal visible={!!editing} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
        <View style={styles.scrim}>
          <View style={styles.sheet}>
            {editing && (
              <>
                <Title3>{editing.spec.label}</Title3>
                <Body color={iOS.secondaryLabel} style={{ marginTop: 6 }}>
                  {editing.spec.rule}
                </Body>

                {/* A wheel bounded to the registry's own clinical min/max, so a
                    caregiver cannot enter a threshold outside the safe range —
                    the bound is enforced by the control, not only on save. */}
                <NumberWheel
                  value={draft !== '' ? parseFloat(draft) : null}
                  onChange={(v) => { setDraft(String(v)); setError(null); setConfirmLooser(false) }}
                  min={editing.spec.min}
                  max={editing.spec.max}
                  step={thresholdStep(editing.spec)}
                  initial={editing.spec.default}
                  unit={editing.spec.unit}
                  accessibilityLabel={editing.spec.label}
                />
                {error ? <Footnote color={theme.status.redText}>{error}</Footnote> : null}
                <Footnote color={iOS.tertiaryLabel}>
                  {t('cg.allowedRange', { min: editing.spec.min, max: editing.spec.max, unit: editing.spec.unit, value: editing.spec.default })}
                </Footnote>

                {draft !== '' && (
                  <View style={[styles.impact, {
                    backgroundColor: pendingChange === 'looser' ? theme.status.roseWash : iOS.fill,
                  }]}>
                    <Ionicons
                      name={pendingChange === 'looser' ? 'alert-circle' : 'information-circle-outline'}
                      size={18}
                      color={pendingChange === 'looser' ? iOS.red : iOS.secondaryLabel}
                    />
                    <Footnote style={{ flex: 1, marginStart: 8 }}>
                      {describeChange(editing.spec, parseFloat(draft))}
                    </Footnote>
                  </View>
                )}

                {confirmLooser && (
                  <View style={styles.confirmBox}>
                    <Body weight="600" color={theme.status.redText}>{t('cg.confirmLessSensitive')}</Body>
                    <Footnote color={iOS.secondaryLabel} style={{ marginTop: 4 }}>
                      {t('cg.confirmLessSensitiveBody')}
                    </Footnote>
                  </View>
                )}

                <View style={styles.sheetActions}>
                  <Button variant="outline" onPress={() => setEditing(null)} className="flex-1">
                    {t('cg.cancel')}
                  </Button>
                  <Button
                    onPress={commit}
                    loading={saving}
                    variant={confirmLooser ? 'destructive' : 'default'}
                    className="flex-1"
                  >
                    {confirmLooser ? t('cg.yesLessSensitive') : t('cg.save')}
                  </Button>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
    </ScreenGround>
  )
}

/** Tenths where the unit or the bounds need them (mmol/L, kg), whole numbers otherwise. */
function thresholdStep(spec: { unit: string; min: number; max: number; default: number }) {
  const fractional = [spec.min, spec.max, spec.default].some((n) => !Number.isInteger(n))
  return fractional || /mmol|kg/.test(spec.unit) ? 0.1 : 1
}

const styles = StyleSheet.create({
  modeRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingVertical: 12, paddingHorizontal: 4, minHeight: TOUCH.min },
  modeRowOn: { opacity: 1 },
  modeText: { flex: 1, gap: 2 },
  modeTitle: { fontSize: 16, fontWeight: '600' },
  modeDivider: { height: StyleSheet.hairlineWidth, backgroundColor: iOS.separator, marginVertical: 2 },
  modeNote: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 12, paddingTop: 12, paddingHorizontal: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  root: { flex: 1, backgroundColor: iOS.groupedBg },
  scroll: { paddingHorizontal: 16, paddingBottom: 48 },
  warnCard: { borderStartWidth: 4, borderStartColor: iOS.red },
  warnRow: { flexDirection: 'row', alignItems: 'flex-start' },
  headRow: { flexDirection: 'row', alignItems: 'flex-start' },
  firesRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 8 },
  actions: { flexDirection: 'row', gap: 20, marginTop: 14, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  actionBtn: { minHeight: TOUCH.min, justifyContent: 'center' },
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16, backgroundColor: theme.surface.scrim },
  sheet: { width: '100%', maxWidth: 460, backgroundColor: iOS.sheet, borderRadius: radius.sheet, padding: 20 },
  impact: { flexDirection: 'row', alignItems: 'flex-start', padding: 12, borderRadius: radius.card, marginTop: 12 },
  confirmBox: { padding: 12, borderRadius: radius.card, marginTop: 12, backgroundColor: theme.status.alertRose },
  sheetActions: { flexDirection: 'row', gap: 12, marginTop: 20 },
})
