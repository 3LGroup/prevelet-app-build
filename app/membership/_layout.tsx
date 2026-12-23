import { Stack } from 'expo-router'

// Free year → covered. A fade, like the bracelet step before it: one flow, no back swipe.
export default function MembershipLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'fade', gestureEnabled: false }} />
}
