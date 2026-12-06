/**
 * The VB10 band (Wonlex, sold as MF91 PRO) through Veepoo's iOS SDK (lib/ble/veepoo,
 * modules/veepoo-band). iPhone builds only. Live heart rate, SpO2, skin temperature and blood
 * pressure; steps, sleep and the latest HR / BP from its own record; battery with charging.
 */
import { VeepooBand, bandLabel } from '../veepoo/VeepooBand'
import { NAME_PREFIX as V8_PREFIX } from '../jstyle/protocol'
import type { BandDriver, BandFamily } from './types'

function driver(mac: string | null): BandDriver {
  let off: (() => void) | null = null
  return {
    connect: async () => {
      const found = await VeepooBand.find({ mac: mac ?? undefined, timeoutMs: 15000 })
      await VeepooBand.connect(found.mac)
      return bandLabel(found)
    },
    onDisconnected: (cb) => {
      off?.()
      off = VeepooBand.onConnectionChange((connected) => { if (!connected) cb() })
    },
    readBattery: () => VeepooBand.readBattery(),
    startVitals: (cb) => VeepooBand.startVitals((v) => cb({
      ...(v.heartRate != null ? { heart_rate: v.heartRate } : {}),
      ...(v.spo2 != null ? { spo2: v.spo2 } : {}),
      ...(v.temperature != null ? { body_temperature: v.temperature } : {}),
      ...(v.systolic != null && v.diastolic != null ? { systolic: v.systolic, diastolic: v.diastolic } : {}),
    })),
    syncDay: () => VeepooBand.syncDay(),
    disconnect: async () => { off?.(); off = null; await VeepooBand.disconnect() },
  }
}

export const veepooFamily: BandFamily = {
  kind: 'veepoo',
  available: () => VeepooBand.available(),
  async search(timeoutMs) {
    try {
      // Every band in range; with two or more the person chooses (25 Nov 2026).
      // Veepoo's scanner reports every band nearby; a J-Style V8 ("JCV8…") belongs to its own
      // family and would only time out here.
      const bands = (await VeepooBand.findAll({ timeoutMs })).filter((b) => !b.name?.toUpperCase().startsWith(V8_PREFIX))
      return bands.map((b) => ({ kind: 'veepoo' as const, id: b.mac, name: bandLabel(b) }))
    } catch (e) {
      await VeepooBand.disconnect()
      throw e
    }
  },
  async verify(band) {
    if (!band.id) throw new Error('not_found')
    try {
      await VeepooBand.connect(band.id)
    } finally {
      await VeepooBand.disconnect()
    }
  },
  driver: (mac) => driver(mac),
}
