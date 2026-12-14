/**
 * The caregiver's in-app activity feed (Language & Personality reference —
 * notification policy): routine care activity lives HERE, in the app, never
 * as a push. Alerts stay for SOS and the significant things File 06 allows.
 *
 * Reads `care_activity`, written by lib/actor.recordActivity() wherever a
 * dose is confirmed, a schedule changes, a check-in is completed, an
 * appointment is added or a lab is uploaded. Updates arrive in realtime.
 * Tapping an entry opens that person's dashboard (File 02 §9).
 */
import React, { useCallback, useEffect, useState } from 'react'
import { View, FlatList, Pressable, RefreshControl, StyleSheet } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { Card, CardContent, AppText, Body, Footnote, SecondaryText, iOS, ForwardChevron } from '../ui'
import { supabase } from '../../lib/supabase'
import { formatRelativeTime } from '../../lib/utils'
import { BRAND, tintAlpha } from '../../constants/design'
import { t, tg } from '../../lib/i18n'
import type { CareActivity } from '../../types/database'

const ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  medication_confirmed: 'checkmark-circle-outline',
  medication_skipped: 'remove-circle-outline',
  medication_schedule_updated: 'medical-outline',
  daily_checkin_completed: 'clipboard-outline',
  appointment_added: 'calendar-outline',
  lab_uploaded: 'document-text-outline',
  record_updated: 'document-text-outline',
  task_completed: 'checkbox-outline',
  appointment_booked: 'calendar-outline',
  appointment_attended: 'calendar-outline',
  appointment_not_attended: 'calendar-outline',
}

export type PeopleNames = Record<string, { name: string; profileId: string | null; gender?: string | null }>

/** Each linked person's preferred (or first) name, keyed by patient id. */
export async function loadPeopleNames(patientIds: string[]): Promise<PeopleNames> {
  if (!patientIds.length) return {}
  const { data } = await supabase.from('patients')
    .select('id, profile_id, gender, profiles!patients_profile_id_fkey(name, preferred_name)').in('id', patientIds)
  const n: PeopleNames = {}
  for (const r of (data as any[]) || []) {
    const pr = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles
    n[r.id] = { name: pr?.preferred_name?.trim() || pr?.name?.split(' ')[0] || t('cgc.patientFallback'), profileId: r.profile_id, gender: r.gender ?? null }
  }
  return n
}

function line(a: CareActivity, names: PeopleNames): string {
  const p = names[a.patient_id]
  const patient = p?.name ?? t('cgc.patientFallback')
  const byPatient = !!a.actor_id && a.actor_id === p?.profileId
  const actor = a.actor_name || t('cgc.actCaregiverFallback')
  switch (a.kind) {
    case 'medication_confirmed':
      return byPatient ? tg('cgc.actMedConfirmedSelf', { patient }, p?.gender) : t('cgc.actMedConfirmedBy', { patient, caregiver: actor })
    case 'medication_skipped':
      return byPatient ? tg('cgc.actMedSkippedSelf', { patient }, p?.gender) : t('cgc.actMedSkippedBy', { patient, caregiver: actor })
    case 'medication_schedule_updated':
      return byPatient ? tg('cgc.actScheduleUpdatedSelf', { patient }, p?.gender) : t('cgc.actScheduleUpdatedBy', { patient, caregiver: actor })
    case 'daily_checkin_completed':
      return tg('cgc.actCheckin', { patient }, p?.gender)
    case 'appointment_added':
      return t('cgc.actAppointment', { patient })
    case 'record_updated':
      return t('cgc.actRecordUpdated', { patient })
    case 'lab_uploaded':
      return t('cgc.actLab', { patient })
    case 'task_completed':
      return byPatient ? tg('cgc.actTaskCompletedSelf', { patient }, p?.gender) : t('cgc.actTaskCompletedBy', { patient, caregiver: actor })
    case 'appointment_booked':
      return byPatient ? tg('cgc.actBookedSelf', { patient }, p?.gender) : t('cgc.actBookedBy', { patient, caregiver: actor })
    case 'appointment_attended':
      return byPatient ? tg('cgc.actAttendedSelf', { patient }, p?.gender) : t('cgc.actAttendedBy', { patient, caregiver: actor })
    case 'appointment_not_attended':
      return byPatient ? tg('cgc.actNotAttendedSelf', { patient }, p?.gender) : t('cgc.actNotAttendedBy', { patient, caregiver: actor })
    default:
      return t('cgc.actGeneric', { patient })
  }
}

/**
 * `patientIds` is what the feed shows (one person when filtered); `names`
 * may be passed in by a screen that already loaded them.
 */
export function ActivityFeed({ patientIds, names: given }: { patientIds: string[]; names?: PeopleNames }) {
  const [items, setItems] = useState<CareActivity[]>([])
  const [loaded, setLoaded] = useState<PeopleNames>({})
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const names = given ?? loaded
  const hasGiven = given !== undefined

  const load = useCallback(async () => {
    if (!patientIds.length) { setItems([]); setLoading(false); return }
    const since = new Date(Date.now() - 14 * 864e5).toISOString()
    const [{ data: rows }, n] = await Promise.all([
      supabase.from('care_activity').select('*').in('patient_id', patientIds).gte('created_at', since)
        .order('created_at', { ascending: false }).limit(100),
      hasGiven ? Promise.resolve(null) : loadPeopleNames(patientIds),
    ])
    if (n) setLoaded(n)
    setItems((rows as CareActivity[]) || [])
    setLoading(false)
  }, [patientIds, hasGiven])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!patientIds.length) return
    const ch = supabase.channel('care_activity_feed')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'care_activity' }, (p) => {
        const row = p.new as CareActivity
        if (!patientIds.includes(row.patient_id)) return
        setItems((prev) => (prev.some((x) => x.id === row.id) ? prev : [row, ...prev]))
      })
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [patientIds])

  return (
    <FlatList
      style={{ flex: 1 }}
      data={items}
      keyExtractor={(a) => a.id}
      contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, gap: 8 }}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={iOS.secondaryLabel}
        onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false) }} />}
      renderItem={({ item }) => {
        const text = line(item, names)
        return (
          <Pressable
            onPress={() => router.push(`/patient/${item.patient_id}` as any)}
            accessibilityRole="button"
            accessibilityLabel={`${text} ${formatRelativeTime(item.created_at)}`}
            style={styles.row}
          >
            <View style={styles.icon}>
              <Ionicons name={ICON[item.kind] ?? 'ellipse-outline'} size={18} color={BRAND.indigo} />
            </View>
            <View style={{ flex: 1 }}>
              <Body>{text}</Body>
              <Footnote color={iOS.secondaryLabel}>{formatRelativeTime(item.created_at)}</Footnote>
            </View>
            <ForwardChevron size={16} color={iOS.quaternary} style={{ alignSelf: 'center' }} />
          </Pressable>
        )
      }}
      ListEmptyComponent={
        <Card>
          <CardContent className="py-10 items-center">
            <AppText variant="title3" style={{ marginBottom: 6 }}>{loading ? t('loading') : t('cgc.actNone')}</AppText>
            {!loading ? <SecondaryText center>{t('cgc.actNoneBody')}</SecondaryText> : null}
          </CardContent>
        </Card>
      }
    />
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', padding: 14, minHeight: 44, borderRadius: 14, backgroundColor: iOS.card },
  icon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: tintAlpha(0.12) },
})
