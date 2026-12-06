/**
 * Helpers for the /band-test probe: typed hex in, and a plain-text report out that a tester
 * shares from the phone (WhatsApp, Notes, mail) so an engineer can decode an unknown band.
 * Pure, no React Native import (lib/__tests__/bandProbe.test.ts).
 */

/** "AB 01 ff", "ab01ff", "0xAB,0x01" -> bytes; null when it isn't whole bytes of hex. */
export function parseHex(input: string): Uint8Array | null {
  const clean = input.replace(/0x/gi, '').replace(/[\s,:;-]/g, '')
  if (!clean || clean.length % 2 !== 0 || /[^0-9a-f]/i.test(clean)) return null
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  return out
}

export interface ProbeService { uuid: string; characteristics: { uuid: string; props: string[] }[] }
export interface ProbeLine { at: number; dir: 'in' | 'out' | 'read' | 'note'; char: string; hex: string }

/** The characteristics a command can be written to, vendor ones first (standard 0x2Axx last). */
export function writableChars(services: ProbeService[]): { service: string; char: string }[] {
  const out: { service: string; char: string; standard: boolean }[] = []
  for (const s of services) {
    for (const c of s.characteristics) {
      if (c.props.includes('write') || c.props.includes('writeWithoutResponse')) {
        out.push({ service: s.uuid, char: c.uuid, standard: /^00002a/i.test(c.uuid) })
      }
    }
  }
  return out.sort((a, b) => Number(a.standard) - Number(b.standard)).map(({ service, char }) => ({ service, char }))
}

const ARROW = { in: '<-', out: '->', read: 'rd', note: '##' } as const

/** Plain text: the band, every service and characteristic, then the log oldest first. */
export function probeReport(band: { name: string | null; id: string | null }, services: ProbeService[], lines: ProbeLine[]): string {
  const head = [`Band: ${band.name ?? '(no name)'}${band.id ? `  id ${band.id}` : ''}`, `Services: ${services.length}`]
  const svc = services.flatMap((s) => [
    `  ${s.uuid}`,
    ...s.characteristics.map((c) => `    ${c.uuid}  [${c.props.join(', ')}]`),
  ])
  const log = [...lines].sort((a, b) => a.at - b.at).map((l) => `${new Date(l.at).toISOString().slice(11, 23)} ${ARROW[l.dir]} ${l.char.slice(4, 8)} ${l.hex}`)
  return [...head, ...svc, `Log: ${lines.length}`, ...log].join('\n')
}
