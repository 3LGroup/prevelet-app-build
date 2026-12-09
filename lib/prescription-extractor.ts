import * as ImagePicker from 'expo-image-picker'
import { Platform } from 'react-native'
import type { MedicationFrequency } from '../types/database'

export interface ExtractedMedication {
  name: string
  dosage: string | null
  frequency: MedicationFrequency | null
  times: string[]
  notes: string | null
  is_critical: boolean
}

interface ExtractionResult {
  success: boolean
  medications: ExtractedMedication[]
  error?: string
  rawText?: string // Include raw OCR text for debugging/manual review
}

// On a phone the scan uses the camera only, so only the camera is asked for. The photo library
// needs no permission (the system picker), and Android blocks the storage permissions it would ask.
export async function requestImagePermissions(): Promise<boolean> {
  if (Platform.OS === 'web') {
    return true // Web doesn't need explicit permissions
  }

  const { status } = await ImagePicker.requestCameraPermissionsAsync()
  return status === 'granted'
}

// Pick image from camera or library
export async function pickImage(useCamera: boolean = false): Promise<string | null> {
  try {
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.8,
      base64: true,
    }

    let result: ImagePicker.ImagePickerResult

    if (useCamera) {
      result = await ImagePicker.launchCameraAsync(options)
    } else {
      result = await ImagePicker.launchImageLibraryAsync(options)
    }

    if (result.canceled || !result.assets?.[0]) {
      return null
    }

    return result.assets[0].base64 || null
  } catch (error) {
    console.error('Error picking image:', error)
    return null
  }
}

// Extract text from image using Tesseract.js (Web only)
async function extractTextWithTesseract(base64Image: string): Promise<string> {
  if (Platform.OS !== 'web') {
    throw new Error('OCR scanning is currently only available on web. Please enter medication details manually.')
  }

  // Dynamically import Tesseract.js (only works on web)
  const Tesseract = await import('tesseract.js')

  const imageDataUrl = `data:image/jpeg;base64,${base64Image}`

  const result = await Tesseract.recognize(imageDataUrl, 'eng', {
    logger: (m) => {
      if (m.status === 'recognizing text') {
        console.log(`OCR Progress: ${Math.round(m.progress * 100)}%`)
      }
    },
  })

  return result.data.text
}

// Parse OCR text to extract medication info using simple heuristics
function parseMedicationText(text: string): ExtractedMedication[] {
  const medications: ExtractedMedication[] = []
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)

  // Common medication patterns
  const dosagePattern = /(\d+\.?\d*)\s*(mg|ml|mcg|g|iu|units?|tablets?|caps?|capsules?)/i
  const frequencyPatterns: { pattern: RegExp; value: MedicationFrequency }[] = [
    { pattern: /once\s*(a\s*)?daily|od|qd|daily/i, value: 'once_daily' },
    { pattern: /twice\s*(a\s*)?daily|bd|bid|b\.i\.d/i, value: 'twice_daily' },
    { pattern: /three\s*times?\s*(a\s*)?daily|tid|tds|t\.i\.d/i, value: 'three_times_daily' },
    { pattern: /as\s*needed|prn|p\.r\.n/i, value: 'as_needed' },
  ]
  const timePattern = /(\d{1,2}):?(\d{2})?\s*(am|pm)?/gi

  // Critical medication keywords
  const criticalKeywords = [
    'warfarin', 'coumadin', 'heparin', 'insulin', 'metformin',
    'lisinopril', 'amlodipine', 'metoprolol', 'atenolol', 'losartan',
    'digoxin', 'amiodarone', 'nitroglycerin', 'aspirin', 'clopidogrel',
    'antibiotic', 'amoxicillin', 'azithromycin', 'ciprofloxacin',
    'blood pressure', 'heart', 'diabetes', 'blood thinner'
  ]

  // Try to identify medication entries
  // Common formats: "MedicationName 500mg twice daily"
  let currentMed: Partial<ExtractedMedication> | null = null

  for (const line of lines) {
    // Skip very short lines or obvious non-medication lines
    if (line.length < 3) continue
    if (/^(dr\.|doctor|patient|date|rx|pharmacy|address|phone|refill)/i.test(line)) continue

    // Check if this line starts a new medication (usually starts with a capital letter or contains dosage)
    const hasDosage = dosagePattern.test(line)
    const startsWithCaps = /^[A-Z]/.test(line)

    if (hasDosage || (startsWithCaps && line.length > 3)) {
      // Save previous medication if exists
      if (currentMed?.name) {
        medications.push({
          name: currentMed.name,
          dosage: currentMed.dosage || null,
          frequency: currentMed.frequency || null,
          times: currentMed.times || [],
          notes: currentMed.notes || null,
          is_critical: currentMed.is_critical || false,
        })
      }

      // Start new medication
      currentMed = { times: [] }

      // Extract dosage
      const dosageMatch = line.match(dosagePattern)
      if (dosageMatch) {
        currentMed.dosage = dosageMatch[0]
        // Name is usually before the dosage
        const nameEndIndex = line.indexOf(dosageMatch[0])
        if (nameEndIndex > 0) {
          currentMed.name = line.substring(0, nameEndIndex).trim()
        }
      } else {
        // No dosage found, use the whole line as name (clean it up)
        currentMed.name = line.replace(/[^\w\s-]/g, '').trim()
      }

      // Extract frequency
      for (const { pattern, value } of frequencyPatterns) {
        if (pattern.test(line)) {
          currentMed.frequency = value
          break
        }
      }

      // Extract times
      const times: string[] = []
      let timeMatch
      while ((timeMatch = timePattern.exec(line)) !== null) {
        let hour = parseInt(timeMatch[1])
        const minutes = timeMatch[2] || '00'
        const ampm = timeMatch[3]?.toLowerCase()

        if (ampm === 'pm' && hour < 12) hour += 12
        if (ampm === 'am' && hour === 12) hour = 0

        times.push(`${hour.toString().padStart(2, '0')}:${minutes}`)
      }
      if (times.length > 0) {
        currentMed.times = times
      }

      // Check if critical
      const lowerLine = line.toLowerCase()
      currentMed.is_critical = criticalKeywords.some(kw => lowerLine.includes(kw))
    } else if (currentMed) {
      // This might be additional info for current medication
      const lowerLine = line.toLowerCase()

      // Check for frequency in this line
      if (!currentMed.frequency) {
        for (const { pattern, value } of frequencyPatterns) {
          if (pattern.test(line)) {
            currentMed.frequency = value
            break
          }
        }
      }

      // Check for notes (take with food, before meals, etc.)
      if (/with\s*(food|meal|water)|before\s*(meal|food|bed)|after\s*(meal|food)|empty\s*stomach/i.test(line)) {
        currentMed.notes = (currentMed.notes ? currentMed.notes + '. ' : '') + line
      }

      // Check for critical keywords
      if (!currentMed.is_critical) {
        currentMed.is_critical = criticalKeywords.some(kw => lowerLine.includes(kw))
      }
    }
  }

  // Don't forget the last medication
  if (currentMed?.name) {
    medications.push({
      name: currentMed.name,
      dosage: currentMed.dosage || null,
      frequency: currentMed.frequency || null,
      times: currentMed.times || [],
      notes: currentMed.notes || null,
      is_critical: currentMed.is_critical || false,
    })
  }

  // Filter out invalid entries
  return medications.filter(med =>
    med.name &&
    med.name.length >= 3 &&
    !/^\d+$/.test(med.name) // Not just numbers
  )
}

// Main extraction function
export async function extractMedicationFromImage(
  base64Image: string
): Promise<ExtractionResult> {
  // Check platform
  if (Platform.OS !== 'web') {
    return {
      success: false,
      medications: [],
      error: 'Prescription scanning is currently only available on web. Please enter medication details manually on mobile.',
    }
  }

  try {
    // Step 1: Extract text using Tesseract OCR
    console.log('Starting OCR extraction...')
    const rawText = await extractTextWithTesseract(base64Image)

    if (!rawText || rawText.trim().length < 10) {
      return {
        success: false,
        medications: [],
        error: 'Could not read text from image. Please try a clearer photo or enter details manually.',
        rawText,
      }
    }

    console.log('OCR Text extracted:', rawText)

    // Step 2: Parse the text to extract medication info
    const medications = parseMedicationText(rawText)

    if (medications.length === 0) {
      return {
        success: false,
        medications: [],
        error: 'Could not identify medications in the image. The text was extracted but no medication patterns were found. Please enter details manually.',
        rawText,
      }
    }

    return {
      success: true,
      medications,
      rawText,
    }
  } catch (error: any) {
    console.error('Prescription extraction error:', error)
    return {
      success: false,
      medications: [],
      error: error.message || 'Failed to process image. Please try again or enter details manually.',
    }
  }
}

function validateFrequency(freq: any): MedicationFrequency | null {
  const validFrequencies: MedicationFrequency[] = [
    'once_daily',
    'twice_daily',
    'three_times_daily',
    'as_needed',
  ]
  return validFrequencies.includes(freq) ? freq : null
}
