/**
 * Apple AlarmKit (iOS 26+) for the Sleep screen's wake-up alarm
 * (see ios/PreveletAlarmModule.swift), and on Android the Clock app's
 * "set alarm" screen (android/.../PreveletAlarmModule.kt). Absent on web,
 * Expo Go and builds without the module: every call then reports "unavailable".
 */
import { requireOptionalNativeModule } from 'expo-modules-core'

type Native = {
  isAvailable(): boolean
  requestAuthorization(): Promise<'authorized' | 'denied' | 'notDetermined' | 'unavailable'>
  schedule(hour: number, minute: number, repeats: boolean, title: string, stopLabel: string): Promise<string>
  cancel(id: string): void
  scheduledIds(): string[]
  /** Android only. */
  openClockAlarm?(hour: number, minute: number, message: string, days: number[] | null): Promise<void>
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

/** Whether this build can open Android's Clock app with whole-number extras. */
export function clockAlarmAvailable(): boolean {
  return typeof Native?.openClockAlarm === 'function'
}

/**
 * Android: open the Clock app's "set alarm" screen with the time filled in.
 * `repeats` sets every day of the week (Calendar.SUNDAY..SATURDAY = 1..7).
 */
export async function openClockAlarm(hour: number, minute: number, message: string, repeats: boolean): Promise<void> {
  if (!Native?.openClockAlarm) throw new Error('unavailable')
  await Native.openClockAlarm(hour, minute, message, repeats ? [1, 2, 3, 4, 5, 6, 7] : null)
}
