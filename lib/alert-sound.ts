import { Platform } from 'react-native'

/**
 * Alert sound utility for playing notification sounds
 * Works on both web and mobile platforms
 */

// Web Audio context for playing sounds
let audioContext: AudioContext | null = null

// Initialize audio context on first user interaction (required by browsers)
export function initAudioContext() {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && !audioContext) {
    audioContext = new (window.AudioContext || (window as any).webkitAudioContext)()
  }
}

/**
 * Play an alert sound based on severity
 * HIGH: Urgent alarm tone
 * MEDIUM: Warning tone
 * LOW: Simple notification
 */
export async function playAlertSound(severity: 'high' | 'medium' | 'low' = 'medium') {
  if (Platform.OS === 'web') {
    await playWebAlertSound(severity)
  } else {
    // For mobile, we would use expo-av but keeping it simple for now
    // The vibration in HelpModal handles mobile feedback
    console.log(`[AlertSound] Would play ${severity} alert sound on mobile`)
  }
}

/**
 * Play alert sound on web using Web Audio API
 * Creates synthesized tones without needing audio files
 */
async function playWebAlertSound(severity: 'high' | 'medium' | 'low') {
  if (typeof window === 'undefined') return

  try {
    // Initialize audio context if needed
    if (!audioContext) {
      audioContext = new (window.AudioContext || (window as any).webkitAudioContext)()
    }

    // Resume if suspended (browser autoplay policy)
    if (audioContext.state === 'suspended') {
      await audioContext.resume()
    }

    const now = audioContext.currentTime

    if (severity === 'high') {
      // Urgent alarm: Two-tone alternating siren
      await playUrgentAlarm(audioContext, now)
    } else if (severity === 'medium') {
      // Warning: Double beep
      await playWarningTone(audioContext, now)
    } else {
      // Low: Simple notification ping
      await playNotificationPing(audioContext, now)
    }
  } catch (error) {
    console.error('[AlertSound] Failed to play sound:', error)
  }
}

/**
 * Urgent alarm for HIGH severity alerts
 * Two-tone alternating pattern like an emergency siren
 */
function playUrgentAlarm(ctx: AudioContext, startTime: number): Promise<void> {
  return new Promise((resolve) => {
    const gainNode = ctx.createGain()
    gainNode.connect(ctx.destination)
    gainNode.gain.setValueAtTime(0.3, startTime)

    // Play alternating high-low tones
    for (let i = 0; i < 3; i++) {
      const osc1 = ctx.createOscillator()
      osc1.type = 'square'
      osc1.frequency.setValueAtTime(880, startTime + i * 0.4) // High A
      osc1.connect(gainNode)
      osc1.start(startTime + i * 0.4)
      osc1.stop(startTime + i * 0.4 + 0.15)

      const osc2 = ctx.createOscillator()
      osc2.type = 'square'
      osc2.frequency.setValueAtTime(587, startTime + i * 0.4 + 0.2) // D
      osc2.connect(gainNode)
      osc2.start(startTime + i * 0.4 + 0.2)
      osc2.stop(startTime + i * 0.4 + 0.35)
    }

    // Fade out
    gainNode.gain.setValueAtTime(0.3, startTime + 1.1)
    gainNode.gain.exponentialRampToValueAtTime(0.01, startTime + 1.3)

    setTimeout(resolve, 1400)
  })
}

/**
 * Warning tone for MEDIUM severity alerts
 * Double beep pattern
 */
function playWarningTone(ctx: AudioContext, startTime: number): Promise<void> {
  return new Promise((resolve) => {
    const gainNode = ctx.createGain()
    gainNode.connect(ctx.destination)
    gainNode.gain.setValueAtTime(0.25, startTime)

    // Double beep
    for (let i = 0; i < 2; i++) {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(740, startTime + i * 0.25) // F#
      osc.connect(gainNode)
      osc.start(startTime + i * 0.25)
      osc.stop(startTime + i * 0.25 + 0.15)
    }

    gainNode.gain.setValueAtTime(0.25, startTime + 0.4)
    gainNode.gain.exponentialRampToValueAtTime(0.01, startTime + 0.5)

    setTimeout(resolve, 600)
  })
}

/**
 * Simple notification ping for LOW severity
 */
function playNotificationPing(ctx: AudioContext, startTime: number): Promise<void> {
  return new Promise((resolve) => {
    const gainNode = ctx.createGain()
    gainNode.connect(ctx.destination)
    gainNode.gain.setValueAtTime(0.2, startTime)
    gainNode.gain.exponentialRampToValueAtTime(0.01, startTime + 0.3)

    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(1047, startTime) // High C
    osc.connect(gainNode)
    osc.start(startTime)
    osc.stop(startTime + 0.2)

    setTimeout(resolve, 300)
  })
}

export default { playAlertSound, initAudioContext }
