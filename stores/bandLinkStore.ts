/**
 * The live Bluetooth link to the paired band, as Home's connection (hooks/useBraceletDevice) sees
 * it, for the screens that don't own the link (Profile › My Bracelet, All vitals, Home's cards).
 * Before this they judged "connected" by the age of the last reading, so a band paired a minute
 * ago read "Not connected" (1 Dec 2026). Not persisted: it describes this app session only.
 */
import { create } from 'zustand'

export type LinkState = 'idle' | 'connecting' | 'connected' | 'error'

/** Why a band isn't connected, in words the screens can show. */
export type LinkProblem = 'not_in_range' | 'bluetooth_off' | 'no_permission' | 'not_supported' | 'other'

interface BandLink {
  state: LinkState
  deviceName: string | null
  batteryPct: number | null
  charging: boolean
  problem: LinkProblem | null
  /** When the band's stored record was last read (ms). */
  lastSyncAt: number | null
  set: (patch: Partial<Omit<BandLink, 'set'>>) => void
}

export const useBandLink = create<BandLink>((set) => ({
  state: 'idle',
  deviceName: null,
  batteryPct: null,
  charging: false,
  problem: null,
  lastSyncAt: null,
  set: (patch) => set(patch),
}))

/** The reason behind a connection error message (band SDKs and react-native-ble-plx). */
export function linkProblem(message: string | null | undefined): LinkProblem | null {
  if (!message) return null
  const m = message.toLowerCase()
  if (/not_(veepoo|iwown)/.test(m)) return 'not_supported'
  if (/powered ?off|bluetooth is off|poweredoff|bluetoothpoweredoff|state.*off/.test(m)) return 'bluetooth_off'
  if (/unauthori|permission|not allowed|denied/.test(m)) return 'no_permission'
  if (/not_found|not found|timeout|timed out|connect_failed|disconnected/.test(m)) return 'not_in_range'
  return 'other'
}
