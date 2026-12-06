/**
 * The IWOWN B9 (screenless Bluetooth band) through IWOWN's iOS SDK (lib/ble/iwown,
 * modules/iwown-band). iPhone builds that include the SDK only. Its own record gives the
 * latest heart rate, blood pressure, SpO2 and temperature, and today's steps; live heart rate
 * when the band sends it; battery (no charging flag).
 */
import { IwownBand } from '../iwown/IwownBand'
import { iwownLabel } from '../iwown/record'
import type { BandDriver, BandFamily } from './types'

function driver(mac: string | null): BandDriver {
  let off: (() => void) | null = null
  return {
    connect: async () => {
      let target = mac
      let name: string | null = null
      if (!target) {
        const [first] = await IwownBand.findAll({ timeoutMs: 15000 })
        if (!first) throw new Error('not_found')
        target = first.mac
        name = first.name
      }
      const own = await IwownBand.connect(target)
      return iwownLabel({ name: own || name, mac: target })
    },
    onDisconnected: (cb) => {
      off?.()
      off = IwownBand.onConnectionChange((connected) => { if (!connected) cb() })
    },
    readBattery: () => IwownBand.readBattery(),
    startVitals: (cb) => IwownBand.startVitals((bpm) => cb({ heart_rate: bpm })),
    syncDay: () => IwownBand.syncDay(),
    disconnect: async () => { off?.(); off = null; await IwownBand.disconnect() },
  }
}

export const iwownFamily: BandFamily = {
  kind: 'iwown',
  available: () => IwownBand.available(),
  async search(timeoutMs) {
    const bands = await IwownBand.findAll({ timeoutMs })
    return bands.map((b) => ({ kind: 'iwown' as const, id: b.mac, name: iwownLabel(b) }))
  },
  async verify(band) {
    if (!band.id) throw new Error('not_found')
    try {
      await IwownBand.connect(band.id)
    } finally {
      await IwownBand.disconnect()
    }
  },
  driver: (mac) => driver(mac),
}
