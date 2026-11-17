/**
 * Profile photo.
 *
 * Stored in the private `health-photos` bucket at
 * `<patient_id>/avatar-<timestamp>.jpg` (the bucket's RLS requires the path
 * to start with the patient id; linked caregivers can read it too).
 * `profiles.avatar_url` keeps the STORAGE PATH, never a URL — the picture is
 * shown through a short-lived signed URL.
 */
import { useEffect, useState } from 'react'
import { Platform } from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import { supabase } from '../supabase'

const BUCKET = 'health-photos'
const SIGNED_TTL_S = 60 * 60

/** Signed URLs by storage path, reused until shortly before they expire. */
const signedCache = new Map<string, { url: string; expiresAt: number }>()

async function signedUrl(path: string): Promise<string | null> {
  const hit = signedCache.get(path)
  if (hit && hit.expiresAt - Date.now() > 5 * 60 * 1000) return hit.url
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, SIGNED_TTL_S)
  if (error || !data?.signedUrl) {
    console.warn('[account] avatar url failed:', error?.message)
    return null
  }
  signedCache.set(path, { url: data.signedUrl, expiresAt: Date.now() + SIGNED_TTL_S * 1000 })
  return data.signedUrl
}

/** A displayable URL for a stored avatar path (null while loading / none). */
export function useAvatarUrl(path: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(() => (path ? signedCache.get(path)?.url ?? null : null))
  useEffect(() => {
    let alive = true
    if (!path) { setUrl(null); return }
    signedUrl(path).then((u) => { if (alive) setUrl(u) })
    return () => { alive = false }
  }, [path])
  return url
}

/** Base64 → bytes, without depending on atob being present. */
function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/^data:[^;]+;base64,/, '').replace(/[^A-Za-z0-9+/]/g, '')
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  const lookup = new Uint8Array(256)
  for (let i = 0; i < alphabet.length; i++) lookup[alphabet.charCodeAt(i)] = i
  const len = Math.floor((clean.length * 3) / 4)
  const out = new Uint8Array(len)
  let p = 0
  for (let i = 0; i < clean.length; i += 4) {
    const a = lookup[clean.charCodeAt(i)]
    const b = lookup[clean.charCodeAt(i + 1)]
    const c = lookup[clean.charCodeAt(i + 2)]
    const d = lookup[clean.charCodeAt(i + 3)]
    out[p++] = (a << 2) | (b >> 4)
    if (p < len) out[p++] = ((b & 15) << 4) | (c >> 2)
    if (p < len) out[p++] = ((c & 3) << 6) | (d & 63)
  }
  return out
}

export type PhotoSource = 'camera' | 'library'

export type PickResult =
  | { status: 'picked'; base64: string; mimeType: string }
  | { status: 'cancelled' }
  | { status: 'denied' }

/** Square crop, modest quality — an avatar, not a medical photo. */
export async function pickPhoto(source: PhotoSource): Promise<PickResult> {
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.6,
    base64: true,
  }
  if (source === 'camera' && Platform.OS !== 'web') {
    const perm = await ImagePicker.requestCameraPermissionsAsync()
    if (!perm.granted) return { status: 'denied' }
  }
  const result = source === 'camera' && Platform.OS !== 'web'
    ? await ImagePicker.launchCameraAsync(options)
    : await ImagePicker.launchImageLibraryAsync(options)
  const asset = result.canceled ? null : result.assets?.[0]
  if (!asset?.base64) return { status: 'cancelled' }
  return { status: 'picked', base64: asset.base64, mimeType: asset.mimeType || 'image/jpeg' }
}

/** Upload a picked photo; returns the new storage path. Throws on failure. */
export async function uploadAvatar(patientId: string, photo: { base64: string; mimeType: string }): Promise<string> {
  const path = `${patientId}/avatar-${Date.now()}.jpg`
  const { error } = await supabase.storage
    .from(BUCKET)
    // An ArrayBuffer body is what React Native's fetch sends reliably (the
    // pattern Supabase documents for RN uploads); it works on web too.
    .upload(path, base64ToBytes(photo.base64).buffer as ArrayBuffer, { contentType: photo.mimeType, upsert: false })
  if (error) throw new Error(error.message)
  return path
}

/** Remove a replaced avatar file. Best effort — a stray file is harmless. */
export async function removeAvatarFile(path: string | null | undefined): Promise<void> {
  if (!path) return
  signedCache.delete(path)
  const { error } = await supabase.storage.from(BUCKET).remove([path])
  if (error) console.warn('[account] old avatar not removed:', error.message)
}
