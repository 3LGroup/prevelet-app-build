export { notificationService } from './notifications'
export { biometricsService } from './biometrics'
// Note: offlineSyncService uses NetInfo which has web compatibility issues
// Import directly on native: import { offlineSyncService } from '../services/offlineSync'

export type { PushNotificationState } from './notifications'
export type { BiometricType, BiometricCapability } from './biometrics'
