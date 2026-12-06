import { Stack } from 'expo-router'

// Activate → Activated. A fade, like the bracelet step before it: one flow, no back swipe
// out of a required step.
export default function MembershipLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'fade', gestureEnabled: false }} />
}
