/**
 * Check-in (File 04 §09–§10): Daily Check-in + Monthly Health Review.
 *
 * For other areas (e.g. a Home badge):
 *   isDailyCheckinDone(patientId)  → Promise<boolean>
 *   getCheckinStatus(patient)      → Promise<{ dailyDone, monthly: { dueOn, status, notifiable } }>
 *
 * Pure logic lives in daily.ts, monthlyBank.ts, scoring.ts and schedule.ts
 * (unit-tested under node); every provisional number is in config.ts.
 */
export { isDailyCheckinDone, getCheckinStatus, loadCheckinOverview, saveDailyCheckin, saveMonthlyReview, fetchLastReview, loadMonthlySummary } from './data'
export type { CheckinOverview, SaveResult } from './data'
export { monthlyStatus, monthlyDueKey, planCheckinReminders, CHECKIN_PREFIX } from './schedule'
export type { MonthlyStatus } from './schedule'
export { hasLowWellbeingPattern, DAILY_QUESTIONS } from './daily'
export { MONTHLY_BANK, MONTHLY_BANK_VERSION, selectMonthlyQuestions, conditionGroupsFor } from './monthlyBank'
export { syncCheckinNotifications } from './notifications'
export { useCheckinPrefs } from './prefs'
export { useCheckinOverview } from './useCheckinOverview'
export * as checkinConfig from './config'
