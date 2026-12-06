/** Plain TypeScript (no app imports), so the node tests can load it. */
/** The 31 characters a code is made of (scripts/membership-codes.mjs): no 0/O, 1/I/L. */
const CODE_CHARS = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{12}$/

/**
 * A scanned or typed value reduced to a PREVELET code (12 characters, dashes and spaces dropped,
 * a link's "code=" read), or null when it can't be one. A QR that isn't ours, such as the box's
 * own app link, is caught here: it is never sent to the server or counted as a failed try.
 */
export function normalizeCode(raw: string): string | null {
  const fromLink = /code=([A-Za-z0-9-]+)/i.exec(raw)?.[1]
  const c = (fromLink ?? raw).toUpperCase().replace(/[^A-Z0-9]/g, '')
  return CODE_CHARS.test(c) ? c : null
}
