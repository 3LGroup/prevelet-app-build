import { useEffect, useState, useCallback } from 'react'
import { offlineSyncService, OfflineAction } from '../services/offlineSync'

export interface UseOfflineSyncReturn {
  isOnline: boolean
  pendingCount: number
  isSyncing: boolean
  queueAction: (type: OfflineAction['type'], payload: Record<string, any>) => Promise<void>
  syncNow: () => Promise<{ success: number; failed: number }>
  getQueue: () => Promise<OfflineAction[]>
}

export function useOfflineSync(): UseOfflineSyncReturn {
  const [isOnline, setIsOnline] = useState(true)
  const [pendingCount, setPendingCount] = useState(0)
  const [isSyncing, setIsSyncing] = useState(false)

  useEffect(() => {
    // Initialize the service
    offlineSyncService.initialize()

    // Subscribe to online status changes
    const unsubscribe = offlineSyncService.subscribe((online) => {
      setIsOnline(online)
    })

    // Get initial pending count
    updatePendingCount()

    return () => {
      unsubscribe()
    }
  }, [])

  const updatePendingCount = useCallback(async () => {
    const count = await offlineSyncService.getPendingCount()
    setPendingCount(count)
  }, [])

  const queueAction = useCallback(async (
    type: OfflineAction['type'],
    payload: Record<string, any>
  ) => {
    await offlineSyncService.queueAction(type, payload)
    await updatePendingCount()
  }, [updatePendingCount])

  const syncNow = useCallback(async () => {
    setIsSyncing(true)
    try {
      const result = await offlineSyncService.syncPendingActions()
      await updatePendingCount()
      return result
    } finally {
      setIsSyncing(false)
    }
  }, [updatePendingCount])

  const getQueue = useCallback(async () => {
    return offlineSyncService.getQueue()
  }, [])

  return {
    isOnline,
    pendingCount,
    isSyncing,
    queueAction,
    syncNow,
    getQueue,
  }
}

export default useOfflineSync
