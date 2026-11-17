import React, { useEffect } from 'react'
import { Platform } from 'react-native'
import { Slot } from 'expo-router'
import { AdminFiltersProvider } from '../../components/admin/AdminContext'
import { AdminGate } from '../../components/admin/AdminGate'
import { AdminShell } from '../../components/admin/AdminShell'
import { theme } from '../../lib/theme'

/**
 * Install details for Add to Home Screen, for these pages only: the people using
 * the app itself shouldn't be offered the admin portal. The service worker caches
 * the app's own files, never data (public/admin/sw.js).
 */
function usePwa() {
  useEffect(() => {
    if (Platform.OS !== 'web') return
    const added: HTMLElement[] = []
    const add = (tag: string, attrs: Record<string, string>) => {
      const el = document.createElement(tag)
      Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v))
      document.head.appendChild(el)
      added.push(el)
    }
    add('link', { rel: 'manifest', href: '/admin/manifest.webmanifest' })
    add('link', { rel: 'apple-touch-icon', href: '/admin/apple-touch-icon.png' })
    add('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' })
    add('meta', { name: 'mobile-web-app-capable', content: 'yes' })
    add('meta', { name: 'apple-mobile-web-app-title', content: 'Prevelet Admin' })
    add('meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'default' })
    add('meta', { name: 'theme-color', content: theme.surface.solid })

    // Reach under the notch and home bar; the shell pads by the safe area.
    const viewport = document.querySelector('meta[name="viewport"]')
    const before = viewport?.getAttribute('content') ?? null
    viewport?.setAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=cover')

    if (!__DEV__ && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/admin/sw.js', { scope: '/admin' }).catch(() => {})
    }
    return () => {
      added.forEach((el) => el.remove())
      if (viewport && before) viewport.setAttribute('content', before)
    }
  }, [])
}

/** A website for staff. In the phone apps it opens only as the demo (components/auth/DemoAccess). */
export default function AdminLayout() {
  usePwa()
  return (
    <AdminGate>
      <AdminFiltersProvider>
        <AdminShell>
          <Slot />
        </AdminShell>
      </AdminFiltersProvider>
    </AdminGate>
  )
}
