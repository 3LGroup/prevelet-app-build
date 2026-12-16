/**
 * What Prevelet V1 shows, from the founder's Backend V1 Revision (29 Oct 2026):
 * "V1 records, organizes, summarizes and shares data; it does not diagnose,
 * predict deterioration, assess clinical risk or tell users what medical action
 * to take."
 *
 * The same evening she paused two parts until SFDA answers, so they are NOT
 * switched here:
 *  - vital-sign and glucose thresholds and their notifications (lib/clinical/v1Rules.ts),
 *    since rewritten by the V1 Backend & Functional Specification (5 Dec 2026); its two
 *    notices awaiting validation are the last two switches below
 *  - lab result trends (LAB_TREND_ENABLED in lib/records/labTrend.ts), switched on
 *    14 Dec 2026 once SFDA approved descriptive trends (founder, Q13)
 *
 * Everything below is switched off, not deleted, so any part can come back
 * after SFDA by setting it to true. Automatic AI reading of lab reports is off
 * on the server (LAB_READING_RELEASED, docs/lab-reading.md): a report shows its original file only.
 */
export const V1_SCOPE = {
  /** Drug-interaction warnings and medicine tips (lib/meds/knowledge.ts). */
  medicationInteractions: false,
  /** Monitoring tier and clinical risk: tier pills, the clinical summary, tier-based "needs attention". */
  riskScoring: false,
  /** Health outlook, AI forecast and the fall / health-risk prediction panel. */
  predictiveInsights: false,
  /** Condition-rule findings (diabetes, heart failure, NEWS2…) raised as in-app alerts by clinical-runner. */
  conditionFindings: false,
  /** Automatic emergency detection: sensor falls and the "Are you okay?" flow. Manual Help stays. */
  automaticFallAlerts: false,
  /** "Call 997" buttons and the check-in 997 line. Calling a caregiver stays. */
  emergency997: false,
  /**
   * V1 backend spec 2.1 BP_ALERT_01: the estimated BP verification notice at ≥180 / ≥120
   * to the individual and caregivers. Built, off until the sensor is validated (spec 6.2).
   */
  bpVerificationAlert: false,
  /**
   * V1 backend spec 2.4: Regular glucose notices on a confirmed range change (low,
   * in range, high). Off until dwell and debounce rules are approved; urgent <54
   * and ≥300 are not behind this switch.
   */
  glucoseRangeTransitions: false,
} as const
