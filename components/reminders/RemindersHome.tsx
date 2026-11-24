/**
 * The Reminders landing (File 04 §11 / File 01 §06): "Reminders" — "Keep
 * track of what matters for your health." — "+ Add Reminder", then UPCOMING
 * ONLY, soonest first. Completed and past items leave the primary view for a
 * collapsed History row. "Suggested for you" appears only when the person's
 * recorded conditions warrant a library test, and only until they add or
 * dismiss it — a suggestion is never scheduled without the normal confirm
 * flow.
 *
 * Takes the patient id rather than reading the signed-in patient, so a
 * caregiver screen can render the same view for the person they care for.
 */
import React, { useCallback, useMemo, useState } from 'react'
import { View, Pressable, RefreshControl, ActivityIndicator, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useFocusEffect } from 'expo-router'
import { Screen, Card, Button, ListSection, AppText, iOS } from '../ui'
import type { Reminder } from '../../types/database'
import { t } from '../../lib/i18n'
import { useAuthStore } from '../../stores/authStore'
import { LAYOUT } from '../../constants/design'
import { fetchReminders } from '../../lib/reminders/api'
import { syncReminderNotifications } from '../../lib/reminders/schedule'
import { isUpcoming, sortUpcoming, sortHistory } from '../../lib/reminders/rules'
import { suggestedTests, type LabTest } from '../../lib/reminders/labCatalog'
import { libraryIntervalText } from '../../lib/reminders/format'
import {
  loadSnoozes, activeSnooze, loadHandledSuggestions, markSuggestionHandled, type SnoozeMap,
} from '../../lib/reminders/storage'
import { ReminderRow } from './ReminderRow'
import { IconTile, IconButton, InlineError, Hint } from './Parts'
import { IntervalInfo } from './IntervalInfo'
import { markReminderDone } from './complete'
import { openNewReminder, openReminder, openLabResults } from './routes'

const HISTORY_LIMIT = 30

export function RemindersHome({
  patientId, conditions, dialysis = false, back = false, canEdit = true,
}: {
  patientId: string | null
  /** The person's recorded conditions (chronic illnesses + "Other" entries). */
  conditions: string[]
  dialysis?: boolean
  /** Rendered as a pushed screen (native bar + back) rather than the tab root. */
  back?: boolean
  /** Adding: the person, or the Care Admin and caregivers they allow (founder, 24 Nov 2026). */
  canEdit?: boolean
}) {
  const ownPatientId = useAuthStore((s) => s.patient?.id ?? null)
  const [list, setList] = useState<Reminder[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [handled, setHandled] = useState<Set<string>>(() => new Set())
  const [snoozes, setSnoozes] = useState<SnoozeMap>({})
  const [showHistory, setShowHistory] = useState(false)
  const [info, setInfo] = useState<string | null>(null)
  const [now, setNow] = useState(() => new Date())

  const load = useCallback(async () => {
    if (!patientId) return
    const [res, h, s] = await Promise.all([fetchReminders(patientId), loadHandledSuggestions(patientId), loadSnoozes()])
    setHandled(h)
    setSnoozes(s)
    setNow(new Date())
    if (res.ok) {
      setList(res.data)
      setLoadError(false)
      // Every landing load reschedules this phone's reminder pushes.
      void syncReminderNotifications(res.data)
    } else {
      setLoadError(true)
      setList((l) => l ?? [])
    }
  }, [patientId])

  // Reload whenever the tab comes back into view (after adding, editing…).
  useFocusEffect(useCallback(() => { void load() }, [load]))

  const onRefresh = async () => {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }

  const upcoming = useMemo(() => sortUpcoming((list ?? []).filter((r) => isUpcoming(r, now))), [list, now])
  const history = useMemo(() => sortHistory((list ?? []).filter((r) => !isUpcoming(r, now))), [list, now])
  const suggestions = useMemo(() => {
    if (!list || loadError) return []
    const existing = new Set(list.map((r) => r.test_code).filter((c): c is string => !!c))
    return suggestedTests(conditions, existing, handled, { dialysis })
  }, [list, loadError, conditions, handled, dialysis])

  // Only a caregiver's view names the patient in the route; the signed-in
  // person's own id never needs to travel in a URL.
  const params: Record<string, string> = patientId && patientId !== ownPatientId ? { patientId } : {}
  const add = () => openNewReminder(params)
  const addAppointment = () => openNewReminder({ ...params, kind: 'appointment' })
  const open = (r: Reminder) => openReminder(r.id)
  const remind = (test: LabTest) => openNewReminder({ ...params, kind: 'lab', test: test.code })
  const dismiss = async (test: LabTest) => {
    if (!patientId) return
    setHandled((h) => new Set([...h, test.code]))
    await markSuggestionHandled(patientId, test.code)
  }

  return (
    <Screen
      back={back}
      title={t('rem.title')}
      subtitle={t('rem.subtitle')}
      maxWidth={760}
      refreshControl={patientId ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={iOS.label} /> : undefined}
    >
      {canEdit ? <Button icon="plus" onPress={add} fullWidth disabled={!patientId}>{t('rem.add')}</Button> : null}

      {!patientId ? (
        <Hint style={styles.section}>{t('rem.noPatient')}</Hint>
      ) : list === null ? (
        <ActivityIndicator style={styles.section} color={iOS.secondaryLabel} accessibilityLabel={t('rem.loading')} />
      ) : (
        <>
          {loadError ? (
            <Card style={styles.section}>
              <InlineError message={t('rem.err.load')} />
            </Card>
          ) : null}

          {upcoming.length > 0 ? (
            <ListSection header={t('rem.upcoming')} style={styles.section}>
              {upcoming.map((r) => (
                <ReminderRow
                  key={r.id}
                  reminder={r}
                  now={now}
                  snoozedUntil={activeSnooze(snoozes, r, now)}
                  onPress={() => open(r)}
                  onUploadResults={openLabResults}
                  onMarkDone={() => markReminderDone(r, () => { void load() })}
                />
              ))}
            </ListSection>
          ) : !loadError ? (
            <Card style={styles.section}>
              <View style={styles.empty}>
                <Ionicons name="calendar-outline" size={28} color={iOS.tertiaryLabel} />
                <AppText variant="headline" center style={{ marginTop: 10 }}>{t('rem.empty')}</AppText>
                <AppText variant="callout" color={iOS.secondaryLabel} center style={{ marginTop: 4 }}>{t('rem.emptyHint')}</AppText>
                <View style={{ marginTop: 16, alignSelf: 'stretch' }}>
                  {canEdit ? <Button variant="tinted" icon="plus" onPress={addAppointment} fullWidth>{t('rem.addAppointment')}</Button> : null}
                </View>
              </View>
            </Card>
          ) : null}

          {suggestions.length > 0 ? (
            <View style={styles.section}>
              <ListSection header={t('rem.suggested')}>
                {suggestions.map((s) => (
                  <SuggestionRow
                    key={s.code}
                    test={s}
                    onRemind={() => remind(s)}
                    onDismiss={() => { void dismiss(s) }}
                    onInfo={() => setInfo(s.code)}
                  />
                ))}
              </ListSection>
              <Hint style={styles.foot}>{t('rem.suggestedFoot')}</Hint>
            </View>
          ) : null}

          {history.length > 0 ? (
            <ListSection style={styles.section}>
              <Pressable
                onPress={() => setShowHistory((v) => !v)}
                accessibilityRole="button"
                accessibilityState={{ expanded: showHistory }}
                accessibilityLabel={t('rem.historyA11y', { n: history.length })}
                style={styles.historyRow}
              >
                <Ionicons name="time-outline" size={22} color={iOS.secondaryLabel} />
                <View style={{ width: 12 }} />
                <AppText variant="body" color={iOS.secondaryLabel} style={{ flex: 1 }}>{t('rem.history')}</AppText>
                <AppText variant="body" color={iOS.secondaryLabel}>{String(history.length)}</AppText>
                <View style={{ width: 8 }} />
                <Ionicons name={showHistory ? 'chevron-up' : 'chevron-down'} size={18} color={iOS.tertiaryLabel} />
              </Pressable>
              {showHistory
                ? history.slice(0, HISTORY_LIMIT).map((r) => (
                    <ReminderRow key={r.id} reminder={r} now={now} history onPress={() => open(r)} />
                  ))
                : null}
            </ListSection>
          ) : null}
        </>
      )}

      <IntervalInfo code={info} open={!!info} onClose={() => setInfo(null)} />
    </Screen>
  )
}

function SuggestionRow({ test, onRemind, onDismiss, onInfo }: {
  test: LabTest; onRemind: () => void; onDismiss: () => void; onInfo: () => void
}) {
  const name = t(test.nameKey)
  return (
    <View style={styles.suggestion}>
      <View style={styles.suggestionHead}>
        <IconTile name="flask" />
        <View style={{ width: 12 }} />
        <View style={{ flex: 1 }}>
          <AppText variant="headline">{name}</AppText>
          <AppText variant="callout" color={iOS.secondaryLabel}>{libraryIntervalText(test)}</AppText>
        </View>
        <IconButton icon="information-circle-outline" label={t('rem.labForm.whyA11y', { test: name })} onPress={onInfo} />
      </View>
      <View style={styles.suggestionActions}>
        <Button variant="tinted" onPress={onRemind} accessibilityLabel={t('rem.remindMeA11y', { test: name })}>{t('rem.remindMe')}</Button>
        <Button variant="plain" onPress={onDismiss} accessibilityLabel={t('rem.dismissA11y', { test: name })}>{t('rem.notNow')}</Button>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  section: { marginTop: 24 },
  foot: { marginTop: 8, marginHorizontal: LAYOUT.margin },
  empty: { alignItems: 'center', paddingVertical: 12 },
  historyRow: {
    minHeight: LAYOUT.rowHeight + 8, flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: LAYOUT.margin, paddingVertical: 10,
  },
  suggestion: { paddingHorizontal: LAYOUT.margin, paddingTop: 12, paddingBottom: 14 },
  suggestionHead: { flexDirection: 'row', alignItems: 'center' },
  suggestionActions: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8,
    marginTop: 8, paddingStart: 29 + 12,
  },
})
