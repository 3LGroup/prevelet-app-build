import { Stack } from 'expo-router'

export default function AuthLayout() {
  return (
    // The native stack's own push animation between welcome, sign-in and
    // sign-up: iOS's slide, with the interactive back-swipe.
    <Stack screenOptions={{ headerShown: false, animation: 'default', gestureEnabled: true }}>
      <Stack.Screen name="welcome" />
      <Stack.Screen name="login" />
      <Stack.Screen name="signup" />
    </Stack>
  )
}
