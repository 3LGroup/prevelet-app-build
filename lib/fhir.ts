/**
 * Interoperability — map Prevelet data to HL7 FHIR R4 (and a basic HL7 v2 ORU).
 * Enables exporting/exchanging a patient's record with external EHR/EMR systems.
 */
import type { Profile, Patient, BraceletReading, GlucoseReading } from '../types/database'

const ts = (d?: string | null) => d || new Date().toISOString()

function obs(patientRef: string, code: string, display: string, value: number, unit: string, when: string) {
  return {
    resource: {
      resourceType: 'Observation',
      status: 'final',
      category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'vital-signs' }] }],
      code: { coding: [{ system: 'http://loinc.org', code, display }], text: display },
      subject: { reference: patientRef },
      effectiveDateTime: when,
      valueQuantity: { value, unit, system: 'http://unitsofmeasure.org', code: unit },
    },
  }
}

/** Build a FHIR R4 Bundle (Patient + Observations) for export/interchange. */
export function toFhirBundle(
  profile: Profile | null,
  patient: Patient,
  readings: BraceletReading[],
  glucose: GlucoseReading[],
): any {
  const patientId = `Patient/${patient.id}`
  const entries: any[] = [{
    resource: {
      resourceType: 'Patient',
      id: patient.id,
      name: profile?.name ? [{ text: profile.name }] : undefined,
      telecom: profile?.email ? [{ system: 'email', value: profile.email }] : undefined,
      birthDate: patient.date_of_birth || undefined,
    },
  }]

  for (const r of readings) {
    const when = ts(r.timestamp)
    if (r.heart_rate != null) entries.push(obs(patientId, '8867-4', 'Heart rate', r.heart_rate, '/min', when))
    if (r.body_temperature != null) entries.push(obs(patientId, '8310-5', 'Body temperature', r.body_temperature, 'Cel', when))
    if (r.spo2 != null) entries.push(obs(patientId, '59408-5', 'Oxygen saturation', r.spo2, '%', when))
    if (r.steps != null) entries.push(obs(patientId, '55423-8', 'Steps', r.steps, '{steps}', when))
    if (r.systolic != null && r.diastolic != null) {
      entries.push({
        resource: {
          resourceType: 'Observation', status: 'final',
          code: { coding: [{ system: 'http://loinc.org', code: '85354-9', display: 'Blood pressure panel' }] },
          subject: { reference: patientId }, effectiveDateTime: when,
          component: [
            { code: { coding: [{ system: 'http://loinc.org', code: '8480-6', display: 'Systolic' }] }, valueQuantity: { value: r.systolic, unit: 'mm[Hg]' } },
            { code: { coding: [{ system: 'http://loinc.org', code: '8462-4', display: 'Diastolic' }] }, valueQuantity: { value: r.diastolic, unit: 'mm[Hg]' } },
          ],
        },
      })
    }
  }
  for (const g of glucose) {
    entries.push(obs(patientId, '15074-8', 'Glucose in blood', g.value_mgdl, 'mg/dL', ts(g.measured_at)))
  }

  return { resourceType: 'Bundle', type: 'collection', timestamp: new Date().toISOString(), entry: entries }
}

/**
 * Minimal HL7 v2.5 ORU^R01 (observation result) for the latest vitals — a simple
 * representation for legacy HL7 v2 interfaces.
 */
export function toHL7v2ORU(profile: Profile | null, patient: Patient, reading: BraceletReading | null): string {
  const now = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
  const name = (profile?.name || 'UNKNOWN').toUpperCase().replace(/\s+/g, '^')
  const seg: string[] = []
  seg.push(`MSH|^~\\&|AIMURA|AIMURA|EHR|EHR|${now}||ORU^R01|${patient.id.slice(0, 8)}|P|2.5`)
  seg.push(`PID|1||${patient.id}||${name}||${(patient.date_of_birth || '').replace(/-/g, '')}`)
  let n = 1
  const obx = (type: string, code: string, label: string, val: string | number, unit: string) =>
    seg.push(`OBX|${n++}|${type}|${code}^${label}^LN||${val}|${unit}|||||F`)
  if (reading?.heart_rate != null) obx('NM', '8867-4', 'Heart rate', reading.heart_rate, '/min')
  if (reading?.body_temperature != null) obx('NM', '8310-5', 'Body temperature', reading.body_temperature, 'Cel')
  if (reading?.spo2 != null) obx('NM', '59408-5', 'SpO2', reading.spo2, '%')
  if (reading?.systolic != null) obx('NM', '8480-6', 'Systolic BP', reading.systolic, 'mm[Hg]')
  if (reading?.diastolic != null) obx('NM', '8462-4', 'Diastolic BP', reading.diastolic, 'mm[Hg]')
  return seg.join('\n')
}
