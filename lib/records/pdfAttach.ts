/**
 * Original PDF attachments for the Health Report (founder, 17 Dec 2026: with "Include
 * original attachments" on, the uploaded lab report files are in the exported file).
 * Photos are drawn as pages by the HTML; a PDF's own pages are added after the printed
 * report here, unchanged. Pure (bytes in, bytes out), so `npm test` covers it.
 */
import type { PDFDocument as PDFDocumentType } from 'pdf-lib'

/**
 * pdf-lib is loaded only when a PDF is joined (phones only). Loaded with the app, it stopped the
 * web version from starting (20 Dec 2026: its tslib copy resolves to an ES module wrapper on the
 * web, "Cannot destructure property '__extends' of 'tslib.default'"), and the web never adds PDFs.
 */
async function pdfLib(): Promise<typeof PDFDocumentType> {
  return (await import('pdf-lib')).PDFDocument
}

/** Pages added after the report at most, all attachments together, to keep the file shareable. */
export const MAX_ATTACHED_PAGES = 100

/** A PDF's page count, or null when it can't be opened (damaged or password-protected). */
export async function pdfPageCount(bytes: Uint8Array): Promise<number | null> {
  try {
    const PDFDocument = await pdfLib()
    const doc = await PDFDocument.load(bytes, { updateMetadata: false })
    return doc.getPageCount()
  } catch {
    return null
  }
}

/** The printed report with each attachment's pages after it, in order. */
export async function appendPdfs(report: Uint8Array, attachments: Uint8Array[]): Promise<Uint8Array> {
  if (attachments.length === 0) return report
  const PDFDocument = await pdfLib()
  const out = await PDFDocument.load(report, { updateMetadata: false })
  for (const bytes of attachments) {
    const src = await PDFDocument.load(bytes, { updateMetadata: false })
    const pages = await out.copyPages(src, src.getPageIndices())
    for (const p of pages) out.addPage(p)
  }
  return out.save()
}
