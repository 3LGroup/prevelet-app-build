/**
 * One part of a person's screen for a caregiver (founder, 24 Nov 2026): the
 * person's screen is Overview plus a list of rows (components/caregiver/
 * PersonSections); Tasks, Reminders, Monthly Health Review, Medical Records, Location and Caregivers
 * open here (Medications opens the Individual's own My Medications screen), each with the card that used to sit on the long page.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { View, ScrollView, RefreshControl, StyleSheet } from 'react-native'
import { useLocalSearchParams, Stack, router, type Href } from 'expo-router'
import { iOS } from '../../../components/ui'
import { ScreenGround } from '../../../components/ui/Aura'
import { TaskManager } from '../../../components/caregiver'
import { ReviewCard } from '../../../components/checkin/LandingCards'
import { useReviewStatusStore } from '../../../stores/reviewStatusStore'
import { RecordsCard, RemindersCard, LocationCard, CareTeamPanel } from '../../../components/caregiver/PatientDashboardCards'
import { PERSON_SECTIONS, SECTION_KEY, type PersonSection } from '../../../components/caregiver/PersonSections'
import { useCanEditCare } from '../../../hooks/useCanEditCare'
import { useResponsive } from '../../../hooks'
import { displayName } from '../../../lib/actor'
import { supabase } from '../../../lib/supabase'
import { t } from '../../../lib/i18n'
import type { Task } from '../../../types/database'

type Location = { lat: number | null; lng: number | null; at: string | null }

export default function PersonSectionScreen() {
  const { id, section: raw } = useLocalSearchParams<{ id: string; section: string }>()
  const section = (PERSON_SECTIONS as string[]).includes(raw ?? '') ? (raw as PersonSection) : 'tasks'
  const { isWide } = useResponsive()
  const canEdit = useCanEditCare(id, 'caregiver') === true
  const [name, setName] = useState<string | null>(null)
  const [tasks, setTasks] = useState<Task[]>([])
  const [location, setLocation] = useState<Location>({ lat: null, lng: null, at: null })
  const [refreshing, setRefreshing] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  // Only what this part needs.
  const load = useCallback(async () => {
    if (!id) return
    const [{ data: who }, taskRows, sum] = await Promise.all([
      supabase.rpc('get_caregiver_patient', { p_patient_id: id }),
      section === 'tasks' ? supabase.from('tasks').select('*').eq('patient_id', id).order('due_at', { ascending: false }).limit(20) : Promise.resolve({ data: null }),
      section === 'location' ? supabase.rpc('get_monitoring_summary', { p_patient_ids: [id] }) : Promise.resolve({ data: null }),
    ])
    const row = ((who as { profile_name: string | null }[] | null) ?? [])[0]
    setName(displayName({ name: row?.profile_name ?? null }))
    if (taskRows.data) setTasks(taskRows.data as Task[])
    const s = ((sum.data as { last_location_lat: number | null; last_location_lng: number | null; last_location_at: string | null }[] | null) ?? [])[0]
    if (s) setLocation({ lat: s.last_location_lat, lng: s.last_location_lng, at: s.last_location_at })
  }, [id, section])

  useEffect(() => { void load() }, [load])

  const onRefresh = async () => {
    setRefreshing(true)
    setRefreshKey((k) => k + 1)
    await load()
    setRefreshing(false)
  }

  const title = t(`cgd.sec${SECTION_KEY[section]}`)
  const barOptions = useMemo(() => ({ title }), [title])
  const who = name ?? t('cg.thisPerson')

  return (
    <ScreenGround>
      <Stack.Screen options={barOptions} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, isWide ? styles.contentWide : null]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={iOS.tint} />}
        showsVerticalScrollIndicator={false}
      >
        {section === 'tasks' && id ? <TaskManager patientId={id} tasks={tasks} onUpdate={load} canEdit={canEdit} /> : null}
        {section === 'reminders' && id ? <RemindersCard patientId={id} refreshKey={refreshKey} /> : null}
        {section === 'review' && id ? <PersonReview patientId={id} refreshKey={refreshKey} /> : null}
        {section === 'records' && id ? <RecordsCard patientId={id} refreshKey={refreshKey} /> : null}
        {section === 'location' ? <LocationCard lat={location.lat} lng={location.lng} at={location.at} /> : null}
        {section === 'caregivers' && id ? <CareTeamPanel patientId={id} patientName={who} refreshKey={refreshKey} /> : null}
        <View style={{ height: 24 }} />
      </ScrollView>
    </ScreenGround>
  )
}

/** The person's Monthly Health Review, as the server reports it to this caregiver (start only for the Care Admin). */
function PersonReview({ patientId, refreshKey }: { patientId: string; refreshKey: number }) {
  const status = useReviewStatusStore((x) => x.byPatient[patientId])
  const refresh = useReviewStatusStore((x) => x.refresh)
  useEffect(() => { refresh(patientId).catch(() => {}) }, [patientId, refresh, refreshKey])
  if (!status) return null
  return (
    <ReviewCard
      status={status}
      onStart={() => router.push({ pathname: '/checkins/review', params: { patientId } } as unknown as Href)}
      onResult={(rid) => router.push({ pathname: '/checkins/review-result', params: { id: rid, patientId } } as unknown as Href)}
      onHistory={() => router.push({ pathname: '/checkins/reviews', params: { patientId } } as unknown as Href)}
    />
  )
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 40 },
  contentWide: { paddingHorizontal: 40, width: '100%', maxWidth: 760, alignSelf: 'center' },
})
