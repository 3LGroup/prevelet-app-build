/**
 * The measurements a person can see, shared by the Home tiles and the All vitals
 * screen so the two can't disagree on a name, an icon or what is an estimate.
 */
import { Ionicons } from '@expo/vector-icons'

export type VitalKey = 'hr' | 'bp' | 'spo2' | 'temp' | 'sleep' | 'activity' | 'glucose'
export const VITAL_KEYS: VitalKey[] = ['hr', 'bp', 'spo2', 'temp', 'sleep', 'activity', 'glucose']

export const VITAL_LABEL: Record<VitalKey, string> = {
  hr: 'ind.vitalHeartRate', bp: 'ind.vitalBloodPressure', spo2: 'ind.vitalOxygen', temp: 'ind.vitalTemperature',
  sleep: 'ind.vitalSleep', activity: 'ind.vitalActivity', glucose: 'ind.vitalGlucose',
}

export const VITAL_ICON: Record<VitalKey, keyof typeof Ionicons.glyphMap> = {
  hr: 'heart', bp: 'pulse', spo2: 'water', temp: 'thermometer', sleep: 'moon', activity: 'walk', glucose: 'eyedrop',
}

/** Measures that the bracelet ESTIMATES (File 06 §1). */
export const ESTIMATED_VITALS: VitalKey[] = ['bp', 'spo2', 'temp']
