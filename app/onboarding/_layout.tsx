import { Stack } from 'expo-router'

export default function OnboardingLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="phone" />
      <Stack.Screen name="index" />
      <Stack.Screen name="patient-setup" />
      <Stack.Screen name="plan" />
    </Stack>
  )
}
