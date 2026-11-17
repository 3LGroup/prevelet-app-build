/**
 * Records tab — "Medical Records" (File 04 §06, File 01 §05).
 *
 * Exactly four numbered rows in the founder-approved order, the monthly
 * adherence summary, then ONE prominent "Export Health Report" button. No
 * top-level Enter Manually / Upload controls: those live inside each area.
 */
import React, { useCallback, useRef, useState } from 'react'
import { View, RefreshControl } from 'react-native'
import { useRouter, useFocusEffect } from 'expo-router'
import { Screen, ListSection, Button, iOS } from '../../components/ui'
import { NumberedRow } from '../../components/records/NumberedRow'
import { AdherenceCard } from '../../components/records/AdherenceCard'
import { useAuthStore } from '../../stores/authStore'
import { useResponsive } from '../../hooks'
import { t } from '../../lib/i18n'

const ROWS = [
  { n: '01', title: 'rec.rowGlucose', subtitle: 'rec.rowGlucoseSub', href: '/medical/glucose' },
  { n: '02', title: 'rec.rowObservations', subtitle: 'rec.rowObservationsSub', href: '/medical/observations' },
  { n: '03', title: 'rec.rowLabs', subtitle: 'rec.rowLabsSub', href: '/medical/labs' },
  { n: '04', title: 'rec.rowVisits', subtitle: 'rec.rowVisitsSub', href: '/medical/visits' },
] as const

export default function RecordsScreen() {
  const router = useRouter()
  const { isWide } = useResponsive()
  const patient = useAuthStore((s) => s.patient)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  // Coming back from a drill-down (a dose confirmed elsewhere) refreshes the
  // card; the first focus is the mount, which loads it already.
  const focusedOnce = useRef(false)
  useFocusEffect(useCallback(() => {
    if (focusedOnce.current) setRefreshKey((k) => k + 1)
    focusedOnce.current = true
  }, []))

  const onRefresh = async () => {
    setRefreshing(true)
    await useAuthStore.getState().fetchPatient()
    setRefreshKey((k) => k + 1)
    setRefreshing(false)
  }

  return (
    <Screen
      title={t('rec.title')}
      subtitle={t('rec.subtitle')}
      maxWidth={760}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={iOS.label} />}
    >
      <ListSection>
        {ROWS.map((r) => (
          <NumberedRow
            key={r.n}
            number={r.n}
            title={t(r.title)}
            subtitle={t(r.subtitle)}
            onPress={() => router.push(r.href as any)}
          />
        ))}
      </ListSection>

      {patient ? (
        <View style={{ marginTop: 24 }}>
          <AdherenceCard patientId={patient.id} refreshKey={refreshKey} />
        </View>
      ) : null}

      <View style={{ marginTop: 28, alignSelf: isWide ? 'center' : 'stretch', minWidth: isWide ? 360 : undefined }}>
        <Button
          variant="filled"
          size="lg"
          prominent
          fullWidth
          icon="square.and.arrow.down"
          onPress={() => router.push('/medical/export' as any)}
        >
          {t('rec.exportCta')}
        </Button>
      </View>
    </Screen>
  )
}
