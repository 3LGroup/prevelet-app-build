/**
 * Location service — captures precise GPS coordinates from the phone.
 * Used to attach a fall's location to its alert (Key Meeting Takeaways §3).
 * The H59 band has no GPS, so coordinates come from the wearer's device.
 */
import { Platform } from 'react-native'
import * as Location from 'expo-location'

export interface Coords {
  latitude: number
  longitude: number
  accuracy: number | null
}

let permissionGranted: boolean | null = null

/** Ask for foreground location permission (idempotent-ish; caches the result). */
export async function ensureLocationPermission(): Promise<boolean> {
  try {
    if (Platform.OS === 'web') {
      // Browser geolocation prompts on first use; treat as available.
      return typeof navigator !== 'undefined' && !!navigator.geolocation
    }
    if (permissionGranted) return true
    const { status } = await Location.requestForegroundPermissionsAsync()
    permissionGranted = status === 'granted'
    return permissionGranted
  } catch {
    return false
  }
}

/** Best-effort current coordinates. Returns null if unavailable/denied. */
export async function getCurrentCoords(): Promise<Coords | null> {
  try {
    if (Platform.OS === 'web') {
      if (typeof navigator === 'undefined' || !navigator.geolocation) return null
      return await new Promise<Coords | null>((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) =>
            resolve({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracy: pos.coords.accuracy ?? null,
            }),
          () => resolve(null),
          { enableHighAccuracy: true, timeout: 8000, maximumAge: 10000 }
        )
      })
    }

    const ok = await ensureLocationPermission()
    if (!ok) return null
    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    })
    return {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracy: pos.coords.accuracy ?? null,
    }
  } catch {
    return null
  }
}

/** A Google Maps link for a coordinate pair (shown to caregivers). */
export function mapsLink(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
}
