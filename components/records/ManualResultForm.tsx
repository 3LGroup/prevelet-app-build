/**
 * Enter one lab result by hand from the printed report: the test, its value and
 * unit, the LABORATORY'S range exactly as printed, and the collection date.
 * Results entered by hand make trends, as glucose and vitals do (founder, 17 Dec
 * 2026: "If you enter manually we can just give you trends"). With no report yet
 * (`report` null) the first save starts one, with no file. Adding the same test
 * to a report again replaces it. The unit is picked from the test's common units (founder, 20 Dec
 * 2026), or typed as printed with "Other unit"; a test outside the catalog has its unit typed.
 */
import React, { useMemo, useState } from 'react'
import { View, StyleSheet } from 'react-native'
import { Card, Input, Button, MenuPicker, AppText, iOS } from '../ui'
import { Notice } from './Notice'
import { DateField } from './WhenFields'
import { ANALYTES, analyteByCode, otherCode, plausibleFor, unitsFor } from '../../lib/records/analytes'
import { analyteLabel } from '../../lib/records/appLang'
import { createTypedReport, saveManualResult, saveLabName } from '../../lib/records/labs'
import { recordsErrorText } from '../../lib/records/messages'
import { dayKey } from '../../lib/records/summaries'
import { parseDateKey, localDateKey } from '../../lib/dates'
import type { LabReport } from '../../types/database'
import { t, westernDigits } from '../../lib/i18n'

const OTHER = '__other'
const OTHER_UNIT = '__other_unit'

/** "5,4" / "٥٫٤" / " 5.4 " → 5.4; anything else → null. */
export function parseNumber(text: string): number | null {
  const s = westernDigits(text).replace(/[٫,]/g, '.').replace(/\s+/g, '')
  if (!/^-?\d+(\.\d+)?$/.test(s) && !/^-?\.\d+$/.test(s)) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

export function ManualResultForm({ report, patientId, usedCodes, onSaved }: {
  /** The report the result goes on; null starts a new one on the first save. */
  report: LabReport | null
  patientId: string
  usedCodes: string[]
  /** Told the report's id after each saved result. */
  onSaved: (reportId: string) => void
}) {
  const firstFree = ANALYTES.find((a) => !usedCodes.includes(a.code))?.code ?? ANALYTES[0].code
  const [code, setCode] = useState<string>(firstFree)
  const [otherName, setOtherName] = useState('')
  const [valueText, setValueText] = useState('')
  const [unit, setUnit] = useState(analyteByCode(firstFree)?.unit ?? '')
  // A unit from the list, or OTHER_UNIT while the person types one (`unit` then holds the text).
  const [unitChoice, setUnitChoice] = useState<string>(analyteByCode(firstFree)?.unit ?? OTHER_UNIT)
  const [lowText, setLowText] = useState('')
  const [highText, setHighText] = useState('')
  const [date, setDate] = useState<Date>(report?.report_date ? parseDateKey(report.report_date) : new Date())
  const [labName, setLabName] = useState(report?.lab_name ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)

  const options = useMemo(() => [
    ...ANALYTES.map((a) => ({ label: analyteLabel(a.code, a.en), value: a.code })),
    { label: t('rec.otherTest'), value: OTHER },
  ], [])

  const unitOptions = useMemo(() => [
    ...unitsFor(code).map((u) => ({ label: u, value: u })),
    { label: t('rec.unitOther'), value: OTHER_UNIT },
  ], [code])

  const pick = (v: string) => {
    setCode(v); setError(null); setSaved(null)
    const a = analyteByCode(v)
    if (a) { setUnit(a.unit); setUnitChoice(a.unit) } else { setUnit(''); setUnitChoice(OTHER_UNIT) }
  }

  const pickUnit = (v: string) => {
    setUnitChoice(v); setError(null)
    setUnit(v === OTHER_UNIT ? '' : v)
  }

  const save = async () => {
    setError(null); setSaved(null)
    const isOther = code === OTHER
    const name = otherName.trim()
    if (isOther && !name) { setError(t('rec.errTestName')); return }
    const value = parseNumber(valueText)
    if (value == null) { setError(t('rec.errValue')); return }
    const sane = plausibleFor(code, unit)
    if (sane && (value < sane[0] || value > sane[1])) { setError(t('rec.errImplausible')); return }
    if (!unit.trim()) { setError(t('rec.errUnit')); return }
    const low = lowText.trim() ? parseNumber(lowText) : null
    const high = highText.trim() ? parseNumber(highText) : null
    if ((lowText.trim() && low == null) || (highText.trim() && high == null)) { setError(t('rec.errRange')); return }
    if (low != null && high != null && low > high) { setError(t('rec.errRangeOrder')); return }
    if (dayKey(date) > localDateKey(new Date())) { setError(t('rec.errFutureDate')); return }

    setSaving(true)
    try {
      let target = report
      if (!target) {
        const id = await createTypedReport(patientId, labName, dayKey(date))
        target = { id, patient_id: patientId } as LabReport
      } else if ((labName.trim() || null) !== (report?.lab_name ?? null)) {
        await saveLabName(target.id, labName)
      }
      await saveManualResult(target, {
        code: isOther ? otherCode(name) : code,
        name: isOther ? name : undefined,
        value, unit, refLow: low, refHigh: high, collectedOn: dayKey(date),
      })
      setSaved(isOther ? name : analyteLabel(code, code))
      setValueText(''); setLowText(''); setHighText(''); setOtherName('')
      const next = ANALYTES.find((x) => x.code !== code && !usedCodes.includes(x.code))
      if (next) pick(next.code)
      onSaved(target.id)
    } catch (e) {
      setError(recordsErrorText(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <AppText variant="headline" color={iOS.label}>{t('rec.addResult')}</AppText>
      <AppText variant="subhead" color={iOS.secondaryLabel} style={{ marginTop: 2, marginBottom: 12 }}>{t('rec.addResultHint')}</AppText>

      <Input label={t('rec.labNameLabel')} value={labName} onChangeText={setLabName} placeholder={t('rec.labNamePlaceholder')} maxLength={120} />
      <View style={styles.gap} />
      <MenuPicker label={t('rec.testLabel')} options={options} value={code} onChange={pick} placeholder={t('rec.testLabel')} />
      {code === OTHER ? (
        <>
          <View style={styles.gap} />
          <Input label={t('rec.testNameLabel')} value={otherName} onChangeText={setOtherName} maxLength={80} autoCapitalize="words" />
        </>
      ) : null}
      <View style={styles.gap} />
      <View style={styles.pair}>
        <View style={{ flex: 1.2 }}>
          <Input label={t('rec.valueLabel')} value={valueText} onChangeText={setValueText} keyboardType="decimal-pad" maxLength={12} />
        </View>
        <View style={{ width: 12 }} />
        <View style={{ flex: 1 }}>
          {code === OTHER ? (
            <Input label={t('rec.unitLabel')} value={unit} onChangeText={setUnit} autoCapitalize="none" maxLength={24} />
          ) : (
            <MenuPicker label={t('rec.unitLabel')} options={unitOptions} value={unitChoice} onChange={pickUnit} placeholder={t('rec.unitLabel')} />
          )}
        </View>
      </View>
      {code !== OTHER && unitChoice === OTHER_UNIT ? (
        <>
          <View style={styles.gap} />
          <Input label={t('rec.unitOtherLabel')} value={unit} onChangeText={setUnit} autoCapitalize="none" maxLength={24} />
        </>
      ) : null}
      <View style={styles.gap} />
      <AppText variant="subhead" color={iOS.secondaryLabel} style={{ marginBottom: 6 }}>{t('rec.rangeLabel')}</AppText>
      <View style={styles.pair}>
        <View style={{ flex: 1 }}>
          <Input label={t('rec.rangeLow')} value={lowText} onChangeText={setLowText} keyboardType="decimal-pad" maxLength={12} />
        </View>
        <View style={{ width: 12 }} />
        <View style={{ flex: 1 }}>
          <Input label={t('rec.rangeHigh')} value={highText} onChangeText={setHighText} keyboardType="decimal-pad" maxLength={12} />
        </View>
      </View>
      <AppText variant="subhead" color={iOS.secondaryLabel} style={{ marginTop: 6 }}>{t('rec.rangeHint')}</AppText>
      <View style={styles.gap} />
      <DateField label={t('rec.collectedOn')} value={date} onChange={setDate} />

      {error ? <Notice tone="warning" body={error} style={{ marginTop: 12 }} /> : null}
      {saved ? <Notice tone="success" body={t('rec.resultSaved', { name: saved })} style={{ marginTop: 12 }} /> : null}
      <View style={{ marginTop: 12 }}>
        <Button onPress={save} loading={saving} fullWidth>{t('rec.saveResult')}</Button>
      </View>
    </Card>
  )
}

const styles = StyleSheet.create({
  gap: { height: 12 },
  pair: { flexDirection: 'row', alignItems: 'flex-end' },
})
