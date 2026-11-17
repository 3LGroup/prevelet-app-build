/**
 * Terms of Use and Privacy Policy: links, not long text (founder's "PREVELET Legal
 * Bilingual" document, 17 Nov 2026; the way Saudi government portals do it).
 *
 * The two documents are public pages on our Cloudflare site (public/legal/*.html),
 * opened in the in-app browser in the person's language. Sign-up and the one-time
 * "we've updated" screen (app/legal/accept.tsx) record the agreement in `consents`:
 *
 *   terms                 the Terms of Use        (required box)
 *   privacy_policy        the Privacy Policy      (same required box: "acknowledge")
 *   pdpl_data_processing  kept from v1 so the admin portal's consent count still works
 *   marketing             the optional box, saved separately, unticked by default
 *
 * each with `version` = LEGAL_VERSION, the time in `updated_at` and the documents'
 * own versions in `meta`. v1 was the in-app text, v2 an older draft in
 * policy_documents; v3 is her document 1.0.
 */
import * as WebBrowser from 'expo-web-browser'
import { create } from 'zustand'
import { supabase } from './supabase'
import { IS_RTL } from './locale'

export const LEGAL_VERSION = 'v3'
/** The documents' own version numbers, as printed on the pages. */
export const LEGAL_DOC_VERSIONS = { terms: '1.0', privacy: '1.0' } as const

const LEGAL_BASE = 'https://prevelet-admin.pages.dev/legal'
const lang = () => (IS_RTL ? 'ar' : 'en')
export const termsUrl = () => `${LEGAL_BASE}/terms?lang=${lang()}`
export const privacyUrl = () => `${LEGAL_BASE}/privacy?lang=${lang()}`

function open(url: string) {
  WebBrowser.openBrowserAsync(url).catch(() => {})
}
export const openTerms = () => open(termsUrl())
export const openPrivacy = () => open(privacyUrl())

/** Demo sign-ins skip the "we've updated" screen so the demo stays quick. */
export const isDemoEmail = (email?: string | null) => !!email && /^demo\.[a-z]+@aimura\.app$/i.test(email)

/** Record the agreement (and the separate marketing choice). Returns an error message or null. */
export async function saveLegalAgreement(profileId: string, marketing: boolean, source: 'signup' | 'update'): Promise<string | null> {
  const now = new Date().toISOString()
  const meta = { terms_version: LEGAL_DOC_VERSIONS.terms, privacy_version: LEGAL_DOC_VERSIONS.privacy, source }
  const row = (consent_type: string, granted: boolean) => ({ profile_id: profileId, consent_type, granted, version: LEGAL_VERSION, updated_at: now, meta })
  const { error } = await supabase.from('consents').upsert(
    [row('terms', true), row('privacy_policy', true), row('pdpl_data_processing', true), row('marketing', marketing)],
    { onConflict: 'profile_id,consent_type' },
  )
  if (error) return error.message
  useLegalStore.getState().setStatus(profileId, 'ok')
  return null
}

type LegalStatus = 'unknown' | 'ok' | 'needed'
export const useLegalStore = create<{ userId: string | null; status: LegalStatus; setStatus: (userId: string, s: LegalStatus) => void }>((set) => ({
  userId: null,
  status: 'unknown',
  setStatus: (userId, status) => set({ userId, status }),
}))

/**
 * Has this account agreed to the current documents? A failed or slow lookup counts
 * as yes: a legal screen must never stand between someone and a safety app.
 */
export async function checkLegal(userId: string, email?: string | null): Promise<void> {
  const store = useLegalStore.getState()
  if (isDemoEmail(email)) { store.setStatus(userId, 'ok'); return }
  const { data, error } = await supabase
    .from('consents').select('version, granted')
    .eq('profile_id', userId).eq('consent_type', 'terms').maybeSingle()
  if (error) { store.setStatus(userId, 'ok'); return }
  store.setStatus(userId, data?.granted && data.version === LEGAL_VERSION ? 'ok' : 'needed')
}
