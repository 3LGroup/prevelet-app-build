// Family-Centric Role Terminology
// Single source of truth for user-facing role wording (Key Meeting Takeaways §1).
// We shifted the relationship model from a clinical one (Doctor/Patient) to a
// familial one. Internal identifiers (UserRole 'patient'|'caregiver', route
// folders, DB tables) intentionally stay unchanged — only USER-FACING copy uses
// these labels. Reword here once; the whole app follows.

export const Labels = {
  // Core roles
  careDependent: 'Care Dependent',
  careDependentPlural: 'Care Dependents',
  caregiver: 'Family Caregiver',
  caregiverPlural: 'Family Caregivers',

  // Possessive / relational phrasing
  lovedOne: 'loved one',
  myFamily: 'My Family',

  // Tab labels
  caregiverListTab: 'Family', // caregiver's list of the people they care for

  // Onboarding role cards
  roleCareDependentTitle: 'I receive care',
  roleCareDependentDesc: 'Stay safe and connected with your family',
  roleCaregiverTitle: 'I am a Family Caregiver',
  roleCaregiverDesc: 'Watch over and care for your loved one',

  // Generic fallbacks
  unknownCareDependent: 'Unknown care dependent',
} as const

export default Labels
