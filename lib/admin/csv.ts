/**
 * CSV for the portal's exports. A cell a spreadsheet would run as a formula is
 * prefixed with an apostrophe, and the file starts with a byte-order mark so
 * Excel reads the Arabic.
 */
export type CsvCell = string | number | boolean | null | undefined

export function csvCell(value: CsvCell): string {
  if (value === null || value === undefined) return ''
  let text = String(value)
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function toCsv(headers: string[], rows: CsvCell[][]): string {
  const lines = [headers, ...rows].map((row) => row.map(csvCell).join(','))
  return `﻿${lines.join('\r\n')}\r\n`
}

/** The browser's download on the web; the share sheet in the phone apps. */
export async function downloadCsv(filename: string, csv: string): Promise<void> {
  if (typeof document === 'undefined') {
    const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system')
    const Sharing = require('expo-sharing') as typeof import('expo-sharing')
    const file = new File(Paths.cache, filename)
    file.create({ overwrite: true })
    file.write(csv)
    try {
      await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text' })
    } finally {
      file.delete()
    }
    return
  }
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
