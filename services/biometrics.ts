/**
 * Biometrics Service - Stub for web
 * Native biometric features require expo-local-authentication
 */
import { Platform } from 'react-native'

export type BiometricType = 'fingerprint' | 'facial' | 'iris' | 'none'

export interface BiometricCapability {
  isAvailable: boolean
  biometricType: BiometricType
  isEnrolled: boolean
}

class BiometricsService {
  async checkBiometricCapability(): Promise<BiometricCapability> {
    return { isAvailable: false, biometricType: 'none', isEnrolled: false }
  }

  getBiometricName(type: BiometricType): string {
    return 'Biometrics'
  }

  async authenticate(promptMessage?: string): Promise<boolean> {
    return false
  }

  async enableBiometrics(userId: string): Promise<boolean> {
    console.log('Biometrics not available on web')
    return false
  }

  async disableBiometrics(): Promise<void> {}

  async isBiometricEnabled(): Promise<boolean> {
    return false
  }

  async getBiometricUserId(): Promise<string | null> {
    return null
  }

  async attemptBiometricLogin(): Promise<string | null> {
    return null
  }
}

export const biometricsService = new BiometricsService()
export default biometricsService
