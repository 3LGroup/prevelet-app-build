/**
 * The Check-in landing's cards: Daily Check-in, Monthly Health Review, the
 * calm low-wellbeing insight and the daily-reminder toggle. Skipping has no
 * penalty and no guilt copy; a done or locked card is calm, never a nag. No
 * list of past answers is shown; the Monthly Check-in Summary shows counts only.
 */
import React from 'react'
import { StyleSheet, Switch, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Body, Button, Callout, Card, Headline, iOS } from '../ui'
import { tintAlpha } from '../../constants/design'
import { theme } from '../../lib/theme'
import { fmtClock, t, tg } from '../../lib/i18n'
import { useAuthStore } from '../../stores/authStore'
import { REMINDERS } from '../../lib/checkin/config'
import { useCheckinPrefs } from '../../lib/checkin/prefs'
import { useSettingsStore } from '../../stores/settingsStore'
import type { MonthlyStatus } from '../../lib/checkin/schedule'
import type { ReviewStatus } from '../../lib/review/api'
import { fmtDueDate } from './format'

type IconName = keyof typeof Ionicons.glyphMap

function CardHead({ icon, title, muted }: { icon: IconName; title: string; muted?: boolean }) {
  return (
    <View style={styles.head}>
      <View style={[styles.iconTile, muted ? styles.iconTileMuted : null]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Ionicons name={icon} size={20} color={muted ? iOS.secondaryLabel : iOS.tint} />
      </View>
      <View style={styles.gap12} />
      <Headline accessibilityRole="header" style={styles.flex}>{title}</Headline>
    </View>
  )
}

/** A small status line: icon + words, never colour alone. */
function StatusLine({ icon, label, color }: { icon: IconName; label: string; color: string }) {
  return (
    <View style={styles.status}>
      <Ionicons name={icon} size={20} color={color} accessibilityElementsHidden importantForAccessibility="no" />
      <View style={styles.gap8} />
      <Body weight="600" color={iOS.label} style={styles.flex}>{label}</Body>
    </View>
  )
}

export function DailyCard({ done, loading, onStart }: { done: boolean; loading: boolean; onStart: () => void }) {
  return (
    <Card>
      <CardHead icon="sunny-outline" title={t('ci.dailyTitle')} />
      {done ? (
        <View accessible accessibilityLabel={`${t('ci.saved')} ${t('ci.dailyDoneBody')}`}>
          <StatusLine icon="checkmark-circle" label={t('ci.saved')} color={iOS.green} />
          <Body color={iOS.secondaryLabel} style={styles.line}>{t('ci.dailyDoneBody')}</Body>
        </View>
      ) : (
        <>
          <Body color={iOS.label}>{t('ci.dailyIntro')}</Body>
          <Callout color={iOS.secondaryLabel} style={styles.meta}>{t('ci.dailyDuration')}</Callout>
          <View style={styles.cta}>
            <Button onPress={onStart} disabled={loading} fullWidth>{t('ci.dailyStart')}</Button>
          </View>
        </>
      )}
    </Card>
  )
}

export function MonthlyCard({ monthly, loading, onStart }: { monthly: MonthlyStatus | null; loading: boolean; onStart: () => void }) {
  const due = monthly?.status === 'due'
  const nextLabel = monthly ? t('ci.monthlyNext', { date: fmtDueDate(monthly.dueOn) }) : ''
  return (
    <Card>
      <CardHead icon={due ? 'calendar-outline' : 'lock-closed-outline'} title={t('ci.monthlyTitle')} muted={!due} />
      {!monthly ? (
        loading ? <Body color={iOS.secondaryLabel}>{t('ci.loading')}</Body> : null
      ) : due ? (
        <>
          <StatusLine icon="ellipse" label={t('ci.monthlyReady')} color={iOS.tint} />
          <Callout color={iOS.secondaryLabel} style={styles.meta}>{t('ci.monthlyDuration')}</Callout>
          <View style={styles.cta}>
            <Button onPress={onStart} fullWidth>{t('ci.monthlyStart')}</Button>
          </View>
        </>
      ) : (
        <View
          accessible
          accessibilityState={{ disabled: true }}
          accessibilityLabel={`${t('ci.locked')}. ${nextLabel}. ${t('ci.monthlyLockedBody')}`}
        >
          <StatusLine icon="lock-closed" label={nextLabel} color={iOS.secondaryLabel} />
          <Body color={iOS.secondaryLabel} style={styles.line}>{t('ci.monthlyLockedBody')}</Body>
          <View style={styles.cta} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <Button onPress={() => {}} disabled variant="gray" fullWidth>{t('ci.monthlyStart')}</Button>
          </View>
        </View>
      )}
    </Card>
  )
}

/**
 * Monthly Health Review V1.0 (docs/v1-spec, master spec 06, 13): open this month until submitted,
 * then the stored result; the history once there is one. Shown only where the server offers the
 * review, in place of MonthlyCard. The spec's own strings only. A caregiver who is not the Care
 * Admin sees results and history only (founder, 14 Dec 2026, Q3): no Start while it is open.
 */
export function ReviewCard({ status, onStart, onResult, onHistory }: {
  status: ReviewStatus
  onStart: () => void
  onResult: (id: string) => void
  onHistory: () => void
}) {
  if (status.status === 'OFF') return null
  return (
    <Card>
      <CardHead icon="calendar-outline" title={t('rev.SCREEN_REVIEW_TITLE')} />
      {status.status === 'OPEN' && !status.canSubmit ? null : status.status === 'OPEN' ? (
        <>
          <Body color={iOS.label}>{t('rev.SCREEN_REVIEW_INTRO')}</Body>
          <View style={styles.cta}>
            <Button onPress={onStart} fullWidth>{t(status.draft ? 'rev.UI_RESUME' : 'rev.UI_START')}</Button>
          </View>
        </>
      ) : (
        <View style={styles.cta}>
          <Button onPress={() => onResult(status.review.id)} fullWidth>{t('rev.SCREEN_RESULTS')}</Button>
        </View>
      )}
      {status.hasHistory ? (
        <View style={styles.historyLink}>
          <Button variant="gray" onPress={onHistory} fullWidth>{t('rev.SCREEN_HISTORY')}</Button>
        </View>
      ) : null}
    </Card>
  )
}

/** Her bilingual sheet: the Monthly Check-in Summary, counts of this month's daily answers. */
export function SummaryCard({ onOpen }: { onOpen: () => void }) {
  return (
    <Card>
      <CardHead icon="stats-chart-outline" title={t('ci.summaryTitle')} />
      <Body color={iOS.label}>{t('ci.summaryCardBody')}</Body>
      <View style={styles.cta}>
        <Button variant="gray" onPress={onOpen} fullWidth>{t('ci.summaryView')}</Button>
      </View>
    </Card>
  )
}

/**
 * Daily Check in Review (V1 backend spec 3.3): on four or more of the last
 * seven days a Not Great or Low Energy answer. Descriptive only: no referral,
 * no caregiver alert, no escalation.
 */
export function InsightCard({ days }: { days: number }) {
  const gender = useAuthStore((s) => s.patient?.gender)
  const n = Math.min(7, Math.max(4, days))
  return (
    <Card>
      <CardHead icon="leaf-outline" title={t('ci.reviewTitle')} />
      <Body color={iOS.label}>{tg(`ci.lowPattern${n}`, undefined, gender)}</Body>
    </Card>
  )
}

export function ReminderToggle() {
  const enabled = useCheckinPrefs((s) => s.dailyReminder)
  const setEnabled = useCheckinPrefs((s) => s.setDailyReminder)
  const pushOn = useSettingsStore((s) => s.notifPush)
  const time = fmtClock(`${String(REMINDERS.dailyHour).padStart(2, '0')}:${String(REMINDERS.dailyMinute).padStart(2, '0')}`)
  return (
    <Card>
      <View style={styles.toggleRow}>
        <View style={styles.flex}>
          <Body weight="600" color={iOS.label}>{t('ci.reminderToggle')}</Body>
          <Callout color={iOS.secondaryLabel} style={styles.toggleHint}>
            {pushOn ? t('ci.reminderToggleHint', { time }) : t('ci.reminderPushOff')}
          </Callout>
        </View>
        <View style={styles.gap12} />
        <Switch
          value={pushOn && enabled}
          onValueChange={setEnabled}
          disabled={!pushOn}
          trackColor={{ false: iOS.fill, true: iOS.tint }}
          thumbColor={theme.surface.solid}
          accessibilityLabel={t('ci.reminderToggle')}
          accessibilityHint={pushOn ? t('ci.reminderToggleHint', { time }) : t('ci.reminderPushOff')}
        />
      </View>
    </Card>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  iconTile: {
    width: 36, height: 36, borderRadius: 18,
    alignItems: 'center', justifyContent: 'center', backgroundColor: tintAlpha(0.12),
  },
  iconTileMuted: { backgroundColor: iOS.fillSecondary },
  status: { flexDirection: 'row', alignItems: 'center' },
  line: { marginTop: 6 },
  meta: { marginTop: 8 },
  cta: { marginTop: 16 },
  historyLink: { marginTop: 8 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  toggleHint: { marginTop: 2 },
  flex: { flex: 1 },
  gap8: { width: 8 },
  gap12: { width: 12 },
})
