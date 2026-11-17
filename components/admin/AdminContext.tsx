import React, { createContext, useContext, useMemo, useState } from 'react'
import { Platform } from 'react-native'
import { lastDays, type DateRange } from '../../lib/admin/kpi'
import { useAuthStore } from '../../stores/authStore'

export type RangePreset = 7 | 30 | 90 | 'custom'

interface AdminFilters {
  preset: RangePreset
  range: DateRange
  includeTest: boolean
  setPreset: (days: 7 | 30 | 90) => void
  setCustom: (range: DateRange) => void
  setIncludeTest: (on: boolean) => void
}

const Context = createContext<AdminFilters | null>(null)

/** Signed in as the demo admin. The limit itself is enforced by the database. */
export const DemoViewerContext = createContext(false)
export const useDemoViewer = () => useContext(DemoViewerContext)

/**
 * Signing out restarts the app's navigation, which lands on Welcome. That suits the
 * phone apps; on the website, staff go back to the portal's own sign-in.
 */
export function useAdminSignOut() {
  const signOut = useAuthStore((s) => s.signOut)
  return async () => {
    await signOut()
    if (Platform.OS === 'web') window.location.assign('/admin')
  }
}

/** A convenience to remember per browser: the portal renders fine without it. */
const KEY = 'prevelet.admin.filters'
function readSaved(): { preset: RangePreset; custom?: DateRange; includeTest: boolean } {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (saved && [7, 30, 90, 'custom'].includes(saved.preset)) return saved
  } catch { /* private window or blocked storage */ }
  return { preset: 30, includeTest: false }
}
function save(preset: RangePreset, custom: DateRange | undefined, includeTest: boolean) {
  try { localStorage.setItem(KEY, JSON.stringify({ preset, custom, includeTest })) } catch { /* as above */ }
}

/** The date range and test-account switch, shared by every section. */
export function AdminFiltersProvider({ children }: { children: React.ReactNode }) {
  const [initial] = useState(readSaved)
  const [preset, setPresetState] = useState<RangePreset>(initial.preset === 'custom' && !initial.custom ? 30 : initial.preset)
  const [custom, setCustomState] = useState<DateRange | undefined>(initial.custom)
  const [includeTest, setTest] = useState(initial.includeTest)

  const value = useMemo<AdminFilters>(() => ({
    preset,
    range: preset === 'custom' && custom ? custom : lastDays(preset === 'custom' ? 30 : preset),
    includeTest,
    setPreset: (days) => { setPresetState(days); save(days, custom, includeTest) },
    setCustom: (range) => { setCustomState(range); setPresetState('custom'); save('custom', range, includeTest) },
    setIncludeTest: (on) => { setTest(on); save(preset, custom, on) },
  }), [preset, custom, includeTest])

  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useAdminFilters(): AdminFilters {
  const value = useContext(Context)
  if (!value) throw new Error('useAdminFilters needs AdminFiltersProvider')
  return value
}
