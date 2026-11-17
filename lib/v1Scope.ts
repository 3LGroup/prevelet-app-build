/**
 * What Prevelet V1 shows, from the founder's Backend V1 Revision (29 Oct 2026):
 * "V1 records, organizes, summarizes and shares data; it does not diagnose,
 * predict deterioration, assess clinical risk or tell users what medical action
 * to take."
 *
 * The same evening she paused two parts until SFDA answers, so they stay as
 * they are and are NOT switched here:
 *  - vital-sign and glucose thresholds and their notifications (lib/clinical/v1Rules.ts)
 *  - lab result trends (LAB_TREND_ENABLED in lib/records/labTrend.ts)
 *
 * Everything below is switched off, not deleted, so any part can come back
 * after SFDA by setting it to true. Automatic AI reading of lab reports is off
 * on the server (no ANTHROPIC_API_KEY), so the app offers manual entry.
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
} as const
