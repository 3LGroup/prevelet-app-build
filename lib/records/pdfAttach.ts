/**
 * Original PDF attachments for the Health Report (founder, 17 Dec 2026: with "Include
 * original attachments" on, the uploaded lab report files are in the exported file).
 * Photos are drawn as pages by the HTML; a PDF's own pages are added after the printed
 * report here, unchanged. Pure (bytes in, bytes out), so `npm test` covers it.
 */
import { PDFDocument } from 'pdf-lib'

/** Pages added after the report at most, all attachments together, to keep the file shareable. */
export const MAX_ATTACHED_PAGES = 100

/** A PDF's page count, or null when it can't be opened (damaged or password-protected). */
export async function pdfPageCount(bytes: Uint8Array): Promise<number | null> {
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false })
    return doc.getPageCount()
  } catch {
    return null
  }
}

/** The printed report with each attachment's pages after it, in order. */
export async function appendPdfs(report: Uint8Array, attachments: Uint8Array[]): Promise<Uint8Array> {
  if (attachments.length === 0) return report
  const out = await PDFDocument.load(report, { updateMetadata: false })
  for (const bytes of attachments) {
    const src = await PDFDocument.load(bytes, { updateMetadata: false })
    const pages = await out.copyPages(src, src.getPageIndices())
    for (const p of pages) out.addPage(p)
  }
  return out.save()
}
