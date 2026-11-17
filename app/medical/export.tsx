/**
 * Export Health Report (File 04 §08) — Last 3 months / Last 6 months /
 * Last year / Custom (any valid interval), optional original attachments,
 * Export PDF. The PDF is one locked English A4 template, whatever the app
 * language (lib/records/physicianReport.ts).
 */
import React, { useState } from 'react'
import { View, Pressable, Switch, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Screen, Card, Button, AppText, iOS } from '../../components/ui'
import { Notice } from '../../components/records/Notice'
import { DateField } from '../../components/records/WhenFields'
import { useAuthStore } from '../../stores/authStore'
import { periodRange, type PeriodChoice } from '../../lib/records/physicianReport'
import { exportPhysicianReport } from '../../lib/records/reportData'
import { addMonths } from '../../lib/dates'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'
import { TOUCH } from '../../constants/design'

const CHOICES: { id: PeriodChoice; key: string }[] = [
  { id: '3m', key: 'rec.period3m' },
  { id: '6m', key: 'rec.period6m' },
  { id: '1y', key: 'rec.period1y' },
  { id: 'custom', key: 'rec.periodCustom' },
]

export default function ExportScreen() {
  const patient = useAuthStore((s) => s.patient)
  const [choice, setChoice] = useState<PeriodChoice>('3m')
  const [start, setStart] = useState<Date>(() => addMonths(new Date(), -1))
  const [end, setEnd] = useState<Date>(() => new Date())
  const [attachments, setAttachments] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)

  const run = async () => {
    if (!patient) return
    setError(null); setReady(false)
    const period = periodRange(choice, new Date(), choice === 'custom' ? { start, end } : undefined)
    if (!period) { setError(t('rec.errPeriod')); return }
    setBusy(true)
    try {
      await exportPhysicianReport(patient, period, attachments)
      setReady(true)
    } catch (e) {
      console.warn('[export] failed:', e)
      setError(t('rec.exportFailed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen back title={t('rec.exportTitle')} subtitle={t('rec.exportSubtitle')} maxWidth={720}>
      <Card>
        <AppText variant="headline" color={iOS.label} style={{ marginBottom: 4 }}>{t('rec.periodLabel')}</AppText>
        <View accessibilityRole="radiogroup">
          {CHOICES.map((c) => {
            const on = choice === c.id
            return (
              <Pressable
                key={c.id}
                onPress={() => { setChoice(c.id); setError(null); setReady(false) }}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={t(c.key)}
                style={styles.radio}
              >
                <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={24} color={on ? iOS.tint : iOS.secondaryLabel} />
                <View style={{ width: 12 }} />
                <AppText variant="body" color={iOS.label} weight={on ? '600' : '400'}>{t(c.key)}</AppText>
              </Pressable>
            )
          })}
        </View>

        {choice === 'custom' ? (
          <View style={styles.custom}>
            <DateField label={t('rec.customStart')} value={start} onChange={(d) => { setStart(d); setReady(false) }} />
            <View style={styles.sep} />
            <DateField label={t('rec.customEnd')} value={end} onChange={(d) => { setEnd(d); setReady(false) }} />
          </View>
        ) : null}
      </Card>

      <View style={{ height: 16 }} />
      <Card>
        <View style={styles.switchRow}>
          <AppText variant="body" color={iOS.label} style={{ flex: 1 }}>{t('rec.includeAttachments')}</AppText>
          <Switch
            value={attachments}
            onValueChange={(v) => { setAttachments(v); setReady(false) }}
            trackColor={{ false: iOS.fill, true: iOS.tint }}
            thumbColor={theme.surface.solid}
            accessibilityLabel={t('rec.includeAttachments')}
          />
        </View>
        <AppText variant="subhead" color={iOS.secondaryLabel}>{t('rec.attachmentsNote')}</AppText>
      </Card>

      <AppText variant="subhead" color={iOS.secondaryLabel} style={styles.note}>{t('rec.exportEnglishNote')}</AppText>

      {error ? <Notice tone="warning" body={error} style={{ marginTop: 12 }} /> : null}
      {ready ? <Notice tone="success" body={t('rec.reportReady')} style={{ marginTop: 12 }} /> : null}

      <View style={{ marginTop: 16 }}>
        <Button variant="filled" size="lg" icon="square.and.arrow.down" fullWidth loading={busy} disabled={!patient} onPress={run}>
          {t('rec.exportPdf')}
        </Button>
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  radio: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH.min },
  custom: { marginTop: 8 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: iOS.separator },
  switchRow: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH.min, marginBottom: 4 },
  note: { marginTop: 12, marginHorizontal: 4 },
})
