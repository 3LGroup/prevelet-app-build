import { router, type Href } from 'expo-router'

/**
 * Back, or — when there is nothing to go back to (a web refresh, a deep link,
 * the end of onboarding) — the fallback. `/` lets app/index.tsx pick the home
 * for the signed-in role.
 */
export function goBack(fallback: Href = '/') {
  if (router.canGoBack()) router.back()
  else router.replace(fallback)
}
