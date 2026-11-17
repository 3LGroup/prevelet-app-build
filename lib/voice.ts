/**
 * Voice guidance (text-to-speech) via expo-speech.
 * Honors the user's "voice guidance" accessibility setting and language.
 */
import * as Speech from 'expo-speech'
import { useSettingsStore } from '../stores/settingsStore'

export function speak(text: string, opts?: { force?: boolean }) {
  const { voiceGuidance, language } = useSettingsStore.getState()
  if (!voiceGuidance && !opts?.force) return
  try {
    Speech.stop()
    Speech.speak(text, { language: language === 'ar' ? 'ar' : 'en-US', rate: 0.95 })
  } catch {
    /* TTS unavailable on this platform/build */
  }
}

export function stopSpeaking() {
  try { Speech.stop() } catch {}
}
