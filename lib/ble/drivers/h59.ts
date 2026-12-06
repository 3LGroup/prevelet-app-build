/**
 * The H59 / QWatch Pro band (and any watch with standard heart-rate GATT), through
 * lib/ble/H59Device: react-native-ble-plx on iPhone and Android, the browser's Bluetooth on web.
 * Heart rate and battery. Searching IS connecting for this family (on web the browser chooser
 * picks the band), so search() connects once, takes the name and lets go.
 */
import { H59Device } from '../H59Device'
import type { BandDriver, BandFamily } from './types'

function driver(): BandDriver {
  const d = new H59Device()
  return {
    connect: () => d.connect('h59'),
    onDisconnected: (cb) => d.onDisconnected(() => cb()),
    readBattery: async () => { try { return await d.readBattery() } catch { return null } },
    startVitals: async (cb) => d.streamHeartRate((bpm) => cb({ heart_rate: bpm })),
    disconnect: () => d.disconnect(),
  }
}

export const h59Family: BandFamily = {
  kind: 'h59',
  available: () => H59Device.available(),
  async search(timeoutMs) {
    const d = new H59Device()
    try {
      const name = await d.connect('', timeoutMs)
      return [{ kind: 'h59', id: null, name }]
    } finally {
      await d.disconnect().catch(() => {})
    }
  },
  // search() already connected to it.
  verify: async () => {},
  driver: () => driver(),
}
