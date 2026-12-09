/**
 * Band readings the server could not take yet, kept on the phone and sent later (1 Dec 2026: the
 * office server was unreachable and the readings of that morning were lost).
 *
 * A row is queued only when the failure is transient (isTransientError): the server unreachable or
 * answering with something other than the database. The queue is sent again after the next save
 * that works, when the band connects, and when the app comes back to the screen. Queued rows are
 * history by then: they are stored and charted, and raise nothing as if happening now.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { supabase } from './supabase'
import { isTransientError } from './bands/history'

const KEY = 'prevelet.readingQueue.v1'
/** About a week of a band's readings; the oldest go first when it is full. */
const MAX_ROWS = 5000
const CHUNK = 200

type Row = Record<string, unknown> & { patient_id: string; timestamp: string }

let flushing: Promise<number> | null = null

async function load(): Promise<Row[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY)
    const rows = raw ? JSON.parse(raw) : []
    return Array.isArray(rows) ? rows : []
  } catch {
    return []
  }
}

async function save(rows: Row[]): Promise<void> {
  try {
    if (rows.length) await AsyncStorage.setItem(KEY, JSON.stringify(rows.slice(-MAX_ROWS)))
    else await AsyncStorage.removeItem(KEY)
  } catch { /* storage full or unavailable: the rows are lost, as before the queue */ }
}

/** Keep rows for later. */
export async function enqueueReadings(rows: Row[]): Promise<void> {
  if (!rows.length) return
  const queued = await load()
  await save([...queued, ...rows])
}

/** Forget everything queued (the account was deleted: there is nowhere to send it). */
export async function clearReadingQueue(): Promise<void> {
  await save([])
}

export async function queuedReadingCount(): Promise<number> {
  return (await load()).length
}

/**
 * Send what is queued, oldest first, a chunk at a time. Stops at the first transient failure (the
 * server is still away) and keeps the rest; a chunk the database refuses is dropped (retrying
 * can't fix it). Resolves to the number of rows sent. One flush at a time.
 */
export function flushReadingQueue(): Promise<number> {
  if (flushing) return flushing
  flushing = (async () => {
    let rows = await load()
    let sent = 0
    while (rows.length) {
      const chunk = rows.slice(0, CHUNK)
      const { error } = await supabase.from('bracelet_readings').insert(chunk)
      if (error && isTransientError(error)) break
      if (error) console.warn('[readingQueue] dropped rows the database refused:', error.message)
      else sent += chunk.length
      rows = rows.slice(chunk.length)
      await save(rows)
    }
    return sent
  })().finally(() => { flushing = null })
  return flushing
}
