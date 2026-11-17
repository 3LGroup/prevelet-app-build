import { V1_SCOPE } from '../../lib/v1Scope'
import { isUrgentCategory } from '../../lib/alert-delivery'
import React, { useEffect, useState, useCallback, useMemo, memo } from 'react'
import { View, FlatList, RefreshControl, Pressable, ScrollView, Vibration, Platform, Linking, StyleSheet, Alert as RNAlert } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router, useLocalSearchParams } from 'expo-router'
import { Screen, Card, CardContent, SeverityBadge, Button, AppText, Body, Footnote, SecondaryText, iOS, Segmented } from '../../components/ui'
import { ActivityFeed, loadPeopleNames, type PeopleNames } from '../../components/caregiver/ActivityFeed'
import { useAuthStore } from '../../stores/authStore'
import { useRealtimeAlerts, useResponsive } from '../../hooks'
import { supabase } from '../../lib/supabase'
import { alertText } from '../../lib/clinical-display'
import { formatRelativeTime } from '../../lib/utils'
import { mapsLink } from '../../services/location'
import { SAFETY } from '../../constants/safety'
import { TOUCH, BRAND, tintAlpha } from '../../constants/design'
import { useDirection, accentBorder } from '../../lib/direction'
import type { AlertWithPatient } from '../../types/database'
import { ForwardChevron } from '../../components/ui'
import { NotificationBell } from '../../components/notifications/NotificationBell'
import { theme } from '../../lib/theme'
import { t } from '../../lib/i18n'

// Caregiver-initiated emergency dial (human-in-the-loop, not auto-dispatch).
// Help can be summoned even if the wearer is unconscious. KSA ambulance: 997.
function callEmergency() {
  const confirmMsg = t('cg.callEmergencyConfirm', { number: SAFETY.EMERGENCY_NUMBER })
  const dial = () => Linking.openURL(`tel:${SAFETY.EMERGENCY_NUMBER}`).catch(() => {})
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.confirm(confirmMsg)) dial()
  } else {
    // Use a simple confirm via Alert
    const { Alert } = require('react-native')
    Alert.alert(t('cg.emergencyCall'), confirmMsg, [
      { text: t('cg.cancel'), style: 'cancel' },
      { text: t('cg.callNumber', { number: SAFETY.EMERGENCY_NUMBER }), style: 'destructive', onPress: dial },
    ])
  }
}

/**
 * "Everyone" plus one chip per person (File 02 §9: the feed filters by
 * person). Only shown when there is more than one.
 */
function PersonFilter({ ids, names, selected, onSelect }: {
  ids: string[]; names: PeopleNames; selected: string | null; onSelect: (id: string | null) => void
}) {
  if (ids.length < 2) return null
  const chips: { id: string | null; label: string }[] = [
    { id: null, label: t('cgd.filterEveryone') },
    ...ids.map((id) => ({ id, label: names[id]?.name ?? t('cgc.patientFallback') })),
  ]
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 8 }} style={{ flexGrow: 0 }}>
      {chips.map((c) => {
        const on = c.id === selected
        return (
          <Pressable
            key={c.id ?? 'all'}
            onPress={() => onSelect(c.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t('cgd.filterA11y', { name: c.label })}
            style={[filterStyles.chip, on ? filterStyles.chipOn : null]}
          >
            <AppText variant="subhead" weight={on ? '600' : '400'} color={on ? theme.brand.tintText : iOS.label}>{c.label}</AppText>
          </Pressable>
        )
      })}
    </ScrollView>
  )
}

const filterStyles = StyleSheet.create({
  chip: { minHeight: TOUCH.min, paddingHorizontal: 16, borderRadius: 999, justifyContent: 'center', backgroundColor: iOS.fill, borderWidth: 1, borderColor: 'transparent' },
  chipOn: { backgroundColor: tintAlpha(0.12), borderColor: BRAND.indigo },
})

/**
 * The caregiver's Notifications tab (File 02 §3, File 03a §01): the quiet
 * routine-activity feed across everyone they care for, filterable by person,
 * with the routine alerts (in-app FYIs, the clinical engine's findings) in a
 * second segment. Falls and SOS never land here first — the root
 * UrgentAlertHost interrupts for those on every screen.
 */
export default function NotificationsScreen() {
  const { user } = useAuthStore()
  const { isWide } = useResponsive()
  const params = useLocalSearchParams<{ view?: string }>()
  const [allPatientIds, setAllPatientIds] = useState<string[]>([])
  const [names, setNames] = useState<PeopleNames>({})
  // One person, or null for everyone.
  const [person, setPerson] = useState<string | null>(null)
  const patientIds = useMemo(
    () => (person && allPatientIds.includes(person) ? [person] : allPatientIds),
    [person, allPatientIds],
  )
  const [alertsWithPatients, setAlertsWithPatients] = useState<AlertWithPatient[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  // The list shows the newest 50; this is how many are really open.
  const [totalOpen, setTotalOpen] = useState(0)
  // Updates (routine care, in-app only) vs Alerts (significant, may push).
  // A tapped alert notification opens straight on Alerts.
  const [view, setView] = useState(params.view === 'alerts' ? 1 : 0)
  useEffect(() => { if (params.view === 'alerts') setView(1) }, [params.view])

  // Fetch patient IDs for this caregiver
  const fetchPatientIds = useCallback(async () => {
    if (!user) return

    const { data } = await supabase
      .from('caregiver_patients')
      .select('patient_id')
      .eq('caregiver_id', user.id)

    if (data) {
      const ids = data.map((r) => r.patient_id)
      setAllPatientIds(ids)
      loadPeopleNames(ids).then(setNames).catch(() => {})
      // No patients means no alerts — stop "Loading…" and show All Clear.
      if (data.length === 0) setLoading(false)
    } else {
      setLoading(false)
      setLoadError(t('cg.alertsLoadError'))
    }
  }, [user])

  useEffect(() => {
    fetchPatientIds()
  }, [fetchPatientIds])

  // Fetch alerts with patient data - defined before handleNewAlert to avoid reference issues
  const fetchAlertsWithPatients = useCallback(async () => {
    if (!user || patientIds.length === 0) {
      setLoading(false)
      return
    }

    try {
      // NOTE: `patients` has TWO foreign keys to `profiles` (profile_id and
      // caregiver_override_by), so a bare `profiles(*)` embed is ambiguous and
      // PostgREST rejects the whole query (PGRST201). Pin the FK explicitly.
      const { data, error, count } = await supabase
        .from('alerts')
        .select(`
          *,
          patient:patients (
            *,
            profiles!patients_profile_id_fkey (*)
          )
        `, { count: 'exact' })
        .in('patient_id', patientIds)
        .eq('acknowledged', false)
        .neq('state', 'pending') // hide falls still awaiting the wearer's response
        .order('created_at', { ascending: false })
        .limit(50)

      if (error) throw error
      setAlertsWithPatients((data ?? []) as AlertWithPatient[])
      setTotalOpen(count ?? (data ?? []).length)
      setLoadError(null)
    } catch (error) {
      // Surface the failure — never fall through to a false "All Clear".
      console.error('Failed to fetch alerts:', error)
      setLoadError(t('cg.alertsLoadError'))
    } finally {
      setLoading(false)
    }
  }, [user, patientIds])

  // Initial fetch when patientIds are loaded (and again when the filter changes)
  useEffect(() => {
    if (patientIds.length > 0) {
      fetchAlertsWithPatients()
    }
  }, [patientIds, fetchAlertsWithPatients])

  // Memoized callback for new alerts - prevents infinite re-subscriptions
  const handleNewAlert = useCallback(
    (alert: any) => {
      // Vibrate on new alert
      if (Platform.OS !== 'web') {
        Vibration.vibrate([0, 200, 100, 200])
      }
      // Refetch alerts with patient data when new alert arrives
      fetchAlertsWithPatients()
    },
    [fetchAlertsWithPatients]
  )

  // Use realtime alerts hook with memoized callback
  // Note: No redundant useEffect watching `alerts` - handleNewAlert handles refetching
  const { alerts, unreadCount, fetchAlerts, acknowledgeAlert, acknowledgeAll } = useRealtimeAlerts({
    patientIds,
    onNewAlert: handleNewAlert,
  })

  const onRefresh = async () => {
    setRefreshing(true)
    await fetchAlertsWithPatients()
    setRefreshing(false)
  }

  const handleAcknowledge = async (alertId: string) => {
    if (!user) return

    const { error } = await supabase
      .from('alerts')
      .update({
        acknowledged: true,
        acknowledged_at: new Date().toISOString(),
        acknowledged_by: user.id,
      })
      .eq('id', alertId)

    if (error) {
      console.error('Failed to acknowledge alert:', error)
      notifyFailure()
      return
    }

    // Only remove from local state if server update succeeded
    setAlertsWithPatients((prev) => prev.filter((a) => a.id !== alertId))
    setTotalOpen((n) => Math.max(0, n - 1))
  }

  const notifyFailure = () => {
    const m = t('cg.ackFailed')
    if (Platform.OS === 'web') window.alert(m); else RNAlert.alert(t('cg.alertsTitle'), m)
  }

  // Clearing every alert at once is easy to hit by mistake — ask first.
  const confirmAcknowledgeAll = () => {
    const msg = t('cg.clearAllConfirm', { count: totalOpen })
    if (Platform.OS === 'web') {
      if (window.confirm(msg)) handleAcknowledgeAll()
      return
    }
    RNAlert.alert(t('cg.clearAll'), msg, [
      { text: t('cg.cancel'), style: 'cancel' },
      { text: t('cg.clearAll'), style: 'destructive', onPress: () => { handleAcknowledgeAll() } },
    ])
  }

  const handleAcknowledgeAll = async () => {
    if (!user || alertsWithPatients.length === 0) return

    // Every open alert for these patients — not only the 50 on screen.
    const { error } = await supabase
      .from('alerts')
      .update({
        acknowledged: true,
        acknowledged_at: new Date().toISOString(),
        acknowledged_by: user.id,
      })
      .in('patient_id', patientIds)
      .eq('acknowledged', false)
      .neq('state', 'pending')
      // Routine only: a help request or a fall is answered one by one, never in bulk.
      .or('category.is.null,category.not.in.(assistance,critical)')

    if (error) {
      console.error('Failed to acknowledge alerts:', error)
      notifyFailure()
      return
    }

    // Only clear state if server update succeeded
    setAlertsWithPatients((prev) => {
      const left = prev.filter((a) => isUrgentCategory(a.category))
      setTotalOpen(left.length)
      return left
    })
  }

  // Most severe / most recent first. This screen (and useRealtimeAlerts) only ever
  // loads acknowledged=false alerts, so there is no "resolved" bucket to demote here —
  // everything rendered is still open and actionable, so the highest-severity,
  // most-recent alert leads.
  const sortedAlerts = useMemo(() => {
    const severityRank: Record<string, number> = { high: 0, medium: 1, low: 2 }
    return [...alertsWithPatients].sort((a, b) => {
      const rankDiff = (severityRank[a.severity] ?? 3) - (severityRank[b.severity] ?? 3)
      if (rankDiff !== 0) return rankDiff
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    })
  }, [alertsWithPatients])

  // Clinical severity colors — reserved strictly for medical urgency (never decorative).
  const SEVERITY_STYLE: Record<string, { bg: string; color: string; icon: keyof typeof Ionicons.glyphMap }> = {
    high: { bg: theme.status.redWash, color: iOS.red, icon: 'alert-circle' },
    medium: { bg: tintAlpha(0.12), color: iOS.amber, icon: 'warning' },
    low: { bg: theme.status.greenWash, color: iOS.green, icon: 'information-circle' },
  }

  // iOS-style alert cell: clean white card, soft severity glyph, restrained
  // plain-text actions. Tapping the top opens the patient; actions sit in a
  // hairline footer (Apple Mail / Messages pattern) rather than filled buttons.
  const AlertItem = memo(({ alert }: { alert: AlertWithPatient }) => {
    const sev = SEVERITY_STYLE[alert.severity] || SEVERITY_STYLE.low
    const dir = useDirection()
    const name = alert.patient?.profiles?.name || t('cg.unknown')
    const high = alert.severity === 'high'
    const openPatient = () => router.push(`/patient/${alert.patient_id}` as any)
    // Phase 8: the functional colour appears as a LEADING-EDGE accent bar and
    // icon only — never a full-bleed background — so the surrounding UI stays
    // calm. The edge follows reading direction (right in Arabic).
    return (
      <Card className="mb-3" style={accentBorder(dir, sev.color, 4)}>
        {/* Tappable body → patient detail */}
        <Pressable onPress={openPatient}>
          <View className="flex-row items-center">
            <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: sev.bg, alignItems: 'center', justifyContent: 'center', marginEnd: 12 }}>
              <Ionicons name={sev.icon} size={19} color={sev.color} />
            </View>
            <View style={{ flex: 1 }}>
              <View className="flex-row items-center">
                <AppText variant="headline" numberOfLines={1} style={{ flex: 1, marginEnd: 8 }}>{name}</AppText>
                <SeverityBadge severity={alert.severity} size="sm" />
              </View>
              <Footnote color={iOS.secondaryLabel} style={{ marginTop: 1 }}>{formatRelativeTime(alert.created_at)}</Footnote>
            </View>
            <ForwardChevron size={18} color={iOS.quaternary} style={{ marginStart: 6 }} />
          </View>
          <Body color={iOS.label} style={{ marginTop: 10 }}>{alertText(alert.reason)}</Body>
          {alert.latitude != null && alert.longitude != null && (
            <Pressable
              onPress={() => Linking.openURL(mapsLink(alert.latitude!, alert.longitude!)).catch(() => {})}
              className="flex-row items-center"
              style={{ marginTop: 8 }}
            >
              <Ionicons name="location-outline" size={15} color={iOS.tint} />
              <AppText variant="footnote" weight="600" color={iOS.link} style={{ marginStart: 4 }}>{t('cg.viewLocation')}</AppText>
            </Pressable>
          )}
        </Pressable>

        {/* Action footer — plain iOS text buttons */}
        <View className="flex-row items-center" style={{ marginTop: 14, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: iOS.separator }}>
          {/* Escalation acknowledgement: 56px critical target (Phase 8). */}
          <Pressable
            onPress={() => handleAcknowledge(alert.id)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('cg.acknowledgeAlertReason', { reason: alertText(alert.reason) })}
            style={{ minHeight: TOUCH.critical, justifyContent: 'center', paddingEnd: 16 }}
          >
            <AppText variant="body" weight="600" color={iOS.link}>{t('cg.acknowledge')}</AppText>
          </Pressable>
          <View style={{ flex: 1 }} />
          {high && V1_SCOPE.emergency997 ? (
            <Pressable onPress={callEmergency} hitSlop={8} className="flex-row items-center">
              <Ionicons name="call" size={16} color={iOS.red} />
              <AppText variant="body" weight="600" color={theme.status.redText} style={{ marginStart: 6 }}>{t('cg.callNumber', { number: SAFETY.EMERGENCY_NUMBER })}</AppText>
            </Pressable>
          ) : (
            <Pressable onPress={openPatient} hitSlop={8}>
              <AppText variant="body" weight="600" color={iOS.link}>{t('cg.viewPatient')}</AppText>
            </Pressable>
          )}
        </View>
      </Card>
    )
  })

  const renderAlert = useCallback(
    ({ item }: { item: AlertWithPatient }) =>
      isWide ? (
        <View style={{ flex: 1, maxWidth: '50%', paddingHorizontal: 8 }}>
          <AlertItem alert={item} />
        </View>
      ) : (
        <AlertItem alert={item} />
      ),
    [isWide]
  )

  const keyExtractor = useCallback((item: AlertWithPatient) => item.id, [])

  const ListEmptyComponent = useCallback(() => {
    if (loading) {
      return (
        <Card>
          <CardContent className="py-8 items-center">
            <SecondaryText>{t('cg.loadingAlerts')}</SecondaryText>
          </CardContent>
        </Card>
      )
    }
    // A failed load must not masquerade as "All Clear" — that would hide real alerts.
    if (loadError) {
      return (
        <Card>
          <CardContent className="py-10 items-center">
            <View className="w-16 h-16 rounded-full items-center justify-center mb-4" style={{ backgroundColor: tintAlpha(0.12) }}>
              <Ionicons name="cloud-offline-outline" size={34} color={iOS.amber} />
            </View>
            <AppText variant="title3" style={{ marginBottom: 6 }}>{t('cg.couldntLoadAlerts')}</AppText>
            <SecondaryText center style={{ marginBottom: 16 }}>
              {loadError}{'\n'}{t('cg.pullToRefresh')}
            </SecondaryText>
            <Button variant="outline" size="sm" onPress={fetchAlertsWithPatients}>{t('cg.tryAgain')}</Button>
          </CardContent>
        </Card>
      )
    }
    return (
      <Card>
        <CardContent className="py-10 items-center">
          <View className="w-16 h-16 rounded-full items-center justify-center mb-4" style={{ backgroundColor: theme.status.greenWash }}>
            <Ionicons name="checkmark-circle" size={36} color={iOS.green} />
          </View>
          <AppText variant="title3" style={{ marginBottom: 6 }}>{t('cg.allClear')}</AppText>
          <SecondaryText center>
            {t('cg.noActiveAlerts')}
          </SecondaryText>
        </CardContent>
      </Card>
    )
  }, [loading, loadError, fetchAlertsWithPatients])

  return (
    <Screen
      title={t('cgd.tabNotifications')}
      scroll={false}
      headerRight={
        // The bell opens every notice sent to you (V1 push history).
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {view === 1 && alertsWithPatients.length > 0 ? (
            <Pressable onPress={confirmAcknowledgeAll} hitSlop={10} accessibilityRole="button">
              <AppText variant="body" weight="600" color={iOS.link}>{t('cg.clearAll')}</AppText>
            </Pressable>
          ) : null}
          <NotificationBell />
        </View>
      }
    >
      <PersonFilter ids={allPatientIds} names={names} selected={person} onSelect={setPerson} />
      <Segmented
        options={[t('cgd.segUpdates'), totalOpen > 0 ? t('cgd.segAlertsCount', { count: totalOpen }) : t('cgc.segAlerts')]}
        selectedIndex={view}
        onChange={setView}
        style={{ marginBottom: 8 }}
      />
      {view === 0 ? <ActivityFeed patientIds={patientIds} names={names} /> : <FlatList
        key={isWide ? 'g' : 'l'}
        numColumns={isWide ? 2 : 1}
        style={{ flex: 1 }}
        data={sortedAlerts}
        renderItem={renderAlert}
        keyExtractor={keyExtractor}
        contentContainerStyle={{ paddingTop: 8, paddingBottom: 40 }}
        ListEmptyComponent={ListEmptyComponent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={iOS.secondaryLabel} />
        }
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={true}
        maxToRenderPerBatch={10}
        windowSize={5}
      />}
    </Screen>
  )
}
