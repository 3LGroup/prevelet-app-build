// Aimura Database Types
// These types match the ACTUAL Supabase schema (base + all migrations)
// Last updated: 2026-01-21

// ============================================
// ENUMS / TYPE ALIASES
// ============================================

export type UserRole = 'patient' | 'caregiver'
/**
 * Founder's addendum A1, item 13 (6 Dec 2026): four choices, stable codes INDEPENDENT (walks),
 * WALKING_AID, WHEELCHAIR, BEDBOUND. `assisted_legacy` is the old "I need assistance getting
 * around" answer, which was stored as 'wheelchair': never a wheelchair, never offered, shown as
 * not set so the person chooses again (the original stays in health_profile_changes).
 */
export type MobilityStatus = 'walks' | 'walking_aid' | 'wheelchair' | 'bedbound' | 'assisted_legacy'
/** 'severe' = "Significant difficulty" (17 Nov 2026); check with hasMemoryDifficulty(). */
export type CognitiveStatus = 'normal' | 'impaired' | 'severe'
// Legacy risk tier - kept for backward compatibility during migration
export type RiskTier = 'low' | 'medium' | 'high'
// New monitoring tier system: 1=Weekly, 2=Every 48hrs, 3=Daily
export type MonitoringTier = 1 | 2 | 3
export type PatientState = 'active' | 'admitted'

// Patient event types for dynamic scoring
export type PatientEventType =
  | 'hospital_admission'
  | 'ed_visit'
  | 'fall_no_injury'
  | 'fall_with_injury'
  | 'caregiver_concern'
  | 'moderate_symptom'

// Bracelet reading values
export type Activity = 'moving' | 'idle' | 'sleeping'
export type Location = 'home' | 'outside'

// Task types and status
export type TaskType = 'medication' | 'food' | 'hydration' | 'toileting' | 'symptom_check' | 'exercise' | 'rest' | 'personal'
export type TaskStatus = 'pending' | 'completed' | 'missed'

// Alert severity
export type AlertSeverity = 'low' | 'medium' | 'high'

// Upload types
export type UploadType = 'photo' | 'medication_change' | 'note'

// Medication frequency - MUST match DB constraint
// Values: 'once_daily', 'twice_daily', 'three_times_daily', 'as_needed'
export type MedicationFrequency = 'once_daily' | 'twice_daily' | 'three_times_daily' | 'as_needed'

// Medication log status
export type MedicationLogStatus = 'taken' | 'skipped' | 'missed' | 'unconfirmed'
export type MedicationDurationType = 'ongoing' | 'temporary' | 'as_needed'
export type MedicationCourseStatus = 'active' | 'completed' | 'stopped' | 'entered_in_error'
export type MedicationInstructions = 'with_food' | 'before_food' | 'after_food' | 'empty_stomach' | 'none'

// Check-in status
export type CheckInStatus = 'pending' | 'completed' | 'missed'

// Check-in response severity
export type ResponseSeverity = 'low' | 'medium' | 'high'

// ============================================
// CORE TABLES
// ============================================

// Profile - extends Supabase auth.users
// email is synced from auth.users for searchability
export interface Profile {
  id: string
  email: string | null
  role: UserRole | null
  name: string | null
  created_at: string
  // Sign-up insurance question (insurer partnerships + risk segmentation)
  insurance_provider?: string | null        // 'none' | 'other' | KSA insurer slug
  insurance_provider_other?: string | null  // free text when provider = 'other'
  /** What the person likes to be called — greetings and event copy use it. */
  preferred_name?: string | null
  avatar_url?: string | null
  language?: 'en' | 'ar' | null
}

// Patient - patient-specific medical data
export type MenstrualStatus = 'MENSTRUATING' | 'MENOPAUSE' | 'OTHER_NO_MENSES'

export interface Patient {
  id: string
  profile_id: string
  date_of_birth: string | null
  gender: string | null
  /** OB_WH01, women only; null = not recorded (never menopause). Monthly Health Review 04.04. */
  menstrual_status?: MenstrualStatus | null
  chronic_illnesses: string[]
  medications: string[] // Legacy field - use medications table instead
  blood_thinner: boolean
  mobility_status: MobilityStatus | null
  cognitive_status: CognitiveStatus | null
  dialysis: boolean
  risk_tier: RiskTier // Legacy - kept for backward compatibility
  state: PatientState
  // Added by migration 004
  next_check_in: string | null
  last_check_in: string | null
  check_in_streak: number
  admission_reason: string | null
  admitted_at: string | null
  // Added by migration - hospitals
  preferred_hospitals: string[]
  // NEW: Monitoring tier system (migration 20260223000000)
  monitoring_tier: MonitoringTier
  caregiver_override: boolean
  caregiver_override_until: string | null
  caregiver_override_by: string | null
  baseline_score: number
  total_score: number
  created_at: string
  // Clinical engine scores (Engineering Clinical Spec)
  clinical_tier_score?: number | null
  readmission_score?: number | null
  news2_score?: number | null // NEWS2 early-warning aggregate (RCP/NHS)
  // Clinical Layer 2 — device access + monitoring cadence tier
  access_method?: AccessMethod | null
  care_tier?: 1 | 2 | 3 | null
  /** Who decides whether a warning is raised. See lib/clinical/aiTriage.ts. */
  alert_mode?: 'algorithmic' | 'ai'
  // Individual experience V1 (migration 20261018000000)
  monitoring_purpose?: 'condition' | 'prevention' | null
  other_conditions?: string[]
  activity_level?: 'low' | 'moderate' | 'active' | null
  sharing_intent?: 'personal' | 'with_caregiver' | null
  /** IANA zone, e.g. 'Asia/Riyadh' — reminders and doses use the patient's local time. */
  timezone?: string | null
  /** Vitals the person chose to hide from Home. Safety checks still run. */
  hidden_vitals?: string[]
  /** Home's lower sections in the person's order (lib/homeSections.ts); null = default. */
  home_sections?: string[] | null
  /** Sleep Planner, 'HH:MM' (patients.sleep_bedtime / sleep_wake_time). */
  sleep_bedtime?: string | null
  sleep_wake_time?: string | null
  // V1 safety (migration 20261019000000)
  /** File 05 §3: fall detection is opt-in. Off → a sensor fall raises nothing. */
  fall_detection_enabled?: boolean
  /** Newest RELIABLE vital — freshness for "Stable" vs "Monitoring unavailable". */
  last_reliable_measurement_at?: string | null
  /** Caregiver places on the plan (base: 1). Enforced when a code is redeemed. */
  caregiver_slots?: number
  /** null = never asked; the glucose card shows on Home only when true. */
  glucose_on_home?: boolean | null
  /** Daily step goal for Activity (17 Nov 2026), 1,000–30,000, default 6,000. */
  step_goal?: number | null
  monthly_review_due_on?: string | null
  ramadan_mode?: RamadanModeState | null
  /** A help request waits this long for one caregiver before the next is asked (5 by default, 20261123010000). */
}

export interface RamadanModeState {
  /** Hijri year the answer applies to. */
  year: number
  offered_at?: string
  fasting?: boolean | null
  dismissed?: boolean
  /** The usual times of each medication whose timing was changed for Ramadan (by medication id). */
  applied?: Record<string, string[]>
  /** When the usual times were put back (or the person chose to keep the Ramadan ones). */
  restored_at?: string
}

export type AccessMethod = 'cgm' | 'apple_watch' | 'vitala_device' | 'aimura_watch' | 'kt17_watch'

// Registered device (maps a physical band / cellular watch to a patient)
export interface Device {
  id: string
  patient_id: string
  band_name: string | null
  serial: string | null
  token: string | null
  imei: string | null
  provider: 'mt4' | 'traxbean' | 'h59' | 'wonlex' | null
  active: boolean
  last_seen_at: string | null
  created_at: string
}
export interface WellbeingEntry { id: string; patient_id: string; score: number; measured_at: string; created_at: string }

// Hospital option (reference data)
export interface HospitalOption {
  id: string
  name: string
  name_ar: string | null
  city: string
  region: string | null
  is_government: boolean
  created_at: string
}

// Bracelet Reading - append-only sensor data
export interface BraceletReading {
  id: string
  patient_id: string
  heart_rate: number | null
  activity: Activity | null
  fall_detected: boolean
  body_temperature: number | null
  location: Location | null
  // Extra records read from the band (nullable; require the bracelet_readings columns
  // battery_pct/steps/distance_m/calories — added via the SQL migration).
  battery_pct?: number | null
  steps?: number | null
  distance_m?: number | null
  calories?: number | null
  stress_level?: number | null
  // Extended vitals (nullable; added via 20260615010000_monitoring_extras.sql)
  systolic?: number | null
  diastolic?: number | null
  spo2?: number | null
  sleep_minutes?: number | null
  timestamp: string
}

// Task - care plan tasks and reminders
export interface Task {
  id: string
  patient_id: string
  type: TaskType
  description: string | null
  due_at: string
  status: TaskStatus
  completed_at: string | null
  created_at: string
  /** 'manual' = someone scheduled it (pushed at its time, V1 #10); 'routine' = the daily template. */
  source?: 'manual' | 'routine' | null
}

// Alert - system-generated alerts
// Alert lifecycle state (two-stage fall verification)
export type AlertState = 'open' | 'pending' | 'escalated' | 'resolved'

export interface Alert {
  id: string
  patient_id: string
  severity: AlertSeverity
  reason: string
  acknowledged: boolean
  acknowledged_at: string | null
  acknowledged_by: string | null
  created_at: string
  // Two-stage fall verification + geolocation (nullable for pre-migration rows)
  state?: AlertState | null
  escalate_at?: string | null
  responded_at?: string | null
  latitude?: number | null
  longitude?: number | null
  location_accuracy?: number | null
  // Clinical engine: who this alert is routed to
  recipient?: AlertRecipient | null
  // Clinical Layer 2 — alert level + caregiver note
  level?: 'low' | 'medium' | 'high' | 'emergency' | null
  note?: string | null
  /** File 06: may this alert leave the app as a push / pop-up? (false = in-app only) */
  push?: boolean
  /** SOS: a caregiver's answer — "I'm responding" / "Unable to respond". */
  response?: 'responding' | 'unable' | null
  // V1 safety (migrations 20261019000000 / 20261019100000)
  /** File 05 §2: only assistance / critical interrupt a caregiver. Set on insert. */
  category?: 'routine' | 'assistance' | 'critical' | null
  source?: string | null
  wearer_response?: 'ok' | 'need_help' | 'none' | null
  caregiver_notified_at?: string | null
  /** The first caregiver who said "I'm responding" — handles it for everyone. */
  responder_id?: string | null
  caregiver_responded_at?: string | null
  /** 2:00 passed with nobody responding (critical only). */
  no_ack_at?: string | null
}

// PatientEvent - tracks events for dynamic monitoring tier calculation
export interface PatientEvent {
  id: string
  patient_id: string
  event_type: PatientEventType
  points: number
  expires_at: string
  created_at: string
  created_by: string | null
  notes: string | null
}

// Upload - caregiver uploads (photos, notes, etc.)
export interface Upload {
  id: string
  patient_id: string
  uploaded_by: string
  file_path: string
  file_type: UploadType
  description: string | null
  created_at: string
}

// Caregiver-Patient relationship
export interface CaregiverPatient {
  id: string
  caregiver_id: string
  patient_id: string
  created_at: string
}

// ============================================
// TABLES FROM MIGRATION 004
// ============================================

// Chronic illness option (for dropdown/checkboxes)
export interface ChronicIllnessOption {
  id: string
  name: string
  risk_weight: number
}

// Medication - detailed medication tracking
// NOTE: Uses 'notes' field (not 'instructions')
// NOTE: Uses 'created_by' field
// NOTE: Uses 'updated_at' field
/** One schedule edit, client-side (from medication_changes 'schedule_changed'). */
export interface ScheduleChange {
  at: string
  previous: string[]
  current: string[]
}

export interface Medication {
  /**
   * Client-only: the schedule edits for this course, oldest first
   * (lib/meds/doses withScheduleHistory). Past days keep the times that were
   * in force then — editing the schedule never rewrites past adherence.
   */
  schedule_history?: ScheduleChange[]
  id: string
  patient_id: string
  name: string
  dosage: string | null
  frequency: MedicationFrequency | null
  times: string[] // Array of times like ['08:00', '20:00']
  is_critical: boolean
  notes: string | null
  // Clinical engine: drives CKD drug flags + polypharmacy fall-risk scoring
  drug_class?: DrugClass | null
  created_by: string | null
  created_at: string
  updated_at: string
  // Individual experience V1
  duration_type?: MedicationDurationType
  start_date?: string | null
  end_date?: string | null
  /** Every N days / weeks / months from start_date (20261123020000); 1 day = daily. */
  repeat_every?: number | null
  repeat_unit?: 'day' | 'week' | 'month' | null
  status?: MedicationCourseStatus
  stop_reason?: string | null
  stopped_at?: string | null
  stopped_by?: string | null
  instructions?: MedicationInstructions | null
  source?: 'manual' | 'search' | 'scan' | 'caregiver' | 'clinician'
}

// Contextual pre-medication qualifying question (caregiver-configurable)
export interface MedicationQuestion {
  id: string
  medication_id: string
  patient_id: string
  prompt: string
  expected_answer: boolean // the "safe to proceed" answer
  blocking: boolean        // if true, an unsafe answer warns/deflects the dose
  enabled: boolean
  sort_order: number
  created_by: string | null
  created_at: string
}

// Medication Log - tracking when medications are taken
export interface MedicationLog {
  id: string
  medication_id: string
  patient_id: string
  scheduled_time: string // TIMESTAMPTZ
  status: MedicationLogStatus
  taken_at: string | null
  created_at: string
  // Individual experience V1 — idempotent, attributed dose events
  dose_key?: string | null
  confirmed_at?: string | null
  actor_id?: string | null
  actor_name?: string | null
  actor_role?: 'patient' | 'caregiver' | null
  intake_observation?: 'self_reported' | 'caregiver_confirmed' | null
  is_prn?: boolean
  additional_dose?: boolean
  client_request_id?: string | null
  corrected?: boolean
}

// Check-in - scheduled check-ins based on risk
export interface CheckIn {
  id: string
  patient_id: string
  scheduled_at: string
  due_by: string
  completed_at: string | null
  status: CheckInStatus
  created_at: string
}

// Check-in Response - answers to yes/no questions
export interface CheckInResponse {
  id: string
  check_in_id: string
  patient_id: string
  question_id: string
  question_text: string
  answer: boolean
  severity: ResponseSeverity | null
  created_at: string
}

// ============================================
// DIABETES / GLUCOSE MONITORING
// ============================================

export type GlucoseTrend = 'rising_fast' | 'rising' | 'stable' | 'falling' | 'falling_fast'
/** The reading's source (lib/glucose/sources.ts): typed in, a Bluetooth meter, or a CGM. */
export type GlucoseReadingType = 'manual' | 'bgm' | 'cgm'
export type GlucoseContext = 'fasting' | 'pre_meal' | 'post_meal' | 'bedtime' | 'exercise' | 'random'
// Status derived from value vs. the patient's thresholds
export type GlucoseStatus = 'urgent_low' | 'low' | 'in_range' | 'high' | 'urgent_high'

export interface GlucoseReading {
  id: string
  patient_id: string
  value_mgdl: number
  trend: GlucoseTrend | null
  reading_type: GlucoseReadingType
  context: GlucoseContext | null
  source: string | null
  measured_at: string
  created_at: string
  /** Who entered it, stamped by the database (a caregiver can add one). */
  actor_id?: string | null
  actor_name?: string | null
}

export interface GlucoseSettings {
  patient_id: string
  low: number
  high: number
  urgent_low: number
  urgent_high: number
  unit: 'mgdl' | 'mmoll'
  updated_at: string
}

export const DEFAULT_GLUCOSE_SETTINGS: Omit<GlucoseSettings, 'patient_id' | 'updated_at'> = {
  low: 70,
  high: 180,
  urgent_low: 54,
  urgent_high: 250,
  unit: 'mgdl',
}

// A caregiver entry returned by get_patient_caregivers() (many-to-many care team)
export interface CareTeamMember {
  caregiver_id: string
  name: string | null
  email: string | null
  linked_at: string
  is_primary?: boolean
  /** File 02: a Care Admin manages the care team; added by 20261019000100. */
  role?: 'care_admin' | 'caregiver' | null
  relationship?: string | null
  /** The Care Admin let this caregiver edit medicines and tasks (20261123000000). */
  can_edit_care?: boolean
}

// ============================================
// CLINICAL ENGINE (Engineering Clinical Spec)
// ============================================

export type CkdStage = '1' | '2' | '3a' | '3b' | '4' | '5'
export type AlertRecipient = 'patient' | 'caregiver' | 'emergency'
export type DrugClass =
  | 'antihypertensive' | 'benzodiazepine' | 'ssri' | 'antipsychotic' | 'opioid'
  | 'diuretic' | 'anticonvulsant' | 'anticoagulant' | 'metformin' | 'nsaid'
  | 'ace_inhibitor' | 'insulin' | 'other'

export interface PatientClinical {
  patient_id: string
  has_diabetes: boolean
  has_hypertension: boolean
  has_heart_failure: boolean
  has_ckd: boolean
  has_dementia: boolean
  ckd_stage: CkdStage | null
  egfr: number | null
  on_anticoagulant: boolean
  lives_alone: boolean
  baseline_weight_kg: number | null
  emergency_contact_name: string | null
  emergency_contact_phone: string | null
  safe_zone_lat: number | null
  safe_zone_lng: number | null
  safe_zone_radius_m: number | null
  night_start: string | null
  night_end: string | null
  post_discharge_active: boolean
  post_discharge_at: string | null
  post_discharge_surgery: boolean
  updated_at: string
}

export interface Hba1cEntry { id: string; patient_id: string; value_pct: number; measured_at: string; created_at: string }
export interface WeightEntry { id: string; patient_id: string; weight_kg: number; measured_at: string; created_at: string }
export interface FootCheck { id: string; patient_id: string; status: 'ok' | 'concern'; measured_at: string; created_at: string }
export interface WoundCheck { id: string; patient_id: string; status: 'healing_well' | 'redness' | 'swelling' | 'discharge' | 'pain'; measured_at: string; created_at: string }

// ============================================
// API REQUEST/RESPONSE TYPES
// ============================================

// Bracelet API payload
export interface BraceletUpdatePayload {
  patient_id: string
  timestamp: string
  heart_rate: number
  activity: Activity
  fall_detected: boolean
  body_temperature: number
  location: Location
  systolic?: number
  diastolic?: number
  spo2?: number
  sleep_minutes?: number
}

// ============================================
// EXTENDED TYPES WITH RELATIONS
// ============================================

export interface PatientWithProfile extends Patient {
  profiles?: Profile | null
}

export interface PatientWithLatestReading extends Patient {
  profiles?: Profile | null
  latest_reading?: BraceletReading | null
  pending_tasks_count?: number
  unacknowledged_alerts_count?: number
  nickname?: string | null // caregiver's warm name for this care dependent
  latest_glucose?: GlucoseReading | null
  /** Freshness facts for the honest status line (get_monitoring_summary). */
  monitoring?: {
    lastReliableAt: string | null
    baselineDays?: number
    openInterruption?: boolean
  } | null
  medication_adherence?: {
    taken: number
    total: number
    percentage: number
  } | null
  /** Today's tasks for the caregiver card's Tasks ring. */
  tasks_today?: { done: number; total: number } | null
  /** Today's steps and the daily goal, for the Activity ring. */
  steps_today?: number | null
  step_goal?: number | null
  /** The person's own Home choice (patients.hidden_vitals / glucose_on_home). */
  hidden_vitals?: string[]
  glucose_on_home?: boolean | null
  /** An open help request or fall nobody has answered, from the last hour. */
  active_help_id?: string | null
  /** A dose 30 min late with no answer (founder, 24 Nov 2026): Regular, never red (V1 spec 4). */
  late_dose?: boolean
  /** The card's dot: the highest pending notice class (lib/caregiverInbox cardNotice). */
  notice_level?: 'urgent' | 'attention' | 'regular' | null
}

export interface AlertWithPatient extends Alert {
  patient: PatientWithProfile
}

export interface TaskWithPatient extends Task {
  patient: PatientWithProfile
}

export interface MedicationWithLogs extends Medication {
  medication_logs?: MedicationLog[]
}

// ============================================
// FORM INPUT TYPES
// ============================================

export interface CreatePatientInput {
  profile_id: string
  date_of_birth?: string
  gender?: string
  chronic_illnesses?: string[]
  medications?: string[]
  blood_thinner?: boolean
  mobility_status?: MobilityStatus
  cognitive_status?: CognitiveStatus
  dialysis?: boolean
}

export interface CreateTaskInput {
  patient_id: string
  type: TaskType
  description?: string
  due_at: string
}

export interface CreateAlertInput {
  patient_id: string
  severity: AlertSeverity
  reason: string
}

export interface CreateMedicationInput {
  patient_id: string
  name: string
  dosage?: string
  frequency?: MedicationFrequency
  times?: string[]
  is_critical?: boolean
  notes?: string
}

export interface CreateMedicationLogInput {
  medication_id: string
  patient_id: string
  scheduled_time: string
  status: MedicationLogStatus
}

// ============================================
// DASHBOARD DATA TYPES
// ============================================

export interface PatientDashboardData {
  patient: Patient
  profile: Profile
  status: 'ok' | 'check_needed' | 'alert'
  pending_tasks: Task[]
  latest_reading: BraceletReading | null
  medications: Medication[]
  pending_check_in: CheckIn | null
}

export interface CaregiverDashboardData {
  patients: PatientWithLatestReading[]
  recent_alerts: AlertWithPatient[]
  total_patients: number
  high_risk_count: number
  pending_alerts_count: number
}

// ============================================
// INDIVIDUAL EXPERIENCE V1 (migration 20261018000000)
// ============================================

export interface MedicationChange {
  id: string
  medication_id: string
  patient_id: string
  change_type: 'created' | 'dose_changed' | 'schedule_changed' | 'edited' | 'stopped' | 'completed' | 'entered_in_error'
  previous: Record<string, unknown> | null
  current: Record<string, unknown> | null
  reason: string | null
  effective_at: string
  actor_id: string | null
  actor_name: string | null
  created_at: string
}

export interface MedicationWarning {
  id: string
  patient_id: string
  kind: 'interaction' | 'tip' | 'uncertain'
  signature: string
  rule_id: string | null
  medication_ids: string[]
  source: string | null
  source_version: string | null
  acknowledged_at: string | null
  acknowledged_by: string | null
  resolved_at: string | null
  created_at: string
}

export interface InteractionRule {
  id: string
  substance_a: string
  substance_b: string
  severity: 'moderate' | 'severe'
  source: string
  source_version: string
  clinically_reviewed: boolean
  active: boolean
}

export interface MedicationTip {
  id: string
  substance: string
  tip_key: string
  source: string
  source_version: string
  clinically_reviewed: boolean
  active: boolean
}

export type LabExtractionStatus = 'pending' | 'extracted' | 'partial' | 'unreadable' | 'manual' | 'unavailable'

export interface LabReport {
  id: string
  patient_id: string
  file_path: string | null
  file_name: string | null
  mime_type: string | null
  file_hash: string | null
  lab_name: string | null
  report_date: string | null
  extraction_status: LabExtractionStatus
  /** The model that read it, or 'arabic_only' when it was not read for that reason. */
  extraction_source: string | null
  overview: string | null
  consult_specialties: string[]
  template_version: string | null
  created_by: string | null
  author_name: string | null
  created_at: string
}

export interface LabResult {
  id: string
  report_id: string
  patient_id: string
  analyte_code: string
  analyte_name: string
  value_num: number | null
  value_text: string | null
  unit: string | null
  ref_low: number | null
  ref_high: number | null
  ref_text: string | null
  method: string | null
  collected_on: string | null
  readable: boolean
  flag: 'low' | 'normal' | 'high' | 'unknown' | null
  comparison: 'higher' | 'lower' | 'unchanged' | null
  previous_result_id: string | null
  created_at: string
}

export interface Encounter {
  id: string
  patient_id: string
  kind: 'emergency' | 'admission'
  visit_at: string | null
  admitted_on: string | null
  discharged_on: string | null
  reason: string | null
  description: string | null
  attachment_path: string | null
  attachment_name: string | null
  attachment_hash: string | null
  created_by: string | null
  author_name: string | null
  created_at: string
}

export interface HealthObservation {
  id: string
  patient_id: string
  log_type: 'observation' | 'symptom' | 'photo' | 'glucose_manual' | 'glucose_sensor'
  note: string | null
  photo_url: string | null
  created_by: string | null
  author_name: string | null
  author_role: string | null
  created_at: string
}

export interface DailyCheckin {
  id: string
  patient_id: string
  local_date: string
  feeling: 'good' | 'okay' | 'not_great' | null
  energy: 'high' | 'moderate' | 'low' | null
  unusual: 'no' | 'yes_note' | 'skip' | null
  note: string | null
  question_set_version: string
  author_id: string | null
  submitted_at: string
}

export interface MonthlyReviewAnswer {
  id: string
  answer: string
  points: number | null
}

export interface MonthlyReview {
  id: string
  patient_id: string
  cycle_due_on: string
  question_bank_version: string
  answers: MonthlyReviewAnswer[]
  score: number | null
  outcome: 'no_concerns' | 'watch' | 'consult' | null
  author_id: string | null
  submitted_at: string
}

export type ReminderKind = 'appointment' | 'lab' | 'personal'
export type ReminderRepeat = 'never' | 'daily' | 'weekly' | 'monthly'

export interface Reminder {
  id: string
  patient_id: string
  kind: ReminderKind
  title: string
  specialty: string | null
  location: string | null
  notes: string | null
  test_code: string | null
  interval_months: number | null
  repeat: ReminderRepeat
  due_at: string | null
  booked: boolean
  appointment_at: string | null
  status: 'active' | 'done' | 'cancelled'
  enabled: boolean
  source: 'user' | 'caregiver' | 'clinician' | 'guidance'
  timezone: string | null
  created_by: string | null
  author_name: string | null
  completed_at: string | null
  /** After a booked appointment (V1 push #9): the first answer, by the patient or a caregiver. */
  attendance?: 'attended' | 'missed' | 'rescheduled' | null
  attendance_by?: string | null
  attendance_at?: string | null
  created_at: string
  updated_at: string
}

export interface DataGapEvent {
  id: string
  patient_id: string
  last_reading_at: string
  notified_at: string | null
  acknowledged_at: string | null
  acknowledged_by: string | null
  resolved_at: string | null
  created_at: string
}

export interface CareActivity {
  id: string
  patient_id: string
  actor_id: string | null
  actor_name: string | null
  kind: string
  payload: Record<string, unknown>
  created_at: string
}
