import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * One portal request. A failed refresh keeps the last good numbers on screen
 * with the time they were fetched, so a network blip never blanks a dashboard
 * or passes old numbers off as new. A slower older request can't overwrite a
 * newer one, and timed refreshes wait while the tab is in the background.
 */
export function useAdminQuery<T>(load: () => Promise<T>, key: string, refreshMs?: number) {
  const [data, setData] = useState<T | null>(null)
  const [dataKey, setDataKey] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const latest = useRef(0)
  const loadRef = useRef(load)
  loadRef.current = load

  const refresh = useCallback(async () => {
    const id = ++latest.current
    setLoading(true)
    try {
      const result = await loadRef.current()
      if (id !== latest.current) return
      setData(result)
      setDataKey(key)
      setFailed(false)
      setUpdatedAt(new Date())
    } catch {
      if (id === latest.current) setFailed(true)
    } finally {
      if (id === latest.current) setLoading(false)
    }
  }, [key])

  useEffect(() => { refresh() }, [refresh])

  useEffect(() => {
    if (!refreshMs) return
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') refresh()
    }, refreshMs)
    return () => clearInterval(timer)
  }, [refresh, refreshMs])

  // Numbers from another filter are not an answer to this one: when a change of
  // range or filter fails, say so instead of showing the old range's figures.
  const current = dataKey === key ? data : null
  return { data: current, loading, failed, updatedAt, refresh }
}
