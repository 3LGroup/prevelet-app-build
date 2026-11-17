import { Redirect } from 'expo-router'
import { useAuthStore } from '../stores/authStore'
import { BrandSplash } from '../components/brand/BrandSplash'
import { useActiveRole } from '../lib/role'
import { needsPhoneVerification } from '../lib/phone'

// Check if patient has completed their profile setup
// Required fields: date_of_birth, mobility_status, cognitive_status
const isPatientSetupComplete = (patient: any): boolean => {
  if (!patient) return false
  return !!(patient.date_of_birth && patient.mobility_status && patient.cognitive_status)
}

export default function Index() {
  const { user, profile, patient, isLoading, isInitialized } = useAuthStore()
  const role = useActiveRole()

  // Show loading while initializing
  if (!isInitialized || isLoading) return <BrandSplash />

  // Not logged in — Welcome first
  if (!user) {
    return <Redirect href="/(auth)/welcome" />
  }

  // Logged in but no role - verify the phone first (when switched on), then onboarding
  if (!profile?.role) {
    return <Redirect href={needsPhoneVerification(user, profile) ? ('/onboarding/phone' as any) : '/onboarding'} />
  }

  // Redirect based on role
  if (role === 'patient') {
    // If patient hasn't completed setup, redirect to setup
    if (!isPatientSetupComplete(patient)) {
      return <Redirect href="/onboarding/patient-setup" />
    }
    return <Redirect href="/(patient)" />
  }

  return <Redirect href="/(caregiver)" />
}

