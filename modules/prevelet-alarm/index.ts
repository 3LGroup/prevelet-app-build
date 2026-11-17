/**
 * Apple AlarmKit (iOS 26+) for the Sleep screen's wake-up alarm
 * (see ios/PreveletAlarmModule.swift). Absent on web, Android, Expo Go and
 * builds without the module: every call then reports "unavailable".
 */
import { requireOptionalNativeModule } from 'expo-modules-core'

type Native = {
  isAvailable(): boolean
  requestAuthorization(): Promise<'authorized' | 'denied' | 'notDetermined' | 'unavailable'>
  schedule(hour: number, minute: number, repeats: boolean, title: string, stopLabel: string): Promise<string>
  cancel(id: string): void
  scheduledIds(): string[]
}

const Native = requireOptionalNativeModule<Native>('PreveletAlarm')

export function alarmKitAvailable(): boolean {
  try { return !!Native?.isAvailable() } catch { return false }
}

export async function requestAlarmAuthorization(): Promise<'authorized' | 'denied' | 'notDetermined' | 'unavailable'> {
  if (!Native) return 'unavailable'
  try { return await Native.requestAuthorization() } catch { return 'denied' }
}

export async function scheduleAlarmKit(hour: number, minute: number, repeats: boolean, title: string, stopLabel: string): Promise<string> {
  if (!Native) throw new Error('unavailable')
  return Native.schedule(hour, minute, repeats, title, stopLabel)
}

export function cancelAlarmKit(id: string): void {
  try { Native?.cancel(id) } catch {}
}

export function alarmKitIds(): string[] {
  try { return Native?.scheduledIds() ?? [] } catch { return [] }
}
