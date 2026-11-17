import { Stack } from 'expo-router'

// Connect → Connected. A fade, not a slide: the second screen is the first
// one's resolution, not a new place.
export default function BraceletLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'fade' }} />
}
