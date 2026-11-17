/**
 * Remote troubleshooting — captures a rolling buffer of recent console logs and
 * lets the user upload a diagnostic snapshot (device info + logs + app version)
 * to the `diagnostics` table for support.
 */
import { Platform } from 'react-native'
import Constants from 'expo-constants'
import * as Device from 'expo-device'
import { supabase } from './supabase'

const MAX_LINES = 200
const buffer: string[] = []
let installed = false

/** Patch console to keep the last N log lines in memory (call once at startup). */
export function installLogCapture() {
  if (installed) return
  installed = true
  const wrap = (level: string, orig: (...a: any[]) => void) => (...args: any[]) => {
    try {
      const line = `[${new Date().toISOString()}] ${level}: ` + args.map((a) =>
        typeof a === 'string' ? a : (() => { try { return JSON.stringify(a) } catch { return String(a) } })()
      ).join(' ')
      buffer.push(line)
      if (buffer.length > MAX_LINES) buffer.shift()
    } catch {}
    orig(...args)
  }
  /* eslint-disable no-console */
  console.log = wrap('log', console.log.bind(console))
  console.warn = wrap('warn', console.warn.bind(console))
  console.error = wrap('error', console.error.bind(console))
}

export function getRecentLogs(): string {
  return buffer.join('\n')
}

export function deviceInfo() {
  return {
    platform: Platform.OS,
    osVersion: Platform.Version,
    brand: (Device as any).brand ?? null,
    model: (Device as any).modelName ?? null,
    deviceName: (Device as any).deviceName ?? null,
    appVersion: Constants?.expoConfig?.version ?? null,
  }
}

/** Upload a diagnostic snapshot. Returns true on success. */
export async function sendDiagnostics(profileId: string): Promise<boolean> {
  try {
    const { error } = await supabase.from('diagnostics').insert({
      profile_id: profileId,
      device: deviceInfo(),
      logs: getRecentLogs(),
      app_version: Constants?.expoConfig?.version ?? null,
    })
    return !error
  } catch {
    return false
  }
}
