/**
 * Ramadan Mode (File 04 §03): ONE optional offer, shortly before Ramadan and
 * during it, to people with scheduled medications. If they plan to fast we
 * show their current schedules and a PROPOSED timing around suhoor / iftar.
 *
 *  - Dose and number of doses a day never change.
 *  - Nothing is applied automatically. "Apply these times" exists only for
 *    once / twice-daily, non-critical medications without a fasting risk,
 *    and only after "I have checked with my doctor or pharmacist".
 *  - Three or more doses a day, insulin, sulfonylureas or a critical
 *    medication → "Please ask your doctor or pharmacist before Ramadan."
 *
 * The answer lives in patients.ramadan_mode { year, offered_at, fasting,
 * dismissed, applied, restored_at }. Times changed for Ramadan are remembered
 * (`applied`) and offered back once Ramadan is over — or any time before,
 * with "Restore usual times". Nothing is restored automatically either.
 */
import React, { useEffect, useMemo, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { AppText, Body, Button, Card, Footnote, Headline, iOS } from '../ui'
import { TOUCH } from '../../constants/design'
import { t, fmtClock, fmtDate } from '../../lib/i18n'
import {
  DEFAULT_IFTAR, DEFAULT_SUHOOR, proposeRamadanTiming, ramadanAround, ramadanPhase, ramadanRestoreDue, ramadanRestorePlan,
  scheduledCurrentMeds, shouldShowRamadanCard, type RamadanProposal,
} from '../../lib/meds/ramadan'
import { applyRamadanTimes, fetchRamadanState, saveRamadanState } from '../../lib/meds/api'
import { medTitle, scheduleLabel } from '../../lib/meds/format'
import { medFmt } from '../../lib/meds/fmt'
import type { Medication, RamadanModeState } from '../../types/database'
import { CheckRow, Disclosure, TimeOfDayPicker } from './ui'

export interface RamadanModeCardProps {
  patientId: string
  meds: Medication[]
  viewer: 'patient' | 'caregiver'
  patientName?: string | null
  /** After times were applied (reload the list). */
  onApplied: (message: string) => void
  /** Dev preview outside the window. */
  force?: boolean
}

const ASK_KEY: Record<Extract<RamadanProposal, { kind: 'ask' }>['reason'], string> = {
  frequency: 'med.ramadanAsk',
  fasting_risk: 'med.ramadanAsk',
  critical: 'med.ramadanAsk',
}

export function RamadanModeCard({ patientId, meds, viewer, patientName, onApplied, force }: RamadanModeCardProps) {
  const [state, setState] = useState<RamadanModeState | null | undefined>(undefined)
  const [suhoor, setSuhoor] = useState(DEFAULT_SUHOOR)
  const [iftar, setIftar] = useState(DEFAULT_IFTAR)
  const [adjust, setAdjust] = useState(false)
  const [checked, setChecked] = useState(false)
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState('')
  const now = useMemo(() => new Date(), [])
  const period = useMemo(() => ramadanAround(now), [now])
  const phase = ramadanPhase(now, period)
  const scheduled = useMemo(() => scheduledCurrentMeds(meds, now), [meds, now])

  useEffect(() => {
    let alive = true
    fetchRamadanState(patientId).then((s) => { if (alive) setState(s) })
    return () => { alive = false }
  }, [patientId])

  const show = state !== undefined && shouldShowRamadanCard({ now, period, state, hasScheduledMeds: scheduled.length > 0, force })
  const restorePlan = useMemo(() => ramadanRestorePlan(meds, state?.applied, now), [meds, state, now])
  const restoreDue = ramadanRestoreDue(state, period) && restorePlan.length > 0
  const [restoring, setRestoring] = useState(false)
  // A dev preview outside the window never writes the real answer.
  const persist = !(force && phase.phase === 'outside')

  // Record that the offer was made (once per Hijri year).
  useEffect(() => {
    if (!show || !period) return
    if (state && state.year === period.year && state.offered_at) return
    const next: RamadanModeState = { year: period.year, offered_at: new Date().toISOString(), fasting: null, dismissed: false }
    setState(next)
    if (persist) saveRamadanState(patientId, next)
  }, [show, period, state, patientId, persist])

  const restore = async (keep = false) => {
    if (!state) return
    setRestoring(true); setError('')
    try {
      if (!keep) for (const { med, times } of restorePlan) await applyRamadanTimes(med, times, 'ramadan_restore')
      const next = { ...state, restored_at: new Date().toISOString() }
      setState(next)
      if (persist) await saveRamadanState(patientId, next)
      setRestoring(false)
      if (!keep) onApplied(t('med.ramadanRestored'))
    } catch (e) {
      console.warn('[meds] usual times not restored:', (e as Error)?.message)
      setRestoring(false); setError(t('med.saveFailed'))
    }
  }

  // Ramadan is over: offer the usual times back (once).
  if (restoreDue && !show) {
    return (
      <Card>
        <View style={styles.head}>
          <Ionicons name="moon-outline" size={22} color={iOS.tint} />
          <View style={{ width: 10 }} />
          <Headline accessibilityRole="header" style={{ flex: 1 }}>{t('med.ramadanOverTitle')}</Headline>
        </View>
        <Body style={{ marginTop: 10 }}>{t('med.ramadanOverBody')}</Body>
        {restorePlan.map(({ med, times }) => (
          <View key={med.id} style={styles.med}>
            <AppText variant="body" weight="600">{medTitle(med)}</AppText>
            <Footnote color={iOS.secondaryLabel}>{t('med.ramadanUsual', { times: times.map(fmtClock).join(' · ') })}</Footnote>
          </View>
        ))}
        <View style={styles.actions}>
          <Button onPress={() => restore()} loading={restoring} disabled={restoring} className="flex-grow">{t('med.ramadanRestore')}</Button>
          <Button variant="gray" onPress={() => restore(true)} disabled={restoring} className="flex-grow">{t('med.ramadanKeep')}</Button>
        </View>
        {error ? <Footnote style={{ marginTop: 6 }}>{error}</Footnote> : null}
      </Card>
    )
  }

  if (!show || !period) return null
  const answer = (patch: Partial<RamadanModeState>) => {
    const next = { ...(state ?? { year: period.year }), year: period.year, ...patch }
    setState(next)
    if (persist) saveRamadanState(patientId, next)
  }

  const proposals = scheduled.map((m) => ({ med: m, p: proposeRamadanTiming(m, { suhoor, iftar }) }))
  const applicable = proposals.filter((x) => x.p.kind === 'proposal')

  const apply = async () => {
    setApplying(true); setError('')
    try {
      // Remember the usual times first, so they can always be put back.
      const usual: Record<string, string[]> = { ...(state?.applied ?? {}) }
      for (const { med, p } of applicable) {
        if (p.kind !== 'proposal') continue
        if (!usual[med.id]) usual[med.id] = [...(med.times ?? [])]
        await applyRamadanTimes(med, p.times)
      }
      const next: RamadanModeState = { ...(state ?? { year: period.year }), year: period.year, applied: usual }
      delete next.restored_at
      setState(next)
      if (persist) await saveRamadanState(patientId, next)
      setApplying(false)
      onApplied(t('med.scheduleUpdated'))
    } catch (e) {
      console.warn('[meds] ramadan times not applied:', (e as Error)?.message)
      setApplying(false); setError(t('med.saveFailed'))
    }
  }

  const when = phase.phase === 'during'
    ? t('med.ramadanDuring')
    : t('med.ramadanStarts', { date: fmtDate(period.start, { day: 'numeric', month: 'long' }) })

  return (
    <Card>
      <View style={styles.head}>
        <Ionicons name="moon-outline" size={22} color={iOS.tint} />
        <View style={{ width: 10 }} />
        <View style={{ flex: 1 }}>
          <Headline accessibilityRole="header">{t('med.ramadanTitle')}</Headline>
          <Footnote color={iOS.secondaryLabel}>{when}</Footnote>
        </View>
        <Pressable onPress={() => answer({ dismissed: true })} accessibilityRole="button" accessibilityLabel={t('med.ramadanDismissA11y')}
          hitSlop={4} style={styles.close}>
          <Ionicons name="close" size={20} color={iOS.secondaryLabel} />
        </Pressable>
      </View>

      {state?.fasting == null ? (
        <>
          <Body style={{ marginTop: 10 }}>
            {viewer === 'caregiver' && patientName ? t('med.ramadanQuestionCaregiver', { name: patientName }) : t('med.ramadanQuestion')}
          </Body>
          <View style={styles.actions}>
            <Button onPress={() => answer({ fasting: true })} className="flex-grow">{t('med.yes')}</Button>
            <Button variant="gray" onPress={() => answer({ fasting: false })} className="flex-grow">{t('med.no')}</Button>
          </View>
        </>
      ) : (
        <>
          <Body color={iOS.secondaryLabel} style={{ marginTop: 10 }}>{t('med.ramadanIntro')}</Body>
          <Disclosure label={t('med.ramadanAdjustTimes')} expanded={adjust} onToggle={() => setAdjust((v) => !v)} />
          {adjust ? (
            <View style={{ gap: 12, marginBottom: 8 }}>
              <TimeOfDayPicker label={t('med.ramadanSuhoorTime')} value={suhoor} onChange={setSuhoor} />
              <TimeOfDayPicker label={t('med.ramadanIftarTime')} value={iftar} onChange={setIftar} />
            </View>
          ) : null}
          {proposals.map(({ med, p }) => (
            <View key={med.id} style={styles.med}>
              <AppText variant="body" weight="600">{medTitle(med)}</AppText>
              <Footnote color={iOS.secondaryLabel}>{t('med.ramadanNow', { times: scheduleLabel(med, medFmt) })}</Footnote>
              {p.kind === 'proposal' ? (
                <>
                  <Body style={{ marginTop: 4 }}>
                    {t('med.ramadanProposed', {
                      times: p.slots.map((s, i) => t(s === 'iftar' ? 'med.ramadanAtIftar' : 'med.ramadanAtSuhoor', { time: fmtClock(p.times[i]) })).join(' · '),
                    })}
                  </Body>
                  <Footnote color={iOS.secondaryLabel}>{t('med.ramadanProposedNote')}</Footnote>
                </>
              ) : p.kind === 'ask' ? (
                <View style={styles.ask}>
                  <Ionicons name="chatbubbles-outline" size={18} color={iOS.secondaryLabel} />
                  <View style={{ width: 8 }} />
                  <Body style={{ flex: 1 }}>{t(ASK_KEY[p.reason])}</Body>
                </View>
              ) : null}
            </View>
          ))}
          <Footnote color={iOS.secondaryLabel} style={{ marginTop: 10 }}>{t('med.ramadanNeverChanges')}</Footnote>
          {applicable.length ? (
            <View style={{ marginTop: 12 }}>
              <CheckRow label={t('med.ramadanChecked')} checked={checked} onChange={setChecked} />
              <Button onPress={apply} disabled={!checked} loading={applying} className="mt-2" fullWidth>{t('med.ramadanApply')}</Button>
              {error ? <Footnote style={{ marginTop: 6 }}>{error}</Footnote> : null}
            </View>
          ) : null}
          {restorePlan.length && !state?.restored_at ? (
            <Button variant="plain" onPress={() => restore()} loading={restoring} disabled={restoring} className="mt-2" fullWidth>
              {t('med.ramadanRestore')}
            </Button>
          ) : null}
        </>
      )}
    </Card>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start' },
  close: { minWidth: TOUCH.min, minHeight: TOUCH.min, alignItems: 'center', justifyContent: 'center', marginTop: -10, marginEnd: -10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  med: { paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator },
  ask: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 6, padding: 10, borderRadius: 14, backgroundColor: iOS.fillSecondary },
})

export default RamadanModeCard
