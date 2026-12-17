/**
 * One lab report (File 04 §07, File 06 §6) — the fixed template:
 * Overview · Who to Consult · All Results · Original Report.
 *
 * Just uploaded (`extract=1`): the report is read by the `lab-extract` Edge
 * Function while this screen shows "Reading your report…". When automatic
 * reading is unavailable (switched off, the current production state) an uploaded
 * report shows its original file only, and an Arabic-only report says its results
 * could not be extracted (founder, 16 Dec 2026). Results entered by hand ("Enter
 * Results", founder, 17 Dec 2026) are a report of their own, marked "Entered
 * manually": more can be added (`add=1` opens the form) or removed, and they make
 * trends. Nothing is guessed; a partly read report never claims that everything is
 * normal.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { View, RefreshControl, ActivityIndicator, StyleSheet, Platform, Alert } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { Screen, Card, Button, AppText, iOS } from '../../../components/ui'
import { ManualResultForm } from '../../../components/records/ManualResultForm'
import { Notice } from '../../../components/records/Notice'
import { OverviewSection, ConsultSection, ResultsSection, OriginalSection, TrendSection } from '../../../components/records/LabSections'
import {
  loadReport, runExtraction, persistTemplate, templateFor, removeResult, isArabicOnlyReport, EXTRACTION_STALE_MS, type LoadedReport,
} from '../../../lib/records/labs'
import { LAB_TEMPLATE_VERSION } from '../../../lib/records/labTemplate'
import { LAB_TREND_ENABLED, isTypedLabReport, trendsForReport } from '../../../lib/records/labTrend'
import { openStored } from '../../../lib/records/files'
import { recordsErrorText } from '../../../lib/records/messages'
import { fmtDay } from '../../../lib/records/appLang'
import { t } from '../../../lib/i18n'

export default function LabReportScreen() {
  const params = useLocalSearchParams<{ id: string; notice?: string; extract?: string; add?: string }>()
  const id = String(params.id ?? '')
  const [loaded, setLoaded] = useState<LoadedReport | null>(null)
  const [missing, setMissing] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [extracting, setExtracting] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(params.add === '1')
  const started = useRef(false)

  const load = useCallback(async (): Promise<LoadedReport | null> => {
    try {
      const l = await loadReport(id)
      setLoadError(false)
      if (!l) { setMissing(true); return null }
      setLoaded(l)
      return l
    } catch {
      setLoadError(true)
      return null
    }
  }, [id])

  /** Persist the template when the results changed (or were never templated). */
  const settle = useCallback(async (l: LoadedReport | null) => {
    if (l && (l.results.length > 0 || l.report.template_version)) await persistTemplate(l)
  }, [])

  const extract = useCallback(async () => {
    setExtracting(true)
    await runExtraction(id)
    const l = await load()
    await settle(l)
    setExtracting(false)
  }, [id, load, settle])

  useEffect(() => {
    if (started.current) return
    started.current = true
    ;(async () => {
      const l = await load()
      if (!l) return
      // 'unavailable' too: choosing the same file again reads a report saved before reading was on.
      if ((l.report.extraction_status === 'pending' || l.report.extraction_status === 'unavailable') && params.extract === '1') {
        await extract()
      } else if (l.results.length > 0 && l.report.template_version !== LAB_TEMPLATE_VERSION) {
        await settle(l)
      }
    })()
  }, [load, extract, settle, params.extract])

  // Being read elsewhere (opened from the list while pending): look again
  // every few seconds until it settles or goes stale.
  const pendingHere = loaded?.report.extraction_status === 'pending' && !extracting
    && Date.now() - new Date(loaded.report.created_at).getTime() <= EXTRACTION_STALE_MS
  useEffect(() => {
    if (!pendingHere) return
    const timer = setInterval(() => { void load() }, 5000)
    return () => clearInterval(timer)
  }, [pendingHere, load])

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false) }

  const afterChange = async () => {
    const l = await load()
    await settle(l)
  }

  const confirmRemove = (resultId: string) => {
    const doIt = async () => {
      setActionError(null)
      try { await removeResult(resultId); await afterChange() } catch (e) { setActionError(recordsErrorText(e)) }
    }
    if (Platform.OS === 'web') { if (window.confirm(t('rec.removeResultConfirm'))) void doIt(); return }
    Alert.alert(t('rec.removeResultConfirm'), undefined, [
      { text: t('rec.cancel'), style: 'cancel' },
      { text: t('rec.remove'), style: 'destructive', onPress: () => { void doIt() } },
    ])
  }

  const openOriginal = async () => {
    setActionError(null)
    const path = loaded?.report.file_path
    if (!path || !(await openStored(path))) setActionError(t('rec.errOpen'))
  }

  const tpl = useMemo(() => (loaded ? templateFor(loaded) : null), [loaded])
  const report = loaded?.report
  const status = report?.extraction_status
  const stalePending = status === 'pending' && !extracting && report
    && Date.now() - new Date(report.created_at).getTime() > EXTRACTION_STALE_MS
  const noResults = (loaded?.results.length ?? 0) === 0
  const typed = !!report && isTypedLabReport(report)
  const title = report?.lab_name || t('rec.labReport')

  return (
    <Screen
      back
      title={title}
      maxWidth={760}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={iOS.label} />}
    >
      {params.notice === 'duplicate' ? <Notice tone="info" body={t('rec.labDuplicate')} style={{ marginBottom: 12 }} /> : null}
      {loadError ? <Notice tone="warning" body={t('rec.loadFailed')} style={{ marginBottom: 12 }} /> : null}
      {missing ? <Notice tone="warning" body={t('rec.reportMissing')} /> : null}
      {!loaded && !loadError && !missing ? <ActivityIndicator color={iOS.secondaryLabel} style={{ marginTop: 24 }} /> : null}

      {report ? (
        <AppText variant="subhead" color={iOS.secondaryLabel} style={styles.meta}>
          {[
            fmtDay(report.report_date ?? report.created_at.slice(0, 10)),
            report.author_name ? t('rec.addedBy', { name: report.author_name }) : null,
          ].filter(Boolean).join(' · ')}
        </AppText>
      ) : null}

      {extracting || (status === 'pending' && !stalePending) ? (
        <Card>
          <View style={styles.reading}>
            <ActivityIndicator color={iOS.secondaryLabel} />
            <View style={{ width: 12 }} />
            <AppText variant="body" color={iOS.label} style={{ flex: 1 }} accessibilityLiveRegion="polite">{t('rec.statusReading')}</AppText>
          </View>
        </Card>
      ) : null}

      {report && !extracting && noResults && isArabicOnlyReport(report) ? (
        <Notice tone="info" body={t('rec.labNotExtracted')} style={{ marginBottom: 12 }} />
      ) : null}

      {tpl && !extracting ? (
        <>
          <OverviewSection tpl={tpl} />
          <ConsultSection tpl={tpl} />
          <ResultsSection tpl={tpl} typed={typed} onRemove={status === 'manual' ? confirmRemove : undefined} />
          {LAB_TREND_ENABLED && loaded ? (
            <TrendSection series={trendsForReport(loaded.results, loaded.history, loaded.trendReportIds)} />
          ) : null}
        </>
      ) : null}

      {typed && loaded ? (
        <View style={{ marginTop: 20 }}>
          {formOpen ? (
            <ManualResultForm
              report={loaded.report}
              patientId={loaded.report.patient_id}
              usedCodes={loaded.results.map((r) => r.analyte_code)}
              onSaved={() => { void afterChange() }}
            />
          ) : (
            <Button variant="gray" icon="plus" fullWidth onPress={() => setFormOpen(true)}>{t('rec.addResult')}</Button>
          )}
        </View>
      ) : null}

      {actionError ? <Notice tone="warning" body={actionError} style={{ marginTop: 12 }} /> : null}

      {report?.file_path ? <OriginalSection fileName={report.file_name} onOpen={openOriginal} /> : null}
      {report?.file_path && noResults ? (
        <AppText variant="subhead" color={iOS.secondaryLabel} style={styles.hint}>{t('rec.uploadHint')}</AppText>
      ) : null}
    </Screen>
  )
}

const styles = StyleSheet.create({
  meta: { marginBottom: 12, marginHorizontal: 4 },
  hint: { marginTop: 6, marginHorizontal: 16 },
  reading: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
})
