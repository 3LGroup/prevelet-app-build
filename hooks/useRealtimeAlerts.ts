import { useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { onAlertEvent } from '../lib/realtime-alerts'
import { logAudit } from '../lib/audit'
import { isUrgentCategory } from '../lib/alert-delivery'
import type { Alert, AlertWithPatient } from '../types/database'

interface UseRealtimeAlertsOptions {
  patientIds?: string[]
  onNewAlert?: (alert: Alert) => void
}

/**
 * Hook to subscribe to real-time alerts
 * Uses Supabase Broadcast channel for instant notifications
 */
export function useRealtimeAlerts({
  patientIds,
  onNewAlert,
}: UseRealtimeAlertsOptions = {}) {
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [unreadCount, setUnreadCount] = useState(0)

  // Fetch initial alerts
  const fetchAlerts = useCallback(async () => {
    if (!patientIds || patientIds.length === 0) return

    const { data, error } = await supabase
      .from('alerts')
      .select('*')
      .in('patient_id', patientIds)
      .eq('acknowledged', false)
      .neq('state', 'pending') // hide falls still awaiting the wearer's response
      .order('created_at', { ascending: false })
      .limit(50)

    if (error) {
      console.error('Failed to fetch alerts:', error)
      return
    }

    setAlerts(data || [])
    setUnreadCount(data?.length || 0)
  }, [patientIds])

  // Subscribe to real-time alerts via the shared `alerts` channel owner
  // (lib/realtime-alerts). Two delivery paths, both funneled through addAlert
  // (dedups by id):
  //  1) postgres_changes INSERT on `alerts` — reliable, fires for alerts from ANY
  //     source (incl. the gateway). `full === true` carries the complete row.
  //  2) broadcast `new_alert` — instant in-app push; `full === false` carries a
  //     partial payload, so we fetch the full row to get the real id.
  // Registering through the owner (rather than supabase.channel('alerts') here)
  // lets this hook mount from several screens at once without the channel throwing
  // "cannot add postgres_changes callbacks after subscribe()".
  useEffect(() => {
    let isMounted = true

    fetchAlerts().catch((error) => {
      console.error('Failed to fetch initial alerts:', error)
    })

    const addAlert = (newAlert: Alert | null | undefined) => {
      if (!isMounted || !newAlert) return
      if (newAlert.acknowledged) return
      if (newAlert.state === 'pending') return // still awaiting wearer response
      if (patientIds && !patientIds.includes(newAlert.patient_id)) return
      setAlerts((prev) => {
        if (prev.some((a) => a.id === newAlert.id)) return prev
        setUnreadCount((prevCount) => prevCount + 1)
        onNewAlert?.(newAlert)
        console.log('[RealtimeAlerts] New alert received:', newAlert.id)
        return [newAlert, ...prev]
      })
    }

    const unsubscribe = onAlertEvent(async (incoming, full) => {
      if (!isMounted) return
      if (patientIds && !patientIds.includes(incoming.patient_id || '')) return

      if (full) {
        addAlert(incoming as Alert)
        return
      }

      // Broadcast partial → fetch the full row for the real id.
      const { data: dbAlerts, error } = await supabase
        .from('alerts')
        .select('*')
        .eq('patient_id', incoming.patient_id || '')
        .eq('acknowledged', false)
        .neq('state', 'pending')
        .order('created_at', { ascending: false })
        .limit(1)

      if (error || !dbAlerts || dbAlerts.length === 0) {
        console.error('[RealtimeAlerts] Failed to fetch alert from DB:', error)
        return
      }
      addAlert(dbAlerts[0])
    })

    return () => {
      isMounted = false
      unsubscribe()
    }
  }, [patientIds, onNewAlert, fetchAlerts])

  // Acknowledge an alert
  const acknowledgeAlert = useCallback(async (alertId: string, userId: string) => {
    const { error } = await supabase
      .from('alerts')
      .update({
        acknowledged: true,
        acknowledged_at: new Date().toISOString(),
        acknowledged_by: userId,
      })
      .eq('id', alertId)

    if (error) {
      console.error('Failed to acknowledge alert:', error)
      return false
    }

    // Remove from local state
    setAlerts((prev) => prev.filter((a) => a.id !== alertId))
    setUnreadCount((prev) => Math.max(0, prev - 1))

    logAudit('alert.acknowledge', { entity: 'alert', entityId: alertId })
    return true
  }, [])

  // Acknowledge all alerts
  const acknowledgeAll = useCallback(async (userId: string) => {
    // Routine only: a help request or a fall is answered one by one, never in bulk.
    const routine = alerts.filter((a) => !isUrgentCategory(a.category))
    if (routine.length === 0) return true

    const alertIds = routine.map((a) => a.id)

    const { error } = await supabase
      .from('alerts')
      .update({
        acknowledged: true,
        acknowledged_at: new Date().toISOString(),
        acknowledged_by: userId,
      })
      .in('id', alertIds)

    if (error) {
      console.error('Failed to acknowledge all alerts:', error)
      return false
    }

    setAlerts((prev) => prev.filter((a) => isUrgentCategory(a.category)))
    setUnreadCount(alerts.length - routine.length)

    return true
  }, [alerts])

  return {
    alerts,
    unreadCount,
    fetchAlerts,
    acknowledgeAlert,
    acknowledgeAll,
  }
}

export default useRealtimeAlerts
