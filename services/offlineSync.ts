/**
 * Offline Sync Service - Web version
 * Uses browser's navigator.onLine API instead of NetInfo
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'
import { supabase } from '../lib/supabase'

const OFFLINE_QUEUE_KEY = 'vitala_offline_queue'

// Generate a unique ID using crypto.randomUUID with fallback
const generateUniqueId = (): string => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  // Fallback for older environments
  return `${Date.now()}-${Math.random().toString(36).substring(2, 11)}`
}

export type OfflineAction = {
  id: string
  type: 'medication_log' | 'task_complete' | 'checkin_submit' | 'alert_acknowledge'
  payload: Record<string, any>
  timestamp: string
  retryCount: number
}

class OfflineSyncService {
  private isOnline: boolean = true
  private isSyncing: boolean = false
  private listeners: Set<(isOnline: boolean) => void> = new Set()

  /**
   * Initialize the offline sync service
   */
  async initialize(): Promise<void> {
    // Use browser's navigator.onLine for web, assume online for native
    this.isOnline = Platform.OS === 'web' && typeof navigator !== 'undefined'
      ? navigator.onLine
      : true

    // Only add window event listeners on web
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this.isOnline = true
        this.listeners.forEach(listener => listener(true))
        this.syncPendingActions()
      })
      window.addEventListener('offline', () => {
        this.isOnline = false
        this.listeners.forEach(listener => listener(false))
      })
    }

    // If online, try to sync any pending actions
    if (this.isOnline) {
      await this.syncPendingActions()
    }
  }

  /**
   * Cleanup listeners
   */
  cleanup(): void {
    this.listeners.clear()
  }

  /**
   * Subscribe to online/offline status changes
   */
  subscribe(callback: (isOnline: boolean) => void): () => void {
    this.listeners.add(callback)
    callback(this.isOnline)
    return () => this.listeners.delete(callback)
  }

  /**
   * Get current online status
   */
  getIsOnline(): boolean {
    return this.isOnline
  }

  /**
   * Queue an action for later sync
   */
  async queueAction(
    type: OfflineAction['type'],
    payload: Record<string, any>
  ): Promise<void> {
    const action: OfflineAction = {
      id: generateUniqueId(),
      type,
      payload,
      timestamp: new Date().toISOString(),
      retryCount: 0,
    }

    const queue = await this.getQueue()
    queue.push(action)
    await this.saveQueue(queue)

    if (this.isOnline) {
      await this.syncPendingActions()
    }
  }

  /**
   * Get the current offline queue
   */
  async getQueue(): Promise<OfflineAction[]> {
    try {
      const data = await AsyncStorage.getItem(OFFLINE_QUEUE_KEY)
      return data ? JSON.parse(data) : []
    } catch (error) {
      console.error('Failed to get offline queue:', error)
      return []
    }
  }

  private async saveQueue(queue: OfflineAction[]): Promise<void> {
    try {
      await AsyncStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue))
    } catch (error) {
      console.error('Failed to save offline queue:', error)
    }
  }

  async getPendingCount(): Promise<number> {
    const queue = await this.getQueue()
    return queue.length
  }

  async syncPendingActions(): Promise<{ success: number; failed: number }> {
    if (this.isSyncing || !this.isOnline) {
      return { success: 0, failed: 0 }
    }

    this.isSyncing = true
    let success = 0
    let failed = 0

    try {
      const queue = await this.getQueue()
      if (queue.length === 0) {
        return { success: 0, failed: 0 }
      }

      const remaining: OfflineAction[] = []

      for (const action of queue) {
        try {
          await this.executeAction(action)
          success++
        } catch (error) {
          action.retryCount++
          if (action.retryCount < 3) {
            remaining.push(action)
          } else {
            failed++
          }
        }
      }

      await this.saveQueue(remaining)
      return { success, failed }
    } finally {
      this.isSyncing = false
    }
  }

  private async executeAction(action: OfflineAction): Promise<void> {
    switch (action.type) {
      case 'medication_log': {
        // The queued row is complete (dose_key + client_request_id make the
        // replay idempotent). 23505 = this dose is already recorded — done.
        const { error } = await supabase.from('medication_logs').insert(action.payload)
        if (error && error.code !== '23505') throw error
        break
      }
      case 'task_complete':
        await supabase.from('tasks').update({
          status: 'completed',
          completed_at: action.payload.completed_at || new Date().toISOString(),
        }).eq('id', action.payload.task_id)
        break
      case 'checkin_submit':
        await supabase.from('checkin_responses').insert({
          patient_id: action.payload.patient_id,
          question_id: action.payload.question_id,
          answer: action.payload.answer,
          created_at: action.payload.created_at || new Date().toISOString(),
        })
        break
      case 'alert_acknowledge':
        await supabase.from('alerts').update({
          acknowledged: true,
          acknowledged_at: action.payload.acknowledged_at || new Date().toISOString(),
          acknowledged_by: action.payload.acknowledged_by,
        }).eq('id', action.payload.alert_id)
        break
    }
  }

  async clearQueue(): Promise<void> {
    await AsyncStorage.removeItem(OFFLINE_QUEUE_KEY)
  }
}

export const offlineSyncService = new OfflineSyncService()
export default offlineSyncService
