/**
 * Files for Medical Records: pick (PDF / image / camera), read, hash, upload
 * to the private `medical-records` bucket and open again by signed URL.
 *
 * Every object path starts with `<patient_id>/` — the storage policy keys
 * access on that first folder (the patient and their linked caregivers).
 * Originals are never edited; a duplicate is recognised by its SHA-256.
 */
import { Platform, Alert } from 'react-native'
import * as DocumentPicker from 'expo-document-picker'
import * as ImagePicker from 'expo-image-picker'
import * as Crypto from 'expo-crypto'
import * as WebBrowser from 'expo-web-browser'
import { supabase, supabaseAnonKey, supabaseUrl } from '../supabase'

export const BUCKET = 'medical-records'
/** Larger originals are refused with a kind message (and the AI request limit). */
export const MAX_FILE_BYTES = 20 * 1024 * 1024

export interface PickedFile {
  uri: string
  name: string
  mimeType: string
  size?: number
  /** Web only: the browser File, read directly. */
  webFile?: Blob
}

/** A user-facing failure; `code` maps to a rec.* message. */
export class RecordsError extends Error {
  constructor(public code: 'tooLarge' | 'read' | 'upload' | 'save' | 'permission' | 'unsupported') {
    super(code)
  }
}

export function newId(): string {
  try { return Crypto.randomUUID() } catch {
    // Fallback (very old runtimes): RFC 4122 v4 from random bytes.
    const b = Crypto.getRandomBytes(16)
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80
    const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
  }
}

function guessMime(name: string, fallback = 'application/octet-stream'): string {
  const ext = name.split('.').pop()?.toLowerCase()
  return ext === 'pdf' ? 'application/pdf'
    : ext === 'png' ? 'image/png'
    : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg'
    : ext === 'heic' ? 'image/heic'
    : ext === 'webp' ? 'image/webp'
    : fallback
}

/** File extension for the stored object. */
export function extFor(mime: string, name?: string): string {
  if (mime === 'application/pdf') return 'pdf'
  if (mime === 'image/png') return 'png'
  if (mime === 'image/heic' || mime === 'image/heif') return 'heic'
  if (mime === 'image/webp') return 'webp'
  if (mime.startsWith('image/')) return 'jpg'
  const e = name?.split('.').pop()?.toLowerCase()
  return e && e.length <= 5 ? e : 'bin'
}

export function isImage(mime: string | null | undefined): boolean {
  return !!mime && mime.startsWith('image/')
}

/** A PDF or an image from Files (the document picker). */
export async function pickDocument(): Promise<PickedFile | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: ['application/pdf', 'image/*'],
    copyToCacheDirectory: true,
    multiple: false,
  })
  if (res.canceled || !res.assets?.[0]) return null
  const a = res.assets[0]
  return {
    uri: a.uri,
    name: a.name || 'document',
    mimeType: a.mimeType || guessMime(a.name || ''),
    size: a.size,
    webFile: Platform.OS === 'web' ? (a as any).file : undefined,
  }
}

/** A photo from the camera or the photo library. */
export async function pickPhoto(source: 'camera' | 'library'): Promise<PickedFile | null> {
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync()
    if (!perm.granted) throw new RecordsError('permission')
  }
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7, allowsEditing: false }
  const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts)
  if (res.canceled || !res.assets?.[0]) return null
  const a = res.assets[0]
  const mime = a.mimeType || guessMime(a.fileName || a.uri, 'image/jpeg')
  return {
    uri: a.uri,
    name: a.fileName || `photo.${extFor(mime)}`,
    mimeType: mime,
    size: a.fileSize,
    webFile: Platform.OS === 'web' ? (a as any).file : undefined,
  }
}

/**
 * Ask where the file comes from. Native: a system sheet (camera · photo
 * library · files). Web: the browser's file chooser directly.
 */
export function chooseSource(opts: {
  title: string
  camera: string
  library: string
  files?: string
  cancel: string
}): Promise<'camera' | 'library' | 'files' | null> {
  if (Platform.OS === 'web') return Promise.resolve(opts.files ? 'files' : 'library')
  return new Promise((resolve) => {
    const buttons: { text: string; style?: 'cancel'; onPress: () => void }[] = [
      { text: opts.camera, onPress: () => resolve('camera') },
      { text: opts.library, onPress: () => resolve('library') },
    ]
    if (opts.files) buttons.push({ text: opts.files, onPress: () => resolve('files') })
    // Android shows at most 3 buttons; with Files there, Back or a tap outside cancels.
    if (Platform.OS !== 'android' || buttons.length < 3) buttons.push({ text: opts.cancel, style: 'cancel', onPress: () => resolve(null) })
    Alert.alert(opts.title, undefined, buttons, { cancelable: true, onDismiss: () => resolve(null) })
  })
}

/** The file's bytes. */
export async function readBytes(file: PickedFile): Promise<Uint8Array> {
  try {
    if (Platform.OS === 'web') {
      if (file.webFile) return new Uint8Array(await file.webFile.arrayBuffer())
      return new Uint8Array(await (await fetch(file.uri)).arrayBuffer())
    }
    if (file.uri.startsWith('file:')) {
      const { File } = require('expo-file-system') as typeof import('expo-file-system')
      return await new File(file.uri).bytes()
    }
    return new Uint8Array(await (await fetch(file.uri)).arrayBuffer())
  } catch {
    throw new RecordsError('read')
  }
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const buf = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes as unknown as BufferSource)
  return Array.from(new Uint8Array(buf), (x) => x.toString(16).padStart(2, '0')).join('')
}

/** Read, size-check and hash a picked file. */
export async function prepare(file: PickedFile): Promise<{ bytes: Uint8Array; hash: string }> {
  if (file.size != null && file.size > MAX_FILE_BYTES) throw new RecordsError('tooLarge')
  const bytes = await readBytes(file)
  if (bytes.byteLength > MAX_FILE_BYTES) throw new RecordsError('tooLarge')
  if (bytes.byteLength === 0) throw new RecordsError('read')
  return { bytes, hash: await sha256Hex(bytes) }
}

/**
 * Send a file from the phone's storage, natively. Through fetch, React Native turns the whole
 * file into base64 text on the JS thread first: the screen freezes and a 10 MB PDF needs about
 * 65 MB, which is how a PDF upload most likely ended with the app closing (15 Dec 2026).
 * The request is the one supabase-js makes. A FOREGROUND session: a background one keeps
 * retrying for ever instead of failing, and this expo-file-system can crash on its first use.
 */
async function sendFromDisk(uri: string, path: string, mimeType: string): Promise<void> {
  const FS = require('expo-file-system/legacy') as typeof import('expo-file-system/legacy')
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('no session')
  const res = await FS.uploadAsync(`${supabaseUrl}/storage/v1/object/${BUCKET}/${path}`, uri, {
    httpMethod: 'POST',
    uploadType: FS.FileSystemUploadType.BINARY_CONTENT,
    sessionType: FS.FileSystemSessionType.FOREGROUND,
    headers: {
      Authorization: `Bearer ${token}`, apikey: supabaseAnonKey,
      'content-type': mimeType, 'cache-control': 'max-age=3600', 'x-upsert': 'false',
    },
  })
  if (res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res.status}`)
}

/** Upload to `<patientId>/<folder>/<uuid>.<ext>`; returns the object path. */
export async function uploadOriginal(
  patientId: string, folder: 'labs' | 'visits' | 'observations', file: PickedFile, bytes: Uint8Array,
): Promise<string> {
  const path = `${patientId}/${folder}/${newId()}.${extFor(file.mimeType, file.name)}`
  try {
    if (Platform.OS !== 'web' && file.uri.startsWith('file:')) {
      await sendFromDisk(file.uri, path, file.mimeType)
    } else {
      const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
      const { error } = await supabase.storage.from(BUCKET).upload(path, body, { contentType: file.mimeType, upsert: false })
      if (error) throw error
    }
  } catch (e) {
    console.warn('[records] upload failed:', e instanceof Error ? e.message : String(e))
    throw new RecordsError('upload')
  }
  return path
}

/** Best-effort removal of an object that was uploaded but never recorded. */
export async function discardUpload(path: string): Promise<void> {
  const { error } = await supabase.storage.from(BUCKET).remove([path])
  if (error) console.warn('[records] could not remove orphan upload:', error.message)
}

export async function signedUrl(path: string, expiresIn = 3600): Promise<string | null> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, expiresIn)
  if (error) { console.warn('[records] signed URL failed:', error.message); return null }
  return data?.signedUrl ?? null
}

/** Signed URLs for several objects at once (list thumbnails). */
export async function signedUrls(paths: string[], expiresIn = 3600): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))]
  if (unique.length === 0) return {}
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(unique, expiresIn)
  if (error) { console.warn('[records] signed URLs failed:', error.message); return {} }
  const out: Record<string, string> = {}
  for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl
  return out
}

/** Open a stored original (PDF or image) in the in-app browser. */
export async function openStored(path: string): Promise<boolean> {
  const url = await signedUrl(path, 600)
  if (!url) return false
  try {
    if (Platform.OS === 'web') { window.open(url, '_blank', 'noopener'); return true }
    if (Platform.OS === 'android' && /\.pdf$/i.test(path)) {
      // Chrome on Android downloads a PDF instead of showing it, so save it to the
      // cache and hand it to the phone's PDF viewer ("Open with").
      const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system')
      const Sharing = require('expo-sharing') as typeof import('expo-sharing')
      const target = new File(Paths.cache, 'prevelet-record.pdf')
      if (target.exists) target.delete()
      const file = await File.downloadFileAsync(url, target)
      await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf' })
      return true
    }
    await WebBrowser.openBrowserAsync(url)
    return true
  } catch {
    return false
  }
}

/** A stored image as a data: URI (for the PDF appendix), or null. */
export async function storedImageDataUri(path: string, mimeType: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from(BUCKET).download(path)
  if (error || !data) return null
  try {
    // FileReader works on React Native's Blob and the browser's alike.
    const url = await new Promise<string>((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(String(r.result ?? ''))
      r.onerror = () => reject(r.error)
      r.readAsDataURL(data)
    })
    const b64 = url.split(',')[1]
    return b64 ? `data:${mimeType};base64,${b64}` : null
  } catch {
    return null
  }
}
