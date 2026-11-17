import type { BraceletUpdatePayload, Activity, Location } from '../types/database'

interface SimulatorConfig {
  patientId: string
  baseHeartRate?: number
  activityPattern?: 'normal' | 'sedentary' | 'active'
  simulateFall?: boolean
  simulateAbnormalVitals?: boolean
}

/**
 * Generates realistic bracelet data for testing purposes.
 * This simulates what a real bracelet device would send.
 */
export function generateBraceletReading(config: SimulatorConfig): BraceletUpdatePayload {
  const {
    patientId,
    baseHeartRate = 72,
    activityPattern = 'normal',
    simulateFall = false,
    simulateAbnormalVitals = false,
  } = config

  // Generate heart rate with natural variation
  let heartRate = baseHeartRate + Math.floor(Math.random() * 10 - 5)

  if (simulateAbnormalVitals) {
    // Randomly choose high or low abnormal
    heartRate = Math.random() > 0.5
      ? Math.floor(Math.random() * 30 + 120) // High: 120-150
      : Math.floor(Math.random() * 15 + 35)  // Low: 35-50
  }

  // Generate activity based on pattern
  const activityOptions: Activity[] = ['moving', 'idle', 'sleeping']
  let activity: Activity

  const hour = new Date().getHours()
  const isNightTime = hour >= 22 || hour < 6

  if (isNightTime) {
    activity = Math.random() > 0.2 ? 'sleeping' : 'idle'
  } else if (activityPattern === 'sedentary') {
    activity = Math.random() > 0.3 ? 'idle' : 'moving'
  } else if (activityPattern === 'active') {
    activity = Math.random() > 0.3 ? 'moving' : 'idle'
  } else {
    activity = activityOptions[Math.floor(Math.random() * 2)] // moving or idle
  }

  // Generate body temperature
  let bodyTemperature = 36.5 + Math.random() * 0.6 // Normal: 36.5-37.1

  if (simulateAbnormalVitals) {
    bodyTemperature = Math.random() > 0.5
      ? 38 + Math.random() * 2 // Fever: 38-40
      : 34.5 + Math.random() * 0.5 // Low: 34.5-35
  }

  // Location - mostly home during day, always home at night
  const location: Location = isNightTime
    ? 'home'
    : Math.random() > 0.9
    ? 'outside'
    : 'home'

  // Blood pressure (mmHg)
  let systolic = 110 + Math.floor(Math.random() * 20) // 110-130
  let diastolic = 70 + Math.floor(Math.random() * 15) // 70-85
  if (simulateAbnormalVitals) {
    if (Math.random() > 0.5) { systolic = 165 + Math.floor(Math.random() * 25); diastolic = 100 + Math.floor(Math.random() * 22) } // high
    else { systolic = 82 + Math.floor(Math.random() * 8); diastolic = 50 + Math.floor(Math.random() * 8) } // low
  }

  // Blood oxygen (%)
  let spo2 = 96 + Math.floor(Math.random() * 4) // 96-99
  if (simulateAbnormalVitals && Math.random() > 0.5) spo2 = 86 + Math.floor(Math.random() * 6) // 86-91

  // Last sleep session (minutes) — realistic nightly total
  const sleep_minutes = 330 + Math.floor(Math.random() * 150) // ~5.5–8h

  return {
    patient_id: patientId,
    timestamp: new Date().toISOString(),
    heart_rate: heartRate,
    activity,
    fall_detected: simulateFall,
    body_temperature: Math.round(bodyTemperature * 10) / 10,
    location,
    systolic,
    diastolic,
    spo2,
    sleep_minutes,
  }
}

/**
 * Simulates a series of readings over time
 */
export function generateReadingSeries(
  patientId: string,
  count: number = 10,
  intervalMinutes: number = 30
): BraceletUpdatePayload[] {
  const readings: BraceletUpdatePayload[] = []
  const now = Date.now()

  for (let i = count - 1; i >= 0; i--) {
    const timestamp = new Date(now - i * intervalMinutes * 60 * 1000)
    const reading = generateBraceletReading({ patientId })
    reading.timestamp = timestamp.toISOString()
    readings.push(reading)
  }

  return readings
}

/**
 * Send simulated reading to the API
 */
export async function sendSimulatedReading(
  apiUrl: string,
  patientId: string,
  options?: Partial<SimulatorConfig>
): Promise<void> {
  const reading = generateBraceletReading({
    patientId,
    ...options,
  })

  console.log('Sending reading:', JSON.stringify(reading, null, 2))

  const response = await fetch(`${apiUrl}/api/bracelet/update`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(reading),
  })

  const result = await response.json()
  console.log('Response:', result)
}
