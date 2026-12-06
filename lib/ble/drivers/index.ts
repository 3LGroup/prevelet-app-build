/**
 * Every band family the app knows, in search order: the VB10 first (the band we ship), then
 * the IWOWN B9 and J-Style (a band one of them also finds replaces Veepoo's listing of it:
 * Veepoo's scanner reports every band nearby), then the H59, which stays last because it is
 * also the fallback for standard heart-rate watches and for a saved band this build can't
 * reach (familyFor).
 */
import type { BandDriver, BandKind, FoundBand } from './types'
import { familyFor, searchFamilies } from './search'
import { veepooFamily } from './veepoo'
import { iwownFamily } from './iwown'
import { jstyleFamily } from './jstyle'
import { h59Family } from './h59'

export const BAND_FAMILIES = [veepooFamily, iwownFamily, jstyleFamily, h59Family] as const

/** True when any band family can be reached on this build and platform. */
export const anyBandAvailable = (): boolean => BAND_FAMILIES.some((f) => f.available())

/** The search for the Connect screen: the first family with a band in range wins. */
export const searchBands = (opts: { firstMs: number; laterMs: number }) => searchFamilies(BAND_FAMILIES, opts)

/** Connect once to check a found band answers, then let go. */
export const verifyBand = (band: FoundBand): Promise<void> => familyFor(band.kind, BAND_FAMILIES).verify(band)

/** A driver for the band saved on this phone. */
export const driverFor = (kind: BandKind | null, id: string | null): BandDriver =>
  familyFor(kind, BAND_FAMILIES).driver(id)

export type { BandDriver, BandKind, FoundBand, LiveKey, BandDay } from './types'
