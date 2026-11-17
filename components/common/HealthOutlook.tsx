/**
 * Health outlook — the two screens for the disease-risk forecast.
 *
 * ONE forecast, TWO renderings, and the difference is the whole point.
 *
 * CaregiverOutlook gives an adult family member the pattern with its numbers,
 * what it is commonly associated with, and the question to put to the doctor.
 * They can read the word "apnoea".
 *
 * PatientOutlook gives the elderly person calm, concrete guidance and never a
 * disease name, never a probability, never a prognosis. It renders the
 * `patient` half of each item and nothing else — the caregiver text is not in
 * this tree at all, so it cannot leak through a layout mistake.
 *
 * Neither surface can raise an alarm. A forecast that looked like an alert
 * would train people to ignore the alerts that matter.
 */
import React, { useState } from 'react'
import { View, Pressable, ActivityIndicator, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Card } from '../ui/card'
import { AppText, Headline, Body, Footnote, Caption, Callout } from '../ui/Text'
import { GradientFill } from '../ui/GradientFill'
import { iOS, radius } from '../ui/ios'
import { BRAND, SHADOW, STATUS } from '../../constants/design'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { IS_RTL } from '../../lib/locale'
import type { Forecast, ForecastItem } from '../../lib/clinical/forecast'

// ── shared bits ─────────────────────────────────────────────────────────────

const CONFIDENCE_KEY: Record<ForecastItem['confidence'], string> = {
  low: 'common.confidenceLow',
  moderate: 'common.confidenceModerate',
  high: 'common.confidenceHigh',
}

/** The rules-only forecast uses two fixed horizons; AI text passes through. */
const HORIZON_KEY: Record<string, string> = {
  now: 'common.horizonNow',
  'this month': 'common.horizonThisMonth',
}

/**
 * Confidence is shown as a PHRASE, not a percentage and not a colour ramp.
 * A number here would be read as a probability of illness, which is not what
 * the model produced and not something anyone should act on.
 */
function ConfidencePill({ level }: { level: ForecastItem['confidence'] }) {
  return (
    <View style={styles.pill}>
      <AppText variant="caption1" weight="600" color={iOS.secondaryLabel}>
        {t(CONFIDENCE_KEY[level])}
      </AppText>
    </View>
  )
}

function OutlookHead({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={styles.head}>
      <View style={styles.headIcon}>
        <GradientFill kind="identity" radius={9} />
        <Ionicons name="trending-up" size={15} color={theme.text.onTint} />
      </View>
      <View style={{ flex: 1 }}>
        <Headline>{title}</Headline>
        {subtitle ? <Footnote color={iOS.secondaryLabel} style={{ marginTop: 1 }}>{subtitle}</Footnote> : null}
      </View>
    </View>
  )
}

/** Says, in one quiet line, whether a model read this or only the rules did. */
function ModeNote({ forecast }: { forecast: Forecast }) {
  const aiRead = forecast.mode === 'ai'
  return (
    <View style={styles.modeRow}>
      <Ionicons
        name={aiRead ? 'sparkles-outline' : 'git-compare-outline'}
        size={12}
        color={iOS.tertiaryLabel}
      />
      <Caption color={iOS.tertiaryLabel} style={{ marginStart: 5, flex: 1 }}>
        {aiRead ? t('common.readByAi') : t('common.monitoringRulesOnly')}
      </Caption>
    </View>
  )
}

// ── caregiver ───────────────────────────────────────────────────────────────

function CaregiverItem({ item, ar }: { item: ForecastItem; ar: boolean }) {
  const [open, setOpen] = useState(false)
  const title = ar ? (item.caregiver.titleAr || item.caregiver.title) : item.caregiver.title
  return (
    <View style={styles.item}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={styles.itemHead}
      >
        <View style={{ flex: 1, paddingEnd: 10 }}>
          <Body weight="600">{title}</Body>
          <Caption color={iOS.tertiaryLabel} style={{ marginTop: 2 }}>
            {HORIZON_KEY[item.horizon] ? t(HORIZON_KEY[item.horizon]) : item.horizon}
          </Caption>
        </View>
        <ConfidencePill level={item.confidence} />
        <Ionicons
          name={open ? 'chevron-up' : 'chevron-down'}
          size={16}
          color={iOS.quaternary}
          style={{ marginStart: 8 }}
        />
      </Pressable>

      {open ? (
        <View style={styles.detail}>
          {ar && item.caregiver.bodyAr ? (
            <Body color={iOS.secondaryLabel} style={styles.detailBody}>{item.caregiver.bodyAr}</Body>
          ) : (
            <>
              <Footnote weight="600" color={iOS.secondaryLabel} style={styles.detailLabel}>
                {t('common.whatWeSaw')}
              </Footnote>
              <Body color={iOS.label} style={styles.detailBody}>{item.caregiver.whatWeSaw}</Body>

              <Footnote weight="600" color={iOS.secondaryLabel} style={styles.detailLabel}>
                {t('common.whatItMayMean')}
              </Footnote>
              <Body color={iOS.label} style={styles.detailBody}>{item.caregiver.whatItMayMean}</Body>
            </>
          )}

          {/* The action line is the point of the whole card, so it is the one
              element that gets a fill: what to put to the doctor. */}
          <View style={styles.askBox}>
            <Ionicons name="chatbubble-ellipses-outline" size={15} color={BRAND.indigo} />
            <Body color={iOS.label} style={{ marginStart: 8, flex: 1 }}>
              {ar ? (item.caregiver.whatToAskAr || item.caregiver.whatToAsk) : item.caregiver.whatToAsk}
            </Body>
          </View>
        </View>
      ) : null}
    </View>
  )
}

export function CaregiverOutlook({
  forecast, loading, className, dataLimited = false,
}: {
  forecast: Forecast | null; loading?: boolean; className?: string
  /** No current reliable readings: the quiet state must not read as reassurance (File 06). */
  dataLimited?: boolean
}) {
  const ar = IS_RTL

  if (loading && !forecast) {
    return (
      <Card className={className}>
        <OutlookHead title={t('common.healthOutlook')} />
        <View style={styles.center}><ActivityIndicator color={BRAND.indigo} /></View>
      </Card>
    )
  }
  if (!forecast) return null

  const overall = ar ? (forecast.overall?.caregiverAr || forecast.overall?.caregiver) : forecast.overall?.caregiver

  return (
    <Card className={className} style={SHADOW.card}>
      <OutlookHead
        title={t('common.healthOutlook')}
        subtitle={t('common.worthRaisingWithDoctor')}
      />

      {forecast.items.length === 0 ? (
        <View style={styles.quietRow}>
          <Ionicons name={dataLimited ? 'cloud-offline-outline' : 'checkmark-circle'} size={17} color={dataLimited ? iOS.secondaryLabel : STATUS.normal} />
          <Body color={iOS.secondaryLabel} style={{ marginStart: 8, flex: 1 }}>
            {dataLimited ? t('common.predNotEnoughData') : overall ?? t('common.outlookNothingStandsOut')}
          </Body>
        </View>
      ) : (
        <>
          {overall ? <Body color={iOS.secondaryLabel} style={{ marginBottom: 12 }}>{overall}</Body> : null}
          {forecast.items.map((it) => <CaregiverItem key={it.code} item={it} ar={ar} />)}
        </>
      )}

      {/* Not a diagnosis, and the card says so rather than implying it. */}
      <Callout color={iOS.tertiaryLabel} style={styles.disclaimer}>
        {t('common.outlookDisclaimerCaregiver')}
      </Callout>
      <ModeNote forecast={forecast} />
    </Card>
  )
}

// ── patient ─────────────────────────────────────────────────────────────────

/**
 * The patient's version. Renders ONLY item.patient — no disease name, no
 * confidence, no horizon, no count of findings. If there is nothing to say it
 * says something reassuring rather than disappearing, because a card that
 * vanishes on bad days teaches its own lesson.
 */
export function PatientOutlook({
  forecast, loading,
}: { forecast: Forecast | null; loading?: boolean }) {
  const ar = IS_RTL

  if (loading && !forecast) return null
  if (!forecast) return null

  const overall = ar ? (forecast.overall?.patientAr || forecast.overall?.patient) : forecast.overall?.patient
  const items = forecast.items

  return (
    <Card>
      <OutlookHead title={t('common.lookingAhead')} />

      {items.length === 0 ? (
        <Body color={iOS.label}>
          {overall ?? t('common.outlookPatientSteady')}
        </Body>
      ) : (
        <>
          {overall ? <Body color={iOS.label} style={{ marginBottom: 10 }}>{overall}</Body> : null}
          {items.map((it) => (
            <View key={it.code} style={styles.patientItem}>
              <View style={styles.patientDot} />
              <View style={{ flex: 1 }}>
                <Body weight="600">{ar ? (it.patient.titleAr || it.patient.title) : it.patient.title}</Body>
                <Body color={iOS.secondaryLabel} style={{ marginTop: 2 }}>
                  {ar ? (it.patient.bodyAr || it.patient.body) : it.patient.body}
                </Body>
              </View>
            </View>
          ))}
        </>
      )}

      <Callout color={iOS.tertiaryLabel} style={styles.disclaimer}>
        {t('common.outlookDisclaimerPatient')}
      </Callout>
    </Card>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  headIcon: {
    width: 28, height: 28, borderRadius: 7, overflow: 'hidden', marginEnd: 10,
    alignItems: 'center', justifyContent: 'center', backgroundColor: BRAND.indigo,
  },
  center: { paddingVertical: 20, alignItems: 'center' },
  quietRow: { flexDirection: 'row', alignItems: 'flex-start' },
  item: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator, paddingTop: 12, marginTop: 12 },
  itemHead: { flexDirection: 'row', alignItems: 'center' },
  pill: { backgroundColor: iOS.fill, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3 },
  detail: { marginTop: 10 },
  detailLabel: { letterSpacing: 0.4, marginBottom: 2 },
  detailBody: { marginBottom: 10 },
  askBox: {
    flexDirection: 'row', alignItems: 'flex-start', backgroundColor: BRAND.mist,
    borderRadius: radius.row, padding: 12, marginTop: 2,
  },
  patientItem: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 12 },
  patientDot: {
    width: 8, height: 8, borderRadius: 4, backgroundColor: BRAND.indigo,
    marginTop: 8, marginEnd: 10,
  },
  disclaimer: { marginTop: 14, lineHeight: 16 },
  modeRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
})
